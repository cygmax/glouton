import { describe, it, expect } from "vitest";
import { dupliquerRecette, exporterJSON, importerJSON } from "../storage.ts";
import type { Recette } from "../types.ts";

const exemple: Recette = {
  id: "r1",
  titre: "Soupe de légumes",
  ingredients: [
    { id: "i1", nom: "carottes", quantite: 3, unite: "" },
    { id: "i2", nom: "sel", quantite: null, unite: "" },
  ],
  etapes: ["Éplucher", "Faire cuire"],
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

  it("l'export porte une enveloppe versionnée", () => {
    const data = JSON.parse(exporterJSON([]));
    expect(data.version).toBe(1);
    expect(Array.isArray(data.recettes)).toBe(true);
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
  });
});
