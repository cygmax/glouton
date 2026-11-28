import type { Etape, Ingredient } from "../types.ts";

/**
 * Normalise une chaîne pour la recherche : minuscules, sans accents,
 * et « œ » replié en « oe ». Ainsi « boeuf » retrouve « bœuf » et
 * « creme » retrouve « crème ».
 */
export function normaliser(s: string): string {
  return s
    .toLowerCase()
    .replaceAll("œ", "oe")
    .replaceAll("æ", "ae")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Cherche `requete` dans la recette : titre, noms d'ingrédients, tips
 * et étapes. Insensible à la casse ET aux accents (dans les deux sens).
 * Une requête vide renvoie true.
 *
 * La fonction ne lit que le `nom` des ingrédients : elle accepte donc un
 * ingrédient partiel, ce qui évite au test (ou à un appelant) de fabriquer
 * des id et des unités dont elle n'a pas besoin.
 */
export function correspondRecherche(
  requete: string,
  champs: {
    titre: string;
    ingredients: Pick<Ingredient, "nom">[];
    tips: string;
    etapes: Etape[];
  },
): boolean {
  const q = normaliser(requete.trim());
  if (q === "") return true;
  const noms = champs.ingredients.map((i) => i.nom).join(" ");
  // On cherche aussi dans le titre du groupe : « pâte » retrouve les étapes
  // rangées sous « La pâte ».
  const etapes = champs.etapes
    .map((e) => (e.groupe ? `${e.groupe} ${e.texte}` : e.texte))
    .join(" ");
  const cible = normaliser(`${champs.titre} ${noms} ${champs.tips} ${etapes}`);
  return cible.includes(q);
}