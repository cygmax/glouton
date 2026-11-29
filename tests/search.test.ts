import { describe, it, expect } from "vitest";
import { normalize, matchesSearch } from "../src/lib/search.ts";
import { step } from "./testutils.ts";

describe("normaliser", () => {
  it("supprime les accents et passe en minuscules", () => {
    expect(normalize("Bœuf bourguignon")).toBe("boeuf bourguignon");
    expect(normalize("CRÈME brûlée")).toBe("creme brulee");
    expect(normalize("pâte sablée")).toBe("pate sablee");
  });

  it("développe les ligatures œ et æ", () => {
    expect(normalize("œuf")).toBe("oeuf");
    expect(normalize("cæcum")).toBe("caecum");
  });
});

describe("correspondRecherche", () => {
  const recipe = {
    title: "Bœuf bourguignon de mamie",
    ingredients: [{ name: "carottes" }, { name: "vin rouge" }],
    steps: [step("Laisser mijoter 2 h 30 à feu très doux.")],
    tips: "Meilleur réchauffé.",
  };

  it("trouve sans accent quand le texte en a", () => {
    expect(matchesSearch("boeuf", recipe)).toBe(true);
    expect(matchesSearch("BOEUF", recipe)).toBe(true);
  });

  it("trouve avec accent quand le texte n'en a pas besoin", () => {
    expect(matchesSearch("bœuf", recipe)).toBe(true);
  });

  it("cherche aussi dans ingrédients, étapes et tips", () => {
    expect(matchesSearch("carotte", recipe)).toBe(true);
    expect(matchesSearch("mijoter", recipe)).toBe(true);
    expect(matchesSearch("réchauffé", recipe)).toBe(true);
  });

  it("renvoie true pour une requête vide", () => {
    expect(matchesSearch("   ", recipe)).toBe(true);
  });

  it("renvoie false quand rien ne correspond", () => {
    expect(matchesSearch("chocolat", recipe)).toBe(false);
  });
});