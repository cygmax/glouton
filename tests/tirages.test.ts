import { describe, it, expect } from "vitest";
import { proposer } from "../src/lib/tirages.ts";
import type { Recette } from "../src/types.ts";
import { etape } from "./testutils.ts";

function recette(id: string, overrides: Partial<Recette> = {}): Recette {
  return {
    id,
    titre: id,
    ingredients: [],
    etapes: [etape("faire chauffer")],
    difficulte: "facile",
    categorie: "plat",
    duree_preparation: 10,
    duree_cuisson: 0,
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

describe("proposer", () => {
  it("renvoie une liste vide si le carnet est vide", () => {
    expect(proposer([], 60)).toEqual([]);
  });

  it("ne retient que les recettes dont la durée totale tient dans le temps", () => {
    const r = [
      recette("longue", { duree_preparation: 20, duree_cuisson: 30 }),
      recette("courte", { duree_preparation: 10 }),
    ];
    const t = proposer(r, 30);
    expect(t.map((x) => x.recette.id)).toEqual(["courte"]);
  });

  it("repli sur la plus rapide si aucune ne tient, et le dit dans la raison", () => {
    const r = [
      recette("a", { duree_preparation: 90 }),
      recette("b", { duree_preparation: 40 }),
    ];
    const t = proposer(r, 20);
    expect(t[0].recette.id).toBe("b");
    expect(t[0].raison).toContain("rien ne tient");
  });

  it("privilégie les jamais faites, puis les plus anciennes", () => {
    const ancienne = new Date(Date.now() - 400 * 86_400_000).toISOString();
    const r = [
      recette("recente", { derniere_fois: new Date().toISOString() }),
      recette("jamais", { derniere_fois: null }),
      recette("vielle", { derniere_fois: ancienne }),
    ];
    const t = proposer(r, 120);
    expect(t.map((x) => x.recette.id)).toEqual(["jamais", "vielle", "recente"]);
  });

  it("renvoie au plus 3 propositions, chacune avec une raison en minutes", () => {
    const r = Array.from({ length: 6 }, (_, i) => recette(`r${i}`));
    const t = proposer(r, 120);
    expect(t).toHaveLength(3);
    for (const x of t) expect(x.raison).toContain("min");
  });

  it("mentionne « jamais faite » dans la raison d'une recette jamais faite", () => {
    const t = proposer([recette("jamais")], 60);
    expect(t[0].raison).toContain("jamais faite");
  });
});
