import { addDays, toLocalISO } from "./dates.ts";

/**
 * Le planning de la semaine : clé = date ISO locale (yyyy-MM-dd),
 * valeur = ids des recettes prévues ce jour-là.
 */
export type Planning = Record<string, string[]>;

export function emptyPlanning(): Planning {
  return {};
}

export function addToDay(p: Planning, iso: string, id: string): Planning {
  const list = p[iso] ?? [];
  if (list.includes(id)) return p;
  return { ...p, [iso]: [...list, id] };
}

export function removeFromDay(p: Planning, iso: string, id: string): Planning {
  const list = p[iso] ?? [];
  const filtree = list.filter((x) => x !== id);
  const copy = { ...p };
  if (filtree.length === 0) delete copy[iso];
  else copy[iso] = filtree;
  return copy;
}

/** Supprime les ids de recettes qui n'existent plus dans le carnet. */
export function prunePlanning(p: Planning, validIds: Set<string>): Planning {
  let change = false;
  const copy: Planning = {};
  for (const [jour, list] of Object.entries(p)) {
    const filtree = list.filter((id) => validIds.has(id));
    if (filtree.length !== list.length) change = true;
    if (filtree.length > 0) copy[jour] = filtree;
  }
  return change ? copy : p;
}

/** Tous les ids de recettes prévus entre lundi et dimanche (inclus). */
export function weekIds(p: Planning, monday: Date): string[] {
  const ids = new Set<string>();
  for (let i = 0; i < 7; i++) {
    for (const id of p[toLocalISO(addDays(monday, i))] ?? []) ids.add(id);
  }
  return [...ids];
}
