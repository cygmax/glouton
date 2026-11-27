import { useState } from "react";
import type { Recette } from "../types.ts";
import { proposer } from "../lib/tirages.ts";

type Props = {
  recettes: Recette[];
  onOuvrir: (id: string) => void;
};

const CHOIX_RAPIDES = [15, 30, 45, 60, 120];

export function QuoiCeSoir({ recettes, onOuvrir }: Props) {
  const [minutes, setMinutes] = useState("45");
  const [tirages, setTirages] = useState<ReturnType<typeof proposer> | null>(null);
  const [message, setMessage] = useState("");

  function tirer(valeur: string) {
    const m = Number(valeur);
    if (!Number.isFinite(m) || m <= 0) {
      setMessage("Indique un temps disponible en minutes.");
      return;
    }
    setMessage("");
    const resultat = proposer(recettes, m);
    if (resultat.length === 0) {
      setMessage("Le carnet est vide : ajoute d'abord une recette.");
      setTirages(null);
      return;
    }
    setTirages(resultat);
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
        <button className="bouton principal" onClick={() => tirer(minutes)}>
          Propose-moi
        </button>
      </div>

      <div className="reglages-actions" style={{ marginBottom: 20 }}>
        {CHOIX_RAPIDES.map((m) => (
          <button
            key={m}
            className="bouton"
            onClick={() => {
              setMinutes(String(m));
              tirer(String(m));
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

      {tirages?.map((t) => (
        <div
          className="tirage"
          key={t.recette.id}
          role="button"
          tabIndex={0}
          onClick={() => onOuvrir(t.recette.id)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onOuvrir(t.recette.id);
            }
          }}
        >
          <div className="titre">
            {t.recette.favori && <span className="etoile" aria-hidden="true">★ </span>}
            {t.recette.titre}
          </div>
          <div className="raison">{t.raison}</div>
        </div>
      ))}
    </>
  );
}