import type { Etape, Recette } from "../src/types.ts";

let n = 0;

/** Fabrique une étape de test. */
export function etape(texte: string, groupe: string | null = null, minuteur: number | null = null): Etape {
  n += 1;
  return { id: `e${n}`, texte, groupe, minuteur };
}

/** Fabrique une recette de test complète. */
export function recetteTest(id: string, overrides: Partial<Recette> = {}): Recette {
  return {
    id,
    titre: id,
    ingredients: [{ id: "i1", nom: "eau", quantite: 1, unite: "l" }],
    etapes: [etape("chauffer")],
    difficulte: "facile",
    categorie: "plat",
    duree_preparation: 5,
    duree_cuisson: 0,
    temps_repos: 0,
    portions: 2,
    tips: "",
    note: 0,
    favori: false,
    source: "",
    essais: 0,
    derniere_fois: null,
    cree_le: "2026-01-01T00:00:00.000Z",
    modifie_le: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}
