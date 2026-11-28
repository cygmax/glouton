export type Difficulte = "facile" | "moyen" | "difficile";

export type Categorie =
  | "aperitif"
  | "entree"
  | "plat"
  | "accompagnement"
  | "dessert"
  | "patisserie"
  | "boisson"
  | "petit-dejeuner";

export type Ingredient = {
  id: string;
  nom: string;
  /** null = "à volonté" (sel, poivre, cacao…) */
  quantite: number | null;
  /** "g", "cl", "c. à s.", "" (pièce) */
  unite: string;
};

export type Etape = {
  id: string;
  texte: string;
  /** Titre du groupe (ex. « La farce ») ; null = étape hors groupe.
   *  Les étapes consécutives partageant le même titre forment un groupe. */
  groupe: string | null;
  /** Minuteur de l'étape en minutes ; null = pas de minuteur. */
  minuteur: number | null;
};

export type Recette = {
  id: string;
  titre: string;
  ingredients: Ingredient[];
  etapes: Etape[];
  difficulte: Difficulte;
  categorie: Categorie;
  duree_preparation: number;
  duree_cuisson: number;
  temps_repos: number;
  portions: number;
  tips: string;
  note: number;
  favori: boolean;
  source: string;
  essais: number;
  derniere_fois: string | null;
  cree_le: string;
  modifie_le: string;
};

/** Une entrée du journal de cuisine : la recette a été faite à cette date. */
export type Essai = {
  id: string;
  recette_id: string;
  /** date locale yyyy-MM-dd */
  date: string;
  commentaire: string;
};

export const CATEGORIES: { value: Categorie; label: string }[] = [
  { value: "aperitif", label: "Apéritif" },
  { value: "entree", label: "Entrée" },
  { value: "plat", label: "Plat" },
  { value: "accompagnement", label: "Accompagnement" },
  { value: "dessert", label: "Dessert" },
  { value: "patisserie", label: "Pâtisserie" },
  { value: "boisson", label: "Boisson" },
  { value: "petit-dejeuner", label: "Petit-déjeuner" },
];

export const DIFFICULTES: Difficulte[] = ["facile", "moyen", "difficile"];

const CATEGORIE_LABELS: Record<Categorie, string> = Object.fromEntries(
  CATEGORIES.map((c) => [c.value, c.label]),
) as Record<Categorie, string>;

export function labelCategorie(c: Categorie): string {
  return CATEGORIE_LABELS[c] ?? c;
}

export const UNITES = ["", "g", "kg", "ml", "cl", "l", "c. à c.", "c. à s.", "pincée", "tranche"];