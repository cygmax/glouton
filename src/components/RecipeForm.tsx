import { useState } from "react";
import type { Category, Difficulty, Step, Ingredient, Recipe } from "../types.ts";
import { CATEGORIES, DIFFICULTIES, UNITS, difficultyLabel } from "../types.ts";
import { newId, newIngredientId } from "../storage.ts";

type Props = {
  initialRecipe: Recipe | null;
  onSave: (recipe: Recipe) => void;
  onCancel: () => void;
};

type DraftIngredient = {
  storageKey: string;
  id: string;
  name: string;
  quantity: string; // texte : "" = à volonté
  unit: string;
};

function toDraft(ing: Ingredient): DraftIngredient {
  return {
    storageKey: ing.id,
    id: ing.id,
    name: ing.name,
    quantity: ing.quantity === null ? "" : String(ing.quantity),
    unit: ing.unit,
  };
}

function emptyDraft(): DraftIngredient {
  const id = newIngredientId();
  return { storageKey: id, id, name: "", quantity: "", unit: "" };
}

type DraftStep = {
  storageKey: string;
  text: string;
  /** titre du groupe ("" = pas de groupe) */
  group: string;
  /** minutes, en texte ("" = pas de minuteur) */
  timer: string;
};

export function RecipeForm({ initialRecipe, onSave, onCancel }: Props) {
  const initiale = initialRecipe;

  const [title, setTitle] = useState(initiale?.title ?? "");
  const [category, setCategory] = useState<Category>(initiale?.category ?? "main");
  const [difficulty, setDifficulty] = useState<Difficulty>(initiale?.difficulty ?? "easy");
  const [prep, setPrep] = useState(String(initiale?.prep_time ?? 0));
  const [cook, setCook] = useState(String(initiale?.cook_time ?? 0));
  const [rest, setRest] = useState(String(initiale?.rest_time ?? 0));
  const [servings, setServings] = useState(String(initiale?.servings ?? 4));
  const [note, setNote] = useState(String(initiale?.note ?? 0));
  const [times_made, setTimesMade] = useState(String(initiale?.times_made ?? 0));
  const [source, setSource] = useState(initiale?.source ?? "");
  const [tips, setTips] = useState(initiale?.tips ?? "");
  const [favorite, setFavorite] = useState(initiale?.favorite ?? false);

  const [ingredients, setIngredients] = useState<DraftIngredient[]>(
    initiale && initiale.ingredients.length > 0
      ? initiale.ingredients.map(toDraft)
      : [emptyDraft()],
  );
  const [steps, setSteps] = useState<DraftStep[]>(
    initiale && initiale.steps.length > 0
      ? initiale.steps.map((e) => ({
          storageKey: e.id || newId(),
          text: e.text,
          group: e.group ?? "",
          timer: e.timer != null ? String(e.timer) : "",
        }))
      : [{ storageKey: newId(), text: "", group: "", timer: "" }],
  );

  const [error, setError] = useState("");

  function updateIngredient(storageKey: string, field: keyof DraftIngredient, value: string) {
    setIngredients((list) =>
      list.map((i) => (i.storageKey === storageKey ? { ...i, [field]: value } : i)),
    );
  }

  function addIngredient() {
    setIngredients((list) => [...list, emptyDraft()]);
  }

  function removeIngredient(storageKey: string) {
    setIngredients((list) => (list.length <= 1 ? list : list.filter((i) => i.storageKey !== storageKey)));
  }

  function updateStep(storageKey: string, value: string) {
    setSteps((list) => list.map((e) => (e.storageKey === storageKey ? { ...e, text: value } : e)));
  }

  function updateStepGroup(storageKey: string, value: string) {
    setSteps((list) => list.map((e) => (e.storageKey === storageKey ? { ...e, group: value } : e)));
  }

  function updateStepTimer(storageKey: string, value: string) {
    setSteps((list) => list.map((e) => (e.storageKey === storageKey ? { ...e, timer: value } : e)));
  }

  function addStep() {
    setSteps((list) => [
      ...list,
      // Une nouvelle étape hérite du groupe de la précédente : pratique pour
      // remplir un groupe d'un bloc (la pâte, la farce, la mise en forme…).
      {
        storageKey: newId(),
        text: "",
        group: list.length > 0 ? list[list.length - 1].group : "",
        timer: "",
      },
    ]);
  }

  function removeStep(storageKey: string) {
    setSteps((list) => (list.length <= 1 ? list : list.filter((e) => e.storageKey !== storageKey)));
  }

  function moveStep(index: number, delta: number) {
    setSteps((list) => {
      const cible = index + delta;
      if (cible < 0 || cible >= list.length) return list;
      const copy = [...list];
      const tmp = copy[index];
      copy[index] = copy[cible];
      copy[cible] = tmp;
      return copy;
    });
  }

  function count(text: string, defaut = 0): number {
    const v = Number(String(text).replace(",", "."));
    return Number.isFinite(v) && v >= 0 ? v : defaut;
  }

  /**
   * Valide et enregistre. Appelée directement par le bouton ET par la touche
   * Entrée (événement submit du formulaire) : on ne dépend donc pas de la
   * soumission native d'un formulaire, qui est entravée dans certains
   * contextes (iframe sandboxée, `form-action 'none'`).
   */
  function submit() {
    if (title.trim() === "") {
      setError("Un titre est nécessaire.");
      return;
    }
    const keptIngredients: Ingredient[] = ingredients
      .filter((i) => i.name.trim() !== "")
      .map((i) => {
        const q = i.quantity.trim();
        return {
          id: i.id,
          name: i.name.trim(),
          quantity: q === "" ? null : count(q, 0),
          unit: i.unit,
        };
      });
    if (keptIngredients.length === 0) {
      setError("Il faut au moins un ingrédient.");
      return;
    }
    const keptSteps: Step[] = steps
      .filter((e) => e.text.trim() !== "")
      .map((e) => {
        const group = e.group.trim();
        const m = count(e.timer);
        return {
          id: e.storageKey,
          text: e.text.trim(),
          group: group === "" ? null : group,
          timer: m > 0 ? Math.min(999, Math.floor(m)) : null,
        };
      });
    if (keptSteps.length === 0) {
      setError("Il faut au moins une étape.");
      return;
    }

    setError("");
    const now = new Date().toISOString();
    const recipe: Recipe = {
      id: initiale?.id ?? newId(),
      title: title.trim(),
      ingredients: keptIngredients,
      steps: keptSteps,
      difficulty,
      category,
      prep_time: count(prep),
      cook_time: count(cook),
      rest_time: count(rest),
      servings: Math.max(1, count(servings, 1)),
      tips: tips.trim(),
      note: Math.min(5, count(note)),
      favorite,
      source: source.trim(),
      times_made: count(times_made),
      last_made_at: initiale?.last_made_at ?? null,
      created_at: initiale?.created_at ?? now,
      updated_at: now,
    };

    try {
      onSave(recipe);
    } catch (e) {
      setError(
        "Enregistrement impossible : " + (e instanceof Error ? e.message : String(e)),
      );
    }
  }

  return (
    <form
      className="formulaire"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <h1>{initiale ? "Modifier la recette" : "Nouvelle recette"}</h1>

      {error !== "" && (
        <p className="erreur" role="alert">
          {error}
        </p>
      )}

      <div className="champ">
        <label htmlFor="f-titre">Titre *</label>
        <input
          id="f-titre"
          type="text"
          value={title}
          placeholder="ex : Tarte au citron meringuée"
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>

      <div className="ligne">
        <div className="champ">
          <label htmlFor="f-categorie">Catégorie</label>
          <select
            id="f-categorie"
            value={category}
            onChange={(e) => setCategory(e.target.value as Category)}
          >
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
        <div className="champ">
          <label htmlFor="f-difficulte">Difficulté *</label>
          <select
            id="f-difficulte"
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as Difficulty)}
          >
            {DIFFICULTIES.map((d) => (
              <option key={d} value={d}>
                {difficultyLabel(d)}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="ligne">
        <div className="champ">
          <label htmlFor="f-prepa">Préparation (min)</label>
          <input
            id="f-prepa"
            type="number"
            min={0}
            value={prep}
            onChange={(e) => setPrep(e.target.value)}
          />
        </div>
        <div className="champ">
          <label htmlFor="f-cuisson">Cuisson (min)</label>
          <input
            id="f-cuisson"
            type="number"
            min={0}
            value={cook}
            onChange={(e) => setCook(e.target.value)}
          />
        </div>
        <div className="champ">
          <label htmlFor="f-repos">Repos (min)</label>
          <input
            id="f-repos"
            type="number"
            min={0}
            value={rest}
            onChange={(e) => setRest(e.target.value)}
          />
        </div>
      </div>

      <div className="ligne">
        <div className="champ">
          <label htmlFor="f-portions">Portions</label>
          <input
            id="f-portions"
            type="number"
            min={1}
            max={100}
            value={servings}
            onChange={(e) => setServings(e.target.value)}
          />
        </div>
        <div className="champ">
          <label htmlFor="f-note">Note / 5</label>
          <input
            id="f-note"
            type="number"
            min={0}
            max={5}
            step={1}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
        <div className="champ">
          <label htmlFor="f-essais">Déjà faite (fois)</label>
          <input
            id="f-essais"
            type="number"
            min={0}
            value={times_made}
            onChange={(e) => setTimesMade(e.target.value)}
          />
        </div>
      </div>

      <div className="champ">
        <label>Ingrédients * — laisse la quantité vide pour « à volonté »</label>
        {ingredients.map((ing) => (
          <div className="ing-ligne" key={ing.storageKey}>
            <input
              className="ing-nom"
              type="text"
              value={ing.name}
              placeholder="farine T55"
              aria-label="Nom de l'ingrédient"
              onChange={(e) => updateIngredient(ing.storageKey, "name", e.target.value)}
            />
            <input
              className="ing-qte"
              type="number"
              min={0}
              step="any"
              value={ing.quantity}
              placeholder="200"
              aria-label="Quantité"
              onChange={(e) => updateIngredient(ing.storageKey, "quantity", e.target.value)}
            />
            <select
              className="ing-unite"
              value={ing.unit}
              aria-label="Unité"
              onChange={(e) => updateIngredient(ing.storageKey, "unit", e.target.value)}
            >
              {UNITS.map((u) => (
                <option key={u} value={u}>
                  {u === "" ? "pièce" : u}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="bouton-mini"
              aria-label="Supprimer cet ingrédient"
              title="Supprimer"
              disabled={ingredients.length <= 1}
              onClick={() => removeIngredient(ing.storageKey)}
            >
              ✕
            </button>
          </div>
        ))}
        <button type="button" className="bouton" onClick={addIngredient}>
          + Ajouter un ingrédient
        </button>
      </div>

      <div className="champ">
        <label>Étapes * — dans l'ordre (le groupe range les étapes consécutives sous un même titre)</label>
        {steps.map((step, i) => (
          <div className="etape-ligne" key={step.storageKey}>
            <span className="etape-num">{i + 1}.</span>
            <div className="etape-corps">
              <div className="etape-haut">
                <input
                  className="etape-groupe"
                  type="text"
                  value={step.group}
                  placeholder="Groupe (ex : la pâte) — vide = sans groupe"
                  aria-label={`Groupe de l'étape ${i + 1}`}
                  onChange={(e) => updateStepGroup(step.storageKey, e.target.value)}
                />
                <input
                  className="etape-min"
                  type="number"
                  min={0}
                  max={999}
                  value={step.timer}
                  placeholder="min"
                  title="Minuteur de cette étape (minutes)"
                  aria-label={`Minuteur de l'étape ${i + 1} en minutes`}
                  onChange={(e) => updateStepTimer(step.storageKey, e.target.value)}
                />
                <span className="etape-boutons">
                  <button
                    type="button"
                    className="bouton-mini"
                    aria-label={`Monter l'étape ${i + 1}`}
                    title="Monter"
                    disabled={i === 0}
                    onClick={() => moveStep(i, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="bouton-mini"
                    aria-label={`Descendre l'étape ${i + 1}`}
                    title="Descendre"
                    disabled={i === steps.length - 1}
                    onClick={() => moveStep(i, 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="bouton-mini"
                    aria-label={`Supprimer l'étape ${i + 1}`}
                    title="Supprimer"
                    disabled={steps.length <= 1}
                    onClick={() => removeStep(step.storageKey)}
                  >
                    ✕
                  </button>
                </span>
              </div>
              <textarea
                value={step.text}
                placeholder="Préchauffer le four à 180 °C."
                aria-label={`Étape ${i + 1}`}
                onChange={(e) => updateStep(step.storageKey, e.target.value)}
              />
            </div>
          </div>
        ))}
        <button type="button" className="bouton" onClick={addStep}>
          + Ajouter une étape
        </button>
      </div>

      <div className="champ">
        <label htmlFor="f-tips">Astuces</label>
        <textarea
          id="f-tips"
          value={tips}
          placeholder="Ce qui fait la différence la prochaine fois…"
          onChange={(e) => setTips(e.target.value)}
        />
      </div>

      <div className="champ">
        <label htmlFor="f-source">Source</label>
        <input
          id="f-source"
          type="text"
          value={source}
          placeholder="mamie, un livre, un site…"
          onChange={(e) => setSource(e.target.value)}
        />
      </div>

      <label className="case">
        <input type="checkbox" checked={favorite} onChange={(e) => setFavorite(e.target.checked)} />
        Favori (mis en avant en haut du carnet)
      </label>

      <div className="form-actions">
        <button type="button" className="bouton" onClick={onCancel}>
          Annuler
        </button>
        {/* type="button" : c'est `onClick` qui enregistre, pas la soumission native
            du formulaire (voir le commentaire de `soumettre`). La touche Entrée
            reste gérée par `onSubmit`. */}
        <button type="button" className="bouton principal" onClick={submit}>
          {initiale ? "Enregistrer" : "Ajouter au carnet"}
        </button>
      </div>
    </form>
  );
}