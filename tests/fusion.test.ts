import { describe, it, expect } from "vitest";
import { fusionnerRecettes } from "../src/lib/fusion.ts";
import { etape } from "./testutils.ts";
import type { Recette } from "../src/types.ts";

function r(id: string, titre: string, modifieLe = "2026-01-01T00:00:00.000Z"): Recette {
  return {
    id,
    titre,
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
    modifie_le: modifieLe,
  };
}

describe("fusionnerRecettes", () => {
  it("ajoute les recettes inconnues sans toucher aux existantes", () => {
    const { resultat, ajoutes, doublons } = fusionnerRecettes([r("a", "Soupe")], [r("b", "Tarte")]);
    expect(ajoutes).toBe(1);
    expect(doublons).toBe(0);
    expect(resultat.map((x) => x.id).sort()).toEqual(["a", "b"]);
  });

  it("ignore les doublons par titre normalisé (accents/casse)", () => {
    const { resultat, ajoutes, doublons } = fusionnerRecettes(
      [r("a", "Bœuf bourguignon")],
      [r("b", "BOEUF BOURGUIGNON")],
    );
    expect(ajoutes).toBe(0);
    expect(doublons).toBe(1);
    expect(resultat).toHaveLength(1);
    expect(resultat[0].id).toBe("a"); // l'existante est conservée
  });

  it("même id + importée plus récente → mise à jour (dernier modifié gagne)", () => {
    const { resultat, misesAJour, doublons } = fusionnerRecettes(
      [r("a", "Soupe", "2026-01-01T00:00:00.000Z")],
      [r("a", "Soupe améliorée", "2026-06-01T00:00:00.000Z")],
    );
    expect(misesAJour).toBe(1);
    expect(doublons).toBe(0);
    expect(resultat).toHaveLength(1);
    expect(resultat[0].titre).toBe("Soupe améliorée");
  });

  it("même id mais importée plus ancienne → doublon ignoré", () => {
    const { resultat, misesAJour, doublons } = fusionnerRecettes(
      [r("a", "Soupe", "2026-06-01T00:00:00.000Z")],
      [r("a", "Soupe", "2026-01-01T00:00:00.000Z")],
    );
    expect(misesAJour).toBe(0);
    expect(doublons).toBe(1);
    expect(resultat[0].modifie_le).toBe("2026-06-01T00:00:00.000Z");
  });

  it("deux importées identiques entre elles : la seconde est un doublon", () => {
    const { ajoutes, doublons } = fusionnerRecettes([], [r("x", "Tarte"), r("x", "Tarte")]);
    expect(ajoutes).toBe(1);
    expect(doublons).toBe(1);
  });

  it("ne modifie pas le tableau d'entrée", () => {
    const actuelles = [r("a", "Soupe")];
    fusionnerRecettes(actuelles, [r("b", "Tarte")]);
    expect(actuelles).toHaveLength(1);
  });
});
