import type { Step, Recipe } from "../src/types.ts";

let n = 0;

/** Fabrique une étape de test. */
export function step(text: string, group: string | null = null, timer: number | null = null): Step {
  n += 1;
  return { id: `e${n}`, text, group, timer };
}

/** Fabrique une recette de test complète. */
export function recipeTest(id: string, overrides: Partial<Recipe> = {}): Recipe {
  return {
    id,
    title: id,
    ingredients: [{ id: "i1", name: "eau", quantity: 1, unit: "l" }],
    steps: [step("chauffer")],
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
    times_made: 0,
    last_made_at: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}
