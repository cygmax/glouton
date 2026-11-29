import { useRef, useState } from "react";
import type { Recipe } from "../types.ts";
import { exportJSON, importJSON } from "../storage.ts";
import keycloak, { logout, isLocalContext } from "../keycloak.ts";
import type { MergeReport } from "../lib/merge.ts";
import type { CloudConfig, SyncStatus } from "../lib/sync.ts";

type Props = {
  recipes: Recipe[];
  onImportMerge: (recipes: Recipe[]) => MergeReport;
  onReplaceAll: (recipes: Recipe[]) => void;
  cloudConfig: CloudConfig | null;
  syncStatus: SyncStatus;
  onSaveCloudConfig: (c: CloudConfig) => void;
  /** Tire le serveur, fusionne, repousse. Renvoie un message pour l'UI. */
  onSync: () => Promise<string>;
};

/** Texte lisible du statut de synchro (null = rien à afficher). */
function syncStatusText(s: SyncStatus): { text: string; error: boolean } | null {
  switch (s.status) {
    case "syncing":
      return { text: "Synchro en cours…", error: false };
    case "ok":
      return {
        text: `Dernière synchro réussie le ${new Date(s.when).toLocaleString("fr-FR")}.`,
        error: false,
      };
    case "error":
      return { text: `Erreur de synchro : ${s.message}`, error: true };
    default:
      return null;
  }
}

export function Settings({
  recipes,
  onImportMerge,
  onReplaceAll,
  cloudConfig,
  syncStatus,
  onSaveCloudConfig,
  onSync,
}: Props) {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [currentMode, setCurrentMode] = useState<"fusion" | "remplacer">("fusion");
  const fichier = useRef<HTMLInputElement>(null);
  // Brouillon du formulaire cloud (validé par « Enregistrer »).
  const [cloudUrl, setCloudUrl] = useState(cloudConfig?.url ?? "");
  const [cloudCode, setCloudCode] = useState(cloudConfig?.code ?? "");
  const [cloudActive, setCloudActive] = useState(cloudConfig?.active ?? false);

  function saveCloud() {
    const cfg: CloudConfig = { url: cloudUrl.trim(), code: cloudCode, active: cloudActive };
    if (cfg.active && cfg.url === "") {
      setError("L'URL du serveur est obligatoire pour activer la synchro.");
      setMessage("");
      return;
    }
    onSaveCloudConfig(cfg);
    setError("");
    setMessage(cfg.active ? "Synchro activée — premier échange en cours…" : "Synchro désactivée.");
  }

  async function syncNow() {
    setMessage("");
    setError("");
    const m = await onSync();
    if (m.startsWith("Échec")) setError(m);
    else setMessage(m);
  }

  function download() {
    const json = exportJSON(recipes);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const day = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `glouton-${day}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setMessage(`${recipes.length} recette(s) exportée(s).`);
    setError("");
  }

  function pickFile(mode: "fusion" | "remplacer") {
    setCurrentMode(mode);
    fichier.current?.click();
  }

  async function loadFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    setConfirmReplace(false);
    if (!f) return;
    try {
      const text = await f.text();
      const list = importJSON(text);
      if (currentMode === "fusion") {
        const report = onImportMerge(list);
        setMessage(
          `Import : ${report.added} ajoutée(s), ${report.updated} mise(s) à day, ${report.skipped} doublon(s) ignoré(s) — ${report.result.length} recette(s) au total.`,
        );
      } else {
        onReplaceAll(list);
        setMessage(`${list.length} recette(s) importée(s) — le carnet a été remplacé.`);
      }
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import impossible.");
      setMessage("");
    }
  }

  return (
    <>
      <h1>Réglages</h1>

      <div className="reglages-bloc">
        <h2>Compte</h2>
        {isLocalContext() ? (
          <p>
            Mode local (dev ou fichier unique) : aucune connexion Keycloak n'est demandée.
            Le bouton « Se déconnecter » apparaît sur la version en ligne
            (glouton.cygma.store).
          </p>
        ) : (
          <>
            <p>
              Connecté via Keycloak
              {typeof keycloak.tokenParsed?.preferred_username === "string"
                ? ` (${keycloak.tokenParsed.preferred_username})`
                : ""}
              . La déconnexion met fin à la session SSO : rouvrir Glouton redemandera de
              s'identifier.
            </p>
            <div className="reglages-actions">
              <button className="bouton danger" onClick={logout}>
                Se déconnecter
              </button>
            </div>
          </>
        )}
      </div>

      <div className="reglages-bloc">
        <h2>Export</h2>
        <p>
          Télécharge tout le carnet dans un fichier JSON. C'est ta sauvegarde :
          les recettes vivent dans ce navigateur
          {cloudConfig?.active
            ? ", et sont aussi synchronisées avec ton serveur Cloudflare (voir ci-dessous)"
            : ", et rien n'est envoyé sur Internet"}
          .
        </p>
        <div className="reglages-actions">
          <button className="bouton principal" onClick={download}>
            Exporter ({recipes.length} recette{recipes.length > 1 ? "s" : ""})
          </button>
        </div>
      </div>

      <div className="reglages-bloc">
        <h2>Import</h2>
        <p>
          Recharge un fichier exporté précédemment. Par défaut, l'import <strong>ajoute</strong>{" "}
          au carnet : les recettes inconnues sont ajoutées, un même titre (accents et casse
          ignorés) est ignoré, et une même recette plus récente remplace l'ancienne.{" "}
          <strong>Rien n'est effacé.</strong>
        </p>
        <div className="reglages-actions">
          <button className="bouton principal" onClick={() => pickFile("fusion")}>
            Choisir un fichier… (ajoute au carnet)
          </button>
          {confirmReplace ? (
            <>
              <button
                className="bouton danger"
                onClick={() => pickFile("remplacer")}
              >
                Confirmer — remplacer les {recipes.length} recette(s) actuelles
              </button>
              <button className="bouton discret" onClick={() => setConfirmReplace(false)}>
                Annuler
              </button>
            </>
          ) : (
            <button className="bouton danger" onClick={() => setConfirmReplace(true)}>
              Remplacer tout par un fichier…
            </button>
          )}
          <input
            ref={fichier}
            type="file"
            accept="application/json,.json"
            onChange={loadFile}
            style={{ display: "none" }}
          />
        </div>
      </div>

      <div className="reglages-bloc">
        <h2>Synchronisation Cloudflare</h2>
        <p>
          Pour garder le même carnet sur plusieurs appareils, fais héberger Glouton sur ton
          Worker Cloudflare (voir <code>cloudflare/wrangler.toml</code>) : le carnet est poussé
          vers le serveur après chaque modification et tiré au démarrage.{" "}
          <strong>L'app reste locale et marche hors-ligne</strong> : le serveur n'est qu'une
          sauvegarde. Ajouts, mises à day <em>et suppressions</em> sont propagés
          (les suppressions passent par des tombstones datées).
        </p>
        <div className="champ">
          <label htmlFor="cloud-url">URL du serveur</label>
          <input
            id="cloud-url"
            type="url"
            placeholder="https://glouton.<ton-compte>.workers.dev"
            value={cloudUrl}
            onChange={(e) => setCloudUrl(e.target.value)}
          />
        </div>
        <div className="champ">
          <label htmlFor="cloud-code">
            Code d'accès (si le secret <code>ACCESS_CODE</code> est posé côté serveur)
          </label>
          <input
            id="cloud-code"
            type="password"
            autoComplete="off"
            value={cloudCode}
            onChange={(e) => setCloudCode(e.target.value)}
          />
        </div>
        <label className="case">
          <input
            type="checkbox"
            checked={cloudActive}
            onChange={(e) => setCloudActive(e.target.checked)}
          />
          Activer la synchronisation
        </label>
        <div className="reglages-actions">
          <button className="bouton principal" onClick={saveCloud}>
            Enregistrer
          </button>
          <button
            className="bouton"
            disabled={!cloudActive || cloudUrl.trim() === ""}
            onClick={syncNow}
          >
            Synchroniser maintenant
          </button>
        </div>
        {(() => {
          const s = syncStatusText(syncStatus);
          if (!s) return null;
          return (
            <p className={s.error ? "erreur" : "vide"} role={s.error ? "alert" : "status"}>
              {s.text}
            </p>
          );
        })()}
      </div>

      <div className="reglages-bloc">
        <h2>Où vivent les données</h2>
        <p>
          Dans le stockage local de ce navigateur, sous la clé{" "}
          <code>glouton.recipes.v3</code>
          {cloudConfig?.active
            ? ", et une copie est synchronisée sur ton serveur Cloudflare (section ci-dessus)."
            : ". Conséquence à connaître : le carnet est propre à cet appareil et à ce navigateur. Une recette ajoutée sur le téléphone n'apparaîtra pas sur l'ordinateur."}{" "}
          L'export JSON reste le moyen de transporter le carnet à la main.
        </p>
      </div>

      {message !== "" && (
        <p className="vide" role="status">
          {message}
        </p>
      )}
      {error !== "" && (
        <p className="erreur" role="alert">
          {error}
        </p>
      )}
    </>
  );
}