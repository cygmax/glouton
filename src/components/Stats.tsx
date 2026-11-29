import { useMemo } from "react";
import type { JournalEntry, Recipe } from "../types.ts";
import { difficultyLabel } from "../types.ts";
import { KEY_JOURNAL, readArray } from "../storage.ts";
import { computeStats } from "../lib/stats.ts";
import { formatDuration } from "../lib/format.ts";

type Props = {
  recipes: Recipe[];
};

export function Stats({ recipes }: Props) {
  const stats = useMemo(
    () => computeStats(recipes, readArray<JournalEntry>(KEY_JOURNAL)),
    [recipes],
  );

  const topCategory = Math.max(1, ...stats.byCategory.map((c) => c.count));
  const maxMonth = Math.max(1, ...stats.byMonth.map((m) => m.count));

  return (
    <>
      <h1>Le carnet en chiffres</h1>

      <div className="stats-cartes">
        <div className="stat-carte">
          <span className="stat-chiffre">{stats.total}</span>
          <span className="stat-label">recette{stats.total > 1 ? "s" : ""}</span>
        </div>
        <div className="stat-carte">
          <span className="stat-chiffre">{stats.totalCooked}</span>
          <span className="stat-label">fois cuisiné{stats.totalCooked > 1 ? "s" : ""}</span>
        </div>
        <div className="stat-carte">
          <span className="stat-chiffre">{stats.favorites}</span>
          <span className="stat-label">favori{stats.favorites > 1 ? "s" : ""}</span>
        </div>
        <div className="stat-carte">
          <span className="stat-chiffre">{formatDuration(stats.totalMinutes)}</span>
          <span className="stat-label">de recettes cumulées</span>
        </div>
      </div>

      <h2 className="section-titre">Par catégorie</h2>
      <div className="barres">
        {stats.byCategory
          .filter((c) => c.count > 0)
          .map((c) => (
            <div className="barre" key={c.value}>
              <span className="barre-label">{c.label}</span>
              <div className="barre-piste">
                <div
                  className="barre-remplissage"
                  style={{ width: `${Math.round((c.count / topCategory) * 100)}%` }}
                />
              </div>
              <span className="barre-compte">{c.count}</span>
            </div>
          ))}
        {stats.byCategory.every((c) => c.count === 0) && (
          <p className="vide">Aucune recette pour le moment.</p>
        )}
      </div>

      <h2 className="section-titre">Par difficulté</h2>
      <div className="barres">
        {stats.byDifficulty.map((d) => (
          <div className="barre" key={d.difficulty}>
            <span className="barre-label">{difficultyLabel(d.difficulty)}</span>
            <div className="barre-piste">
              <div
                className={`barre-remplissage ${d.difficulty}`}
                style={{
                  width: `${Math.round((d.count / Math.max(1, stats.total)) * 100)}%`,
                }}
              />
            </div>
            <span className="barre-compte">{d.count}</span>
          </div>
        ))}
      </div>

      <h2 className="section-titre">Essais des 12 derniers mois</h2>
      <div className="histogramme">
        {stats.byMonth.map((m) => (
          <div className="hist-colonne" key={m.month}>
            <span className="hist-valeur">{m.count > 0 ? m.count : ""}</span>
            <div
              className="hist-barre"
              style={{ height: `${Math.max(m.count > 0 ? 6 : 2, Math.round((m.count / maxMonth) * 100))}%` }}
            />
            <span className="hist-label">{m.label}</span>
          </div>
        ))}
      </div>

      <h2 className="section-titre">Les plus cuisinées</h2>
      {stats.mostCooked.length > 0 ? (
        <ul className="stats-liste">
          {stats.mostCooked.map((r) => (
            <li key={r.id}>
              <a href={`#/recipe/${r.id}`}>{r.title}</a>
              <span className="stats-detail">faite {r.times_made} fois</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="vide">Aucune recette faite pour le moment.</p>
      )}

      <h2 className="section-titre">Jamais faites ({stats.neverCooked.length})</h2>
      {stats.neverCooked.length > 0 && (
        <ul className="stats-liste">
          {stats.neverCooked.map((r) => (
            <li key={r.id}>
              <a href={`#/recipe/${r.id}`}>{r.title}</a>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
