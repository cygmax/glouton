import { describe, it, expect } from "vitest";
import { formaterDuree, formaterDureeTotale, formaterQuantite } from "../src/lib/format.ts";

describe("formaterDuree", () => {
  it("renvoie un tiret pour zéro ou négatif", () => {
    expect(formaterDuree(0)).toBe("—");
    expect(formaterDuree(-5)).toBe("—");
  });

  it("formate les minutes seules", () => {
    expect(formaterDuree(45)).toBe("45 min");
    expect(formaterDuree(30)).toBe("30 min");
  });

  it("formate les heures rondes", () => {
    expect(formaterDuree(60)).toBe("1 h");
    expect(formaterDuree(120)).toBe("2 h");
  });

  it("formate heures et minutes", () => {
    expect(formaterDuree(90)).toBe("1 h 30");
    expect(formaterDuree(150)).toBe("2 h 30");
    expect(formaterDuree(45 + 30 + 120)).toBe("3 h 15");
  });
});

describe("formaterDureeTotale", () => {
  it("additionne préparation, cuisson et repos", () => {
    expect(formaterDureeTotale(40, 30, 120)).toBe("3 h 10");
    expect(formaterDureeTotale(20, 0, 240)).toBe("4 h 20");
  });

  it("gère le tout à zéro", () => {
    expect(formaterDureeTotale(0, 0, 0)).toBe("—");
  });
});

describe("formaterQuantite", () => {
  it("affiche « à volonté » pour null", () => {
    expect(formaterQuantite(null, "")).toBe("à volonté");
  });

  it("met la virgule française et joint l'unité", () => {
    expect(formaterQuantite(150, "g")).toBe("150 g");
    expect(formaterQuantite(1.5, "kg")).toBe("1,5 kg");
  });

  it("gère l'absence d'unité", () => {
    expect(formaterQuantite(3, "")).toBe("3");
  });
});