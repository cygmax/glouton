/**
 * Ajoute (ou remplace) un compte du verrou de glouton.cygma.store — table D1 `accounts`.
 *
 *   deno run -A cloudflare/add-account.ts             # applique directement via wrangler
 *   deno run -A cloudflare/add-account.ts --afficher  # affiche seulement le SQL
 *   GLOUTON_USER=alice GLOUTON_PASSWORD=… deno run -A cloudflare/add-account.ts   # sans saisie
 *
 * Le mot de passe n'est jamais stocké en clair : seul son hash PBKDF2-SHA-256
 * (600 000 itérations, sel aléatoire) part en D1. Dès qu'au moins un compte
 * existe, le Worker verrouille tout le site derrière sa page de connexion
 * (utilisateur + mot de passe) — voir worker.ts.
 *
 * Supprimer un compte :  deno run -A npm:wrangler@4 d1 execute glouton --remote \
 *   --config cloudflare/wrangler.toml --command "DELETE FROM accounts WHERE name = 'alice'"
 *
 * À compléter par :  npx wrangler secret put SESSION_SECRET  (32+ caractères
 * aléatoires, ex. `openssl rand -hex 32`) — clé de signature des cookies de session.
 */
import { hacherMotDePasse } from "./auth.ts";

function stty(args: string[]): void {
  new Deno.Command("stty", { args, stdin: "inherit", stdout: "inherit", stderr: "inherit" }).outputSync();
}

async function lireMotDePasse(): Promise<string> {
  const fromEnv = Deno.env.get("GLOUTON_PASSWORD");
  if (fromEnv) return fromEnv;
  stty(["-echo"]);
  const mdp = prompt("Mot de passe du compte :") ?? "";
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
const name = (Deno.env.get("GLOUTON_USER") ?? prompt("Nom d'utilisateur :") ?? "").trim();
if (name === "") {
  console.error("Nom d'utilisateur vide — abandonné.");
  Deno.exit(1);
}
const mdp = await lireMotDePasse();
const hash = await hacherMotDePasse(mdp);
// Échappement SQL du nom (les arguments de Deno.Command passent sans shell, mais le SQL lui-même si).
const nameSql = name.replace(/'/g, "''");
const sql =
  `INSERT OR REPLACE INTO accounts (name, hash, updated_at) VALUES ('${nameSql}', '${hash}', '${new Date().toISOString()}');`;

if (Deno.args.includes("--afficher")) {
  console.log(sql);
  Deno.exit(0);
}

console.log(`Hash PBKDF2-SHA-256 calculé pour « ${name} ». Application en D1 (wrangler d1 execute)…`);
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

console.log("\nCompte posé. Le site est verrouillé dès maintenant (le Worker lit D1 à chaque requête).");
console.log("Vérification : curl -s https://glouton.cygma.store/api/sante  →  { …, \"verrou\": true }");
console.log("Pense aussi à poser la clé de session :  npx wrangler secret put SESSION_SECRET --config cloudflare/wrangler.toml");
