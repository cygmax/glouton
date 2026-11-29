import { useEffect, useRef, useState } from "react";
import type { Step, Recipe } from "../types.ts";
import { formatDuration, formatQuantity } from "../lib/format.ts";
import { stepDuration, formatCountdown, playAlarm } from "../lib/timer.ts";

type Props = {
  recipe: Recipe;
};

type Timer = {
  total: number;
  rest: number;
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
export function CookingMode({ recipe }: Props) {
  const [index, setIndex] = useState(0);
  const [showIngredients, setShowIngredients] = useState(false);
  const [timer, setTimer] = useState<Timer | null>(null);
  const lockRef = useRef<WakeLockSentinel | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  const steps: Step[] =
    recipe.steps.length > 0
      ? recipe.steps
      : [{ id: "vide", text: "(aucune étape renseignée)", group: null, timer: null }];
  const last = index >= steps.length - 1;
  const backLink = `#/recipe/${recipe.id}`;
  const duration = stepDuration(recipe, index);
  // Titre du groupe affiché quand il change par rapport à l'étape précédente.
  const currentGroup =
    steps[index].group != null &&
    (index === 0 || steps[index - 1].group !== steps[index].group)
      ? steps[index].group
      : null;

  // Compte à rebours du minuteur (un seul à la fois, il survit au changement d'étape).
  useEffect(() => {
    if (!timer || timer.fini) return;
    const t = setInterval(() => {
      setTimer((m) => (m && !m.fini && m.rest > 0 ? { ...m, rest: m.rest - 1 } : m));
    }, 1000);
    return () => clearInterval(t);
  }, [timer !== null, timer?.fini]);

  // À zéro : alarme sonore douce + vibration, une seule fois.
  useEffect(() => {
    if (timer && timer.rest === 0 && !timer.fini) {
      playAlarm();
      navigator.vibrate?.([200, 100, 200, 100, 200]);
      setTimer({ ...timer, fini: true });
    }
  }, [timer]);

  function lancerMinuteur(seconds: number, label: string) {
    setTimer({ total: seconds, rest: seconds, fini: false, label });
  }

  // Gestion du focus : on entre dans le dialog, et on rend le focus à
  // l'élément qui l'avait avant (le bouton « Mode cuisine » de la fiche).
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    return () => previous?.focus();
  }, []);

  // Empêche l'écran de s'éteindre pendant qu'on cuisine, avec repli silencieux
  // (API absente, contexte non sécurisé, ou permission refusée).
  useEffect(() => {
    let active = true;

    async function ask() {
      try {
        if (!("wakeLock" in navigator)) return;
        const sentinel = await navigator.wakeLock.request("screen");
        if (!active) {
          void sentinel.release();
          return;
        }
        lockRef.current = sentinel;
      } catch {
        // refus ou API indisponible : on n'affiche rien, ce n'est pas une panne
      }
    }

    void ask();

    function onVisibility() {
      if (document.visibilityState === "visible") void ask();
    }
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisibility);
      const v = lockRef.current;
      lockRef.current = null;
      if (v) void v.release().catch(() => undefined);
    };
  }, []);

  // Le clavier fonctionne aussi : flèches pour naviguer, Échap pour sortir.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "ArrowRight") setIndex((i) => Math.min(steps.length - 1, i + 1));
      if (e.key === "ArrowLeft") setIndex((i) => Math.max(0, i - 1));
      if (e.key === "Escape") location.hash = backLink;
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [steps.length, backLink]);

  // Swipe tactile : gauche = étape suivante, droite = étape précédente.
  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    let x0 = 0;
    let y0 = 0;
    function start(e: TouchEvent) {
      const t = e.changedTouches[0];
      x0 = t.clientX;
      y0 = t.clientY;
    }
    function end(e: TouchEvent) {
      const t = e.changedTouches[0];
      const dx = t.clientX - x0;
      const dy = t.clientY - y0;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
        if (dx < 0) setIndex((i) => Math.min(steps.length - 1, i + 1));
        else setIndex((i) => Math.max(0, i - 1));
      }
    }
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchend", end, { passive: true });
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchend", end);
    };
  }, [steps.length]);

  return (
    <div
      className="cooking"
      role="dialog"
      aria-modal="true"
      aria-label="Mode cuisine"
      ref={dialogRef}
      tabIndex={-1}
    >
      <div className="cuisine-entete">
        <a className="bouton" href={backLink}>
          ← Quitter
        </a>
        <span className="titre">{recipe.title}</span>
        <span className="cuisine-compteur">
          étape {index + 1} / {steps.length}
        </span>
      </div>

      <div className="cuisine-corps">
        {last ? (
          <p className="cuisine-fin">
            Dernière étape, puis à table. <span aria-hidden="true">🦝</span>
          </p>
        ) : null}
        {currentGroup && <p className="cuisine-groupe">{currentGroup}</p>}
        <p className="cuisine-etape">{steps[index].text}</p>
        {recipe.tips.trim() !== "" && index === steps.length - 1 && (
          <p className="cuisine-tips">💡 {recipe.tips}</p>
        )}
        {timer ? (
          <div className="cuisine-minuteur" role="timer" aria-live="polite">
            {timer.fini ? (
              <>
                <span className="minuteur-fini">⏱ C'est prêt !</span>
                <span className="minuteur-label">{timer.label}</span>
                <button className="bouton discret" onClick={() => setTimer(null)}>
                  OK
                </button>
              </>
            ) : (
              <>
                <span className="compte">{formatCountdown(timer.rest)}</span>
                <span className="minuteur-label">{timer.label}</span>
                <button className="bouton discret" onClick={() => setTimer(null)}>
                  Annuler
                </button>
              </>
            )}
          </div>
        ) : (
          duration !== null && (
            <div className="cuisine-minuteur">
              <button
                className="bouton"
                onClick={() => {
                  const e = steps[index];
                  const label = e.group ? `${e.group} — ${e.text}` : e.text;
                  lancerMinuteur(duration * 60, label);
                }}
              >
                ⏱ Minuteur {formatDuration(duration)}
              </button>
            </div>
          )
        )}
      </div>

      {showIngredients && (
        <div className="cuisine-ingredients">
          <h3>Ingrédients — pour {recipe.servings} personne(s)</h3>
          <ul>
            {recipe.ingredients.map((ing) => (
              <li key={ing.id}>
                {ing.name} — {formatQuantity(ing.quantity, ing.unit)}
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
        <button className="bouton" onClick={() => setShowIngredients((v) => !v)}>
          {showIngredients ? "Masquer" : "Ingrédients"}
        </button>
        {last ? (
          <a className="bouton principal" href={backLink}>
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
