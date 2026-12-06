import { describe, it, expect } from "vitest";
import {
  decodeSharePayload,
  encodeSharePayload,
  recipeFileName,
  recipeToText,
  shareUrl,
} from "../src/lib/share.ts";
import { step } from "./testutils.ts";
import type { Recipe } from "../src/types.ts";

const r: Recipe = {
  id: "r1",
  title: "Tarte au citron meringuée",
  ingredients: [
    { id: "i1", name: "sucre", quantity: 150, unit: "g" },
    { id: "i2", name: "sel", quantity: null, unit: "" },
  ],
  steps: [step("Cuire la pâte.", null, 20), step("Garnir et enfourner.")],
  difficulty: "medium",
  category: "pastry",
  prep_time: 40,
  cook_time: 30,
  rest_time: 0,
  servings: 8,
  tips: "Zester deux citrons.",
  note: 5,
  favorite: true,
  source: "Mamie",
  times_made: 4,
  last_made_at: null,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
};

describe("recetteEnTexte", () => {
  it("contient le titre, les métadonnées et les étapes numérotées", () => {
    const t = recipeToText(r);
    expect(t).toContain("Tarte au citron meringuée");
    expect(t).toContain("Pâtisserie");
    expect(t).toContain("Moyen");
    expect(t).toContain("1 h 10");
    expect(t).toContain("pour 8 personnes");
    expect(t).toContain("★ 5/5");
    expect(t).toContain("1. Cuire la pâte.");
    expect(t).toContain("2. Garnir et enfourner.");
    expect(t).toContain("Astuce : Zester deux citrons.");
    expect(t).toContain("Source : Mamie");
  });

  it("met les quantités à l'échelle selon les portions demandées", () => {
    const t = recipeToText(r, 4); // 8 -> 4 = moitié
    expect(t).toContain("sucre — 75 g");
    expect(t).toContain("pour 4 personnes");
    expect(t).toContain("sel — à volonté");
  });

  it("retombe sur les portions de la recette sans argument", () => {
    expect(recipeToText(r)).toContain("sucre — 150 g");
  });

  it("affiche un titre par groupe quand les étapes sont rangées", () => {
    const grouped: Recipe = {
      ...r,
      steps: [
        step("Pétrir.", "La pâte"),
        step("Laisser lever.", "La pâte"),
        step("Étaler la farce.", "La farce"),
        step("Souffler."), // sans groupe : pas de titre
      ],
    };
    const t = recipeToText(grouped);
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
    expect(recipeFileName(r)).toBe("recette-tarte-au-citron-meringuee.json");
  });
  it("gère un titre vide", () => {
    expect(recipeFileName({ ...r, title: "???" })).toBe("recette-sans-titre.json");
  });
  it("accepte une extension (.txt pour la fiche de partage)", () => {
    expect(recipeFileName(r, "txt")).toBe("recette-tarte-au-citron-meringuee.txt");
  });
});

describe("partage par QR (payload #/s/…)", () => {
  it("aller-retour encode → decode : la recette est identique, sans id ni compteurs", () => {
    const back = decodeSharePayload(encodeSharePayload(r));
    expect(back).not.toBeNull();
    expect(back).toMatchObject({
      title: r.title,
      category: r.category,
      difficulty: r.difficulty,
      servings: r.servings,
      prep_time: r.prep_time,
      cook_time: r.cook_time,
      note: r.note,
      tips: r.tips,
      source: r.source,
      ingredients: r.ingredients.map((i) => ({ name: i.name, quantity: i.quantity, unit: i.unit })),
      steps: r.steps.map((s) => ({ text: s.text, group: s.group, timer: s.timer })),
    });
    // Chez le destinataire, c'est une NOUVELLE recette.
    expect(back!.id).toBe("");
    expect(back!.times_made).toBe(0);
    expect(back!.last_made_at).toBeNull();
  });

  it("le payload omet les champs à leur valeur par défaut (plus compact)", () => {
    const vide: Recipe = { ...r, tips: "", source: "", note: 0, prep_time: 0, rest_time: 0 };
    const json = JSON.stringify(r);
    const payload = encodeSharePayload(vide);
    // base64url : que des caractères sûrs pour une URL, pas de "=" de padding
    expect(payload).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(payload.length).toBeLessThan(Math.ceil((json.length * 4) / 3));
  });

  it("payload illisible ou invalide → null (QR abîmé, mauvais contenu)", () => {
    expect(decodeSharePayload("!!!pas-base64!!!")).toBeNull();
    expect(decodeSharePayload("")).toBeNull();
    // base64url valide mais pas une recette (pas de titre)
    const pasRecette = btoa(JSON.stringify({ hello: "world" })).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    expect(decodeSharePayload(pasRecette)).toBeNull();
  });

  it("shareUrl produit `<base>#/s/<payload>` décodable depuis l'URL", () => {
    const url = shareUrl(r, "https://glouton.cygma.store/");
    expect(url).toMatch(/^https:\/\/glouton\.cygma\.store\/#\/s\/[A-Za-z0-9_-]+$/);
    const payload = url!.split("#/s/")[1];
    expect(decodeSharePayload(payload)?.title).toBe(r.title);
  });

  it("shareUrl sans base en contexte local (tests node : pas de location) → null", () => {
    expect(shareUrl(r)).toBeNull();
  });
});
