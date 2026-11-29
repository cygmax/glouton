import type { Category, Difficulty, Step, Ingredient, Recipe } from "./types.ts";
import { CATEGORIES, DIFFICULTIES, LEGACY_CATEGORY, LEGACY_DIFFICULTY } from "./types.ts";
import { demoRecipes } from "./data/demo.ts";

const KEY = "glouton.recipes.v3";
/** Anciennes clés (schéma français v1/v2) : lues en repli, migrées, posées en v3. */
const LEGACY_KEYS = ["glouton.recettes.v2", "glouton.recettes.v1"];

/** Clés localStorage des modules UI (shopping, planner, journal, servings). */
export const KEY_PICKED = "glouton.shopping.picked.v1";
export const KEY_CHECKED = "glouton.shopping.checked.v1";
export const KEY_PLANNER = "glouton.planner.v1";
export const KEY_JOURNAL = "glouton.journal.v1";

/** Paires (nouvelle clé, ancienne clé française) à fusionner au démarrage. */
const LEGACY_KEY_PAIRS: [string, string][] = [
  [KEY_PICKED, "glouton.courses.choisies.v1"],
  [KEY_CHECKED, "glouton.courses.coches.v1"],
  [KEY_PLANNER, "glouton.planning.v1"],
  ["glouton.servings.v1", "glouton.portions.v1"],
];

/** Copie les anciennes clés françaises vers les nouvelles si la nouvelle est absente. */
export function migrateLegacyKeys(): void {
  for (const [newKey, oldKey] of LEGACY_KEY_PAIRS) {
    try {
      if (localStorage.getItem(newKey) === null && localStorage.getItem(oldKey) !== null) {
        localStorage.setItem(newKey, localStorage.getItem(oldKey)!);
        localStorage.removeItem(oldKey);
      }
    } catch {
      // stockage indisponible : on ignore
    }
  }
}

/** Lit un tableau JSON stocké ; tableau vide si absent ou illisible. */
export function readArray<T>(storageKey: string): T[] {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const data = JSON.parse(raw);
    return Array.isArray(data) ? (data as T[]) : [];
  } catch {
    return [];
  }
}

/** Écrit un tableau JSON ; ne fait rien si le stockage est plein/refusé. */
export function writeArray<T>(storageKey: string, values: T[]): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(values));
  } catch {
    // quota plein : l'état reste utilisable, il ne survivra juste pas au rechargement
  }
}

/** Lit un ensemble de chaînes stocké (Set JSON). */
export function readStringSet(storageKey: string): Set<string> {
  return new Set(readArray<string>(storageKey));
}

/** Écrit un ensemble de chaînes. */
export function writeStringSet(storageKey: string, values: Set<string>): void {
  writeArray(storageKey, [...values]);
}

/** Interface de stockage : locale aujourd'hui, remplaçable plus tard. */
export interface Store {
  list(): Recipe[];
  get(id: string): Recipe | undefined;
  create(recipe: Recipe): Recipe;
  update(recipe: Recipe): Recipe;
  remove(id: string): void;
  replaceAll(recipes: Recipe[]): void;
}

/**
 * Identifiant d'une nouvelle recette. `crypto.randomUUID` n'existe que dans un
 * contexte sécurisé (https ou localhost) : on prévoit le repli, sinon l'app se
 * tait au moment d'enregistrer.
 */
export function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `r-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
}

export function newIngredientId(): string {
  return `i-${Math.floor(Math.random() * 1e9).toString(36)}`;
}

/** Anciens noms de champs (schéma français v1/v2) → noms anglais. */
const LEGACY_RECIPE_FIELDS: Record<string, string> = {
  titre: "title",
  categorie: "category",
  difficulte: "difficulty",
  duree_preparation: "prep_time",
  duree_cuisson: "cook_time",
  temps_repos: "rest_time",
  portions: "servings",
  favori: "favorite",
  essais: "times_made",
  derniere_fois: "last_made_at",
  cree_le: "created_at",
  modifie_le: "updated_at",
};
const LEGACY_INGREDIENT_FIELDS: Record<string, string> = { nom: "name", quantite: "quantity", unite: "unit" };
const LEGACY_STEP_FIELDS: Record<string, string> = { texte: "text", groupe: "group", minuteur: "timer" };

function renameKeys(o: Record<string, unknown>, map: Record<string, string>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) out[map[k] ?? k] = v;
  return out;
}

/**
 * Renomme les champs français d'un objet legacy (recette v1/v2, ingrédient,
 * étape, entrée de journal) vers le schéma anglais, et mappe les anciennes
 * valeurs d'enum (catégorie/difficulté) via LEGACY_CATEGORY / LEGACY_DIFFICULTY.
 */
export function migrateLegacyFields(value: unknown): unknown {
  if (typeof value !== "object" || value === null) return value;
  const o = renameKeys(value as Record<string, unknown>, LEGACY_RECIPE_FIELDS);
  // v1 : étapes en chaînes + durees_etapes parallèle.
  if (Array.isArray(o.etapes)) {
    o.steps = o.etapes;
    delete o.etapes;
  }
  if (Array.isArray(o.durees_etapes)) {
    o.legacy_step_durations = o.durees_etapes;
    delete o.durees_etapes;
  }
  if (typeof o.category === "string") o.category = LEGACY_CATEGORY[o.category] ?? o.category;
  if (typeof o.difficulty === "string") o.difficulty = LEGACY_DIFFICULTY[o.difficulty] ?? o.difficulty;
  if (Array.isArray(o.ingredients)) {
    o.ingredients = o.ingredients.map((ing) =>
      renameKeys(ing as Record<string, unknown>, LEGACY_INGREDIENT_FIELDS),
    );
  }
  if (Array.isArray(o.steps)) {
    o.steps = o.steps.map((s) =>
      typeof s === "string" ? s : renameKeys(s as Record<string, unknown>, LEGACY_STEP_FIELDS),
    );
  }
  if (typeof o.recette_id === "string") o.recipe_id = o.recette_id; // déjà anglais
  if (typeof o.commentaire === "string") {
    o.comment = o.commentaire;
    delete o.commentaire;
  }
  if (typeof o.supprime_le === "string") {
    o.deleted_at = o.supprime_le;
    delete o.supprime_le;
  }
  return o;
}

/** Convertit une recette legacy (champs français, étapes éventuellement en texte brut) vers Recipe. */
function migrateLegacyRecipe(r: unknown): Recipe {
  const migrated = migrateLegacyFields(r) as Record<string, unknown>;
  if (Array.isArray(migrated.steps) && migrated.steps.every((s) => typeof s === "string")) {
    const durations = Array.isArray(migrated.legacy_step_durations) ? migrated.legacy_step_durations : [];
    migrated.steps = (migrated.steps as string[]).map((text, i) => ({
      id: newId(),
      text,
      group: null,
      timer: typeof durations[i] === "number" && (durations[i] as number) > 0 ? (durations[i] as number) : null,
    }));
    delete migrated.legacy_step_durations;
  }
  return migrated as unknown as Recipe;
}

/**
 * Lit le JSON stocké en distinguant trois cas : « absent » (premier lancement),
 * « corrompu » (clé présente mais illisible) et « ok ». Ne jamais confondre
 * absent et corrompu : une valeur corrompue ne doit pas être écrasée.
 * L'ancienne clé v1 est lue en repli et migrée.
 */
function readRaw(): {
  statut: "absent" | "corrompu" | "ok";
  recipes: Recipe[];
  fromLegacy: boolean;
} {
  let raw = localStorage.getItem(KEY);
  let fromLegacy = false;
  if (raw === null) {
    for (const oldKey of LEGACY_KEYS) {
      raw = localStorage.getItem(oldKey);
      if (raw !== null) {
        fromLegacy = true;
        break;
      }
    }
  }
  if (raw === null) return { statut: "absent", recipes: [], fromLegacy: false };
  try {
    const data = JSON.parse(raw);
    if (Array.isArray(data)) {
      return {
        statut: "ok",
        recipes: (data as unknown[]).map(migrateLegacyRecipe),
        fromLegacy,
      };
    }
  } catch {
    // JSON illisible
  }
  return { statut: "corrompu", recipes: [], fromLegacy: false };
}

function write(recipes: Recipe[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(recipes));
  } catch {
    // quota plein ou stockage refusé : on n'empêche pas l'app de fonctionner
  }
}

/** Crée le dépôt localStorage ; sème les recettes de démo au premier lancement. */
export function createLocalStorageStore(): Store {
  let cache: Recipe[] | null = null;

  function load(): Recipe[] {
    if (cache) return cache;
    const read = readRaw();
    if (read.statut === "absent") {
      // Premier lancement : semer les recettes de démo.
      cache = demoRecipes.map((r) => ({ ...r }));
      write(cache);
    } else if (read.statut === "corrompu") {
      // On n'écrase jamais une valeur illisible (elle reste récupérable à la
      // main dans le localStorage) : le carnet apparaît vide, et l'import JSON
      // permet de restaurer une sauvegarde.
      cache = [];
    } else {
      // Liste valide, même vide : un carnet volontairement vidé reste vide.
      cache = read.recipes;
      if (read.fromLegacy) write(cache); // pose la clé v3 migrée
    }
    return cache;
  }

  function persist(): void {
    if (cache) write(cache);
  }

  return {
    list() {
      return [...load()];
    },
    get(id) {
      return load().find((r) => r.id === id);
    },
    create(recipe) {
      const list = load();
      const created: Recipe = { ...recipe, id: recipe.id || newId() };
      list.push(created);
      persist();
      return created;
    },
    update(recipe) {
      const list = load();
      const i = list.findIndex((r) => r.id === recipe.id);
      if (i >= 0) {
        list[i] = recipe;
        persist();
      }
      return recipe;
    },
    remove(id) {
      const list = load();
      const i = list.findIndex((r) => r.id === id);
      if (i >= 0) {
        list.splice(i, 1);
        persist();
      }
    },
    replaceAll(recipes) {
      cache = recipes;
      persist();
    },
  };
}

/**
 * Copie d'une recette (« enregistrer comme variante ») : nouvel id, titre
 * suffixé « (copie) », compteurs remis à zéro, dates à maintenant.
 */
export function duplicateRecipe(r: Recipe, now: Date = new Date()): Recipe {
  const iso = now.toISOString();
  return {
    ...r,
    id: newId(),
    title: `${r.title} (copie)`,
    times_made: 0,
    last_made_at: null,
    created_at: iso,
    updated_at: iso,
  };
}

/** Taille max d'un fichier d'import : au-delà, on refuse (évite de bloquer le navigateur). */
const MAX_IMPORT_SIZE = 5_000_000; // 5 Mo

/**
 * Sérialise tout le carnet en JSON lisible (sauvegarde), avec une enveloppe de
 * version pour préparer les futures migrations de schéma.
 */
export function exportJSON(recipes: Recipe[]): string {
  return JSON.stringify(
    { version: 3, exported_at: new Date().toISOString(), recipes },
    null,
    2,
  );
}

function isNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

/**
 * Valide une recette importée et complète les champs optionnels manquants.
 * Lève une Error explicite (avec le numéro de recette) si un champ requis est
 * cassé — jamais d'import partiel silencieux.
 */
function validateRecipe(r: unknown, i: number): Recipe {
  const p = `Recette n°${i + 1}`;
  if (typeof r !== "object" || r === null) throw new Error(`${p} : objet attendu.`);
  // Schéma legacy (champs français v1/v2 + anciennes valeurs d'enum) → schéma anglais.
  const o = migrateLegacyFields(r) as Record<string, unknown>;
  if (typeof o.title !== "string" || o.title.trim() === "") {
    throw new Error(`${p} : titre manquant.`);
  }
  if (!Array.isArray(o.ingredients)) {
    throw new Error(`${p} : liste d'ingrédients manquante.`);
  }
  const ingredients: Ingredient[] = o.ingredients.map((ing, j) => {
    if (
      typeof ing !== "object" ||
      ing === null ||
      typeof (ing as Record<string, unknown>).name !== "string" ||
      (ing as Record<string, unknown>).name === ""
    ) {
      throw new Error(`${p}, ingrédient n°${j + 1} : nom manquant.`);
    }
    const g = ing as Record<string, unknown>;
    return {
      id: typeof g.id === "string" && g.id !== "" ? g.id : newIngredientId(),
      name: (g.name as string).trim(),
      quantity: g.quantity === null ? null : isNumber(g.quantity) ? g.quantity : null,
      unit: typeof g.unit === "string" ? g.unit : "",
    };
  });
  if (ingredients.length === 0) throw new Error(`${p} : au moins un ingrédient est requis.`);
  // Étapes : accepte le format courant (Step[]) et l'ancien v1 (string[] + legacy_step_durations).
  const rawSteps = o.steps;
  let steps: Step[];
  if (Array.isArray(rawSteps) && rawSteps.every((e) => typeof e === "string")) {
    const durations = Array.isArray(o.legacy_step_durations) ? o.legacy_step_durations : [];
    steps = (rawSteps as string[]).map((text, i) => {
      const d = durations[i];
      return {
        id: newId(),
        text: text.trim(),
        group: null,
        timer: typeof d === "number" && d > 0 ? Math.floor(d) : null,
      };
    });
  } else if (
    Array.isArray(rawSteps) &&
    rawSteps.every((e) => typeof e === "object" && e !== null && typeof (e as Step).text === "string")
  ) {
    steps = rawSteps.map((e) => {
      const g = e as Record<string, unknown>;
      const timer = g.timer;
      return {
        id: typeof g.id === "string" && g.id !== "" ? g.id : newId(),
        text: (g.text as string).trim(),
        group: typeof g.group === "string" && g.group.trim() !== "" ? g.group.trim() : null,
        timer: typeof timer === "number" && timer > 0 ? Math.floor(timer) : null,
      };
    });
  } else {
    throw new Error(`${p} : liste d'étapes manquante.`);
  }
  steps = steps.filter((e) => e.text !== "");
  if (steps.length === 0) throw new Error(`${p} : au moins une étape est requise.`);
  if (typeof o.category !== "string" || !CATEGORIES.some((c) => c.value === o.category)) {
    throw new Error(`${p} : catégorie inconnue.`);
  }
  if (typeof o.difficulty !== "string" || !(DIFFICULTIES as string[]).includes(o.difficulty)) {
    throw new Error(`${p} : difficulté inconnue.`);
  }
  const duration = (v: unknown) => (isNumber(v) && v >= 0 ? v : 0);
  const now = new Date().toISOString();
  return {
    id: typeof o.id === "string" && o.id !== "" ? o.id : newId(),
    title: o.title.trim(),
    ingredients,
    steps,
    category: o.category as Category,
    difficulty: o.difficulty as Difficulty,
    prep_time: duration(o.prep_time),
    cook_time: duration(o.cook_time),
    rest_time: duration(o.rest_time),
    servings: isNumber(o.servings) && o.servings > 0 ? Math.floor(o.servings) : 4,
    tips: typeof o.tips === "string" ? o.tips : "",
    note: isNumber(o.note) ? Math.max(0, Math.min(5, o.note)) : 0,
    favorite: o.favorite === true,
    source: typeof o.source === "string" ? o.source : "",
    times_made: duration(o.times_made),
    last_made_at: typeof o.last_made_at === "string" ? o.last_made_at : null,
    created_at: typeof o.created_at === "string" ? o.created_at : now,
    updated_at: typeof o.updated_at === "string" ? o.updated_at : now,
  };
}

/**
 * Parse un JSON de sauvegarde. Accepte l'enveloppe versionnée
 * `{ version: 3, recipes: [...] }` (et les anciennes enveloppes v1/v2, y compris
 * la clé française `recettes`), ainsi que l'ancien format (tableau nu).
 * Lève une Error explicite si le format est mauvais.
 */
export function importJSON(text: string): Recipe[] {
  if (text.length > MAX_IMPORT_SIZE) {
    throw new Error("Fichier trop volumineux (5 Mo max).");
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Ce fichier n'est pas du JSON valide.");
  }
  let list: unknown;
  if (Array.isArray(data)) {
    list = data; // ancien format : tableau nu
  } else if (typeof data === "object" && data !== null) {
    const env = data as { version?: unknown; recipes?: unknown; recettes?: unknown };
    const fromEnvelope = Array.isArray(env.recipes)
      ? env.recipes
      : Array.isArray(env.recettes)
        ? env.recettes
        : null;
    if (fromEnvelope !== null) {
      const version = env.version;
      // v1 = étapes en texte brut, v2 = étapes groupées, v3 = schéma anglais.
      if (version !== undefined && version !== 1 && version !== 2 && version !== 3) {
        throw new Error(`Version de sauvegarde inconnue (${String(version)}).`);
      }
      list = fromEnvelope;
    } else {
      throw new Error("Le fichier doit contenir une liste de recettes ou une sauvegarde Glouton.");
    }
  } else {
    throw new Error("Le fichier doit contenir une liste de recettes ou une sauvegarde Glouton.");
  }
  return (list as unknown[]).map((r, i) => validateRecipe(r, i));
}