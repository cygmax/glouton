import type { Recette } from "../types.ts";
import { labelCategorie } from "../types.ts";
import { dureeTotale, formaterDuree, formaterQuantite } from "./format.ts";
import { miseEchelle } from "./portions.ts";
import { normaliser } from "./recherche.ts";

/**
 * La recette en texte lisible, prête à copier-coller (SMS, mail, note…).
 * Les quantités sont mises à l'échelle selon `portions` (défaut : la recette).
 */
export function recetteEnTexte(r: Recette, portions?: number): string {
  const p = portions && portions > 0 ? Math.floor(portions) : r.portions || 1;
  const lignes = [
    `${r.titre}`,
    `${labelCategorie(r.categorie)} · ${r.difficulte} · ${formaterDuree(dureeTotale(r))} · pour ${p} personne${p > 1 ? "s" : ""}` +
      (r.note > 0 ? ` · ★ ${r.note}/5` : ""),
    "",
    "Ingrédients :",
    ...r.ingredients.map(
      (i) => `- ${i.nom} — ${formaterQuantite(miseEchelle(i.quantite, r.portions, p), i.unite)}`,
    ),
    "",
    "Préparation :",
    ...r.etapes.flatMap((e, i) => {
      const lignes: string[] = [];
      if (e.groupe && (i === 0 || r.etapes[i - 1].groupe !== e.groupe)) {
        lignes.push("", `${e.groupe} :`);
      }
      lignes.push(`${i + 1}. ${e.texte}`);
      return lignes;
    }),
  ];
  if (r.tips.trim() !== "") lignes.push("", `Astuce : ${r.tips.trim()}`);
  if (r.source.trim() !== "") lignes.push("", `Source : ${r.source.trim()}`);
  return lignes.join("\n");
}

/** Nom de fichier sûr pour l'export JSON d'une recette : « tarte-au-citron.json ». */
export function nomFichierRecette(r: Recette): string {
  const slug = normaliser(r.titre).replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
  return `recette-${slug || "sans-titre"}.json`;
}
