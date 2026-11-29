import type { Recipe } from "../types.ts";
import { normalize } from "./search.ts";
import { mergeTombstones, type Tombstone } from "./sync.ts";

export type MergeReport = {
  /** carnet résultant de la fusion */
  result: Recipe[];
  added: number;
  updated: number;
  skipped: number;
};

function timestamp(iso: string): number {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : t;
}

/**
 * Fusionne des recettes importées dans le carnet actuel, SANS rien effacer :
 *  - id inconnu et titre inconnu → ajoutée ;
 *  - même id, importée plus récente (`modifie_le`) → mise à jour (dernier modifié gagne) ;
 *  - même id mais moins récente, ou même titre (normalisé, accents/casse ignorés) → doublon ignoré.
 */
export function mergeRecipes(current: Recipe[], imported: Recipe[]): MergeReport {
  const result = [...current];
  const byId = new Map(result.map((r) => [r.id, r]));
  const byTitle = new Map(result.map((r) => [normalize(r.title), r]));
  let added = 0;
  let updated = 0;
  let skipped = 0;

  for (const imp of imported) {
    const existing = byId.get(imp.id) ?? byTitle.get(normalize(imp.title));
    if (!existing) {
      result.push(imp);
      byId.set(imp.id, imp);
      byTitle.set(normalize(imp.title), imp);
      added++;
    } else if (byId.get(imp.id) === existing && timestamp(imp.updated_at) > timestamp(existing.updated_at)) {
      const i = result.findIndex((r) => r.id === existing.id);
      result[i] = imp;
      byId.set(imp.id, imp);
      byTitle.delete(normalize(existing.title));
      byTitle.set(normalize(imp.title), imp);
      updated++;
    } else {
      skipped++;
    }
  }

  return { result, added, updated, skipped };
}

export type RemoteMergeReport = MergeReport & {
  /** Tombstones fusionnés (local + distant) : à persister des deux côtés. */
  tombstones: Tombstone[];
  /** Recettes retirées localement parce que supprimées (tombstone). */
  deletedLocal: number;
};

/**
 * Applique une sauvegarde distante au carnet local :
 *  1. fusionne les tombstones (local + distant) ;
 *  2. retire des DEUX côtés les recettes supprimées — une recette tombstonée ne
 *     doit jamais être ressuscitée par la fusion, même si elle figure encore
 *     dans `recipes[]` côté serveur ;
 *  3. fusionne le reste (ajouts / mises à jour, dernier modifié gagne).
 */
export function mergeWithRemote(
  local: Recipe[],
  remoteRecipes: Recipe[],
  remoteTombstones: Tombstone[],
  localTombstones: Tombstone[],
): RemoteMergeReport {
  const tombstones = mergeTombstones(localTombstones, remoteTombstones);
  const deletedIds = new Set(tombstones.map((s) => s.id));
  const survivors = local.filter((r) => !deletedIds.has(r.id));
  const remoteAlive = remoteRecipes.filter((r) => !deletedIds.has(r.id));
  const report = mergeRecipes(survivors, remoteAlive);
  return { ...report, tombstones, deletedLocal: local.length - survivors.length };
}
