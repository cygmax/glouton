import { describe, it, expect } from "vitest";
import {
  ajouterEssai,
  essaisParMois,
  modifierEssai,
  retirerEssai,
  synchroniserDepuisRecettes,
} from "../src/lib/journal.ts";
import type { Essai, Recette } from "../src/types.ts";
import { etape } from "./testutils.ts";

function essai(id: string, recetteId: string, date: string): Essai {
  return { id, recette_id: recetteId, date, commentaire: "" };
}

function recettePartielle(id: string, essais: number, derniereFois: string | null): Recette {
  return {
    id,
    titre: id,
    ingredients: [],
    etapes: [etape("x")],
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
    essais,
    derniere_fois: derniereFois,
    cree_le: "2026-01-01T00:00:00.000Z",
    modifie_le: "2026-01-01T00:00:00.000Z",
  };
}

describe("ajouterEssai / retirerEssai / modifierEssai", () => {
  it("ajoute avec un id généré", () => {
    const j = ajouterEssai([], { recette_id: "r1", date: "2026-11-15", commentaire: "top" });
    expect(j).toHaveLength(1);
    expect(j[0].id).toBeTruthy();
    expect(j[0].commentaire).toBe("top");
  });
  it("retire et modifie sans toucher aux autres", () => {
    let j = [essai("e1", "r1", "2026-11-15"), essai("e2", "r2", "2026-11-16")];
    j = modifierEssai(j, "e1", "raté la cuisson");
    expect(j.find((e) => e.id === "e1")?.commentaire).toBe("raté la cuisson");
    j = retirerEssai(j, "e1");
    expect(j.map((e) => e.id)).toEqual(["e2"]);
  });
});

describe("synchroniserDepuisRecettes", () => {
  it("crée une entrée pour une recette avec essais mais sans entrée journal", () => {
    const j = synchroniserDepuisRecettes([], [recettePartielle("r1", 3, "2026-11-15")]);
    expect(j).toHaveLength(1);
    expect(j[0].recette_id).toBe("r1");
    expect(j[0].date).toBe("2026-11-15");
  });
  it("est idempotent et ignore les recettes jamais faites", () => {
    const j1 = synchroniserDepuisRecettes([], [recettePartielle("r1", 3, "2026-11-15")]);
    const j2 = synchroniserDepuisRecettes(j1, [recettePartielle("r1", 3, "2026-11-15")]);
    expect(j2).toBe(j1);
    expect(synchroniserDepuisRecettes([], [recettePartielle("r2", 0, null)])).toEqual([]);
  });
});

describe("essaisParMois", () => {
  it("renvoie 12 mois glissants triés, avec les comptes au bon endroit", () => {
    const maintenant = new Date(2026, 10, 27); // 27 nov 2026
    const journal = [
      essai("e1", "r1", "2026-11-15"),
      essai("e2", "r1", "2026-11-02"),
      essai("e3", "r2", "2026-01-10"),
      essai("e4", "r2", "2025-05-10"), // hors fenêtre
    ];
    const m = essaisParMois(journal, maintenant);
    expect(m).toHaveLength(12);
    expect(m[0].mois).toBe("2025-12");
    expect(m[11].mois).toBe("2026-11");
    expect(m[11].label).toBe("nov. 26");
    expect(m[11].compte).toBe(2);
    expect(m.find((x) => x.mois === "2026-01")?.compte).toBe(1);
  });
});
