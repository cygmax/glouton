import { useEffect, useMemo, useState } from "react";
import type { Ingredient, Recipe } from "../types.ts";
import { KEY_PICKED, KEY_CHECKED, writeStringSet, readStringSet } from "../storage.ts";
import { aggregateShopping } from "../lib/shopping.ts";
import { scaleQuantity } from "../lib/portions.ts";

type Props = {
  recipes: Recipe[];
};

export function ShoppingList({ recipes }: Props) {
  const [picked, setPicked] = useState<Set<string>>(() => readStringSet(KEY_PICKED));
  const [checked, setChecked] = useState<Set<string>>(() => readStringSet(KEY_CHECKED));
  const [servingsPerRecipe, setServingsPerRecipe] = useState<Record<string, number>>({});
  const [back, setBack] = useState("");

  useEffect(() => writeStringSet(KEY_PICKED, picked), [picked]);
  useEffect(() => writeStringSet(KEY_CHECKED, checked), [checked]);

  const lines = useMemo(() => {
    const ingredients: Ingredient[] = [];
    for (const r of recipes) {
      if (!picked.has(r.id)) continue;
      const p = servingsPerRecipe[r.id] ?? r.servings;
      for (const ing of r.ingredients) {
        // Quantités mises à l'échelle selon les portions demandées pour cette recette.
        ingredients.push({ ...ing, quantity: scaleQuantity(ing.quantity, r.servings, p) });
      }
    }
    return aggregateShopping(ingredients).sort((a, b) => a.name.localeCompare(b.name, "fr"));
  }, [recipes, picked, servingsPerRecipe]);

  // Nettoie les références orphelines : une recette supprimée du carnet ne doit
  // plus rester choisie ici, ni ses lignes cochées, ni ses portions réglées.
  const validIds = useMemo(() => new Set(recipes.map((r) => r.id)), [recipes]);
  useEffect(() => {
    setPicked((s) => {
      const cleaned = new Set([...s].filter((id) => validIds.has(id)));
      return cleaned.size === s.size ? s : cleaned;
    });
    setServingsPerRecipe((m) => {
      let change = false;
      const cleaned: Record<string, number> = {};
      for (const [k, v] of Object.entries(m)) {
        if (validIds.has(k)) cleaned[k] = v;
        else change = true;
      }
      return change ? cleaned : m;
    });
  }, [validIds]);

  const validKeys = useMemo(() => new Set(lines.map((l) => l.storageKey)), [lines]);
  useEffect(() => {
    setChecked((s) => {
      const cleaned = new Set([...s].filter((c) => validKeys.has(c)));
      return cleaned.size === s.size ? s : cleaned;
    });
  }, [validKeys]);

  function toggle(ensemble: Set<string>, id: string): Set<string> {
    const copy = new Set(ensemble);
    if (copy.has(id)) copy.delete(id);
    else copy.add(id);
    return copy;
  }

  function changeServings(id: string, value: number) {
    setServingsPerRecipe((m) => ({ ...m, [id]: value }));
  }

  async function copy() {
    const text = lines
      .filter((l) => !checked.has(l.storageKey))
      .map((l) => `- ${l.name} : ${l.quantityLabel}`)
      .join("\n");
    if (text === "") {
      setBack("Rien à copier : la liste est vide ou tout est déjà coché.");
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setBack("Liste copiée dans le presse-papier.");
    } catch {
      setBack("Copie refusée par le navigateur. Sélectionne le texte à la main.");
    }
  }

  return (
    <>
      <h1>Liste de courses</h1>
      <p className="vide" style={{ marginBottom: 16 }}>
        Coche les recettes à cuisiner et règle les portions : les ingrédients
        s'additionnent (à la bonne échelle), les doublons sont regroupés.
      </p>

      <h2 className="section-titre">Recettes à cuisiner — {picked.size} choisie(s)</h2>
      <div className="courses-choix">
        {recipes.map((r) => (
          <div className="courses-choix-item" key={r.id}>
            <label className="case">
              <input
                type="checkbox"
                checked={picked.has(r.id)}
                onChange={() => setPicked((s) => toggle(s, r.id))}
              />
              <span>{r.title}</span>
            </label>
            <input
              type="number"
              min={1}
              max={100}
              className="portions-courses"
              value={servingsPerRecipe[r.id] ?? r.servings}
              aria-label={`Portions pour ${r.title}`}
              title="Portions"
              onChange={(e) => {
                const v = Number(e.target.value);
                changeServings(
                  r.id,
                  Number.isFinite(v) && v > 0 ? Math.min(100, Math.floor(v)) : 1,
                );
              }}
            />
            <a className="bouton discret" href={`#/recipe/${r.id}`}>
              voir
            </a>
          </div>
        ))}
      </div>

      {lines.length > 0 && (
        <>
          <h2 className="section-titre">
            À acheter — {lines.filter((l) => !checked.has(l.storageKey)).length} restant(s)
          </h2>
          <ul className="courses-liste">
            {lines.map((l) => (
              <li key={l.storageKey}>
                <label className="case">
                  <input
                    type="checkbox"
                    checked={checked.has(l.storageKey)}
                    onChange={() => setChecked((s) => toggle(s, l.storageKey))}
                  />
                  <span className={checked.has(l.storageKey) ? "achete" : ""}>{l.name}</span>
                  <span className="qte">{l.quantityLabel}</span>
                </label>
              </li>
            ))}
          </ul>

          <div className="reglages-actions" style={{ marginTop: 16 }}>
            <button className="bouton" onClick={copy}>
              Copier la liste
            </button>
            <button className="bouton" onClick={() => setChecked(new Set())}>
              Tout décocher
            </button>
            <button
              className="bouton danger"
              onClick={() => {
                setPicked(new Set());
                setChecked(new Set());
              }}
            >
              Vider la liste
            </button>
          </div>
        </>
      )}

      {back !== "" && (
        <p className="vide" style={{ marginTop: 12 }} role="status">
          {back}
        </p>
      )}
    </>
  );
}
