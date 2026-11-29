/**
 * Synchronisation du carnet avec le Worker Cloudflare (cloudflare/worker.ts).
 *
 * L'app reste « local-first » : le localStorage reste la source de vérité et
 * l'app marche 100 % hors-ligne. Si une config cloud est activée dans les
 * réglages, le carnet est poussé vers le serveur après chaque modification et
 * tiré (fusion) au démarrage.
 *
 * La config (URL + code d'accès) est stockée localement — seules les recettes
 * partent sur le réseau.
 */
import { importJSON } from "../storage.ts";
import type { Recipe } from "../types.ts";

export const KEY_CLOUD = "glouton.cloud.v1";

export type CloudConfig = {
  /** URL de base du Worker, ex. https://glouton.example.workers.dev */
  url: string;
  /** Code d'accès envoyé en en-tête x-glouton-code (si le secret ACCESS_CODE est posé). */
  code: string;
  active: boolean;
};

export type SyncStatus =
  | { status: "idle" }
  | { status: "syncing" }
  | { status: "ok"; when: string }
  | { status: "error"; message: string };

/**
 * Tombstone de suppression : la synchro fusionne les ajouts/mises à jour, donc
 * sans marqueur une suppression sur un appareil serait annulée au prochain push
 * de l'autre. Les tombstones (id + date) sont stockés dans l'enveloppe cloud et
 * appliqués au tirage.
 */
export type Tombstone = { id: string; deleted_at: string };

export const KEY_TOMBSTONES = "glouton.tombstones.v1";
const LEGACY_KEY_TOMBSTONES = "glouton.supprimes.v1";
/** Une tombstone vit 90 jours (le temps qu'un appareil absent rattrape), max 1000. */
const TOMBSTONE_TTL_MS = 90 * 24 * 3600 * 1000;
const MAX_TOMBSTONES = 1000;

function validTombstones(v: unknown): Tombstone[] {
  if (!Array.isArray(v)) return [];
  return v.filter(
    (s): s is Tombstone =>
      typeof s === "object" &&
      s !== null &&
      typeof (s as Tombstone).id === "string" &&
      (s as Tombstone).id !== "" &&
      typeof (s as Tombstone).deleted_at === "string",
  );
}

export function readTombstones(): Tombstone[] {
  try {
    return validTombstones(JSON.parse(localStorage.getItem(KEY_TOMBSTONES) ?? localStorage.getItem(LEGACY_KEY_TOMBSTONES) ?? "[]"));
  } catch {
    return [];
  }
}

export function writeTombstones(list: Tombstone[]): void {
  try {
    localStorage.setItem(KEY_TOMBSTONES, JSON.stringify(list));
  } catch {
    // stockage plein/refusé : la synchro reste utilisable, juste moins persistante
  }
}

/** Garde les tombstones récentes (90 jours), cap 1000, triées par date. */
export function pruneTombstones(list: Tombstone[], now = Date.now()): Tombstone[] {
  return list
    .filter((s) => now - Date.parse(s.deleted_at) < TOMBSTONE_TTL_MS)
    .sort((a, b) => a.deleted_at.localeCompare(b.deleted_at))
    .slice(-MAX_TOMBSTONES);
}

/** Union de deux listes de tombstones (par id, date la plus récente gagne). */
export function mergeTombstones(a: Tombstone[], b: Tombstone[]): Tombstone[] {
  const map = new Map<string, Tombstone>();
  for (const s of [...a, ...b]) {
    const old = map.get(s.id);
    if (!old || s.deleted_at > old.deleted_at) map.set(s.id, s);
  }
  return pruneTombstones([...map.values()]);
}

/** Ajoute une tombstone pour `id` (et oublie les tombstones expirées). */
export function addTombstone(list: Tombstone[], id: string, now = new Date()): Tombstone[] {
  return pruneTombstones([
    ...list.filter((s) => s.id !== id),
    { id, deleted_at: now.toISOString() },
  ]);
}

export function readCloudConfig(): CloudConfig | null {
  try {
    const raw = localStorage.getItem(KEY_CLOUD);
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<CloudConfig>;
    if (typeof data.url !== "string") return null;
    return { url: data.url, code: typeof data.code === "string" ? data.code : "", active: data.active === true };
  } catch {
    return null;
  }
}

export function writeCloudConfig(cfg: CloudConfig): void {
  try {
    localStorage.setItem(KEY_CLOUD, JSON.stringify(cfg));
  } catch {
    // stockage plein/refusé : la synchro ne sera juste pas persistée
  }
}

/**
 * Détecte si l'app est servie par le Worker Glouton (glouton.cygma.store) :
 * sonde `GET /api/health` sur l'origine courante. Si c'est bien Glouton, renvoie
 * une config prête à l'emploi (synchro activée sur cette origine) ; sinon null
 * (GitHub Pages, fichier unique file://, autre hébergeur → l'app reste locale).
 */
export async function detectWorkerOrigin(): Promise<CloudConfig | null> {
  if (typeof location === "undefined" || !/^https?:$/.test(location.protocol)) return null;
  try {
    const res = await fetch(`${location.origin}/api/health`, { cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; service?: string };
    if (data.ok !== true || data.service !== "glouton") return null;
    return { url: location.origin, code: "", active: true };
  } catch {
    return null;
  }
}

/** Nettoie l'URL : sans slash final, pour éviter les doubles « //api ». */
function baseUrl(cfg: CloudConfig): string {
  return cfg.url.trim().replace(/\/+$/, "");
}

function requestHeaders(cfg: CloudConfig, token?: string): Record<string, string> {
  return {
    "content-type": "application/json; charset=utf-8",
    // Auth principale : access token Keycloak (vérifié côté Worker, identifie l'utilisateur).
    ...(token ? { authorization: `Bearer ${token}` } : {}),
    // Repli : code d'accès partagé (version file:// sans session Keycloak).
    ...(cfg.code !== "" ? { "x-glouton-code": cfg.code } : {}),
  };
}

async function readError(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { error?: unknown };
    if (typeof data.error === "string") return data.error;
  } catch {
    // corps pas JSON : on garde le statut HTTP
  }
  return `Le serveur a répondu ${res.status} ${res.statusText}`.trim();
}

/** Pousse le carnet + les tombstones vers le Worker (PUT /api/recipes). */
export async function pushToCloud(
  cfg: CloudConfig,
  recipes: Recipe[],
  tombstones: Tombstone[] = [],
  token?: string,
): Promise<number> {
  const res = await fetch(`${baseUrl(cfg)}/api/recipes`, {
    method: "PUT",
    headers: requestHeaders(cfg, token),
    body: JSON.stringify({ version: 3, deleted: tombstones, recipes }),
  });
  if (!res.ok) throw new Error(await readError(res));
  const data = (await res.json()) as { total?: number };
  return typeof data.total === "number" ? data.total : recipes.length;
}

export type RemoteBackup = {
  recipes: Recipe[];
  tombstones: Tombstone[];
  updated_at: string | null;
};

/** Tire le carnet + les tombstones depuis le Worker (GET /api/recipes), validés comme un import. */
export async function pullFromCloud(cfg: CloudConfig, token?: string): Promise<RemoteBackup> {
  const res = await fetch(`${baseUrl(cfg)}/api/recipes`, { headers: requestHeaders(cfg, token) });
  if (!res.ok) throw new Error(await readError(res));
  const text = await res.text();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Sauvegarde distante illisible : JSON invalide.");
  }
  const envelope = (Array.isArray(data) ? { recipes: data } : data) as Record<string, unknown>;
  let recipes: Recipe[];
  try {
    recipes = importJSON(JSON.stringify(envelope.recipes ?? envelope.recettes ?? []));
  } catch (e) {
    throw new Error(`Sauvegarde distante illisible : ${e instanceof Error ? e.message : String(e)}`);
  }
  return {
    recipes,
    tombstones: validTombstones(envelope.deleted ?? envelope.supprimes),
    updated_at: typeof envelope.updated_at === "string" ? envelope.updated_at : (typeof envelope.modifie_le === "string" ? envelope.modifie_le : null),
  };
}
