import { describe, it, expect } from "vitest";
import { mergeRecipes, mergeWithRemote } from "../src/lib/merge.ts";
import type { Tombstone } from "../src/lib/sync.ts";
import { step } from "./testutils.ts";
import type { Recipe } from "../src/types.ts";

function r(id: string, title: string, updatedAt = "2026-01-01T00:00:00.000Z"): Recipe {
  return {
    id,
    title,
    ingredients: [{ id: "i1", name: "eau", quantity: 1, unit: "l" }],
    steps: [step("chauffer")],
    difficulty: "easy",
    category: "main",
    prep_time: 5,
    cook_time: 0,
    rest_time: 0,
    servings: 2,
    tips: "",
    note: 0,
    favorite: false,
    source: "",
    times_made: 0,
    last_made_at: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: updatedAt,
  };
}

describe("fusionnerRecettes", () => {
  it("ajoute les recettes inconnues sans toucher aux existantes", () => {
    const { result, added, skipped } = mergeRecipes([r("a", "Soupe")], [r("b", "Tarte")]);
    expect(added).toBe(1);
    expect(skipped).toBe(0);
    expect(result.map((x) => x.id).sort()).toEqual(["a", "b"]);
  });

  it("ignore les doublons par titre normalisé (accents/casse)", () => {
    const { result, added, skipped } = mergeRecipes(
      [r("a", "Bœuf bourguignon")],
      [r("b", "BOEUF BOURGUIGNON")],
    );
    expect(added).toBe(0);
    expect(skipped).toBe(1);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("a"); // l'existante est conservée
  });

  it("même id + importée plus récente → mise à jour (dernier modifié gagne)", () => {
    const { result, updated, skipped } = mergeRecipes(
      [r("a", "Soupe", "2026-01-01T00:00:00.000Z")],
      [r("a", "Soupe améliorée", "2026-06-01T00:00:00.000Z")],
    );
    expect(updated).toBe(1);
    expect(skipped).toBe(0);
    expect(result).toHaveLength(1);
    expect(result[0].title).toBe("Soupe améliorée");
  });

  it("même id mais importée plus ancienne → doublon ignoré", () => {
    const { result, updated, skipped } = mergeRecipes(
      [r("a", "Soupe", "2026-06-01T00:00:00.000Z")],
      [r("a", "Soupe", "2026-01-01T00:00:00.000Z")],
    );
    expect(updated).toBe(0);
    expect(skipped).toBe(1);
    expect(result[0].updated_at).toBe("2026-06-01T00:00:00.000Z");
  });

  it("deux importées identiques entre elles : la seconde est un doublon", () => {
    const { added, skipped } = mergeRecipes([], [r("x", "Tarte"), r("x", "Tarte")]);
    expect(added).toBe(1);
    expect(skipped).toBe(1);
  });

  it("ne modifie pas le tableau d'entrée", () => {
    const current = [r("a", "Soupe")];
    mergeRecipes(current, [r("b", "Tarte")]);
    expect(current).toHaveLength(1);
  });
});

describe("mergeWithRemote (synchro cloud)", () => {
  const ts = (id: string): Tombstone => ({ id, deleted_at: "2026-11-29T00:00:00.000Z" });

  it("une recette tombstonée côté serveur n'est PAS ressuscitée, même si encore dans recipes[]", () => {
    const m = mergeWithRemote([r("a", "Soupe")], [r("b", "Bœuf bourguignon")], [ts("b")], []);
    expect(m.added).toBe(0);
    expect(m.result.map((x) => x.id)).toEqual(["a"]);
  });

  it("une recette supprimée localement (tombstone local) est retirée même si le serveur l'a encore", () => {
    const m = mergeWithRemote(
      [r("a", "Soupe"), r("b", "Bœuf bourguignon")],
      [r("b", "Bœuf bourguignon")],
      [],
      [ts("b")],
    );
    expect(m.deletedLocal).toBe(1);
    expect(m.result.map((x) => x.id)).toEqual(["a"]);
    expect(m.tombstones).toEqual([ts("b")]);
  });

  it("fusionne les tombstones des deux côtés et ajoute les nouveautés distantes", () => {
    const m = mergeWithRemote([r("a", "Soupe")], [r("c", "Tarte")], [ts("z")], [ts("y")]);
    expect(m.added).toBe(1);
    expect(m.result.map((x) => x.id).sort()).toEqual(["a", "c"]);
    expect(m.tombstones.map((t) => t.id).sort()).toEqual(["y", "z"]);
  });
});
