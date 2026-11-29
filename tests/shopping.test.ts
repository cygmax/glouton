import { describe, it, expect } from "vitest";
import { aggregateShopping } from "../src/lib/shopping.ts";
import type { Ingredient } from "../src/types.ts";

function ing(name: string, quantity: number | null, unit = ""): Ingredient {
  return { id: name, name, quantity, unit };
}

describe("agregerCourses", () => {
  it("additionne les mêmes ingrédients dans la même unité", () => {
    const lines = aggregateShopping([ing("farine", 100, "g"), ing("farine", 50, "g")]);
    expect(lines).toHaveLength(1);
    expect(lines[0].quantity).toBe(150);
    expect(lines[0].quantityLabel).toBe("150 g");
  });

  it("agrège en ignorant accents et casse", () => {
    const lines = aggregateShopping([ing("Crème", 20, "cl"), ing("creme", 10, "cl")]);
    expect(lines).toHaveLength(1);
    expect(lines[0].quantity).toBe(30);
  });

  it("ne mélange pas deux unités différentes", () => {
    const lines = aggregateShopping([ing("lait", 50, "cl"), ing("lait", 1, "l")]);
    expect(lines).toHaveLength(2);
  });

  it("garde « à volonté » séparé d'une quantité chiffrée dans une autre unité", () => {
    // La clé d'agrégation est nom + unité : « 1 pincée » et « à volonté »
    // (unité vide) ne sont PAS la même ligne. C'est voulu : une pincée n'est
    // pas la même chose qu'une quantité libre, et les fusionner perdrait
    // l'information. Les deux restent donc affichées.
    const lines = aggregateShopping([ing("sel", 1, "pincée"), ing("sel", null)]);
    expect(lines).toHaveLength(2);
    const free = lines.find((l) => l.quantity === null);
    expect(free?.quantityLabel).toBe("à volonté");
  });

  it("additionne deux « à volonté » de même unité en une ligne « à volonté »", () => {
    const lines = aggregateShopping([ing("sel", null), ing("sel", null)]);
    expect(lines).toHaveLength(1);
    expect(lines[0].quantity).toBeNull();
    expect(lines[0].quantityLabel).toBe("à volonté");
  });

  it("devient « à volonté » si un même nom et une même unité mêlent chiffre et libre", () => {
    const lines = aggregateShopping([ing("poivre", 2, "g"), ing("poivre", null, "g")]);
    expect(lines).toHaveLength(1);
    expect(lines[0].quantityLabel).toBe("à volonté");
  });

  it("arrondit les sommes à deux décimales et met la virgule", () => {
    const lines = aggregateShopping([ing("beurre", 0.1, "g"), ing("beurre", 0.2, "g")]);
    expect(lines[0].quantityLabel).toBe("0,3 g");
  });

  it("renvoie une liste vide pour une entrée vide", () => {
    expect(aggregateShopping([])).toEqual([]);
  });
});