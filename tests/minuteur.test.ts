import { describe, it, expect } from "vitest";
import { dureeEtape, formaterCompteARebours } from "../src/lib/minuteur.ts";
import { etape, recetteTest } from "./testutils.ts";
import type { Recette } from "../src/types.ts";

function recette(minuteurs?: (number | null)[]): Recette {
  const textes = ["a", "b", "c"];
  return recetteTest("r1", {
    ingredients: [],
    etapes: textes.map((t, i) => etape(t, null, minuteurs?.[i] ?? null)),
  });
}

describe("dureeEtape", () => {
  it("renvoie la durée de l'étape si elle est positive", () => {
    expect(dureeEtape(recette([20, null, 150]), 2)).toBe(150);
  });
  it("renvoie null sans minuteur, sans tableau, ou valeur nulle/négative", () => {
    expect(dureeEtape(recette([20, null]), 1)).toBeNull();
    expect(dureeEtape(recette(), 0)).toBeNull();
    expect(dureeEtape(recette([0, -5]), 0)).toBeNull();
    expect(dureeEtape(recette([10]), 5)).toBeNull(); // index hors limites
  });
});

describe("formaterCompteARebours", () => {
  it("formate en m:ss sous une heure", () => {
    expect(formaterCompteARebours(0)).toBe("0:00");
    expect(formaterCompteARebours(5)).toBe("0:05");
    expect(formaterCompteARebours(65)).toBe("1:05");
    expect(formaterCompteARebours(599)).toBe("9:59");
  });
  it("formate en h:mm:ss au-delà d'une heure", () => {
    expect(formaterCompteARebours(3600)).toBe("1:00:00");
    expect(formaterCompteARebours(3661)).toBe("1:01:01");
  });
  it("ne descend jamais sous zéro et arrondit", () => {
    expect(formaterCompteARebours(-10)).toBe("0:00");
    expect(formaterCompteARebours(65.6)).toBe("1:06");
  });
});
