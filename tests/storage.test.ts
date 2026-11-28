import { describe, it, expect, vi, afterEach } from "vitest";
import {
  creerDepotLocalStorage,
  dupliquerRecette,
  exporterJSON,
  importerJSON,
} from "../src/storage.ts";
import { etape } from "./testutils.ts";
import type { Recette } from "../src/types.ts";

const exemple: Recette = {
  id: "r1",
  titre: "Soupe de légumes",
  ingredients: [
    { id: "i1", nom: "carottes", quantite: 3, unite: "" },
    { id: "i2", nom: "sel", quantite: null, unite: "" },
  ],
  etapes: [etape("Éplucher"), etape("Faire cuire", null, 30)],
  difficulte: "facile",
  categorie: "plat",
  duree_preparation: 15,
  duree_cuisson: 30,
  temps_repos: 0,
  portions: 4,
  tips: "",
  note: 4,
  favori: true,
  source: "mamie",
  essais: 2,
  derniere_fois: "2026-11-01",
  cree_le: "2026-01-01T00:00:00.000Z",
  modifie_le: "2026-01-02T00:00:00.000Z",
};

describe("exporterJSON / importerJSON", () => {
  it("roundtrip : exporter puis importer rend la même liste", () => {
    const relu = importerJSON(exporterJSON([exemple]));
    expect(relu).toEqual([exemple]);
  });

  it("l'export porte une enveloppe versionnée (v2 = étapes groupées)", () => {
    const data = JSON.parse(exporterJSON([]));
    expect(data.version).toBe(2);
    expect(Array.isArray(data.recettes)).toBe(true);
  });

  it("conserve groupes et minuteurs d'étapes dans l'export v2", () => {
    const groupee: Recette = {
      ...exemple,
      etapes: [etape("Pétrir.", "La pâte", 10), etape("Laisser lever.", "La pâte"), etape("Cuire.")],
    };
    const [relu] = importerJSON(exporterJSON([groupee]));
    expect(relu.etapes).toEqual(groupee.etapes);
  });

  it("accepte l'ancien format v1 (étapes en texte + durees_etapes) à l'import", () => {
    const ancienne = {
      titre: "Soupe",
      ingredients: [{ nom: "eau" }],
      etapes: ["Éplucher", "Faire cuire"],
      durees_etapes: [null, 30],
      categorie: "plat",
      difficulte: "facile",
    };
    const [r] = importerJSON(JSON.stringify([ancienne]));
    expect(r.etapes).toHaveLength(2);
    expect(r.etapes[0]).toMatchObject({ texte: "Éplucher", groupe: null, minuteur: null });
    expect(r.etapes[1]).toMatchObject({ texte: "Faire cuire", groupe: null, minuteur: 30 });
  });

  it("accepte l'ancien format (tableau nu) pour la rétrocompatibilité", () => {
    expect(importerJSON(JSON.stringify([exemple]))).toEqual([exemple]);
  });

  it("rejette un JSON invalide", () => {
    expect(() => importerJSON("pas du json")).toThrow("JSON valide");
  });

  it("rejette une structure inattendue", () => {
    expect(() => importerJSON('{"foo": 1}')).toThrow("liste de recettes");
  });

  it("rejette une version de sauvegarde inconnue", () => {
    expect(() => importerJSON(JSON.stringify({ version: 99, recettes: [] }))).toThrow(
      "Version de sauvegarde inconnue",
    );
  });

  it("rejette une recette sans titre, avec son numéro", () => {
    const cassée = { ...exemple, titre: "" };
    expect(() => importerJSON(JSON.stringify([cassée]))).toThrow("Recette n°1");
  });

  it("rejette une recette sans ingrédient nommé", () => {
    const cassée = { ...exemple, ingredients: [{ nom: "" }] };
    expect(() => importerJSON(JSON.stringify([cassée]))).toThrow("ingrédient");
  });

  it("rejette une catégorie inconnue", () => {
    const cassée = { ...exemple, categorie: "bidule" };
    expect(() => importerJSON(JSON.stringify([cassée]))).toThrow("catégorie");
  });

  it("rejette un fichier trop volumineux", () => {
    expect(() => importerJSON(" ".repeat(6_000_000))).toThrow("trop volumineux");
  });

  it("duplique avec un nouvel id, « (copie) » et compteurs remis à zéro", () => {
    const copie = dupliquerRecette(exemple, new Date("2026-11-27T12:00:00.000Z"));
    expect(copie.id).not.toBe(exemple.id);
    expect(copie.titre).toBe("Soupe de légumes (copie)");
    expect(copie.essais).toBe(0);
    expect(copie.derniere_fois).toBeNull();
    expect(copie.ingredients).toEqual(exemple.ingredients);
    expect(copie.etapes).toEqual(exemple.etapes);
    expect(copie.cree_le).toBe("2026-11-27T12:00:00.000Z");
  });

  it("complète les champs optionnels manquants avec des défauts sûrs", () => {
    const minimale = {
      titre: "Soupe",
      ingredients: [{ nom: "eau" }],
      etapes: ["chauffer"],
      categorie: "plat",
      difficulte: "facile",
    };
    const [r] = importerJSON(JSON.stringify([minimale]));
    expect(r.titre).toBe("Soupe");
    expect(r.portions).toBe(4);
    expect(r.note).toBe(0);
    expect(r.favori).toBe(false);
    expect(r.ingredients[0].quantite).toBeNull();
    expect(r.ingredients[0].id).toBeTruthy();
    expect(r.id).toBeTruthy();
    expect(r.etapes[0].texte).toBe("chauffer");
  });
});

describe("migration localStorage v1 → v2 (étapes groupées)", () => {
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

  it("lit l'ancienne clé v1, convertit les étapes et pose la clé v2", () => {
    vi.stubGlobal("localStorage", mockLocalStorage());
    const ancienne = [
      {
        id: "r1",
        titre: "Soupe",
        ingredients: [{ id: "i1", nom: "eau", quantite: 1, unite: "l" }],
        etapes: ["Éplucher", "Faire cuire"],
        durees_etapes: [null, 30],
        categorie: "plat",
        difficulte: "facile",
      },
    ];
    localStorage.setItem("glouton.recettes.v1", JSON.stringify(ancienne));

    const depot = creerDepotLocalStorage();
    const liste = depot.lister();

    expect(liste).toHaveLength(1);
    expect(liste[0].etapes).toHaveLength(2);
    expect(liste[0].etapes[0]).toMatchObject({ texte: "Éplucher", groupe: null, minuteur: null });
    expect(liste[0].etapes[1]).toMatchObject({ texte: "Faire cuire", groupe: null, minuteur: 30 });
    expect(liste[0].etapes[0].id).toBeTruthy();
    // La clé v2 est écrite (migration posée), l'ancienne clé laissée telle quelle.
    expect(localStorage.getItem("glouton.recettes.v2")).toBeTruthy();
    expect(localStorage.getItem("glouton.recettes.v1")).toBeTruthy();
  });

  it("préfère la clé v2 quand les deux existent", () => {
    vi.stubGlobal("localStorage", mockLocalStorage());
    localStorage.setItem(
      "glouton.recettes.v1",
      JSON.stringify([{ ...recetteAncienne(), titre: "Ancienne" }]),
    );
    localStorage.setItem(
      "glouton.recettes.v2",
      JSON.stringify([{ ...recetteAncienne(), id: "r2", titre: "Nouvelle", etapes: ["a"] }]),
    );
    const depot = creerDepotLocalStorage();
    expect(depot.lister().map((r) => r.titre)).toEqual(["Nouvelle"]);
  });
});

function recetteAncienne() {
  return {
    id: "r1",
    titre: "Soupe",
    ingredients: [{ id: "i1", nom: "eau", quantite: 1, unite: "l" }],
    etapes: ["chauffer"],
    categorie: "plat",
    difficulte: "facile",
  };
}
