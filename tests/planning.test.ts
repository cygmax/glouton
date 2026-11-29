import { describe, it, expect } from "vitest";
import {
  addToDay,
  weekIds,
  prunePlanning,
  emptyPlanning,
  removeFromDay,
} from "../src/lib/planning.ts";

describe("planning", () => {
  it("ajoute sans doublon et retire (jour vide supprimé)", () => {
    let p = emptyPlanning();
    p = addToDay(p, "2026-11-30", "r1");
    p = addToDay(p, "2026-11-30", "r1"); // doublon ignoré
    p = addToDay(p, "2026-11-30", "r2");
    expect(p["2026-11-30"]).toEqual(["r1", "r2"]);
    p = removeFromDay(p, "2026-11-30", "r1");
    expect(p["2026-11-30"]).toEqual(["r2"]);
    p = removeFromDay(p, "2026-11-30", "r2");
    expect("2026-11-30" in p).toBe(false);
  });

  it("nettoie les ids de recettes supprimées", () => {
    let p = emptyPlanning();
    p = addToDay(p, "2026-11-30", "r1");
    p = addToDay(p, "2026-12-01", "r2");
    const cleaned = prunePlanning(p, new Set(["r2"]));
    expect(cleaned["2026-11-30"]).toBeUndefined();
    expect(cleaned["2026-12-01"]).toEqual(["r2"]);
  });

  it("idsDeLaSemaine couvre lundi-dimanche uniquement", () => {
    let p = emptyPlanning();
    p = addToDay(p, "2026-11-30", "r1"); // lundi
    p = addToDay(p, "2026-12-06", "r2"); // dimanche même semaine
    p = addToDay(p, "2026-12-07", "r3"); // lundi suivant : hors semaine
    const monday = new Date(2026, 10, 30);
    expect(weekIds(p, monday).sort()).toEqual(["r1", "r2"]);
  });
});
