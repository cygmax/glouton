import { useState } from "react";
import type { Recipe } from "../types.ts";
import { suggest } from "../lib/draws.ts";

type Props = {
  recipes: Recipe[];
};

const QUICK_CHOICES = [15, 30, 45, 60, 120];

export function WhatTonight({ recipes }: Props) {
  const [minutes, setMinutes] = useState("45");
  const [draws, setTirages] = useState<ReturnType<typeof suggest> | null>(null);
  const [message, setMessage] = useState("");

  function draw(value: string) {
    const m = Number(value);
    if (!Number.isFinite(m) || m <= 0) {
      setMessage("Indique un temps disponible en minutes.");
      return;
    }
    setMessage("");
    const result = suggest(recipes, m);
    if (result.length === 0) {
      setMessage("Le carnet est vide : ajoute d'abord une recette.");
      setTirages(null);
      return;
    }
    setTirages(result);
  }

  return (
    <>
      <h1>Qu'est-ce qu'on mange ce soir ?</h1>
      <p className="vide" style={{ marginBottom: 16 }}>
        Dis-moi combien de temps tu as : je propose ce qui n'a pas été fait depuis
        longtemps et qui tient dans le créneau.
      </p>

      <div className="soir-question">
        <div style={{ flex: "1 1 160px" }}>
          <label htmlFor="soir-minutes">Temps disponible (min)</label>
          <input
            id="soir-minutes"
            type="number"
            min={5}
            step={5}
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
          />
        </div>
        <button className="bouton principal" onClick={() => draw(minutes)}>
          Propose-moi
        </button>
      </div>

      <div className="reglages-actions" style={{ marginBottom: 20 }}>
        {QUICK_CHOICES.map((m) => (
          <button
            key={m}
            className="bouton"
            onClick={() => {
              setMinutes(String(m));
              draw(String(m));
            }}
          >
            {m} min
          </button>
        ))}
      </div>

      {message !== "" && (
        <p className="vide" role="status">
          {message}
        </p>
      )}

      {draws?.map((t) => (
        <article className="tirage" key={t.recipe.id}>
          <div className="titre">
            {t.recipe.favorite && (
              <span className="etoile" aria-hidden="true">
                ★{" "}
              </span>
            )}
            <a className="tirage-lien" href={`#/recipe/${t.recipe.id}`}>
              {t.recipe.title}
            </a>
          </div>
          <div className="raison">{t.reason}</div>
        </article>
      ))}
    </>
  );
}