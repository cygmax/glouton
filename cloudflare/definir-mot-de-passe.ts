/**
 * Pose le mot de passe du verrou de glouton.cygma.store (table D1 `acces`).
 *
 *   deno run -A cloudflare/definir-mot-de-passe.ts             # applique directement via wrangler
 *   deno run -A cloudflare/definir-mot-de-passe.ts --afficher  # affiche seulement le SQL
 *   GLOUTON_MDP="…" deno run -A cloudflare/definir-mot-de-passe.ts   # sans saisie interactive
 *
 * Le mot de passe n'est jamais stocké en clair : seul son hash PBKDF2-SHA-256
 * (600 000 itérations, sel aléatoire) part en D1. Dès ce hash posé, le Worker
 * verrouille tout le site derrière sa page de connexion (voir worker.ts).
 * À compléter par :  npx wrangler secret put SESSION_SECRET  (32+ caractères aléatoires,
 * ex. `openssl rand -hex 32`) — clé de signature des cookies de session.
 */
import { hacherMotDePasse } from "./acces.ts";

async function lireMotDePasse(): Promise<string> {
  const depuisEnv = Deno.env.get("GLOUTON_MDP");
  if (depuisEnv) return depuisEnv;
  const stty = (args: string[]) =>
    new Deno.Command("stty", { args, stdin: "inherit", stdout: "inherit", stderr: "inherit" }).outputSync();
  stty(["-echo"]);
  const mdp = prompt("Mot de passe du carnet :") ?? "";
  stty(["echo"]);
  console.log("");
  const confirmation = prompt("Confirmez le mot de passe :") ?? "";
  if (mdp === "" || mdp !== confirmation) {
    console.error("Mot de passe vide ou confirmation différente — abandonné.");
    Deno.exit(1);
  }
  return mdp;
}

const racine = new URL("../", import.meta.url).pathname;
const mdp = await lireMotDePasse();
const hash = await hacherMotDePasse(mdp);
const sql =
  `INSERT OR REPLACE INTO acces (id, hash, mis_a_jour_le) VALUES (1, '${hash}', '${new Date().toISOString()}');`;

if (Deno.args.includes("--afficher")) {
  console.log(sql);
  Deno.exit(0);
}

console.log("Hash PBKDF2-SHA-256 calculé. Application en D1 (wrangler d1 execute)…");
const { code, success } = await new Deno.Command("deno", {
  args: [
    "run",
    "-A",
    "npm:wrangler@4",
    "d1",
    "execute",
    "glouton",
    "--remote",
    "--config",
    "cloudflare/wrangler.toml",
    "--command",
    sql,
  ],
  cwd: racine,
  stdout: "inherit",
  stderr: "inherit",
}).output();
if (!success) Deno.exit(code);

console.log("\nMot de passe posé. Le site est verrouillé au prochain déploiement du Worker.");
console.log("Vérification : curl -s https://glouton.cygma.store/api/sante  →  { …, \"verrou\": true }");
console.log("Pense aussi à poser la clé de session :  npx wrangler secret put SESSION_SECRET --config cloudflare/wrangler.toml");
