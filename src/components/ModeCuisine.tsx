import { useEffect, useRef, useState } from "react";
import type { Etape, Recette } from "../types.ts";
import { formaterDuree, formaterQuantite } from "../lib/format.ts";
import { dureeEtape, formaterCompteARebours, jouerAlarme } from "../lib/minuteur.ts";

type Props = {
  recette: Recette;
};

type Minuteur = {
  total: number;
  reste: number;
  fini: boolean;
  /** À quoi correspond le minuteur (groupe + texte de l'étape) : affiché en
      petit sous le compte à rebours, utile quand on est passé à la suite. */
  label: string;
};

/**
 * Mode cuisine : plein écran, une étape à la fois, gros caractères.
 * L'écran reste allumé si le navigateur l'autorise (Wake Lock), sinon on
 * continue sans rien dire : l'absence de la fonctionnalité ne doit pas gêner.
 */
export function ModeCuisine({ recette }: Props) {
  const [index, setIndex] = useState(0);
  const [montrerIngredients, setMontrerIngredients] = useState(false);
  const [minuteur, setMinuteur] = useState<Minuteur | null>(null);
  const verrou = useRef<WakeLockSentinel | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  const etapes: Etape[] =
    recette.etapes.length > 0
      ? recette.etapes
      : [{ id: "vide", texte: "(aucune étape renseignée)", groupe: null, minuteur: null }];
  const derniere = index >= etapes.length - 1;
  const lienRetour = `#/recette/${recette.id}`;
  const duree = dureeEtape(recette, index);
  // Titre du groupe affiché quand il change par rapport à l'étape précédente.
  const groupeCourant =
    etapes[index].groupe != null &&
    (index === 0 || etapes[index - 1].groupe !== etapes[index].groupe)
      ? etapes[index].groupe
      : null;

  // Compte à rebours du minuteur (un seul à la fois, il survit au changement d'étape).
  useEffect(() => {
    if (!minuteur || minuteur.fini) return;
    const t = setInterval(() => {
      setMinuteur((m) => (m && !m.fini && m.reste > 0 ? { ...m, reste: m.reste - 1 } : m));
    }, 1000);
    return () => clearInterval(t);
  }, [minuteur !== null, minuteur?.fini]);

  // À zéro : alarme sonore douce + vibration, une seule fois.
  useEffect(() => {
    if (minuteur && minuteur.reste === 0 && !minuteur.fini) {
      jouerAlarme();
      navigator.vibrate?.([200, 100, 200, 100, 200]);
      setMinuteur({ ...minuteur, fini: true });
    }
  }, [minuteur]);

  function lancerMinuteur(secondes: number, label: string) {
    setMinuteur({ total: secondes, reste: secondes, fini: false, label });
  }

  // Gestion du focus : on entre dans le dialog, et on rend le focus à
  // l'élément qui l'avait avant (le bouton « Mode cuisine » de la fiche).
  useEffect(() => {
    const precedent = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    return () => precedent?.focus();
  }, []);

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
      if (e.key === "Escape") location.hash = lienRetour;
    }
    window.addEventListener("keydown", surTouche);
    return () => window.removeEventListener("keydown", surTouche);
  }, [etapes.length, lienRetour]);

  // Swipe tactile : gauche = étape suivante, droite = étape précédente.
  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    let x0 = 0;
    let y0 = 0;
    function debut(e: TouchEvent) {
      const t = e.changedTouches[0];
      x0 = t.clientX;
      y0 = t.clientY;
    }
    function fin(e: TouchEvent) {
      const t = e.changedTouches[0];
      const dx = t.clientX - x0;
      const dy = t.clientY - y0;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
        if (dx < 0) setIndex((i) => Math.min(etapes.length - 1, i + 1));
        else setIndex((i) => Math.max(0, i - 1));
      }
    }
    el.addEventListener("touchstart", debut, { passive: true });
    el.addEventListener("touchend", fin, { passive: true });
    return () => {
      el.removeEventListener("touchstart", debut);
      el.removeEventListener("touchend", fin);
    };
  }, [etapes.length]);

  return (
    <div
      className="cuisine"
      role="dialog"
      aria-modal="true"
      aria-label="Mode cuisine"
      ref={dialogRef}
      tabIndex={-1}
    >
      <div className="cuisine-entete">
        <a className="bouton" href={lienRetour}>
          ← Quitter
        </a>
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
        {groupeCourant && <p className="cuisine-groupe">{groupeCourant}</p>}
        <p className="cuisine-etape">{etapes[index].texte}</p>
        {recette.tips.trim() !== "" && index === etapes.length - 1 && (
          <p className="cuisine-tips">💡 {recette.tips}</p>
        )}
        {minuteur ? (
          <div className="cuisine-minuteur" role="timer" aria-live="polite">
            {minuteur.fini ? (
              <>
                <span className="minuteur-fini">⏱ C'est prêt !</span>
                <span className="minuteur-label">{minuteur.label}</span>
                <button className="bouton discret" onClick={() => setMinuteur(null)}>
                  OK
                </button>
              </>
            ) : (
              <>
                <span className="compte">{formaterCompteARebours(minuteur.reste)}</span>
                <span className="minuteur-label">{minuteur.label}</span>
                <button className="bouton discret" onClick={() => setMinuteur(null)}>
                  Annuler
                </button>
              </>
            )}
          </div>
        ) : (
          duree !== null && (
            <div className="cuisine-minuteur">
              <button
                className="bouton"
                onClick={() => {
                  const e = etapes[index];
                  const label = e.groupe ? `${e.groupe} — ${e.texte}` : e.texte;
                  lancerMinuteur(duree * 60, label);
                }}
              >
                ⏱ Minuteur {formaterDuree(duree)}
              </button>
            </div>
          )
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
          <a className="bouton principal" href={lienRetour}>
            Terminé
          </a>
        ) : (
          <button className="bouton principal" onClick={() => setIndex((i) => i + 1)}>
            Suivant →
          </button>
        )}
      </div>
    </div>
  );
}
