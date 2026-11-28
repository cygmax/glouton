import { describe, it, expect } from "vitest";
import { normaliser, correspondRecherche } from "../src/lib/recherche.ts";
import { etape } from "./testutils.ts";

describe("normaliser", () => {
  it("supprime les accents et passe en minuscules", () => {
    expect(normaliser("Bœuf bourguignon")).toBe("boeuf bourguignon");
    expect(normaliser("CRÈME brûlée")).toBe("creme brulee");
    expect(normaliser("pâte sablée")).toBe("pate sablee");
  });

  it("développe les ligatures œ et æ", () => {
    expect(normaliser("œuf")).toBe("oeuf");
    expect(normaliser("cæcum")).toBe("caecum");
  });
});

describe("correspondRecherche", () => {
  const recette = {
    titre: "Bœuf bourguignon de mamie",
    ingredients: [{ nom: "carottes" }, { nom: "vin rouge" }],
    etapes: [etape("Laisser mijoter 2 h 30 à feu très doux.")],
    tips: "Meilleur réchauffé.",
  };

  it("trouve sans accent quand le texte en a", () => {
    expect(correspondRecherche("boeuf", recette)).toBe(true);
    expect(correspondRecherche("BOEUF", recette)).toBe(true);
  });

  it("trouve avec accent quand le texte n'en a pas besoin", () => {
    expect(correspondRecherche("bœuf", recette)).toBe(true);
  });

  it("cherche aussi dans ingrédients, étapes et tips", () => {
    expect(correspondRecherche("carotte", recette)).toBe(true);
    expect(correspondRecherche("mijoter", recette)).toBe(true);
    expect(correspondRecherche("réchauffé", recette)).toBe(true);
  });

  it("renvoie true pour une requête vide", () => {
    expect(correspondRecherche("   ", recette)).toBe(true);
  });

  it("renvoie false quand rien ne correspond", () => {
    expect(correspondRecherche("chocolat", recette)).toBe(false);
  });
});