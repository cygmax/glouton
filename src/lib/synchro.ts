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
import { importerJSON } from "../storage.ts";
import type { Recette } from "../types.ts";

export const CLE_CLOUD = "glouton.cloud.v1";

export type ConfigCloud = {
  /** URL de base du Worker, ex. https://glouton.example.workers.dev */
  url: string;
  /** Code d'accès envoyé en en-tête x-glouton-code (si le secret ACCES_CODE est posé). */
  code: string;
  actif: boolean;
};

export type StatutSynchro =
  | { etat: "inactif" }
  | { etat: "en-cours" }
  | { etat: "ok"; quand: string }
  | { etat: "erreur"; message: string };

/**
 * Tombstone de suppression : la synchro fusionne les ajouts/mises à jour, donc
 * sans marqueur une suppression sur un appareil serait annulée au prochain push
 * de l'autre. Les tombstones (id + date) sont stockés dans l'enveloppe cloud et
 * appliqués au tirage.
 */
export type Suppression = { id: string; supprime_le: string };

export const CLE_SUPPRESSIONS = "glouton.supprimes.v1";
/** Une tombstone vit 90 jours (le temps qu'un appareil absent rattrape), max 1000. */
const DUREE_VIE_SUPPRESSION_MS = 90 * 24 * 3600 * 1000;
const MAX_SUPPRESSIONS = 1000;

function supprimesValides(v: unknown): Suppression[] {
  if (!Array.isArray(v)) return [];
  return v.filter(
    (s): s is Suppression =>
      typeof s === "object" &&
      s !== null &&
      typeof (s as Suppression).id === "string" &&
      (s as Suppression).id !== "" &&
      typeof (s as Suppression).supprime_le === "string",
  );
}

export function lireSuppressions(): Suppression[] {
  try {
    return supprimesValides(JSON.parse(localStorage.getItem(CLE_SUPPRESSIONS) ?? "[]"));
  } catch {
    return [];
  }
}

export function ecrireSuppressions(liste: Suppression[]): void {
  try {
    localStorage.setItem(CLE_SUPPRESSIONS, JSON.stringify(liste));
  } catch {
    // stockage plein/refusé : la synchro reste utilisable, juste moins persistante
  }
}

/** Garde les tombstones récentes (90 jours), cap 1000, triées par date. */
export function pruneSuppressions(liste: Suppression[], maintenant = Date.now()): Suppression[] {
  return liste
    .filter((s) => maintenant - Date.parse(s.supprime_le) < DUREE_VIE_SUPPRESSION_MS)
    .sort((a, b) => a.supprime_le.localeCompare(b.supprime_le))
    .slice(-MAX_SUPPRESSIONS);
}

/** Union de deux listes de tombstones (par id, date la plus récente gagne). */
export function fusionnerSuppressions(a: Suppression[], b: Suppression[]): Suppression[] {
  const map = new Map<string, Suppression>();
  for (const s of [...a, ...b]) {
    const ancienne = map.get(s.id);
    if (!ancienne || s.supprime_le > ancienne.supprime_le) map.set(s.id, s);
  }
  return pruneSuppressions([...map.values()]);
}

/** Ajoute une tombstone pour `id` (et oublie les tombstones expirées). */
export function ajouterSuppression(liste: Suppression[], id: string, maintenant = new Date()): Suppression[] {
  return pruneSuppressions([
    ...liste.filter((s) => s.id !== id),
    { id, supprime_le: maintenant.toISOString() },
  ]);
}

export function lireConfigCloud(): ConfigCloud | null {
  try {
    const brut = localStorage.getItem(CLE_CLOUD);
    if (!brut) return null;
    const data = JSON.parse(brut) as Partial<ConfigCloud>;
    if (typeof data.url !== "string") return null;
    return { url: data.url, code: typeof data.code === "string" ? data.code : "", actif: data.actif === true };
  } catch {
    return null;
  }
}

export function ecrireConfigCloud(cfg: ConfigCloud): void {
  try {
    localStorage.setItem(CLE_CLOUD, JSON.stringify(cfg));
  } catch {
    // stockage plein/refusé : la synchro ne sera juste pas persistée
  }
}

/**
 * Détecte si l'app est servie par le Worker Glouton (glouton.cygma.store) :
 * sonde `GET /api/sante` sur l'origine courante. Si c'est bien Glouton, renvoie
 * une config prête à l'emploi (synchro activée sur cette origine) ; sinon null
 * (GitHub Pages, fichier unique file://, autre hébergeur → l'app reste locale).
 */
export async function detecterOrigineWorker(): Promise<ConfigCloud | null> {
  if (typeof location === "undefined" || !/^https?:$/.test(location.protocol)) return null;
  try {
    const res = await fetch(`${location.origin}/api/sante`, { cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; service?: string };
    if (data.ok !== true || data.service !== "glouton") return null;
    return { url: location.origin, code: "", actif: true };
  } catch {
    return null;
  }
}

/** Nettoie l'URL : sans slash final, pour éviter les doubles « //api ». */
function baseUrl(cfg: ConfigCloud): string {
  return cfg.url.trim().replace(/\/+$/, "");
}

function entetes(cfg: ConfigCloud): Record<string, string> {
  return {
    "content-type": "application/json; charset=utf-8",
    ...(cfg.code !== "" ? { "x-glouton-code": cfg.code } : {}),
  };
}

async function lireErreur(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { erreur?: unknown };
    if (typeof data.erreur === "string") return data.erreur;
  } catch {
    // corps pas JSON : on garde le statut HTTP
  }
  return `Le serveur a répondu ${res.status} ${res.statusText}`.trim();
}

/** Pousse le carnet + les tombstones vers le Worker (PUT /api/recettes). */
export async function pousserVersCloud(
  cfg: ConfigCloud,
  recettes: Recette[],
  supprimes: Suppression[] = [],
): Promise<number> {
  const res = await fetch(`${baseUrl(cfg)}/api/recettes`, {
    method: "PUT",
    headers: entetes(cfg),
    body: JSON.stringify({ version: 2, supprimes, recettes }),
  });
  if (!res.ok) throw new Error(await lireErreur(res));
  const data = (await res.json()) as { total?: number };
  return typeof data.total === "number" ? data.total : recettes.length;
}

export type SauvegardeDistante = {
  recettes: Recette[];
  supprimes: Suppression[];
  modifie_le: string | null;
};

/** Tire le carnet + les tombstones depuis le Worker (GET /api/recettes), validés comme un import. */
export async function tirerDepuisCloud(cfg: ConfigCloud): Promise<SauvegardeDistante> {
  const res = await fetch(`${baseUrl(cfg)}/api/recettes`, { headers: entetes(cfg) });
  if (!res.ok) throw new Error(await lireErreur(res));
  const texte = await res.text();
  let data: unknown;
  try {
    data = JSON.parse(texte);
  } catch {
    throw new Error("Sauvegarde distante illisible : JSON invalide.");
  }
  const enveloppe = (Array.isArray(data) ? { recettes: data } : data) as Record<string, unknown>;
  let recettes: Recette[];
  try {
    recettes = importerJSON(JSON.stringify(enveloppe.recettes ?? []));
  } catch (e) {
    throw new Error(`Sauvegarde distante illisible : ${e instanceof Error ? e.message : String(e)}`);
  }
  return {
    recettes,
    supprimes: supprimesValides(enveloppe.supprimes),
    modifie_le: typeof enveloppe.modifie_le === "string" ? enveloppe.modifie_le : null,
  };
}
