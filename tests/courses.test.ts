import { describe, it, expect } from "vitest";
import { agregerCourses } from "../src/lib/courses.ts";
import type { Ingredient } from "../src/types.ts";

function ing(nom: string, quantite: number | null, unite = ""): Ingredient {
  return { id: nom, nom, quantite, unite };
}

describe("agregerCourses", () => {
  it("additionne les mêmes ingrédients dans la même unité", () => {
    const lignes = agregerCourses([ing("farine", 100, "g"), ing("farine", 50, "g")]);
    expect(lignes).toHaveLength(1);
    expect(lignes[0].quantite).toBe(150);
    expect(lignes[0].libelleQuantite).toBe("150 g");
  });

  it("agrège en ignorant accents et casse", () => {
    const lignes = agregerCourses([ing("Crème", 20, "cl"), ing("creme", 10, "cl")]);
    expect(lignes).toHaveLength(1);
    expect(lignes[0].quantite).toBe(30);
  });

  it("ne mélange pas deux unités différentes", () => {
    const lignes = agregerCourses([ing("lait", 50, "cl"), ing("lait", 1, "l")]);
    expect(lignes).toHaveLength(2);
  });

  it("garde « à volonté » séparé d'une quantité chiffrée dans une autre unité", () => {
    // La clé d'agrégation est nom + unité : « 1 pincée » et « à volonté »
    // (unité vide) ne sont PAS la même ligne. C'est voulu : une pincée n'est
    // pas la même chose qu'une quantité libre, et les fusionner perdrait
    // l'information. Les deux restent donc affichées.
    const lignes = agregerCourses([ing("sel", 1, "pincée"), ing("sel", null)]);
    expect(lignes).toHaveLength(2);
    const libre = lignes.find((l) => l.quantite === null);
    expect(libre?.libelleQuantite).toBe("à volonté");
  });

  it("additionne deux « à volonté » de même unité en une ligne « à volonté »", () => {
    const lignes = agregerCourses([ing("sel", null), ing("sel", null)]);
    expect(lignes).toHaveLength(1);
    expect(lignes[0].quantite).toBeNull();
    expect(lignes[0].libelleQuantite).toBe("à volonté");
  });

  it("devient « à volonté » si un même nom et une même unité mêlent chiffre et libre", () => {
    const lignes = agregerCourses([ing("poivre", 2, "g"), ing("poivre", null, "g")]);
    expect(lignes).toHaveLength(1);
    expect(lignes[0].libelleQuantite).toBe("à volonté");
  });

  it("arrondit les sommes à deux décimales et met la virgule", () => {
    const lignes = agregerCourses([ing("beurre", 0.1, "g"), ing("beurre", 0.2, "g")]);
    expect(lignes[0].libelleQuantite).toBe("0,3 g");
  });

  it("renvoie une liste vide pour une entrée vide", () => {
    expect(agregerCourses([])).toEqual([]);
  });
});