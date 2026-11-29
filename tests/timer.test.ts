import { describe, it, expect } from "vitest";
import { stepDuration, formatCountdown } from "../src/lib/timer.ts";
import { step, recipeTest } from "./testutils.ts";
import type { Recipe } from "../src/types.ts";

function recipe(timers?: (number | null)[]): Recipe {
  const texts = ["a", "b", "c"];
  return recipeTest("r1", {
    ingredients: [],
    steps: texts.map((t, i) => step(t, null, timers?.[i] ?? null)),
  });
}

describe("dureeEtape", () => {
  it("renvoie la durée de l'étape si elle est positive", () => {
    expect(stepDuration(recipe([20, null, 150]), 2)).toBe(150);
  });
  it("renvoie null sans minuteur, sans tableau, ou valeur nulle/négative", () => {
    expect(stepDuration(recipe([20, null]), 1)).toBeNull();
    expect(stepDuration(recipe(), 0)).toBeNull();
    expect(stepDuration(recipe([0, -5]), 0)).toBeNull();
    expect(stepDuration(recipe([10]), 5)).toBeNull(); // index hors limites
  });
});

describe("formaterCompteARebours", () => {
  it("formate en m:ss sous une heure", () => {
    expect(formatCountdown(0)).toBe("0:00");
    expect(formatCountdown(5)).toBe("0:05");
    expect(formatCountdown(65)).toBe("1:05");
    expect(formatCountdown(599)).toBe("9:59");
  });
  it("formate en h:mm:ss au-delà d'une heure", () => {
    expect(formatCountdown(3600)).toBe("1:00:00");
    expect(formatCountdown(3661)).toBe("1:01:01");
  });
  it("ne descend jamais sous zéro et arrondit", () => {
    expect(formatCountdown(-10)).toBe("0:00");
    expect(formatCountdown(65.6)).toBe("1:06");
  });
});
