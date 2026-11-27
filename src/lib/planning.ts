import { ajouterJours, isoLocal } from "./dates.ts";

/**
 * Le planning de la semaine : clé = date ISO locale (yyyy-MM-dd),
 * valeur = ids des recettes prévues ce jour-là.
 */
export type Planning = Record<string, string[]>;

export function planningVide(): Planning {
  return {};
}

export function ajouterAuJour(p: Planning, iso: string, id: string): Planning {
  const liste = p[iso] ?? [];
  if (liste.includes(id)) return p;
  return { ...p, [iso]: [...liste, id] };
}

export function retirerDuJour(p: Planning, iso: string, id: string): Planning {
  const liste = p[iso] ?? [];
  const filtree = liste.filter((x) => x !== id);
  const copie = { ...p };
  if (filtree.length === 0) delete copie[iso];
  else copie[iso] = filtree;
  return copie;
}

/** Supprime les ids de recettes qui n'existent plus dans le carnet. */
export function nettoyerPlanning(p: Planning, idsValides: Set<string>): Planning {
  let change = false;
  const copie: Planning = {};
  for (const [jour, liste] of Object.entries(p)) {
    const filtree = liste.filter((id) => idsValides.has(id));
    if (filtree.length !== liste.length) change = true;
    if (filtree.length > 0) copie[jour] = filtree;
  }
  return change ? copie : p;
}

/** Tous les ids de recettes prévus entre lundi et dimanche (inclus). */
export function idsDeLaSemaine(p: Planning, lundi: Date): string[] {
  const ids = new Set<string>();
  for (let i = 0; i < 7; i++) {
    for (const id of p[isoLocal(ajouterJours(lundi, i))] ?? []) ids.add(id);
  }
  return [...ids];
}
