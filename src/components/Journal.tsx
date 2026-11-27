import { useEffect, useMemo, useState } from "react";
import type { Essai, Recette } from "../types.ts";
import { CLE_JOURNAL, ecrireTableau, lireTableau } from "../storage.ts";
import {
  modifierEssai,
  retirerEssai,
  synchroniserDepuisRecettes,
} from "../lib/journal.ts";
import { formaterDateLong } from "../lib/dates.ts";

type Props = {
  recettes: Recette[];
};

export function Journal({ recettes }: Props) {
  const [journal, setJournal] = useState<Essai[]>(() =>
    synchroniserDepuisRecettes(lireTableau<Essai>(CLE_JOURNAL), recettes),
  );
  const [edition, setEdition] = useState<string | null>(null);
  const [brouillon, setBrouillon] = useState("");

  useEffect(() => ecrireTableau(CLE_JOURNAL, journal), [journal]);

  // Recettes modifiées ailleurs (bouton « faite aujourd'hui ») -> resynchronise.
  useEffect(() => {
    setJournal((j) => synchroniserDepuisRecettes(j, recettes));
  }, [recettes]);

  const recettesParId = useMemo(() => new Map(recettes.map((r) => [r.id, r])), [recettes]);

  const entrees = useMemo(
    () => [...journal].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)),
    [journal],
  );

  function commencerEdition(e: Essai) {
    setEdition(e.id);
    setBrouillon(e.commentaire);
  }

  function enregistrerEdition(id: string) {
    setJournal((j) => modifierEssai(j, id, brouillon.trim()));
    setEdition(null);
  }

  return (
    <>
      <h1>Journal de cuisine</h1>
      <p className="vide" style={{ marginBottom: 16 }}>
        Chaque fois que tu marques une recette « faite aujourd'hui », une entrée arrive ici.
        Ajoute un commentaire : raté, trop salé, version améliorée…
      </p>

      {entrees.length === 0 ? (
        <p className="vide">Aucune entrée pour le moment.</p>
      ) : (
        <ul className="journal-liste">
          {entrees.map((e) => {
            const r = recettesParId.get(e.recette_id);
            return (
              <li className="journal-item" key={e.id}>
                <div className="journal-ligne">
                  <span className="journal-date">{formaterDateLong(e.date)}</span>
                  {r ? (
                    <a className="journal-recette" href={`#/recette/${r.id}`}>
                      {r.titre}
                    </a>
                  ) : (
                    <span className="journal-recette supprimée">recette supprimée</span>
                  )}
                  <span className="journal-actions">
                    <button
                      className="bouton-mini"
                      aria-label="Modifier le commentaire"
                      title="Modifier le commentaire"
                      onClick={() => commencerEdition(e)}
                    >
                      ✎
                    </button>
                    <button
                      className="bouton-mini"
                      aria-label="Supprimer cette entrée"
                      title="Supprimer"
                      onClick={() => setJournal((j) => retirerEssai(j, e.id))}
                    >
                      ✕
                    </button>
                  </span>
                </div>
                {edition === e.id ? (
                  <div className="journal-edit">
                    <textarea
                      value={brouillon}
                      aria-label="Commentaire de cet essai"
                      placeholder="Ce qui s'est passé…"
                      onChange={(ev) => setBrouillon(ev.target.value)}
                    />
                    <div className="reglages-actions">
                      <button className="bouton principal" onClick={() => enregistrerEdition(e.id)}>
                        Enregistrer
                      </button>
                      <button className="bouton" onClick={() => setEdition(null)}>
                        Annuler
                      </button>
                    </div>
                  </div>
                ) : (
                  e.commentaire !== "" && <p className="journal-commentaire">{e.commentaire}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
