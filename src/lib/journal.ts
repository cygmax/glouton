import type { JournalEntry, Recipe } from "../types.ts";
import { newId } from "../storage.ts";
import { MONTHS } from "./dates.ts";

export function addEntry(journal: JournalEntry[], essai: Omit<JournalEntry, "id">): JournalEntry[] {
  return [...journal, { ...essai, id: newId() }];
}

export function removeEntry(journal: JournalEntry[], id: string): JournalEntry[] {
  return journal.filter((e) => e.id !== id);
}

export function updateEntry(journal: JournalEntry[], id: string, comment: string): JournalEntry[] {
  return journal.map((e) => (e.id === id ? { ...e, comment } : e));
}

/**
 * Synchronise le journal avec le carnet : une recette avec des essais mais
 * aucune entrée de journal (données d'avant le journal) en reçoit une, datée
 * de `derniere_fois`. Idempotent.
 */
export function syncFromRecipes(journal: JournalEntry[], recipes: Recipe[]): JournalEntry[] {
  const known = new Set(journal.map((e) => e.recipe_id));
  const ajouts: JournalEntry[] = [];
  for (const r of recipes) {
    if (r.times_made > 0 && !known.has(r.id)) {
      ajouts.push({
        id: newId(),
        recipe_id: r.id,
        date: (r.last_made_at ?? r.created_at).slice(0, 10),
        comment: "",
      });
    }
  }
  return ajouts.length > 0 ? [...journal, ...ajouts] : journal;
}

/**
 * Nombre d'essais par mois sur les 12 derniers mois (fenêtre glissante,
 * mois vides inclus) : [{ mois: "2026-01", label: "janv. 26", compte: 3 }, …].
 */
export function entriesPerMonth(
  journal: JournalEntry[],
  now: Date = new Date(),
): { month: string; label: string; count: number }[] {
  const base = new Date(now.getFullYear(), now.getMonth(), 1);
  const win: { month: string; label: string; count: number }[] = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(base.getFullYear(), base.getMonth() - i, 1);
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    win.push({
      month,
      label: `${MONTHS[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`,
      count: 0,
    });
  }
  for (const e of journal) {
    const f = win.find((x) => x.month === e.date.slice(0, 7));
    if (f) f.count++;
  }
  return win;
}
