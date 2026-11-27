import type { Essai, Recette } from "../types.ts";
import { nouvelId } from "../storage.ts";
import { MOIS } from "./dates.ts";

export function ajouterEssai(journal: Essai[], essai: Omit<Essai, "id">): Essai[] {
  return [...journal, { ...essai, id: nouvelId() }];
}

export function retirerEssai(journal: Essai[], id: string): Essai[] {
  return journal.filter((e) => e.id !== id);
}

export function modifierEssai(journal: Essai[], id: string, commentaire: string): Essai[] {
  return journal.map((e) => (e.id === id ? { ...e, commentaire } : e));
}

/**
 * Synchronise le journal avec le carnet : une recette avec des essais mais
 * aucune entrée de journal (données d'avant le journal) en reçoit une, datée
 * de `derniere_fois`. Idempotent.
 */
export function synchroniserDepuisRecettes(journal: Essai[], recettes: Recette[]): Essai[] {
  const connus = new Set(journal.map((e) => e.recette_id));
  const ajouts: Essai[] = [];
  for (const r of recettes) {
    if (r.essais > 0 && !connus.has(r.id)) {
      ajouts.push({
        id: nouvelId(),
        recette_id: r.id,
        date: (r.derniere_fois ?? r.cree_le).slice(0, 10),
        commentaire: "",
      });
    }
  }
  return ajouts.length > 0 ? [...journal, ...ajouts] : journal;
}

/**
 * Nombre d'essais par mois sur les 12 derniers mois (fenêtre glissante,
 * mois vides inclus) : [{ mois: "2026-01", label: "janv. 26", compte: 3 }, …].
 */
export function essaisParMois(
  journal: Essai[],
  maintenant: Date = new Date(),
): { mois: string; label: string; compte: number }[] {
  const base = new Date(maintenant.getFullYear(), maintenant.getMonth(), 1);
  const fenetre: { mois: string; label: string; compte: number }[] = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(base.getFullYear(), base.getMonth() - i, 1);
    const mois = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    fenetre.push({
      mois,
      label: `${MOIS[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`,
      compte: 0,
    });
  }
  for (const e of journal) {
    const f = fenetre.find((x) => x.mois === e.date.slice(0, 7));
    if (f) f.compte++;
  }
  return fenetre;
}
