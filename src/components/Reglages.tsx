import { useRef, useState } from "react";
import type { Recette } from "../types.ts";
import { exporterJSON, importerJSON } from "../storage.ts";

type Props = {
  recettes: Recette[];
  onRemplacerTout: (recettes: Recette[]) => void;
};

export function Reglages({ recettes, onRemplacerTout }: Props) {
  const [message, setMessage] = useState("");
  const [erreur, setErreur] = useState("");
  const [confirmerImport, setConfirmerImport] = useState(false);
  const fichier = useRef<HTMLInputElement>(null);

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

  function choisirFichier() {
    fichier.current?.click();
  }

  async function chargerFichier(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    setConfirmerImport(false);
    if (!f) return;
    try {
      const texte = await f.text();
      const liste = importerJSON(texte);
      onRemplacerTout(liste);
      setMessage(`${liste.length} recette(s) importée(s) — le carnet a été remplacé.`);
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
          les recettes vivent dans ce navigateur, et rien n'est envoyé sur Internet.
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
          Recharge un fichier exporté précédemment. <strong>Attention :</strong> cela
          remplace tout le carnet actuel.
        </p>
        <div className="reglages-actions">
          {confirmerImport ? (
            <>
              <button className="bouton danger" onClick={choisirFichier}>
                Confirmer l'import — remplace les {recettes.length} recette(s) actuelles
              </button>
              <button className="bouton discret" onClick={() => setConfirmerImport(false)}>
                Annuler
              </button>
            </>
          ) : (
            <button className="bouton" onClick={() => setConfirmerImport(true)}>
              Choisir un fichier…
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
        <h2>Où vivent les données</h2>
        <p>
          Dans le stockage local de ce navigateur, sous la clé{" "}
          <code>glouton.recettes.v1</code>. Conséquence à connaître : le carnet est
          propre à cet appareil et à ce navigateur. Une recette ajoutée sur le
          téléphone n'apparaîtra pas sur l'ordinateur. L'export JSON est le seul
          moyen de transporter le carnet.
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