import type { Ingredient } from "../types.ts";
import { normalize } from "./search.ts";

export type ShoppingLine = {
  /** clé d'agrégation : nom normalisé + unité normalisée */
  storageKey: string;
  name: string;
  unit: string;
  /** null = "à volonté" (au moins un ingrédient libre sur la ligne) */
  quantity: number | null;
  /** libellé prêt à afficher, arrondi */
  quantityLabel: string;
};

/**
 * Agrège les ingrédients de plusieurs recettes (déjà mis à l'échelle).
 * Même nom + même unité → quantités additionnées.
 * Un ingrédient libre (quantite null) donne une ligne « à volonté ».
 */
export function aggregateShopping(ingredients: Ingredient[]): ShoppingLine[] {
  const map = new Map<string, ShoppingLine>();
  for (const ing of ingredients) {
    const storageKey = `${normalize(ing.name.trim())}|${normalize(ing.unit.trim())}`;
    const existing = map.get(storageKey);
    if (existing) {
      if (existing.quantity === null || ing.quantity === null) {
        existing.quantity = null;
      } else {
        existing.quantity = round2(existing.quantity + ing.quantity);
      }
    } else {
      map.set(storageKey, {
        storageKey,
        name: ing.name.trim(),
        unit: ing.unit,
        quantity: ing.quantity,
        quantityLabel: "",
      });
    }
  }
  const lines = [...map.values()];
  for (const l of lines) {
    l.quantityLabel = l.quantity === null ? "à volonté" : `${cleanNumber(l.quantity)}${l.unit ? " " + l.unit : ""}`;
  }
  return lines;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function cleanNumber(v: number): string {
  return String(v).replace(".", ",");
}