import { describe, it, expect } from "vitest";
import { computeStats } from "../src/lib/stats.ts";
import type { JournalEntry, Recipe } from "../src/types.ts";
import { step } from "./testutils.ts";

function r(id: string, overrides: Partial<Recipe>): Recipe {
  return {
    id,
    title: id,
    ingredients: [],
    steps: [step("x")],
    difficulty: "easy",
    category: "main",
    prep_time: 10,
    cook_time: 20,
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

const recipes: Recipe[] = [
  r("a", { category: "main", times_made: 5, favorite: true, prep_time: 30, cook_time: 0 }),
  r("b", { category: "dessert", difficulty: "hard", times_made: 2 }),
  r("c", { category: "main", times_made: 0 }),
];

const journal: JournalEntry[] = [
  { id: "e1", recipe_id: "a", date: "2026-11-10", comment: "" },
  { id: "e2", recipe_id: "a", date: "2026-11-20", comment: "top" },
];

describe("calculerStats", () => {
  const s = computeStats(recipes, journal);

  it("compte total, essais, favoris et durée totale", () => {
    expect(s.total).toBe(3);
    expect(s.totalCooked).toBe(7);
    expect(s.favorites).toBe(1);
    expect(s.totalMinutes).toBe(30 + 30 + 30); // 10+20 par recette
  });

  it("regroupe par catégorie (triée par compte desc) et par difficulté", () => {
    expect(s.byCategory[0]).toMatchObject({ value: "main", count: 2 });
    expect(s.byDifficulty.find((d) => d.difficulty === "hard")?.count).toBe(1);
  });

  it("top 5 des plus cuisinées et liste des jamais faites", () => {
    expect(s.mostCooked.map((x) => x.id)).toEqual(["a", "b"]);
    expect(s.neverCooked.map((x) => x.id)).toEqual(["c"]);
  });

  it("historgramme sur 12 mois", () => {
    expect(s.byMonth).toHaveLength(12);
  });
});
