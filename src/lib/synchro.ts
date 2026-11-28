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
import { exporterJSON, importerJSON } from "../storage.ts";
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

/** Pousse tout le carnet vers le Worker (PUT /api/recettes, même validation qu'un import). */
export async function pousserVersCloud(cfg: ConfigCloud, recettes: Recette[]): Promise<number> {
  const res = await fetch(`${baseUrl(cfg)}/api/recettes`, {
    method: "PUT",
    headers: entetes(cfg),
    body: exporterJSON(recettes),
  });
  if (!res.ok) throw new Error(await lireErreur(res));
  const data = (await res.json()) as { total?: number };
  return typeof data.total === "number" ? data.total : recettes.length;
}

/** Tire le carnet depuis le Worker (GET /api/recettes) et le valide comme un import. */
export async function tirerDepuisCloud(cfg: ConfigCloud): Promise<Recette[]> {
  const res = await fetch(`${baseUrl(cfg)}/api/recettes`, { headers: entetes(cfg) });
  if (!res.ok) throw new Error(await lireErreur(res));
  const texte = await res.text();
  try {
    return importerJSON(texte);
  } catch (e) {
    throw new Error(`Sauvegarde distante illisible : ${e instanceof Error ? e.message : String(e)}`);
  }
}
