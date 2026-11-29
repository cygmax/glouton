import type { Category, Difficulty, JournalEntry, Recipe } from "../types.ts";
import { CATEGORIES, DIFFICULTIES } from "../types.ts";
import { totalDuration } from "./format.ts";
import { entriesPerMonth } from "./journal.ts";

export type Stats = {
  total: number;
  totalCooked: number;
  favorites: number;
  totalMinutes: number;
  byCategory: { value: Category; label: string; count: number }[];
  byDifficulty: { difficulty: Difficulty; count: number }[];
  mostCooked: Recipe[];
  neverCooked: Recipe[];
  byMonth: { month: string; label: string; count: number }[];
};

/** Toutes les statistiques du carnet, calculées depuis les recettes + le journal. */
export function computeStats(recipes: Recipe[], journal: JournalEntry[]): Stats {
  const byCategory = CATEGORIES.map((c) => ({
    value: c.value,
    label: c.label,
    count: recipes.filter((r) => r.category === c.value).length,
  })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "fr"));

  const byDifficulty = DIFFICULTIES.map((d) => ({
    difficulty: d,
    count: recipes.filter((r) => r.difficulty === d).length,
  }));

  const mostCooked = [...recipes]
    .filter((r) => r.times_made > 0)
    .sort((a, b) => b.times_made - a.times_made || a.title.localeCompare(b.title, "fr"))
    .slice(0, 5);

  const neverCooked = recipes.filter((r) => r.times_made === 0);

  return {
    total: recipes.length,
    totalCooked: recipes.reduce((s, r) => s + r.times_made, 0),
    favorites: recipes.filter((r) => r.favorite).length,
    totalMinutes: recipes.reduce((s, r) => s + totalDuration(r), 0),
    byCategory,
    byDifficulty,
    mostCooked,
    neverCooked,
    byMonth: entriesPerMonth(journal),
  };
}
