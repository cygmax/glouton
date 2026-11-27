import { useEffect, useRef, useState } from "react";
import type { Recette } from "../types.ts";
import { formaterQuantite } from "../lib/format.ts";

type Props = {
  recette: Recette;
  onQuitter: () => void;
};

/**
 * Mode cuisine : plein écran, une étape à la fois, gros caractères.
 * L'écran reste allumé si le navigateur l'autorise (Wake Lock), sinon on
 * continue sans rien dire : l'absence de la fonctionnalité ne doit pas gêner.
 */
export function ModeCuisine({ recette, onQuitter }: Props) {
  const [index, setIndex] = useState(0);
  const [montrerIngredients, setMontrerIngredients] = useState(false);
  const verrou = useRef<WakeLockSentinel | null>(null);

  const etapes = recette.etapes.length > 0 ? recette.etapes : ["(aucune étape renseignée)"];
  const derniere = index >= etapes.length - 1;

  // Empêche l'écran de s'éteindre pendant qu'on cuisine, avec repli silencieux
  // (API absente, contexte non sécurisé, ou permission refusée).
  useEffect(() => {
    let actif = true;

    async function demander() {
      try {
        if (!("wakeLock" in navigator)) return;
        const sentinelle = await navigator.wakeLock.request("screen");
        if (!actif) {
          void sentinelle.release();
          return;
        }
        verrou.current = sentinelle;
      } catch {
        // refus ou API indisponible : on n'affiche rien, ce n'est pas une panne
      }
    }

    void demander();

    function surVisibilite() {
      if (document.visibilityState === "visible") void demander();
    }
    document.addEventListener("visibilitychange", surVisibilite);

    return () => {
      actif = false;
      document.removeEventListener("visibilitychange", surVisibilite);
      const v = verrou.current;
      verrou.current = null;
      if (v) void v.release().catch(() => undefined);
    };
  }, []);

  // Le clavier fonctionne aussi : flèches pour naviguer, Échap pour sortir.
  useEffect(() => {
    function surTouche(e: KeyboardEvent) {
      if (e.key === "ArrowRight") setIndex((i) => Math.min(etapes.length - 1, i + 1));
      if (e.key === "ArrowLeft") setIndex((i) => Math.max(0, i - 1));
      if (e.key === "Escape") onQuitter();
    }
    window.addEventListener("keydown", surTouche);
    return () => window.removeEventListener("keydown", surTouche);
  }, [etapes.length, onQuitter]);

  return (
    <div className="cuisine" role="dialog" aria-modal="true" aria-label="Mode cuisine">
      <div className="cuisine-entete">
        <button className="bouton" onClick={onQuitter}>
          ← Quitter
        </button>
        <span className="titre">{recette.titre}</span>
        <span className="cuisine-compteur">
          étape {index + 1} / {etapes.length}
        </span>
      </div>

      <div className="cuisine-corps">
        {derniere ? (
          <p className="cuisine-fin">
            Dernière étape, puis à table. <span aria-hidden="true">🦝</span>
          </p>
        ) : null}
        <p className="cuisine-etape">{etapes[index]}</p>
        {recette.tips.trim() !== "" && index === etapes.length - 1 && (
          <p className="cuisine-tips">💡 {recette.tips}</p>
        )}
      </div>

      {montrerIngredients && (
        <div className="cuisine-ingredients">
          <h3>Ingrédients — pour {recette.portions} personne(s)</h3>
          <ul>
            {recette.ingredients.map((ing) => (
              <li key={ing.id}>
                {ing.nom} — {formaterQuantite(ing.quantite, ing.unite)}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="cuisine-pied">
        <button
          className="bouton"
          disabled={index === 0}
          onClick={() => setIndex((i) => Math.max(0, i - 1))}
        >
          ← Précédent
        </button>
        <button className="bouton" onClick={() => setMontrerIngredients((v) => !v)}>
          {montrerIngredients ? "Masquer" : "Ingrédients"}
        </button>
        {derniere ? (
          <button className="bouton principal" onClick={onQuitter}>
            Terminé
          </button>
        ) : (
          <button className="bouton principal" onClick={() => setIndex((i) => i + 1)}>
            Suivant →
          </button>
        )}
      </div>
    </div>
  );
}