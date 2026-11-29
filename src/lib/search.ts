import type { Step, Ingredient } from "../types.ts";

/**
 * Normalise une chaîne pour la recherche : minuscules, sans accents,
 * et « œ » replié en « oe ». Ainsi « boeuf » retrouve « bœuf » et
 * « creme » retrouve « crème ».
 */
export function normalize(s: string): string {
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
export function matchesSearch(
  query: string,
  fields: {
    title: string;
    ingredients: Pick<Ingredient, "name">[];
    tips: string;
    steps: Step[];
  },
): boolean {
  const q = normalize(query.trim());
  if (q === "") return true;
  const names = fields.ingredients.map((i) => i.name).join(" ");
  // On cherche aussi dans le titre du groupe : « pâte » retrouve les étapes
  // rangées sous « La pâte ».
  const steps = fields.steps
    .map((e) => (e.group ? `${e.group} ${e.text}` : e.text))
    .join(" ");
  const cible = normalize(`${fields.title} ${names} ${fields.tips} ${steps}`);
  return cible.includes(q);
}