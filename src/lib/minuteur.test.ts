import { describe, it, expect } from "vitest";
import { dureeEtape, formaterCompteARebours } from "./minuteur.ts";
import type { Recette } from "../types.ts";

function recette(durees?: (number | null)[]): Recette {
  return {
    id: "r1",
    titre: "Test",
    ingredients: [],
    etapes: ["a", "b", "c"],
    ...(durees ? { durees_etapes: durees } : {}),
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
    cree_le: "",
    modifie_le: "",
  };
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
