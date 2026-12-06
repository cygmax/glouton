import { Fragment, useMemo, useState } from "react";
import {
  ArrowLeft,
  ChefHat,
  Check,
  Copy,
  Pencil,
  Printer,
  Share2,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import type { Recipe } from "../types.ts";
import { categoryLabel, difficultyLabel } from "../types.ts";
import { exportJSON } from "../storage.ts";
import { totalDuration, formatDuration, formatQuantity } from "../lib/format.ts";
import { scaleQuantity } from "../lib/portions.ts";
import { stepDuration } from "../lib/timer.ts";
import { recipeFileName, recipeToText, shareUrl } from "../lib/share.ts";
import { QrCode } from "./QrCode.tsx";

const KEY_SERVINGS = "glouton.servings.v1";
const LEGACY_KEY_SERVINGS = "glouton.portions.v1";

/** Dernier nombre de portions choisi par recette, persisté (clé = id recette). */
function readServings(): Record<string, number> {
  try {
    const raw = localStorage.getItem(KEY_SERVINGS) ?? localStorage.getItem(LEGACY_KEY_SERVINGS);
    if (!raw) return {};
    const data = JSON.parse(raw);
    return data && typeof data === "object" && !Array.isArray(data)
      ? (data as Record<string, number>)
      : {};
  } catch {
    return {};
  }
}

function writeServings(m: Record<string, number>): void {
  try {
    localStorage.setItem(KEY_SERVINGS, JSON.stringify(m));
  } catch {
    // quota plein : le réglage de portions ne survivra juste pas au rechargement
  }
}

type Props = {
  recipe: Recipe;
  onDelete: () => void;
  onCooked: () => void;
  onDuplicate: () => void;
};

function formaterDate(iso: string | null): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  return new Date(t).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function RecipeDetail({ recipe, onDelete, onCooked, onDuplicate }: Props) {
  const [servings, setServings] = useState(() => {
    const remembered = readServings()[recipe.id];
    if (remembered && remembered > 0) return Math.min(100, Math.floor(remembered));
    return recipe.servings || 1;
  });
  const [confirmation, setConfirm] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareBack, setShareBack] = useState("");

  const total = totalDuration(recipe);

  // QR de partage : en hébergé, une URL `…#/s/<payload>` (ouvre Glouton chez le
  // destinataire, ou la fiche .txt sinon) ; en local (file://, localhost), un
  // QR en texte brut comme avant — une URL localhost ne servirait à personne.
  const shared = useMemo(() => shareUrl(recipe), [recipe]);
  const qrValue = shared ?? recipeToText(recipe, servings);
  const qrIsUrl = shared !== null;

  async function copyToClipboard(text: string, ok: string) {
    try {
      await navigator.clipboard.writeText(text);
      setShareBack(ok);
    } catch {
      setShareBack("Copie refusée par le navigateur.");
    }
  }

  function downloadJSON() {
    const name = recipeFileName(recipe);
    const blob = new Blob([exportJSON([recipe])], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setShareBack(`Fichier téléchargé : ${name}`);
  }

  function changeServings(v: number) {
    setServings(v);
    const m = readServings();
    m[recipe.id] = v;
    writeServings(m);
  }



  return (
    <>
      <div className="fiche-actions">
        <a className="bouton" href="#/" title="Retour au carnet">
          <ArrowLeft className="btn-icone" aria-hidden="true" />
          <span className="btn-texte">Le carnet</span>
        </a>
        <a className="bouton" href={`#/cooking/${recipe.id}`} title="Mode cuisine plein écran">
          <ChefHat className="btn-icone" aria-hidden="true" />
          <span className="btn-texte">Mode cuisine</span>
        </a>
        <a className="bouton" href={`#/edit/${recipe.id}`} title="Modifier la recette">
          <Pencil className="btn-icone" aria-hidden="true" />
          <span className="btn-texte">Modifier</span>
        </a>
        <button className="bouton" onClick={onDuplicate} title="Créer une copie éditable">
          <Copy className="btn-icone" aria-hidden="true" />
          <span className="btn-texte">Dupliquer</span>
        </button>
        <button className="bouton" onClick={() => window.print()} title="Imprimer la fiche">
          <Printer className="btn-icone" aria-hidden="true" />
          <span className="btn-texte">Imprimer</span>
        </button>
        <button
          className="bouton"
          title="Partager la recette"
          onClick={() => {
            setShareOpen((v) => !v);
            setShareBack("");
          }}
        >
          <Share2 className="btn-icone" aria-hidden="true" />
          <span className="btn-texte">Partager</span>
        </button>
        <button className="bouton" onClick={onCooked} title="Marquer comme faite aujourd'hui">
          <Check className="btn-icone" aria-hidden="true" />
          <span className="btn-texte">Faite aujourd'hui</span>
        </button>
        {confirmation ? (
          <>
            <button className="bouton danger" onClick={onDelete} title="Confirmer la suppression">
              <TriangleAlert className="btn-icone" aria-hidden="true" />
              <span className="btn-texte">Confirmer</span>
            </button>
            <button
              className="bouton discret"
              onClick={() => setConfirm(false)}
              title="Annuler"
            >
              <X className="btn-icone" aria-hidden="true" />
              <span className="btn-texte">Annuler</span>
            </button>
          </>
        ) : (
          <button
            className="bouton danger"
            onClick={() => setConfirm(true)}
            title="Supprimer la recette"
          >
            <Trash2 className="btn-icone" aria-hidden="true" />
            <span className="btn-texte">Supprimer</span>
          </button>
        )}
      </div>

      {shareOpen && (
        <div className="partage">
          <h2>Partager « {recipe.title} »</h2>
          <div className="reglages-actions">
            <button
              className="bouton"
              onClick={() =>
                copyToClipboard(
                  recipeToText(recipe, servings),
                  `Texte copié (quantités pour ${servings} personne${servings > 1 ? "s" : ""}).`,
                )
              }
            >
              Copier le texte
            </button>
            <button
              className="bouton"
              onClick={() =>
                copyToClipboard(exportJSON([recipe]), "JSON copié dans le presse-papier.")
              }
            >
              Copier le JSON
            </button>
            <button className="bouton" onClick={downloadJSON}>
              Télécharger le JSON
            </button>
            <button
              className="bouton"
              onClick={() => copyToClipboard(location.href, "Lien copié dans le presse-papier.")}
            >
              Copier le lien
            </button>
          </div>
          <div className="partage-qr">
            <QrCode value={qrValue} size={200} />
            <p className="partage-aide">
              {qrIsUrl ? (
                <>
                  Scanne ce QR code avec un téléphone : il ouvre <strong>Glouton</strong> et propose
                  d'<strong>enregistrer la recette</strong> dans le carnet du destinataire. Sans
                  Glouton, la page ouverte permet de <strong>télécharger la fiche en .txt</strong>.
                </>
              ) : (
                <>
                  Scanne ce QR code avec un téléphone : il contient <strong>le texte complet de la
                  recette</strong> (ingrédients à l'échelle des {servings} personne
                  {servings > 1 ? "s" : ""}, étapes, astuce) — copiable tel quel.
                </>
              )}
            </p>
          </div>
          <p className="partage-aide">
            Le bouton « Copier le lien » ci-dessus rouvre cette fiche dans ce navigateur. Le
            fichier JSON s'importe dans les Réglages du destinataire.
          </p>
          {shareBack !== "" && (
            <p className="vide" role="status">
              {shareBack}
            </p>
          )}
        </div>
      )}

      <article className="recipe">
        <h1>
          {recipe.favorite && "★ "}
          {recipe.title}
        </h1>
        <div className="meta">
          <span className={`badge ${recipe.difficulty}`}>{difficultyLabel(recipe.difficulty)}</span>
          <span>{categoryLabel(recipe.category)}</span>
          <span>Préparation {formatDuration(recipe.prep_time)}</span>
          <span>Cuisson {formatDuration(recipe.cook_time)}</span>
          {recipe.rest_time > 0 && <span>Repos {formatDuration(recipe.rest_time)}</span>}
          <span>Total {formatDuration(total)}</span>
          {recipe.note > 0 && <span>★ {recipe.note}/5</span>}
        </div>

        <div className="portions">
          <label htmlFor="portions-fiche">Pour</label>
          <input
            id="portions-fiche"
            type="number"
            min={1}
            max={100}
            value={servings}
            onChange={(e) => {
              const v = Number(e.target.value);
              changeServings(Number.isFinite(v) && v > 0 ? Math.min(100, Math.floor(v)) : 1);
            }}
          />
          <span>
            personne{servings > 1 ? "s" : ""}
            {recipe.servings > 0 && servings !== recipe.servings
              ? ` (recette écrite pour ${recipe.servings})`
              : ""}
          </span>
        </div>

        <h3>Ingrédients</h3>
        <ul>
          {recipe.ingredients.map((ing) => {
            const q = scaleQuantity(ing.quantity, recipe.servings, servings);
            return (
              <li key={ing.id}>
                {ing.name} — {formatQuantity(q, ing.unit)}
              </li>
            );
          })}
        </ul>

        <h3>Préparation</h3>
        <ol className="etapes-liste">
          {recipe.steps.map((step, i) => {
            const d = stepDuration(recipe, i);
            // Un groupe commence quand le titre change par rapport à l'étape
            // précédente : les étapes consécutives de même groupe sont rangées
            // sous ce titre (un seul niveau).
            const groupStart =
              step.group != null &&
              (i === 0 || recipe.steps[i - 1].group !== step.group);
            return (
              <Fragment key={step.id || i}>
                {groupStart && (
                  <li className="etape-groupe-titre">{step.group}</li>
                )}
                <li className="etape-item">
                  {step.text}
                  {d !== null && <span className="duree-etape"> · ⏱ {formatDuration(d)}</span>}
                </li>
              </Fragment>
            );
          })}
        </ol>

        {recipe.tips.trim() !== "" && (
          <>
            <h3>Astuces</h3>
            <p className="tip">{recipe.tips}</p>
          </>
        )}

        <div className="pied-fiche">
          {[
            recipe.source && `Source : ${recipe.source}`,
            recipe.times_made > 0 && `faite ${recipe.times_made} fois`,
            recipe.last_made_at && `dernière fois le ${formaterDate(recipe.last_made_at)}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </div>
      </article>
    </>
  );
}
