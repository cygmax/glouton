import { describe, it, expect } from "vitest";
import {
  ajouterAuJour,
  idsDeLaSemaine,
  nettoyerPlanning,
  planningVide,
  retirerDuJour,
} from "../src/lib/planning.ts";

describe("planning", () => {
  it("ajoute sans doublon et retire (jour vide supprimé)", () => {
    let p = planningVide();
    p = ajouterAuJour(p, "2026-11-30", "r1");
    p = ajouterAuJour(p, "2026-11-30", "r1"); // doublon ignoré
    p = ajouterAuJour(p, "2026-11-30", "r2");
    expect(p["2026-11-30"]).toEqual(["r1", "r2"]);
    p = retirerDuJour(p, "2026-11-30", "r1");
    expect(p["2026-11-30"]).toEqual(["r2"]);
    p = retirerDuJour(p, "2026-11-30", "r2");
    expect("2026-11-30" in p).toBe(false);
  });

  it("nettoie les ids de recettes supprimées", () => {
    let p = planningVide();
    p = ajouterAuJour(p, "2026-11-30", "r1");
    p = ajouterAuJour(p, "2026-12-01", "r2");
    const nettoye = nettoyerPlanning(p, new Set(["r2"]));
    expect(nettoye["2026-11-30"]).toBeUndefined();
    expect(nettoye["2026-12-01"]).toEqual(["r2"]);
  });

  it("idsDeLaSemaine couvre lundi-dimanche uniquement", () => {
    let p = planningVide();
    p = ajouterAuJour(p, "2026-11-30", "r1"); // lundi
    p = ajouterAuJour(p, "2026-12-06", "r2"); // dimanche même semaine
    p = ajouterAuJour(p, "2026-12-07", "r3"); // lundi suivant : hors semaine
    const lundi = new Date(2026, 10, 30);
    expect(idsDeLaSemaine(p, lundi).sort()).toEqual(["r1", "r2"]);
  });
});
