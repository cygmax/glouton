import { useEffect, useMemo, useState } from "react";
import type { JournalEntry, Recipe } from "../types.ts";
import { KEY_JOURNAL, writeArray, readArray } from "../storage.ts";
import {
  updateEntry,
  removeEntry,
  syncFromRecipes,
} from "../lib/journal.ts";
import { formatLongDate } from "../lib/dates.ts";

type Props = {
  recipes: Recipe[];
};

export function Journal({ recipes }: Props) {
  const [journal, setEntries] = useState<JournalEntry[]>(() =>
    syncFromRecipes(readArray<JournalEntry>(KEY_JOURNAL), recipes),
  );
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  useEffect(() => writeArray(KEY_JOURNAL, journal), [journal]);

  // Recettes modifiées ailleurs (bouton « faite aujourd'hui ») -> resynchronise.
  useEffect(() => {
    setEntries((j) => syncFromRecipes(j, recipes));
  }, [recipes]);

  const recipesById = useMemo(() => new Map(recipes.map((r) => [r.id, r])), [recipes]);

  const entries = useMemo(
    () => [...journal].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)),
    [journal],
  );

  function startEditing(e: JournalEntry) {
    setEditing(e.id);
    setDraft(e.comment);
  }

  function saveEditing(id: string) {
    setEntries((j) => updateEntry(j, id, draft.trim()));
    setEditing(null);
  }

  return (
    <>
      <h1>Journal de cuisine</h1>
      <p className="vide" style={{ marginBottom: 16 }}>
        Chaque fois que tu marques une recette « faite aujourd'hui », une entrée arrive ici.
        Ajoute un commentaire : raté, trop salé, version améliorée…
      </p>

      {entries.length === 0 ? (
        <p className="vide">Aucune entrée pour le moment.</p>
      ) : (
        <ul className="journal-liste">
          {entries.map((e) => {
            const r = recipesById.get(e.recipe_id);
            return (
              <li className="journal-item" key={e.id}>
                <div className="journal-ligne">
                  <span className="journal-date">{formatLongDate(e.date)}</span>
                  {r ? (
                    <a className="journal-recette" href={`#/recipe/${r.id}`}>
                      {r.title}
                    </a>
                  ) : (
                    <span className="journal-recette supprimée">recette supprimée</span>
                  )}
                  <span className="journal-actions">
                    <button
                      className="bouton-mini"
                      aria-label="Modifier le commentaire"
                      title="Modifier le commentaire"
                      onClick={() => startEditing(e)}
                    >
                      ✎
                    </button>
                    <button
                      className="bouton-mini"
                      aria-label="Supprimer cette entrée"
                      title="Supprimer"
                      onClick={() => setEntries((j) => removeEntry(j, e.id))}
                    >
                      ✕
                    </button>
                  </span>
                </div>
                {editing === e.id ? (
                  <div className="journal-edit">
                    <textarea
                      value={draft}
                      aria-label="Commentaire de cet essai"
                      placeholder="Ce qui s'est passé…"
                      onChange={(ev) => setDraft(ev.target.value)}
                    />
                    <div className="reglages-actions">
                      <button className="bouton principal" onClick={() => saveEditing(e.id)}>
                        Enregistrer
                      </button>
                      <button className="bouton" onClick={() => setEditing(null)}>
                        Annuler
                      </button>
                    </div>
                  </div>
                ) : (
                  e.comment !== "" && <p className="journal-commentaire">{e.comment}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
