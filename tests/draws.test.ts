import { describe, it, expect } from "vitest";
import { suggest } from "../src/lib/draws.ts";
import type { Recipe } from "../src/types.ts";
import { step } from "./testutils.ts";

function recipe(id: string, overrides: Partial<Recipe> = {}): Recipe {
  return {
    id,
    title: id,
    ingredients: [],
    steps: [step("faire chauffer")],
    difficulty: "easy",
    category: "main",
    prep_time: 10,
    cook_time: 0,
    rest_time: 0,
    servings: 4,
    tips: "",
    note: 0,
    favorite: false,
    source: "",
    times_made: 0,
    last_made_at: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("proposer", () => {
  it("renvoie une liste vide si le carnet est vide", () => {
    expect(suggest([], 60)).toEqual([]);
  });

  it("ne retient que les recettes dont la durée totale tient dans le temps", () => {
    const r = [
      recipe("longue", { prep_time: 20, cook_time: 30 }),
      recipe("courte", { prep_time: 10 }),
    ];
    const t = suggest(r, 30);
    expect(t.map((x) => x.recipe.id)).toEqual(["courte"]);
  });

  it("repli sur la plus rapide si aucune ne tient, et le dit dans la raison", () => {
    const r = [
      recipe("a", { prep_time: 90 }),
      recipe("b", { prep_time: 40 }),
    ];
    const t = suggest(r, 20);
    expect(t[0].recipe.id).toBe("b");
    expect(t[0].reason).toContain("rien ne tient");
  });

  it("privilégie les jamais faites, puis les plus anciennes", () => {
    const old = new Date(Date.now() - 400 * 86_400_000).toISOString();
    const r = [
      recipe("recente", { last_made_at: new Date().toISOString() }),
      recipe("jamais", { last_made_at: null }),
      recipe("vielle", { last_made_at: old }),
    ];
    const t = suggest(r, 120);
    expect(t.map((x) => x.recipe.id)).toEqual(["jamais", "vielle", "recente"]);
  });

  it("renvoie au plus 3 propositions, chacune avec une raison en minutes", () => {
    const r = Array.from({ length: 6 }, (_, i) => recipe(`r${i}`));
    const t = suggest(r, 120);
    expect(t).toHaveLength(3);
    for (const x of t) expect(x.reason).toContain("min");
  });

  it("mentionne « jamais faite » dans la raison d'une recette jamais faite", () => {
    const t = suggest([recipe("jamais")], 60);
    expect(t[0].reason).toContain("jamais faite");
  });
});
