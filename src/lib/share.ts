import type { Recipe } from "../types.ts";
import { categoryLabel, difficultyLabel } from "../types.ts";
import { importJSON } from "../storage.ts";
import { totalDuration, formatDuration, formatQuantity } from "./format.ts";
import { scaleQuantity } from "./portions.ts";
import { normalize } from "./search.ts";
import { isLocalContext } from "./context.ts";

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

/** Nom de fichier sûr pour l'export d'une recette : « tarte-au-citron.json » (ext paramétrable). */
export function recipeFileName(r: Recipe, ext = "json"): string {
  const slug = normalize(r.title).replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
  return `recette-${slug || "sans-titre"}.${ext}`;
}

// ---------------------------------------------------------------------------
// Partage par QR code : le QR encode une URL `…#/s/<payload>` (et non plus le
// texte brut). En ouvrant cette URL, Glouton affiche la recette reçue et
// propose de l'ajouter au carnet (formulaire « + » pré-rempli) ; sans Glouton,
// la même page publique affiche la recette et permet de télécharger la fiche
// en fichier .txt. Le payload embarque la recette elle-même (local-first :
// rien ne transite par le serveur, le hash n'est jamais envoyé en HTTP).
// ---------------------------------------------------------------------------

/** Recette compactée pour le payload : on omet les champs à leur valeur par défaut. */
function compactRecipe(r: Recipe): Record<string, unknown> {
  const o: Record<string, unknown> = {
    title: r.title,
    category: r.category,
    difficulty: r.difficulty,
    servings: r.servings,
    ingredients: r.ingredients.map((i) => ({
      name: i.name,
      quantity: i.quantity,
      unit: i.unit,
    })),
    steps: r.steps.map((s) => ({
      text: s.text,
      ...(s.group ? { group: s.group } : {}),
      ...(s.timer != null ? { timer: s.timer } : {}),
    })),
  };
  if (r.prep_time > 0) o.prep_time = r.prep_time;
  if (r.cook_time > 0) o.cook_time = r.cook_time;
  if (r.rest_time > 0) o.rest_time = r.rest_time;
  if (r.note > 0) o.note = r.note;
  if (r.tips.trim() !== "") o.tips = r.tips;
  if (r.source.trim() !== "") o.source = r.source;
  return o;
}

/** base64url (sans padding) du JSON compact de la recette — safe dans une URL. */
export function encodeSharePayload(r: Recipe): string {
  const bytes = new TextEncoder().encode(JSON.stringify(compactRecipe(r)));
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * Décode un payload de partage en Recipe validée (mêmes règles qu'un import
 * JSON). L'id est vidé et les compteurs personnels remis à zéro : chez le
 * destinataire, c'est une NOUVELLE recette. Renvoie null si le payload est
 * illisible ou invalide (QR abîmé, mauvais contenu…).
 */
export function decodeSharePayload(payload: string): Recipe | null {
  try {
    const b64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const text = new TextDecoder().decode(bytes);
    const [recipe] = importJSON(text.trim().startsWith("[") ? text : `[${text}]`);
    if (!recipe) return null; // payload vide ou tableau vide
    return { ...recipe, id: "", times_made: 0, last_made_at: null };
  } catch {
    return null;
  }
}

/**
 * URL de partage d'une recette : `<origine>#/s/<payload>`. Renvoie null en
 * contexte local (file://, localhost) : un QR vers localhost ne servirait à
 * personne — dans ce cas, on retombe sur le QR en texte brut.
 * `base` est injectable pour les tests.
 */
export function shareUrl(recipe: Recipe, base?: string): string | null {
  const raw = base ?? (!isLocalContext() && typeof location !== "undefined" ? `${location.origin}${location.pathname}` : null);
  if (!raw) return null;
  return `${raw.replace(/\/+$/, "")}/#/s/${encodeSharePayload(recipe)}`;
}

/** Déclenche le téléchargement d'un fichier texte (fiche .txt de partage). */
export function downloadTextFile(fileName: string, text: string): void {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
