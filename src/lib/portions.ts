/**
 * Mise à l'échelle d'une quantité d'ingrédient selon le nombre de portions,
 * avec un arrondi LISIBLE (jamais « 0.6666666 g »).
 *
 * Règles d'arrondi :
 *  - grosses quantités (≥ 100) : à l'unité ;
 *  - quantités moyennes (≥ 10)   : à 0,5 ;
 *  - petites quantités (< 10)    : à 0,1.
 *
 * `null` (à volonté) reste `null`.
 */
export function arrondiLisible(valeur: number): number {
  if (valeur >= 100) return Math.round(valeur);
  if (valeur >= 10) return Math.round(valeur * 2) / 2;
  return Math.round(valeur * 10) / 10;
}

export function miseEchelle(
  quantite: number | null,
  portionsBase: number,
  portionsVoulues: number,
): number | null {
  if (quantite === null) return null;
  if (portionsBase <= 0 || portionsVoulues <= 0) return quantite;
  return arrondiLisible((quantite * portionsVoulues) / portionsBase);
}