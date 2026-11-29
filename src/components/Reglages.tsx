import { useRef, useState } from "react";
import type { Recette } from "../types.ts";
import { exporterJSON, importerJSON } from "../storage.ts";
import type { RapportFusion } from "../lib/fusion.ts";
import type { ConfigCloud, StatutSynchro } from "../lib/synchro.ts";

type Props = {
  recettes: Recette[];
  onImporterFusion: (recettes: Recette[]) => RapportFusion;
  onRemplacerTout: (recettes: Recette[]) => void;
  configCloud: ConfigCloud | null;
  statutSynchro: StatutSynchro;
  onEnregistrerConfigCloud: (c: ConfigCloud) => void;
  /** Tire le serveur, fusionne, repousse. Renvoie un message pour l'UI. */
  onSynchroniser: () => Promise<string>;
};

/** Texte lisible du statut de synchro (null = rien à afficher). */
function texteStatutSynchro(s: StatutSynchro): { texte: string; erreur: boolean } | null {
  switch (s.etat) {
    case "en-cours":
      return { texte: "Synchro en cours…", erreur: false };
    case "ok":
      return {
        texte: `Dernière synchro réussie le ${new Date(s.quand).toLocaleString("fr-FR")}.`,
        erreur: false,
      };
    case "erreur":
      return { texte: `Erreur de synchro : ${s.message}`, erreur: true };
    default:
      return null;
  }
}

export function Reglages({
  recettes,
  onImporterFusion,
  onRemplacerTout,
  configCloud,
  statutSynchro,
  onEnregistrerConfigCloud,
  onSynchroniser,
}: Props) {
  const [message, setMessage] = useState("");
  const [erreur, setErreur] = useState("");
  const [confirmerRemplacer, setConfirmerRemplacer] = useState(false);
  const [modeEnCours, setModeEnCours] = useState<"fusion" | "remplacer">("fusion");
  const fichier = useRef<HTMLInputElement>(null);
  // Brouillon du formulaire cloud (validé par « Enregistrer »).
  const [urlCloud, setUrlCloud] = useState(configCloud?.url ?? "");
  const [codeCloud, setCodeCloud] = useState(configCloud?.code ?? "");
  const [actifCloud, setActifCloud] = useState(configCloud?.actif ?? false);

  function enregistrerCloud() {
    const cfg: ConfigCloud = { url: urlCloud.trim(), code: codeCloud, actif: actifCloud };
    if (cfg.actif && cfg.url === "") {
      setErreur("L'URL du serveur est obligatoire pour activer la synchro.");
      setMessage("");
      return;
    }
    onEnregistrerConfigCloud(cfg);
    setErreur("");
    setMessage(cfg.actif ? "Synchro activée — premier échange en cours…" : "Synchro désactivée.");
  }

  async function synchroniserMaintenant() {
    setMessage("");
    setErreur("");
    const m = await onSynchroniser();
    if (m.startsWith("Échec")) setErreur(m);
    else setMessage(m);
  }

  function telecharger() {
    const json = exporterJSON(recettes);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const jour = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `glouton-${jour}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setMessage(`${recettes.length} recette(s) exportée(s).`);
    setErreur("");
  }

  function choisirFichier(mode: "fusion" | "remplacer") {
    setModeEnCours(mode);
    fichier.current?.click();
  }

  async function chargerFichier(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    setConfirmerRemplacer(false);
    if (!f) return;
    try {
      const texte = await f.text();
      const liste = importerJSON(texte);
      if (modeEnCours === "fusion") {
        const rapport = onImporterFusion(liste);
        setMessage(
          `Import : ${rapport.ajoutes} ajoutée(s), ${rapport.misesAJour} mise(s) à jour, ${rapport.doublons} doublon(s) ignoré(s) — ${rapport.resultat.length} recette(s) au total.`,
        );
      } else {
        onRemplacerTout(liste);
        setMessage(`${liste.length} recette(s) importée(s) — le carnet a été remplacé.`);
      }
      setErreur("");
    } catch (err) {
      setErreur(err instanceof Error ? err.message : "Import impossible.");
      setMessage("");
    }
  }

  return (
    <>
      <h1>Réglages</h1>

      <div className="reglages-bloc">
        <h2>Export</h2>
        <p>
          Télécharge tout le carnet dans un fichier JSON. C'est ta sauvegarde :
          les recettes vivent dans ce navigateur
          {configCloud?.actif
            ? ", et sont aussi synchronisées avec ton serveur Cloudflare (voir ci-dessous)"
            : ", et rien n'est envoyé sur Internet"}
          .
        </p>
        <div className="reglages-actions">
          <button className="bouton principal" onClick={telecharger}>
            Exporter ({recettes.length} recette{recettes.length > 1 ? "s" : ""})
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
          <button className="bouton principal" onClick={() => choisirFichier("fusion")}>
            Choisir un fichier… (ajoute au carnet)
          </button>
          {confirmerRemplacer ? (
            <>
              <button
                className="bouton danger"
                onClick={() => choisirFichier("remplacer")}
              >
                Confirmer — remplacer les {recettes.length} recette(s) actuelles
              </button>
              <button className="bouton discret" onClick={() => setConfirmerRemplacer(false)}>
                Annuler
              </button>
            </>
          ) : (
            <button className="bouton danger" onClick={() => setConfirmerRemplacer(true)}>
              Remplacer tout par un fichier…
            </button>
          )}
          <input
            ref={fichier}
            type="file"
            accept="application/json,.json"
            onChange={chargerFichier}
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
          sauvegarde. Ajouts, mises à jour <em>et suppressions</em> sont propagés
          (les suppressions passent par des tombstones datées).
        </p>
        <div className="champ">
          <label htmlFor="cloud-url">URL du serveur</label>
          <input
            id="cloud-url"
            type="url"
            placeholder="https://glouton.<ton-compte>.workers.dev"
            value={urlCloud}
            onChange={(e) => setUrlCloud(e.target.value)}
          />
        </div>
        <div className="champ">
          <label htmlFor="cloud-code">
            Code d'accès (si le secret <code>ACCES_CODE</code> est posé côté serveur)
          </label>
          <input
            id="cloud-code"
            type="password"
            autoComplete="off"
            value={codeCloud}
            onChange={(e) => setCodeCloud(e.target.value)}
          />
        </div>
        <label className="case">
          <input
            type="checkbox"
            checked={actifCloud}
            onChange={(e) => setActifCloud(e.target.checked)}
          />
          Activer la synchronisation
        </label>
        <div className="reglages-actions">
          <button className="bouton principal" onClick={enregistrerCloud}>
            Enregistrer
          </button>
          <button
            className="bouton"
            disabled={!actifCloud || urlCloud.trim() === ""}
            onClick={synchroniserMaintenant}
          >
            Synchroniser maintenant
          </button>
        </div>
        {(() => {
          const s = texteStatutSynchro(statutSynchro);
          if (!s) return null;
          return (
            <p className={s.erreur ? "erreur" : "vide"} role={s.erreur ? "alert" : "status"}>
              {s.texte}
            </p>
          );
        })()}
      </div>

      <div className="reglages-bloc">
        <h2>Où vivent les données</h2>
        <p>
          Dans le stockage local de ce navigateur, sous la clé{" "}
          <code>glouton.recettes.v2</code>
          {configCloud?.actif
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
      {erreur !== "" && (
        <p className="erreur" role="alert">
          {erreur}
        </p>
      )}
    </>
  );
}