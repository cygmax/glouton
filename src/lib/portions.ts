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
export function roundReadable(value: number): number {
  if (value >= 100) return Math.round(value);
  if (value >= 10) return Math.round(value * 2) / 2;
  return Math.round(value * 10) / 10;
}

export function scaleQuantity(
  quantity: number | null,
  baseServings: number,
  wantedServings: number,
): number | null {
  if (quantity === null) return null;
  if (baseServings <= 0 || wantedServings <= 0) return quantity;
  return roundReadable((quantity * wantedServings) / baseServings);
}