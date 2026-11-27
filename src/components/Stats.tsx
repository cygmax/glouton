import { useMemo } from "react";
import type { Essai, Recette } from "../types.ts";
import { CLE_JOURNAL, lireTableau } from "../storage.ts";
import { calculerStats } from "../lib/stats.ts";
import { formaterDuree } from "../lib/format.ts";

type Props = {
  recettes: Recette[];
};

export function Stats({ recettes }: Props) {
  const stats = useMemo(
    () => calculerStats(recettes, lireTableau<Essai>(CLE_JOURNAL)),
    [recettes],
  );

  const maxCategorie = Math.max(1, ...stats.parCategorie.map((c) => c.compte));
  const maxMois = Math.max(1, ...stats.parMois.map((m) => m.compte));

  return (
    <>
      <h1>Le carnet en chiffres</h1>

      <div className="stats-cartes">
        <div className="stat-carte">
          <span className="stat-chiffre">{stats.total}</span>
          <span className="stat-label">recette{stats.total > 1 ? "s" : ""}</span>
        </div>
        <div className="stat-carte">
          <span className="stat-chiffre">{stats.essaisTotal}</span>
          <span className="stat-label">fois cuisiné{stats.essaisTotal > 1 ? "s" : ""}</span>
        </div>
        <div className="stat-carte">
          <span className="stat-chiffre">{stats.favoris}</span>
          <span className="stat-label">favori{stats.favoris > 1 ? "s" : ""}</span>
        </div>
        <div className="stat-carte">
          <span className="stat-chiffre">{formaterDuree(stats.dureeTotaleMinutes)}</span>
          <span className="stat-label">de recettes cumulées</span>
        </div>
      </div>

      <h2 className="section-titre">Par catégorie</h2>
      <div className="barres">
        {stats.parCategorie
          .filter((c) => c.compte > 0)
          .map((c) => (
            <div className="barre" key={c.value}>
              <span className="barre-label">{c.label}</span>
              <div className="barre-piste">
                <div
                  className="barre-remplissage"
                  style={{ width: `${Math.round((c.compte / maxCategorie) * 100)}%` }}
                />
              </div>
              <span className="barre-compte">{c.compte}</span>
            </div>
          ))}
        {stats.parCategorie.every((c) => c.compte === 0) && (
          <p className="vide">Aucune recette pour le moment.</p>
        )}
      </div>

      <h2 className="section-titre">Par difficulté</h2>
      <div className="barres">
        {stats.parDifficulte.map((d) => (
          <div className="barre" key={d.difficulte}>
            <span className="barre-label">{d.difficulte}</span>
            <div className="barre-piste">
              <div
                className={`barre-remplissage ${d.difficulte}`}
                style={{
                  width: `${Math.round((d.compte / Math.max(1, stats.total)) * 100)}%`,
                }}
              />
            </div>
            <span className="barre-compte">{d.compte}</span>
          </div>
        ))}
      </div>

      <h2 className="section-titre">Essais des 12 derniers mois</h2>
      <div className="histogramme">
        {stats.parMois.map((m) => (
          <div className="hist-colonne" key={m.mois}>
            <span className="hist-valeur">{m.compte > 0 ? m.compte : ""}</span>
            <div
              className="hist-barre"
              style={{ height: `${Math.max(m.compte > 0 ? 6 : 2, Math.round((m.compte / maxMois) * 100))}%` }}
            />
            <span className="hist-label">{m.label}</span>
          </div>
        ))}
      </div>

      <h2 className="section-titre">Les plus cuisinées</h2>
      {stats.plusCuisinees.length > 0 ? (
        <ul className="stats-liste">
          {stats.plusCuisinees.map((r) => (
            <li key={r.id}>
              <a href={`#/recette/${r.id}`}>{r.titre}</a>
              <span className="stats-detail">faite {r.essais} fois</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="vide">Aucune recette faite pour le moment.</p>
      )}

      <h2 className="section-titre">Jamais faites ({stats.jamaisFaites.length})</h2>
      {stats.jamaisFaites.length > 0 && (
        <ul className="stats-liste">
          {stats.jamaisFaites.map((r) => (
            <li key={r.id}>
              <a href={`#/recette/${r.id}`}>{r.titre}</a>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
