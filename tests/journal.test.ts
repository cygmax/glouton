import { describe, it, expect } from "vitest";
import {
  addEntry,
  entriesPerMonth,
  updateEntry,
  removeEntry,
  syncFromRecipes,
} from "../src/lib/journal.ts";
import type { JournalEntry, Recipe } from "../src/types.ts";
import { step } from "./testutils.ts";

function entry(id: string, recipeId: string, date: string): JournalEntry {
  return { id, recipe_id: recipeId, date, comment: "" };
}

function partialRecipe(id: string, times_made: number, lastMade: string | null): Recipe {
  return {
    id,
    title: id,
    ingredients: [],
    steps: [step("x")],
    difficulty: "easy",
    category: "main",
    prep_time: 5,
    cook_time: 0,
    rest_time: 0,
    servings: 2,
    tips: "",
    note: 0,
    favorite: false,
    source: "",
    times_made,
    last_made_at: lastMade,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };
}

describe("ajouterEssai / retirerEssai / modifierEssai", () => {
  it("ajoute avec un id généré", () => {
    const j = addEntry([], { recipe_id: "r1", date: "2026-11-15", comment: "top" });
    expect(j).toHaveLength(1);
    expect(j[0].id).toBeTruthy();
    expect(j[0].comment).toBe("top");
  });
  it("retire et modifie sans toucher aux autres", () => {
    let j = [entry("e1", "r1", "2026-11-15"), entry("e2", "r2", "2026-11-16")];
    j = updateEntry(j, "e1", "raté la cuisson");
    expect(j.find((e) => e.id === "e1")?.comment).toBe("raté la cuisson");
    j = removeEntry(j, "e1");
    expect(j.map((e) => e.id)).toEqual(["e2"]);
  });
});

describe("synchroniserDepuisRecettes", () => {
  it("crée une entrée pour une recette avec essais mais sans entrée journal", () => {
    const j = syncFromRecipes([], [partialRecipe("r1", 3, "2026-11-15")]);
    expect(j).toHaveLength(1);
    expect(j[0].recipe_id).toBe("r1");
    expect(j[0].date).toBe("2026-11-15");
  });
  it("est idempotent et ignore les recettes jamais faites", () => {
    const j1 = syncFromRecipes([], [partialRecipe("r1", 3, "2026-11-15")]);
    const j2 = syncFromRecipes(j1, [partialRecipe("r1", 3, "2026-11-15")]);
    expect(j2).toBe(j1);
    expect(syncFromRecipes([], [partialRecipe("r2", 0, null)])).toEqual([]);
  });
});

describe("essaisParMois", () => {
  it("renvoie 12 mois glissants triés, avec les comptes au bon endroit", () => {
    const now = new Date(2026, 10, 27); // 27 nov 2026
    const journal = [
      entry("e1", "r1", "2026-11-15"),
      entry("e2", "r1", "2026-11-02"),
      entry("e3", "r2", "2026-01-10"),
      entry("e4", "r2", "2025-05-10"), // hors fenêtre
    ];
    const m = entriesPerMonth(journal, now);
    expect(m).toHaveLength(12);
    expect(m[0].month).toBe("2025-12");
    expect(m[11].month).toBe("2026-11");
    expect(m[11].label).toBe("nov. 26");
    expect(m[11].count).toBe(2);
    expect(m.find((x) => x.month === "2026-01")?.count).toBe(1);
  });
});
