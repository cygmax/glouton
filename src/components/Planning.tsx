import { useEffect, useMemo, useState } from "react";
import type { Recette } from "../types.ts";
import {
  CLE_CHOISIES,
  CLE_PLANNING,
  ecrireEnsemble,
  lireEnsemble,
} from "../storage.ts";
import {
  ajouterAuJour,
  idsDeLaSemaine,
  nettoyerPlanning,
  retirerDuJour,
  type Planning,
} from "../lib/planning.ts";
import {
  ajouterJours,
  aujourdhuiISO,
  formaterJourCourt,
  isoLocal,
  lundiDeLaSemaine,
} from "../lib/dates.ts";

function lirePlanning(): Planning {
  try {
    const brut = localStorage.getItem(CLE_PLANNING);
    if (!brut) return {};
    const data = JSON.parse(brut);
    return data && typeof data === "object" && !Array.isArray(data) ? (data as Planning) : {};
  } catch {
    return {};
  }
}

type Props = {
  recettes: Recette[];
};

export function Planning({ recettes }: Props) {
  const [lundi, setLundi] = useState(() => lundiDeLaSemaine(new Date()));
  const [planning, setPlanning] = useState<Planning>(() => lirePlanning());

  useEffect(() => {
    try {
      localStorage.setItem(CLE_PLANNING, JSON.stringify(planning));
    } catch {
      // quota plein : le planning reste utilisable en mémoire
    }
  }, [planning]);

  // Recette supprimée du carnet -> retirée du planning aussi.
  useEffect(() => {
    const ids = new Set(recettes.map((r) => r.id));
    setPlanning((p) => nettoyerPlanning(p, ids));
  }, [recettes]);

  const jours = useMemo(
    () => Array.from({ length: 7 }, (_, i) => isoLocal(ajouterJours(lundi, i))),
    [lundi],
  );
  const aujourdhui = aujourdhuiISO();
  const recettesParId = useMemo(() => new Map(recettes.map((r) => [r.id, r])), [recettes]);

  function ajouter(iso: string, id: string) {
    if (!id) return;
    setPlanning((p) => ajouterAuJour(p, iso, id));
  }

  function semaineAuxCourses() {
    const ids = idsDeLaSemaine(planning, lundi);
    if (ids.length === 0) return;
    const choisies = lireEnsemble(CLE_CHOISIES);
    for (const id of ids) choisies.add(id);
    ecrireEnsemble(CLE_CHOISIES, choisies);
    location.hash = "#/courses";
  }

  return (
    <>
      <div className="planning-entete">
        <button className="bouton" onClick={() => setLundi((l) => ajouterJours(l, -7))}>
          ‹ Précédente
        </button>
        <h1>
          Semaine du {formaterJourCourt(jours[0])} au {formaterJourCourt(jours[6])}
        </h1>
        <button className="bouton" onClick={() => setLundi((l) => ajouterJours(l, 7))}>
          Suivante ›
        </button>
      </div>

      <div className="reglages-actions" style={{ marginBottom: 18 }}>
        <button
          className="bouton principal"
          onClick={semaineAuxCourses}
          disabled={idsDeLaSemaine(planning, lundi).length === 0}
        >
          Ajouter la semaine aux courses
        </button>
        <button className="bouton" onClick={() => setLundi(lundiDeLaSemaine(new Date()))}>
          Cette semaine
        </button>
      </div>

      <div className="planning-grille">
        {jours.map((iso) => (
          <section className={`jour${iso === aujourdhui ? " aujourdhui" : ""}`} key={iso}>
            <h3>
              {formaterJourCourt(iso)}
              {iso === aujourdhui && <span className="badge-aujourdhui">aujourd'hui</span>}
            </h3>
            <ul className="jour-liste">
              {(planning[iso] ?? []).map((id) => {
                const r = recettesParId.get(id);
                if (!r) return null;
                return (
                  <li key={id}>
                    <a href={`#/recette/${id}`}>{r.titre}</a>
                    <button
                      className="bouton-mini"
                      aria-label={`Retirer ${r.titre} du ${formaterJourCourt(iso)}`}
                      onClick={() => setPlanning((p) => retirerDuJour(p, iso, id))}
                    >
                      ✕
                    </button>
                  </li>
                );
              })}
            </ul>
            <select
              value=""
              aria-label={`Ajouter une recette le ${formaterJourCourt(iso)}`}
              onChange={(e) => ajouter(iso, e.target.value)}
            >
              <option value="">+ Ajouter une recette…</option>
              {recettes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.titre}
                </option>
              ))}
            </select>
          </section>
        ))}
      </div>
    </>
  );
}
