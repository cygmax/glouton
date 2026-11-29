/**
 * Worker Cloudflare de Glouton.
 *
 * Deux rôles :
 *  1. Servir le site (build Vite dans ../dist, binding ASSETS) — remplace
 *     l'hébergement GitHub Pages.
 *  2. Une petite API JSON adossée à D1 (binding DB, table `sauvegarde`) pour
 *     synchroniser le carnet :
 *       GET  /api/sante      → { ok: true } (sonde, publique)
 *       GET  /api/recettes   → la sauvegarde du carnet (enveloppe versionnée)
 *       PUT  /api/recettes   → remplace la sauvegarde (corps validé comme un import)
 *
 * Si le secret ACCES_CODE est posé (wrangler secret put ACCES_CODE), toutes les
 * routes /api/* (sauf /api/sante et /api/connexion) exigent l'en-tête
 * `x-glouton-code`.
 *
 * Verrou « comptes » (optionnel) : dès qu'un compte est posé en D1 (table
 * `comptes`, via cloudflare/ajouter-compte.ts : nom d'utilisateur + hash PBKDF2
 * du mot de passe), tout le site et toute l'API exigent une session — cookie
 * `glouton_session` signé en HMAC-SHA-256 avec le secret SESSION_SECRET (voir
 * cloudflare/acces.ts). La page de connexion (utilisateur + mot de passe) est
 * servie par le Worker :
 *   POST /api/connexion    { "utilisateur": "...", "mot_de_passe": "..." } → cookie (30 jours)
 *   POST /api/deconnexion  → expire le cookie
 * Seuls les utilisateurs référencés dans `comptes` peuvent se connecter.
 * /api/sante reste public (sonde) ; l'en-tête x-glouton-code reste accepté sur
 * l'API, notamment pour la synchro depuis la version fichier unique (file://).
 *
 * L'app reste « local-first » : le cloud n'est qu'une sauvegarde/synchro
 * optionnelle, jamais une dépendance.
 */
import { importerJSON } from "../src/storage.ts";
import type { Recette } from "../src/types.ts";
import { DUREE_SESSION_MS, signerSession, verifierMotDePasse, verifierSession } from "./acces.ts";

/** Statement D1 : `bind()` renvoie un nouveau statement, `first`/`run` l'exécutent. */
export type StatementD1 = {
  bind(...args: unknown[]): StatementD1;
  first<T = unknown>(): Promise<T | null>;
  run(): Promise<unknown>;
};

/** Bindings du Worker (définis dans wrangler.toml). Types minimaux, sans @cloudflare/workers-types. */
export type Env = {
  /** Base D1 (SQLite managé). On ne garde qu'une ligne : la sauvegarde JSON du carnet. */
  DB: { prepare(sql: string): StatementD1 };
  ASSETS?: { fetch(request: Request): Promise<Response> };
  /** Secret optionnel : code d'accès exigé sur /api/* via l'en-tête x-glouton-code. */
  ACCES_CODE?: string;
  /** Secret de signature des cookies de session (verrou). Repli : ACCES_CODE. */
  SESSION_SECRET?: string;
};

const TAILLE_MAX = 5_000_000; // 5 Mo, comme l'import de fichier
const EN_TETE_CODE = "x-glouton-code";
const NOM_COOKIE_SESSION = "glouton_session";
/**
 * Repli si ni SESSION_SECRET ni ACCES_CODE : clé éphémère par isolate (sessions
 * invalidées au redémarrage). Générée à la première requête, PAS dans le scope
 * global — Cloudflare y interdit crypto.randomUUID()/getRandomValues.
 */
let cleEphemera: string | null = null;

function cleSession(env: Env): string {
  if (env.SESSION_SECRET) return env.SESSION_SECRET;
  if (env.ACCES_CODE) return env.ACCES_CODE;
  cleEphemera ??= crypto.randomUUID();
  return cleEphemera;
}

/** Tombstone de suppression : permet de propager les suppressions entre appareils. */
type Suppression = { id: string; supprime_le: string };

/** Valide la liste des suppressions (champ optionnel de l'enveloppe). */
function validerSupprimes(v: unknown): Suppression[] {
  if (!Array.isArray(v)) return [];
  const liste: Suppression[] = [];
  for (const s of v) {
    if (typeof s === "object" && s !== null) {
      const o = s as Record<string, unknown>;
      if (typeof o.id === "string" && o.id !== "" && typeof o.supprime_le === "string") {
        liste.push({ id: o.id, supprime_le: o.supprime_le });
      }
    }
  }
  return liste;
}

/** Sécurité : le schéma existe même si les migrations D1 n'ont pas été appliquées. */
async function assurerSchema(env: Env): Promise<void> {
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS sauvegarde (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL, modifie_le TEXT NOT NULL)",
  ).run();
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS comptes (nom TEXT PRIMARY KEY COLLATE NOCASE, hash TEXT NOT NULL, mis_a_jour_le TEXT NOT NULL)",
  ).run();
}

/** Le verrou est actif dès qu'au moins un compte est référencé en D1. */
async function verrouActif(env: Env): Promise<boolean> {
  await assurerSchema(env);
  const ligne = await env.DB.prepare("SELECT nom FROM comptes LIMIT 1").first<{ nom: string }>();
  return ligne !== null;
}

/** Le cookie de session existe, a une signature valide et n'est pas expiré. */
async function sessionValide(request: Request, env: Env): Promise<boolean> {
  const cookie = request.headers.get("cookie");
  if (!cookie) return false;
  for (const partie of cookie.split(";")) {
    const egale = partie.indexOf("=");
    if (egale > 0 && partie.slice(0, egale).trim() === NOM_COOKIE_SESSION) {
      return await verifierSession(partie.slice(egale + 1).trim(), cleSession(env));
    }
  }
  return false;
}

async function lireSauvegarde(env: Env): Promise<string | null> {
  await assurerSchema(env);
  const ligne = await env.DB.prepare("SELECT json FROM sauvegarde WHERE id = 1").first<{
    json: string;
  }>();
  return ligne?.json ?? null;
}

async function ecrireSauvegarde(env: Env, json: string, modifieLe: string): Promise<void> {
  await assurerSchema(env);
  await env.DB.prepare(
    "INSERT INTO sauvegarde (id, json, modifie_le) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json, modifie_le = excluded.modifie_le",
  )
    .bind(json, modifieLe)
    .run();
}

function cors(): Record<string, string> {
  // Le code d'accès (s'il est posé) protège l'API ; CORS ouvert permet aussi à
  // la version « fichier unique » (file://) de se synchroniser.
  return {
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, PUT, OPTIONS",
    "access-control-allow-headers": "content-type, x-glouton-code",
  };
}

function json(data: unknown, statut = 200): Response {
  return jsonAvecEnTetes(data, statut, {});
}

function jsonAvecEnTetes(data: unknown, statut: number, enTetes: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status: statut,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...cors(),
      ...enTetes,
    },
  });
}

function cookieSession(valeur: string, maxAgeSecondes: number): string {
  return `${NOM_COOKIE_SESSION}=${valeur}; Path=/; Max-Age=${maxAgeSecondes}; HttpOnly; Secure; SameSite=Strict`;
}

/**
 * Autorise l'API : en-tête x-glouton-code valide, OU session signée valide.
 * Sans ACCES_CODE posé et sans verrou actif, l'API reste ouverte (historique).
 */
async function autorise(request: Request, env: Env): Promise<boolean> {
  if (env.ACCES_CODE && request.headers.get(EN_TETE_CODE) === env.ACCES_CODE) return true;
  if (await sessionValide(request, env)) return true;
  if (!env.ACCES_CODE && !(await verrouActif(env))) return true;
  return false;
}

/** POST /api/connexion : vérifie le couple utilisateur/mot de passe (hash PBKDF2 en D1) et pose le cookie signé. */
async function gererConnexion(request: Request, env: Env): Promise<Response> {
  let corps: unknown;
  try {
    corps = await request.json();
  } catch {
    return json({ erreur: "JSON invalide." }, 400);
  }
  const utilisateur = (corps as { utilisateur?: unknown } | null)?.utilisateur;
  const mdp = (corps as { mot_de_passe?: unknown } | null)?.mot_de_passe;
  if (typeof utilisateur !== "string" || utilisateur.trim() === "") {
    return json({ erreur: "Champ « utilisateur » requis." }, 400);
  }
  if (typeof mdp !== "string" || mdp === "") {
    return json({ erreur: "Champ « mot_de_passe » requis." }, 400);
  }
  await assurerSchema(env);
  if (!(await verrouActif(env))) {
    return json(
      {
        erreur:
          "Aucun compte n'est défini côté serveur : lance `deno run -A cloudflare/ajouter-compte.ts` puis applique la commande wrangler affichée.",
      },
      503,
    );
  }
  const ligne = await env.DB.prepare("SELECT hash FROM comptes WHERE nom = ? COLLATE NOCASE")
    .bind(utilisateur.trim())
    .first<{ hash: string }>();
  // Message identique pour « utilisateur inconnu » et « mauvais mot de passe » :
  // ne pas révéler quels noms sont référencés.
  if (!ligne || !(await verifierMotDePasse(mdp, ligne.hash))) {
    return json({ erreur: "Utilisateur inconnu ou mot de passe incorrect." }, 401);
  }
  const expireLe = Math.floor((Date.now() + DUREE_SESSION_MS) / 1000);
  const valeur = await signerSession(cleSession(env), expireLe);
  return jsonAvecEnTetes({ ok: true }, 200, {
    "set-cookie": cookieSession(valeur, Math.floor(DUREE_SESSION_MS / 1000)),
  });
}

/** POST /api/deconnexion : expire le cookie de session. */
function gererDeconnexion(): Response {
  return jsonAvecEnTetes({ ok: true }, 200, { "set-cookie": cookieSession("", 0) });
}

/** Page de connexion servie par le Worker quand le verrou est actif et la session absente. */
function pageConnexion(): Response {
  const html = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Glouton — connexion</title>
<style>
:root { --fond: #fffdf8; --carte: #f7f1e7; --encre: #2b2118; --accent: #a86a2a; --bord: #e3d7c3; --err: #a03030; }
@media (prefers-color-scheme: dark) {
  :root { --fond: #1d1712; --carte: #2a2119; --encre: #f0e8dc; --accent: #d18f4a; --bord: #4a3d2e; --err: #e08080; }
}
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: var(--fond); color: var(--encre); font-family: system-ui, sans-serif; padding: 1rem; }
.carte { background: var(--carte); border: 1px solid var(--bord); border-radius: 10px; padding: 1.5rem; width: 100%; max-width: 22rem; }
h1 { font-family: Georgia, serif; margin: 0 0 .25rem; font-size: 1.6rem; }
p { margin: .25rem 0 1rem; }
label { display: block; margin-bottom: .25rem; font-weight: 600; }
input { width: 100%; min-height: 44px; padding: .6rem .7rem; font-size: 1rem; border: 1px solid var(--bord); border-radius: 8px; background: var(--fond); color: var(--encre); margin-bottom: .75rem; }
button { width: 100%; min-height: 44px; padding: .6rem; font-size: 1rem; background: var(--accent); color: #fff; border: none; border-radius: 8px; cursor: pointer; }
#err { color: var(--err); margin: .75rem 0 0; }
</style>
</head>
<body>
<main class="carte">
  <h1>Glouton</h1>
  <p>Ce carnet est privé. Connectez-vous avec un compte autorisé.</p>
  <form id="f">
    <label for="user">Nom d'utilisateur</label>
    <input id="user" type="text" autocomplete="username" required autofocus>
    <label for="mdp">Mot de passe</label>
    <input id="mdp" type="password" autocomplete="current-password" required>
    <button type="submit">Se connecter</button>
  </form>
  <p id="err" role="alert" hidden></p>
</main>
<script>
document.getElementById("f").addEventListener("submit", function (e) {
  e.preventDefault();
  var err = document.getElementById("err");
  err.hidden = true;
  fetch("/api/connexion", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      utilisateur: document.getElementById("user").value,
      mot_de_passe: document.getElementById("mdp").value
    })
  }).then(function (res) {
    if (res.ok) { location.reload(); return; }
    res.json().catch(function () { return null; }).then(function (data) {
      err.textContent = (data && data.erreur) ? data.erreur : "Connexion impossible (" + res.status + ").";
      err.hidden = false;
    });
  }).catch(function () {
    err.textContent = "Serveur injoignable.";
    err.hidden = false;
  });
});
</script>
</body>
</html>`;
  return new Response(html, {
    status: 401,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

async function gererApi(request: Request, env: Env, url: URL): Promise<Response> {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors() });
  }

  if (url.pathname === "/api/sante") {
    // Sonde publique (détection d'origine côté client) : n'expose que l'état du verrou.
    return json({ ok: true, service: "glouton", version: 3, verrou: await verrouActif(env) });
  }

  if (url.pathname === "/api/connexion" && request.method === "POST") {
    return await gererConnexion(request, env);
  }

  if (url.pathname === "/api/deconnexion" && request.method === "POST") {
    return gererDeconnexion();
  }

  if (!(await autorise(request, env))) {
    return json({ erreur: "Authentification requise : session expirée ou code d'accès invalide." }, 401);
  }

  if (url.pathname === "/api/recettes" && request.method === "GET") {
    const brut = await lireSauvegarde(env);
    if (brut === null) return json({ version: 2, recettes: [] });
    try {
      return json(JSON.parse(brut));
    } catch {
      return json({ erreur: "Sauvegarde illisible côté serveur." }, 500);
    }
  }

  if (url.pathname === "/api/recettes" && request.method === "PUT") {
    const texte = await request.text();
    if (texte.length > TAILLE_MAX) {
      return json({ erreur: "Corps trop volumineux (5 Mo max)." }, 413);
    }
    let brut: unknown;
    try {
      brut = JSON.parse(texte);
    } catch {
      return json({ erreur: "JSON invalide." }, 400);
    }
    // Enveloppe { version, recettes, supprimes? } ou ancien tableau nu.
    const enveloppe = Array.isArray(brut) ? { recettes: brut } : (brut as Record<string, unknown>);
    let recettes: Recette[];
    try {
      recettes = importerJSON(JSON.stringify(enveloppe.recettes ?? [])); // même validation qu'un import
    } catch (e) {
      return json({ erreur: e instanceof Error ? e.message : "JSON invalide." }, 400);
    }
    const supprimes = validerSupprimes(enveloppe.supprimes);
    const maintenant = new Date().toISOString();
    await ecrireSauvegarde(
      env,
      JSON.stringify({ version: 2, modifie_le: maintenant, recettes, supprimes }),
      maintenant,
    );
    return json({ ok: true, total: recettes.length, supprimes: supprimes.length });
  }

  return json({ erreur: "Route inconnue." }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await traiter(request, env);
    } catch (e) {
      // Jamais de 500 « nue » de workerd : le JSON est lisible par la page de
      // connexion et console.error part dans `wrangler tail` / les logs CF.
      console.error("Erreur interne Glouton :", e);
      return json(
        { erreur: `Erreur interne côté serveur : ${e instanceof Error ? e.message : String(e)}` },
        500,
      );
    }
  },
};

async function traiter(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname.startsWith("/api/")) return await gererApi(request, env, url);
  // Verrou « compte » : actif dès qu'un compte est référencé en D1.
  if (await verrouActif(env) && !(await sessionValide(request, env))) {
    if (request.method === "GET" || request.method === "HEAD") return pageConnexion();
    return new Response("Authentification requise.", {
      status: 401,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
  // Le reste est servi depuis les assets (build Vite). L'app utilise le
  // routage par hash (#/…), donc aucune route profonde côté serveur.
  if (env.ASSETS) return await env.ASSETS.fetch(request);
  return new Response("Glouton : assets absents — lancer `npm run build:pwa` avant le deploy.", {
    status: 503,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
