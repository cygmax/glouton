import { useEffect, useMemo, useState } from "react";
import type { Recipe } from "../types.ts";
import {
  KEY_PICKED,
  KEY_PLANNER,
  writeStringSet,
  readStringSet,
} from "../storage.ts";
import {
  addToDay,
  weekIds,
  prunePlanning,
  removeFromDay,
  type Planning,
} from "../lib/planning.ts";
import {
  addDays,
  todayISO,
  formatShortWeekday,
  toLocalISO,
  mondayOfWeek,
} from "../lib/dates.ts";

function readPlanning(): Planning {
  try {
    const raw = localStorage.getItem(KEY_PLANNER);
    if (!raw) return {};
    const data = JSON.parse(raw);
    return data && typeof data === "object" && !Array.isArray(data) ? (data as Planning) : {};
  } catch {
    return {};
  }
}

type Props = {
  recipes: Recipe[];
};

export function Planning({ recipes }: Props) {
  const [monday, setMonday] = useState(() => mondayOfWeek(new Date()));
  const [planning, setPlanning] = useState<Planning>(() => readPlanning());

  useEffect(() => {
    try {
      localStorage.setItem(KEY_PLANNER, JSON.stringify(planning));
    } catch {
      // quota plein : le planning reste utilisable en mémoire
    }
  }, [planning]);

  // Recette supprimée du carnet -> retirée du planning aussi.
  useEffect(() => {
    const ids = new Set(recipes.map((r) => r.id));
    setPlanning((p) => prunePlanning(p, ids));
  }, [recipes]);

  const days = useMemo(
    () => Array.from({ length: 7 }, (_, i) => toLocalISO(addDays(monday, i))),
    [monday],
  );
  const today = todayISO();
  const recipesById = useMemo(() => new Map(recipes.map((r) => [r.id, r])), [recipes]);

  function add(iso: string, id: string) {
    if (!id) return;
    setPlanning((p) => addToDay(p, iso, id));
  }

  function weekToShoppingList() {
    const ids = weekIds(planning, monday);
    if (ids.length === 0) return;
    const picked = readStringSet(KEY_PICKED);
    for (const id of ids) picked.add(id);
    writeStringSet(KEY_PICKED, picked);
    location.hash = "#/shopping";
  }

  return (
    <>
      <div className="planning-entete">
        <button className="bouton" onClick={() => setMonday((l) => addDays(l, -7))}>
          ‹ Précédente
        </button>
        <h1>
          Semaine du {formatShortWeekday(days[0])} au {formatShortWeekday(days[6])}
        </h1>
        <button className="bouton" onClick={() => setMonday((l) => addDays(l, 7))}>
          Suivante ›
        </button>
      </div>

      <div className="reglages-actions" style={{ marginBottom: 18 }}>
        <button
          className="bouton principal"
          onClick={weekToShoppingList}
          disabled={weekIds(planning, monday).length === 0}
        >
          Ajouter la semaine aux courses
        </button>
        <button className="bouton" onClick={() => setMonday(mondayOfWeek(new Date()))}>
          Cette semaine
        </button>
      </div>

      <div className="planning-grille">
        {days.map((iso) => (
          <section className={`jour${iso === today ? " aujourdhui" : ""}`} key={iso}>
            <h3>
              {formatShortWeekday(iso)}
              {iso === today && <span className="badge-aujourdhui">aujourd'hui</span>}
            </h3>
            <ul className="jour-liste">
              {(planning[iso] ?? []).map((id) => {
                const r = recipesById.get(id);
                if (!r) return null;
                return (
                  <li key={id}>
                    <a href={`#/recipe/${id}`}>{r.title}</a>
                    <button
                      className="bouton-mini"
                      aria-label={`Retirer ${r.title} du ${formatShortWeekday(iso)}`}
                      onClick={() => setPlanning((p) => removeFromDay(p, iso, id))}
                    >
                      ✕
                    </button>
                  </li>
                );
              })}
            </ul>
            <select
              value=""
              aria-label={`Ajouter une recette le ${formatShortWeekday(iso)}`}
              onChange={(e) => add(iso, e.target.value)}
            >
              <option value="">+ Ajouter une recette…</option>
              {recipes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
                </option>
              ))}
            </select>
          </section>
        ))}
      </div>
    </>
  );
}
