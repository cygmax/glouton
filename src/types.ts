export type Difficulty = "easy" | "medium" | "hard";

export type Category =
  | "appetizer"
  | "starter"
  | "main"
  | "side"
  | "dessert"
  | "pastry"
  | "drink"
  | "breakfast";

export type Ingredient = {
  id: string;
  name: string;
  /** null = "à volonté" (sel, poivre, cacao…) */
  quantity: number | null;
  /** "g", "cl", "c. à s.", "" (pièce) */
  unit: string;
};

export type Step = {
  id: string;
  text: string;
  /** Titre du groupe (ex. « La farce ») ; null = étape hors groupe.
   *  Les étapes consécutives partageant le même titre forment un groupe. */
  group: string | null;
  /** Minuteur de l'étape en minutes ; null = pas de minuteur. */
  timer: number | null;
};

export type Recipe = {
  id: string;
  title: string;
  ingredients: Ingredient[];
  steps: Step[];
  difficulty: Difficulty;
  category: Category;
  prep_time: number;
  cook_time: number;
  rest_time: number;
  servings: number;
  tips: string;
  note: number;
  favorite: boolean;
  source: string;
  times_made: number;
  last_made_at: string | null;
  created_at: string;
  updated_at: string;
};

/** Une entrée du journal de cuisine : la recette a été faite à cette date. */
export type JournalEntry = {
  id: string;
  recipe_id: string;
  /** date locale yyyy-MM-dd */
  date: string;
  comment: string;
};

export const CATEGORIES: { value: Category; label: string }[] = [
  { value: "appetizer", label: "Apéritif" },
  { value: "starter", label: "Entrée" },
  { value: "main", label: "Plat" },
  { value: "side", label: "Accompagnement" },
  { value: "dessert", label: "Dessert" },
  { value: "pastry", label: "Pâtisserie" },
  { value: "drink", label: "Boisson" },
  { value: "breakfast", label: "Petit-déjeuner" },
];

export const DIFFICULTIES: Difficulty[] = ["easy", "medium", "hard"];

/** Anciennes valeurs françaises (données stockées v2, exports v2) → valeur anglaise. */
export const LEGACY_CATEGORY: Record<string, Category> = {
  aperitif: "appetizer",
  entree: "starter",
  plat: "main",
  accompagnement: "side",
  dessert: "dessert",
  patisserie: "pastry",
  boisson: "drink",
  "petit-dejeuner": "breakfast",
};

/** Idem pour les difficultés. */
export const LEGACY_DIFFICULTY: Record<string, Difficulty> = {
  facile: "easy",
  moyen: "medium",
  difficile: "hard",
};

const CATEGORY_LABELS: Record<Category, string> = Object.fromEntries(
  CATEGORIES.map((c) => [c.value, c.label]),
) as Record<Category, string>;

export function categoryLabel(c: Category): string {
  return CATEGORY_LABELS[c] ?? c;
}

const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  easy: "Facile",
  medium: "Moyen",
  hard: "Difficile",
};

/** Label français affiché dans l'UI (la valeur stockée est en anglais). */
export function difficultyLabel(d: Difficulty): string {
  return DIFFICULTY_LABELS[d] ?? d;
}

export const UNITS = ["", "g", "kg", "ml", "cl", "l", "c. à c.", "c. à s.", "pincée", "tranche"];