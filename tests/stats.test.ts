import { describe, it, expect } from "vitest";
import { calculerStats } from "../src/lib/stats.ts";
import type { Essai, Recette } from "../src/types.ts";
import { etape } from "./testutils.ts";

function r(id: string, overrides: Partial<Recette>): Recette {
  return {
    id,
    titre: id,
    ingredients: [],
    etapes: [etape("x")],
    difficulte: "facile",
    categorie: "plat",
    duree_preparation: 10,
    duree_cuisson: 20,
    temps_repos: 0,
    portions: 4,
    tips: "",
    note: 0,
    favori: false,
    source: "",
    essais: 0,
    derniere_fois: null,
    cree_le: "2026-01-01T00:00:00.000Z",
    modifie_le: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

const recettes: Recette[] = [
  r("a", { categorie: "plat", essais: 5, favori: true, duree_preparation: 30, duree_cuisson: 0 }),
  r("b", { categorie: "dessert", difficulte: "difficile", essais: 2 }),
  r("c", { categorie: "plat", essais: 0 }),
];

const journal: Essai[] = [
  { id: "e1", recette_id: "a", date: "2026-11-10", commentaire: "" },
  { id: "e2", recette_id: "a", date: "2026-11-20", commentaire: "top" },
];

describe("calculerStats", () => {
  const s = calculerStats(recettes, journal);

  it("compte total, essais, favoris et durée totale", () => {
    expect(s.total).toBe(3);
    expect(s.essaisTotal).toBe(7);
    expect(s.favoris).toBe(1);
    expect(s.dureeTotaleMinutes).toBe(30 + 30 + 30); // 10+20 par recette
  });

  it("regroupe par catégorie (triée par compte desc) et par difficulté", () => {
    expect(s.parCategorie[0]).toMatchObject({ value: "plat", compte: 2 });
    expect(s.parDifficulte.find((d) => d.difficulte === "difficile")?.compte).toBe(1);
  });

  it("top 5 des plus cuisinées et liste des jamais faites", () => {
    expect(s.plusCuisinees.map((x) => x.id)).toEqual(["a", "b"]);
    expect(s.jamaisFaites.map((x) => x.id)).toEqual(["c"]);
  });

  it("historgramme sur 12 mois", () => {
    expect(s.parMois).toHaveLength(12);
  });
});
