import { useMemo } from "react";
import { Download, Plus, X } from "lucide-react";
import type { Recipe } from "../types.ts";
import { categoryLabel, difficultyLabel } from "../types.ts";
import { totalDuration, formatDuration, formatQuantity } from "../lib/format.ts";
import { decodeSharePayload, downloadTextFile, recipeFileName, recipeToText } from "../lib/share.ts";

type Props = {
  /** Payload base64url contenu dans l'URL `#/s/<payload>`. */
  payload: string;
  /** « L'ajouter à mon carnet » : ouvre le formulaire « + » pré-rempli. */
  onAdd: (r: Recipe) => void;
  /** « Ignorer » : retour au carnet. */
  onIgnore: () => void;
};

/**
 * Page d'arrivée d'un QR code partagé (`#/s/<payload>`) : la recette reçue
 * est affichée en lecture seule, avec la possibilité de l'ajouter au carnet
 * (elle passe alors par le formulaire « + », comme une saisie manuelle) ou
 * de télécharger la fiche en fichier .txt (destinataire sans Glouton).
 */
export function ShareView({ payload, onAdd, onIgnore }: Props) {
  const recipe = useMemo(() => decodeSharePayload(payload), [payload]);

  if (!recipe) {
    return (
      <article className="recipe">
        <h1>Lien de partage illisible</h1>
        <p className="vide">
          Ce QR code ne contient pas une recette Glouton valide (lien abîmé ou trop long).
        </p>
        <div className="fiche-actions">
          <button className="bouton principal" onClick={onIgnore}>
            Retour au carnet
          </button>
        </div>
      </article>
    );
  }

  return (
    <article className="recipe">
      <p className="partage-aide">Recette reçue par QR code — tu peux l'enregistrer dans ton carnet :</p>
      <h1>{recipe.title}</h1>
      <div className="meta">
        <span className={`badge ${recipe.difficulty}`}>{difficultyLabel(recipe.difficulty)}</span>
        <span>{categoryLabel(recipe.category)}</span>
        <span>Total {formatDuration(totalDuration(recipe))}</span>
        <span>pour {recipe.servings} personne{recipe.servings > 1 ? "s" : ""}</span>
        {recipe.note > 0 && <span>★ {recipe.note}/5</span>}
      </div>

      <h2>Ingrédients</h2>
      <ul>
        {recipe.ingredients.map((i) => (
          <li key={i.id}>
            {i.name} — {formatQuantity(i.quantity, i.unit)}
          </li>
        ))}
      </ul>

      <h2>Préparation</h2>
      <ol>
        {recipe.steps.map((s) => (
          <li key={s.id}>
            {s.group && <em>{s.group} — </em>}
            {s.text}
            {s.timer != null && s.timer > 0 && <> ({formatDuration(s.timer)})</>}
          </li>
        ))}
      </ol>
      {recipe.tips.trim() !== "" && <p>Astuce : {recipe.tips.trim()}</p>}
      {recipe.source.trim() !== "" && <p>Source : {recipe.source.trim()}</p>}

      <div className="fiche-actions">
        <button className="bouton principal" onClick={() => onAdd(recipe)}>
          <Plus className="btn-icone" aria-hidden="true" />
          <span className="btn-texte">L'ajouter à mon carnet</span>
        </button>
        <button
          className="bouton"
          onClick={() => downloadTextFile(recipeFileName(recipe, "txt"), recipeToText(recipe))}
        >
          <Download className="btn-icone" aria-hidden="true" />
          <span className="btn-texte">Télécharger la fiche (.txt)</span>
        </button>
        <button className="bouton discret" onClick={onIgnore}>
          <X className="btn-icone" aria-hidden="true" />
          <span className="btn-texte">Ignorer</span>
        </button>
      </div>
      <p className="partage-aide">
        « L'ajouter » ouvre le formulaire comme si tu avais tapé « + » : tu peux modifier la recette
        avant de l'enregistrer. Le fichier .txt contient la recette complète en texte, lisible partout.
      </p>
    </article>
  );
}
