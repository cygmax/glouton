import type { Recipe } from "../types.ts";
import { categoryLabel, difficultyLabel } from "../types.ts";
import { totalDuration, formatDuration, formatQuantity } from "./format.ts";
import { scaleQuantity } from "./portions.ts";
import { normalize } from "./search.ts";

/**
 * La recette en texte lisible, prête à copier-coller (SMS, mail, note…).
 * Les quantités sont mises à l'échelle selon `portions` (défaut : la recette).
 */
export function recipeToText(r: Recipe, servings?: number): string {
  const p = servings && servings > 0 ? Math.floor(servings) : r.servings || 1;
  const lines = [
    `${r.title}`,
    `${categoryLabel(r.category)} · ${difficultyLabel(r.difficulty)} · ${formatDuration(totalDuration(r))} · pour ${p} personne${p > 1 ? "s" : ""}` +
      (r.note > 0 ? ` · ★ ${r.note}/5` : ""),
    "",
    "Ingrédients :",
    ...r.ingredients.map(
      (i) => `- ${i.name} — ${formatQuantity(scaleQuantity(i.quantity, r.servings, p), i.unit)}`,
    ),
    "",
    "Préparation :",
    ...r.steps.flatMap((e, i) => {
      const lines: string[] = [];
      if (e.group && (i === 0 || r.steps[i - 1].group !== e.group)) {
        lines.push("", `${e.group} :`);
      }
      lines.push(`${i + 1}. ${e.text}`);
      return lines;
    }),
  ];
  if (r.tips.trim() !== "") lines.push("", `Astuce : ${r.tips.trim()}`);
  if (r.source.trim() !== "") lines.push("", `Source : ${r.source.trim()}`);
  return lines.join("\n");
}

/** Nom de fichier sûr pour l'export JSON d'une recette : « tarte-au-citron.json ». */
export function recipeFileName(r: Recipe): string {
  const slug = normalize(r.title).replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
  return `recette-${slug || "sans-titre"}.json`;
}
