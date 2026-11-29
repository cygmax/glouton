import { describe, it, expect } from "vitest";
import { roundReadable, scaleQuantity } from "../src/lib/portions.ts";

describe("arrondiLisible", () => {
  it("arrondit les grosses quantités à l'unité", () => {
    expect(roundReadable(123.4)).toBe(123);
    expect(roundReadable(150.6)).toBe(151);
  });

  it("arrondit les quantités moyennes au demi", () => {
    expect(roundReadable(26.66)).toBe(26.5);
    expect(roundReadable(12.3)).toBe(12.5);
  });

  it("arrondit les petites quantités au dixième", () => {
    expect(roundReadable(0.6666)).toBe(0.7);
    expect(roundReadable(3.3333)).toBe(3.3);
  });

  it("ne produit jamais de longue traîne de décimales", () => {
    for (const v of [0.1 + 0.2, 7 / 3, 100 / 7, 1000 / 3]) {
      const r = roundReadable(v);
      expect(String(r).length).toBeLessThan(6);
      expect(String(r)).not.toMatch(/\d{5,}/);
    }
  });
});

describe("miseEchelle", () => {
  it("laisse null (à volonté) tel quel", () => {
    expect(scaleQuantity(null, 4, 8)).toBeNull();
  });

  it("double quand on double les portions", () => {
    expect(scaleQuantity(150, 4, 8)).toBe(300);
  });

  it("divise sans produire de quantité illisible", () => {
    // 4 œufs pour 6 -> 3 portions donne 2 ; 1 pour 6 -> 3 donne 0,5
    expect(scaleQuantity(4, 6, 3)).toBe(2);
    expect(scaleQuantity(1, 6, 3)).toBe(0.5);
    // 20 g pour 6 -> 8 portions = 26,666… g : la règle des quantités
    // moyennes (≥ 10) arrondit au demi, donc 26,5 et non 26,7.
    expect(scaleQuantity(20, 6, 8)).toBe(26.5);
    // et le résultat reste court à écrire
    expect(String(scaleQuantity(20, 6, 8))).not.toMatch(/\d{5,}/);
  });

  it("renvoie la quantité d'origine si les portions sont invalides", () => {
    expect(scaleQuantity(100, 0, 8)).toBe(100);
    expect(scaleQuantity(100, 8, 0)).toBe(100);
  });
});