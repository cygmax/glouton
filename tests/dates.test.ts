import { describe, it, expect } from "vitest";
import {
  ajouterJours,
  depuisISO,
  formaterDateLong,
  formaterJourCourt,
  isoLocal,
  lundiDeLaSemaine,
} from "../src/lib/dates.ts";

describe("isoLocal / depuisISO", () => {
  it("roundtrip en heure locale", () => {
    const d = new Date(2026, 10, 30, 15, 45); // 30 nov 2026, 15:45 locale
    expect(isoLocal(d)).toBe("2026-11-30");
    const relue = depuisISO("2026-11-30");
    expect(relue.getFullYear()).toBe(2026);
    expect(relue.getMonth()).toBe(10);
    expect(relue.getDate()).toBe(30);
  });
});

describe("lundiDeLaSemaine", () => {
  it("renvoie le lundi de la semaine courante (lundi = lundi)", () => {
    // 30 nov 2026 est un lundi
    const l = lundiDeLaSemaine(new Date(2026, 10, 30));
    expect(isoLocal(l)).toBe("2026-11-30");
  });
  it("depuis un mercredi, renvoie le lundi précédent", () => {
    // 2 déc 2026 est un mercredi
    const l = lundiDeLaSemaine(new Date(2026, 11, 2));
    expect(isoLocal(l)).toBe("2026-11-30");
  });
  it("depuis un dimanche, renvoie le lundi 6 jours plus tôt", () => {
    // 6 déc 2026 est un dimanche
    const l = lundiDeLaSemaine(new Date(2026, 11, 6));
    expect(isoLocal(l)).toBe("2026-11-30");
  });
});

describe("ajouterJours", () => {
  it("traverse les mois", () => {
    expect(isoLocal(ajouterJours(new Date(2026, 10, 30), 3))).toBe("2026-12-03");
    expect(isoLocal(ajouterJours(new Date(2026, 11, 1), -1))).toBe("2026-11-30");
  });
});

describe("formaterJourCourt / formaterDateLong", () => {
  it("formate court : « lun. 30 nov. »", () => {
    expect(formaterJourCourt("2026-11-30")).toBe("lun. 30 nov.");
  });
  it("formate long en français", () => {
    expect(formaterDateLong("2026-11-30")).toBe("lundi 30 novembre 2026");
  });
});
