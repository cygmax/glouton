import { describe, it, expect } from "vitest";
import { formatDuration, formatTotalDuration, formatQuantity } from "../src/lib/format.ts";

describe("formaterDuree", () => {
  it("renvoie un tiret pour zéro ou négatif", () => {
    expect(formatDuration(0)).toBe("—");
    expect(formatDuration(-5)).toBe("—");
  });

  it("formate les minutes seules", () => {
    expect(formatDuration(45)).toBe("45 min");
    expect(formatDuration(30)).toBe("30 min");
  });

  it("formate les heures rondes", () => {
    expect(formatDuration(60)).toBe("1 h");
    expect(formatDuration(120)).toBe("2 h");
  });

  it("formate heures et minutes", () => {
    expect(formatDuration(90)).toBe("1 h 30");
    expect(formatDuration(150)).toBe("2 h 30");
    expect(formatDuration(45 + 30 + 120)).toBe("3 h 15");
  });
});

describe("formaterDureeTotale", () => {
  it("additionne préparation, cuisson et repos", () => {
    expect(formatTotalDuration(40, 30, 120)).toBe("3 h 10");
    expect(formatTotalDuration(20, 0, 240)).toBe("4 h 20");
  });

  it("gère le tout à zéro", () => {
    expect(formatTotalDuration(0, 0, 0)).toBe("—");
  });
});

describe("formaterQuantite", () => {
  it("affiche « à volonté » pour null", () => {
    expect(formatQuantity(null, "")).toBe("à volonté");
  });

  it("met la virgule française et joint l'unité", () => {
    expect(formatQuantity(150, "g")).toBe("150 g");
    expect(formatQuantity(1.5, "kg")).toBe("1,5 kg");
  });

  it("gère l'absence d'unité", () => {
    expect(formatQuantity(3, "")).toBe("3");
  });
});