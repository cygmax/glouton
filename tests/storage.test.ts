import { describe, it, expect, vi, afterEach } from "vitest";
import {
  createLocalStorageStore,
  duplicateRecipe,
  exportJSON,
  importJSON,
} from "../src/storage.ts";
import { step } from "./testutils.ts";
import type { Recipe } from "../src/types.ts";

const example: Recipe = {
  id: "r1",
  title: "Soupe de légumes",
  ingredients: [
    { id: "i1", name: "carottes", quantity: 3, unit: "" },
    { id: "i2", name: "sel", quantity: null, unit: "" },
  ],
  steps: [step("Éplucher"), step("Faire cuire", null, 30)],
  difficulty: "easy",
  category: "main",
  prep_time: 15,
  cook_time: 30,
  rest_time: 0,
  servings: 4,
  tips: "",
  note: 4,
  favorite: true,
  source: "mamie",
  times_made: 2,
  last_made_at: "2026-11-01",
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-02T00:00:00.000Z",
};

describe("exporterJSON / importerJSON", () => {
  it("roundtrip : exporter puis importer rend la même liste", () => {
    const reread = importJSON(exportJSON([example]));
    expect(reread).toEqual([example]);
  });

  it("l'export porte une enveloppe versionnée v3 (schéma anglais)", () => {
    const data = JSON.parse(exportJSON([]));
    expect(data.version).toBe(3);
    expect(Array.isArray(data.recipes)).toBe(true);
    expect(typeof data.exported_at).toBe("string");
  });

  it("conserve groupes et minuteurs d'étapes dans l'export", () => {
    const grouped: Recipe = {
      ...example,
      steps: [step("Pétrir.", "La pâte", 10), step("Laisser lever.", "La pâte"), step("Cuire.")],
    };
    const [reread] = importJSON(exportJSON([grouped]));
    expect(reread.steps).toEqual(grouped.steps);
  });

  it("accepte l'ancien format v1 français (titre/etapes/durees_etapes/categorie/difficulte) à l'import", () => {
    // Clés françaises historiques, volontairement en dur (test de rétrocompatibilité).
    const old = {
      titre: "Soupe",
      ingredients: [{ nom: "eau" }],
      etapes: ["Éplucher", "Faire cuire"],
      durees_etapes: [null, 30],
      categorie: "plat",
      difficulte: "facile",
    };
    const [r] = importJSON(JSON.stringify([old]));
    expect(r.title).toBe("Soupe");
    expect(r.category).toBe("main");
    expect(r.difficulty).toBe("easy");
    expect(r.ingredients[0].name).toBe("eau");
    expect(r.steps).toHaveLength(2);
    expect(r.steps[0]).toMatchObject({ text: "Éplucher", group: null, timer: null });
    expect(r.steps[1]).toMatchObject({ text: "Faire cuire", group: null, timer: 30 });
  });

  it("accepte l'ancienne enveloppe v2 française (clé recettes) à l'import", () => {
    const old = {
      version: 2,
      recettes: [
        {
          titre: "Soupe",
          ingredients: [{ nom: "eau" }],
          etapes: ["chauffer"],
          categorie: "plat",
          difficulte: "facile",
        },
      ],
    };
    const [r] = importJSON(JSON.stringify(old));
    expect(r.title).toBe("Soupe");
    expect(r.category).toBe("main");
  });

  it("accepte l'ancien format (tableau nu) pour la rétrocompatibilité", () => {
    expect(importJSON(JSON.stringify([example]))).toEqual([example]);
  });

  it("rejette un JSON invalide", () => {
    expect(() => importJSON("pas du json")).toThrow("JSON valide");
  });

  it("rejette une structure inattendue", () => {
    expect(() => importJSON('{"foo": 1}')).toThrow("liste de recettes");
  });

  it("rejette une version de sauvegarde inconnue", () => {
    expect(() => importJSON(JSON.stringify({ version: 99, recipes: [] }))).toThrow(
      "Version de sauvegarde inconnue",
    );
  });

  it("rejette une recette sans titre, avec son numéro", () => {
    const cassée = { ...example, title: "" };
    expect(() => importJSON(JSON.stringify([cassée]))).toThrow("Recette n°1");
  });

  it("rejette une recette sans ingrédient nommé", () => {
    const cassée = { ...example, ingredients: [{ name: "" }] };
    expect(() => importJSON(JSON.stringify([cassée]))).toThrow("ingrédient");
  });

  it("rejette une catégorie inconnue", () => {
    const cassée = { ...example, category: "bidule" };
    expect(() => importJSON(JSON.stringify([cassée]))).toThrow("catégorie");
  });

  it("rejette un fichier trop volumineux", () => {
    expect(() => importJSON(" ".repeat(6_000_000))).toThrow("trop volumineux");
  });

  it("duplique avec un nouvel id, « (copie) » et compteurs remis à zéro", () => {
    const copy = duplicateRecipe(example, new Date("2026-11-27T12:00:00.000Z"));
    expect(copy.id).not.toBe(example.id);
    expect(copy.title).toBe("Soupe de légumes (copie)");
    expect(copy.times_made).toBe(0);
    expect(copy.last_made_at).toBeNull();
    expect(copy.ingredients).toEqual(example.ingredients);
    expect(copy.steps).toEqual(example.steps);
    expect(copy.created_at).toBe("2026-11-27T12:00:00.000Z");
  });

  it("complète les champs optionnels manquants avec des défauts sûrs", () => {
    const minimale = {
      title: "Soupe",
      ingredients: [{ name: "eau" }],
      steps: ["chauffer"],
      category: "main",
      difficulty: "easy",
    };
    const [r] = importJSON(JSON.stringify([minimale]));
    expect(r.title).toBe("Soupe");
    expect(r.servings).toBe(4);
    expect(r.note).toBe(0);
    expect(r.favorite).toBe(false);
    expect(r.ingredients[0].quantity).toBeNull();
    expect(r.ingredients[0].id).toBeTruthy();
    expect(r.id).toBeTruthy();
    expect(r.steps[0].text).toBe("chauffer");
  });
});

describe("migration localStorage (clés françaises v1/v2 → clé v3, schéma anglais)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function mockLocalStorage(): Storage {
    const m = new Map<string, string>();
    return {
      getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
      setItem: (k: string, v: string) => void m.set(k, String(v)),
      removeItem: (k: string) => void m.delete(k),
      clear: () => m.clear(),
      key: (i: number) => [...m.keys()][i] ?? null,
      get length() {
        return m.size;
      },
    } as Storage;
  }

  it("lit l'ancienne clé v2 (schéma français), migre les champs/enum et pose la clé v3", () => {
    vi.stubGlobal("localStorage", mockLocalStorage());
    // Données historiques en français : champs v2 + valeurs d'enum v2 + étapes en texte (v1).
    const old = [
      {
        id: "r1",
        titre: "Soupe",
        ingredients: [{ id: "i1", nom: "eau", quantite: 1, unite: "l" }],
        etapes: ["Éplucher", "Faire cuire"],
        durees_etapes: [null, 30],
        categorie: "plat",
        difficulte: "facile",
        portions: 4,
      },
    ];
    localStorage.setItem("glouton.recettes.v2", JSON.stringify(old));

    const store = createLocalStorageStore();
    const list = store.list();

    expect(list).toHaveLength(1);
    expect(list[0].title).toBe("Soupe");
    expect(list[0].category).toBe("main");
    expect(list[0].difficulty).toBe("easy");
    expect(list[0].servings).toBe(4);
    expect(list[0].ingredients[0].name).toBe("eau");
    expect(list[0].steps).toHaveLength(2);
    expect(list[0].steps[0]).toMatchObject({ text: "Éplucher", group: null, timer: null });
    expect(list[0].steps[1]).toMatchObject({ text: "Faire cuire", group: null, timer: 30 });
    expect(list[0].steps[0].id).toBeTruthy();
    // La clé v3 est écrite (migration posée), l'ancienne clé laissée telle quelle.
    expect(localStorage.getItem("glouton.recipes.v3")).toBeTruthy();
    expect(localStorage.getItem("glouton.recettes.v2")).toBeTruthy();
  });

  it("préfère la clé v3 quand les deux existent", () => {
    vi.stubGlobal("localStorage", mockLocalStorage());
    localStorage.setItem(
      "glouton.recettes.v2",
      JSON.stringify([{ ...legacyRecipe(), titre: "Ancienne" }]),
    );
    localStorage.setItem(
      "glouton.recipes.v3",
      JSON.stringify([{ ...legacyRecipe(), id: "r2", title: "Nouvelle", steps: ["a"] }]),
    );
    const store = createLocalStorageStore();
    expect(store.list().map((r) => r.title)).toEqual(["Nouvelle"]);
  });
});

/** Recette au schéma français v2 (champs + enum français, étapes en texte pour v1). */
function legacyRecipe() {
  return {
    id: "r1",
    titre: "Soupe",
    ingredients: [{ id: "i1", nom: "eau", quantite: 1, unite: "l" }],
    etapes: ["chauffer"],
    categorie: "plat",
    difficulte: "facile",
  };
}
