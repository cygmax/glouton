import { describe, it, expect } from "vitest";
import { recipeFileName, recipeToText } from "../src/lib/share.ts";
import { step } from "./testutils.ts";
import type { Recipe } from "../src/types.ts";

const r: Recipe = {
  id: "r1",
  title: "Tarte au citron meringuée",
  ingredients: [
    { id: "i1", name: "sucre", quantity: 150, unit: "g" },
    { id: "i2", name: "sel", quantity: null, unit: "" },
  ],
  steps: [step("Cuire la pâte.", null, 20), step("Garnir et enfourner.")],
  difficulty: "medium",
  category: "pastry",
  prep_time: 40,
  cook_time: 30,
  rest_time: 0,
  servings: 8,
  tips: "Zester deux citrons.",
  note: 5,
  favorite: true,
  source: "Mamie",
  times_made: 4,
  last_made_at: null,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
};

describe("recetteEnTexte", () => {
  it("contient le titre, les métadonnées et les étapes numérotées", () => {
    const t = recipeToText(r);
    expect(t).toContain("Tarte au citron meringuée");
    expect(t).toContain("Pâtisserie");
    expect(t).toContain("Moyen");
    expect(t).toContain("1 h 10");
    expect(t).toContain("pour 8 personnes");
    expect(t).toContain("★ 5/5");
    expect(t).toContain("1. Cuire la pâte.");
    expect(t).toContain("2. Garnir et enfourner.");
    expect(t).toContain("Astuce : Zester deux citrons.");
    expect(t).toContain("Source : Mamie");
  });

  it("met les quantités à l'échelle selon les portions demandées", () => {
    const t = recipeToText(r, 4); // 8 -> 4 = moitié
    expect(t).toContain("sucre — 75 g");
    expect(t).toContain("pour 4 personnes");
    expect(t).toContain("sel — à volonté");
  });

  it("retombe sur les portions de la recette sans argument", () => {
    expect(recipeToText(r)).toContain("sucre — 150 g");
  });

  it("affiche un titre par groupe quand les étapes sont rangées", () => {
    const grouped: Recipe = {
      ...r,
      steps: [
        step("Pétrir.", "La pâte"),
        step("Laisser lever.", "La pâte"),
        step("Étaler la farce.", "La farce"),
        step("Souffler."), // sans groupe : pas de titre
      ],
    };
    const t = recipeToText(grouped);
    expect(t).toContain("La pâte :");
    expect(t).toContain("La farce :");
    expect(t).toContain("1. Pétrir.");
    expect(t).toContain("2. Laisser lever.");
    expect(t).toContain("3. Étaler la farce.");
    expect(t).toContain("4. Souffler.");
    // Un seul titre même pour deux étapes consécutives du même groupe.
    expect(t.match(/La pâte :/g)).toHaveLength(1);
  });
});

describe("nomFichierRecette", () => {
  it("produit un slug propre", () => {
    expect(recipeFileName(r)).toBe("recette-tarte-au-citron-meringuee.json");
  });
  it("gère un titre vide", () => {
    expect(recipeFileName({ ...r, title: "???" })).toBe("recette-sans-titre.json");
  });
});
