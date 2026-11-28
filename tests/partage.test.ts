import { describe, it, expect } from "vitest";
import { nomFichierRecette, recetteEnTexte } from "../src/lib/partage.ts";
import { etape } from "./testutils.ts";
import type { Recette } from "../src/types.ts";

const r: Recette = {
  id: "r1",
  titre: "Tarte au citron meringuée",
  ingredients: [
    { id: "i1", nom: "sucre", quantite: 150, unite: "g" },
    { id: "i2", nom: "sel", quantite: null, unite: "" },
  ],
  etapes: [etape("Cuire la pâte.", null, 20), etape("Garnir et enfourner.")],
  difficulte: "moyen",
  categorie: "patisserie",
  duree_preparation: 40,
  duree_cuisson: 30,
  temps_repos: 0,
  portions: 8,
  tips: "Zester deux citrons.",
  note: 5,
  favori: true,
  source: "Mamie",
  essais: 4,
  derniere_fois: null,
  cree_le: "2026-01-01T00:00:00.000Z",
  modifie_le: "2026-01-01T00:00:00.000Z",
};

describe("recetteEnTexte", () => {
  it("contient le titre, les métadonnées et les étapes numérotées", () => {
    const t = recetteEnTexte(r);
    expect(t).toContain("Tarte au citron meringuée");
    expect(t).toContain("Pâtisserie");
    expect(t).toContain("moyen");
    expect(t).toContain("1 h 10");
    expect(t).toContain("pour 8 personnes");
    expect(t).toContain("★ 5/5");
    expect(t).toContain("1. Cuire la pâte.");
    expect(t).toContain("2. Garnir et enfourner.");
    expect(t).toContain("Astuce : Zester deux citrons.");
    expect(t).toContain("Source : Mamie");
  });

  it("met les quantités à l'échelle selon les portions demandées", () => {
    const t = recetteEnTexte(r, 4); // 8 -> 4 = moitié
    expect(t).toContain("sucre — 75 g");
    expect(t).toContain("pour 4 personnes");
    expect(t).toContain("sel — à volonté");
  });

  it("retombe sur les portions de la recette sans argument", () => {
    expect(recetteEnTexte(r)).toContain("sucre — 150 g");
  });

  it("affiche un titre par groupe quand les étapes sont rangées", () => {
    const groupee: Recette = {
      ...r,
      etapes: [
        etape("Pétrir.", "La pâte"),
        etape("Laisser lever.", "La pâte"),
        etape("Étaler la farce.", "La farce"),
        etape("Souffler."), // sans groupe : pas de titre
      ],
    };
    const t = recetteEnTexte(groupee);
    expect(t).toContain("La pâte :");
    expect(t).toContain("La farce :");
    expect(t).toContain("1. Pétrir.");
    expect(t).toContain("2. Laisser lever.");
    expect(t).toContain("3. Étaler la farce.");
    expect(t).toContain("4. Souffler.");
    // Un seul titre même pour deux étapes consécutives du même groupe.
    expect(t.match(/La pâte :/g)).toHaveLength(1);
  });
});

describe("nomFichierRecette", () => {
  it("produit un slug propre", () => {
    expect(nomFichierRecette(r)).toBe("recette-tarte-au-citron-meringuee.json");
  });
  it("gère un titre vide", () => {
    expect(nomFichierRecette({ ...r, titre: "???" })).toBe("recette-sans-titre.json");
  });
});
