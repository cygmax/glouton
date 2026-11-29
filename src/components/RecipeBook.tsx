import { useMemo, useState } from "react";
import { ChefHat, Plus } from "lucide-react";
import type { Recipe } from "../types.ts";
import { CATEGORIES, DIFFICULTIES, categoryLabel, difficultyLabel } from "../types.ts";
import { matchesSearch } from "../lib/search.ts";
import { totalDuration, formatDuration } from "../lib/format.ts";

export type Sort =
  | "recentes"
  | "notees"
  | "rapides"
  | "cuisinees"
  | "anciennes"
  | "alpha";

const SORTS: { value: Sort; label: string }[] = [
  { value: "recentes", label: "Modifiées récemment" },
  { value: "notees", label: "Mieux notées" },
  { value: "rapides", label: "Les plus rapides" },
  { value: "cuisinees", label: "Les plus cuisinées" },
  { value: "anciennes", label: "À refaire en premier" },
  { value: "alpha", label: "Ordre alphabétique" },
];

function dateMs(iso: string | null): number {
  if (!iso) return 0;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : t;
}

function sortRecipes(recipes: Recipe[], sort: Sort): Recipe[] {
  const copy = [...recipes];
  switch (sort) {
    case "recentes":
      return copy.sort((a, b) => dateMs(b.updated_at) - dateMs(a.updated_at));
    case "notees":
      return copy.sort((a, b) => b.note - a.note || a.title.localeCompare(b.title, "fr"));
    case "rapides":
      return copy.sort((a, b) => totalDuration(a) - totalDuration(b));
    case "cuisinees":
      return copy.sort((a, b) => b.times_made - a.times_made);
    case "anciennes":
      // jamais faite (0) passe en premier : c'est ce qu'on veut revoir.
      return copy.sort((a, b) => dateMs(a.last_made_at) - dateMs(b.last_made_at));
    case "alpha":
      return copy.sort((a, b) => a.title.localeCompare(b.title, "fr"));
  }
}

type Props = {
  recipes: Recipe[];
};

export function RecipeBook({ recipes }: Props) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [sort, setSort] = useState<Sort>("recentes");

  const filtered = useMemo(() => {
    const list = recipes.filter((r) => {
      if (category && r.category !== category) return false;
      if (difficulty && r.difficulty !== difficulty) return false;
      return matchesSearch(query, {
        title: r.title,
        ingredients: r.ingredients,
        tips: r.tips,
        steps: r.steps,
      });
    });
    return sortRecipes(list, sort);
  }, [recipes, query, category, difficulty, sort]);

  const hasActiveFilters = query.trim() !== "" || category !== "" || difficulty !== "";
  const favorites = recipes.filter((r) => r.favorite);

  return (
    <div className="carnet-vue">
      <div className="barre">
        <input
          className="recherche"
          type="search"
          placeholder="Chercher une recette, un ingrédient…"
          aria-label="Rechercher une recette"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          aria-label="Filtrer par catégorie"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">Toutes catégories</option>
          {CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Filtrer par difficulté"
          value={difficulty}
          onChange={(e) => setDifficulty(e.target.value)}
        >
          <option value="">Toutes difficultés</option>
          {DIFFICULTIES.map((d) => (
            <option key={d} value={d}>
              {difficultyLabel(d)}
            </option>
          ))}
        </select>
        <select aria-label="Trier" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
          {SORTS.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </div>

      {favorites.length > 0 && !hasActiveFilters && (
        <>
          <h2 className="section-titre">★ Les incontournables</h2>
          <div className="grille">
            {favorites.map((r) => (
              <RecipeCard key={r.id} recipe={r} />
            ))}
          </div>
        </>
      )}

      <h2 className="section-titre">
        {hasActiveFilters ? "Résultats" : "Toutes les recettes"} — {filtered.length}
      </h2>

      {filtered.length === 0 ? (
        <p className="vide">
          {recipes.length === 0
            ? "Le carnet est vide : ajoute ta première recette avec le bouton + en bas à droite."
            : "Aucune recette ne correspond à cette recherche."}
        </p>
      ) : (
        <div className="grille">
          {filtered.map((r) => (
            <RecipeCard key={r.id} recipe={r} />
          ))}
        </div>
      )}

      <a className="fab" href="#/new" aria-label="Ajouter une recette" title="Ajouter une recette">
        <Plus className="btn-icone" aria-hidden="true" />
      </a>
    </div>
  );
}

function RecipeCard({ recipe }: { recipe: Recipe }) {
  const preview = recipe.ingredients
    .slice(0, 3)
    .map((i) => i.name)
    .join(" · ");

  return (
    <article className="carte">
      <div className="titre">
        {recipe.favorite && (
          <span className="etoile" aria-hidden="true">
            ★
          </span>
        )}
        <a className="carte-lien" href={`#/recipe/${recipe.id}`}>
          {recipe.title}
        </a>
      </div>
      <div className="meta">
        <span className={`badge ${recipe.difficulty}`}>{difficultyLabel(recipe.difficulty)}</span>
        <span>{categoryLabel(recipe.category)}</span>
        <span>⏱ {formatDuration(totalDuration(recipe))}</span>
        {recipe.note > 0 && <span>★ {recipe.note}/5</span>}
        {recipe.times_made > 0 && <span>faite {recipe.times_made}×</span>}
      </div>
      {preview && <div className="apercu">{preview}</div>}
      <div className="meta">
        <a className="bouton discret" href={`#/cooking/${recipe.id}`}>
          <ChefHat className="btn-icone" aria-hidden="true" />
          <span className="btn-texte">Cuisiner</span>
        </a>
      </div>
    </article>
  );
}
