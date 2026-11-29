/**
 * Worker Cloudflare de Glouton.
 *
 * Deux rôles :
 *  1. Servir le site (build Vite dans ../dist, binding ASSETS) — remplace
 *     l'hébergement GitHub Pages.
 *  2. Une petite API JSON adossée à D1 (binding DB, table `backup`) pour
 *     synchroniser le carnet :
 *       GET  /api/health     → { ok: true, locked: bool } (sonde, publique)
 *       GET  /api/recipes    → la backup du carnet (enveloppe v3)
 *       PUT  /api/recipes    → remplace la backup (corps validé comme un import)
 *
 * Si le secret ACCESS_CODE est posé (wrangler secret put ACCESS_CODE), toutes les
 * routes /api/* (sauf /api/health et /api/login) exigent l'en-tête
 * `x-glouton-code`.
 *
 * Verrou « compte » (optionnel) : dès qu'un compte est posé en D1 (table
 * `accounts`, via cloudflare/add-account.ts : name + hash PBKDF2 du mot de
 * passe), tout le site et toute l'API exigent une session — cookie
 * `glouton_session` signé en HMAC-SHA-256 avec le secret SESSION_SECRET (voir
 * cloudflare/auth.ts). La page de connexion (username + password) est servie
 * par le Worker :
 *   POST /api/login    { "username": "...", "password": "..." } → cookie (30 jours)
 *   POST /api/logout   → expire le cookie
 * Seuls les utilisateurs référencés dans `accounts` peuvent se connecter.
 * /api/health reste public (sonde) ; l'en-tête x-glouton-code reste accepté sur
 * l'API, notamment pour la synchro depuis la version fichier unique (file://).
 *
 * L'app reste « local-first » : le cloud n'est qu'une backup/synchro
 * optionnelle, jamais une dépendance.
 */
import { importJSON } from "../src/storage.ts";
import type { Recipe } from "../src/types.ts";
import { SESSION_DURATION_MS, signerSession, verifyPassword, verifySession } from "./auth.ts";

/** Statement D1 : `bind()` renvoie un nouveau statement, `first`/`run` l'exécutent. */
export type D1Statement = {
  bind(...args: unknown[]): D1Statement;
  first<T = unknown>(): Promise<T | null>;
  run(): Promise<unknown>;
};

/** Bindings du Worker (définis dans wrangler.toml). Types minimaux, sans @cloudflare/workers-types. */
export type Env = {
  /** Base D1 (SQLite managé). On ne garde qu'une ligne : la backup JSON du carnet. */
  DB: { prepare(sql: string): D1Statement };
  ASSETS?: { fetch(request: Request): Promise<Response> };
  /** Secret optionnel : code d'accès exigé sur /api/* via l'en-tête x-glouton-code. */
  ACCESS_CODE?: string;
  /** Secret de signature des cookies de session (verrou). Repli : ACCESS_CODE. */
  SESSION_SECRET?: string;
};

const MAX_BODY_SIZE = 5_000_000; // 5 Mo, comme l'import de fichier
const ACCESS_HEADER = "x-glouton-code";
const SESSION_COOKIE = "glouton_session";
/**
 * Repli si ni SESSION_SECRET ni ACCESS_CODE : clé éphémère par isolate (sessions
 * invalidées au redémarrage). Générée à la première requête, PAS dans le scope
 * global — Cloudflare y interdit crypto.randomUUID()/getRandomValues.
 */
let ephemeralKey: string | null = null;

function sessionKey(env: Env): string {
  if (env.SESSION_SECRET) return env.SESSION_SECRET;
  if (env.ACCESS_CODE) return env.ACCESS_CODE;
  ephemeralKey ??= crypto.randomUUID();
  return ephemeralKey;
}

/** Tombstone de suppression : permet de propager les suppressions entre appareils. */
type Tombstone = { id: string; deleted_at: string };

/** Valide la liste des suppressions (champ optionnel de l'enveloppe). */
function validateTombstones(v: unknown): Tombstone[] {
  if (!Array.isArray(v)) return [];
  const list: Tombstone[] = [];
  for (const s of v) {
    if (typeof s === "object" && s !== null) {
      const o = s as Record<string, unknown>;
      if (typeof o.id === "string" && o.id !== "") {
        // Accepte la clé courante (deleted_at) et l'ancienne clé française (supprime_le).
        const at =
          typeof o.deleted_at === "string"
            ? o.deleted_at
            : typeof o.supprime_le === "string"
              ? o.supprime_le
              : null;
        if (at !== null) list.push({ id: o.id, deleted_at: at });
      }
    }
  }
  return list;
}

/** Sécurité : le schéma existe même si les migrations D1 n'ont pas été appliquées. */
async function ensureSchema(env: Env): Promise<void> {
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS backup (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL, updated_at TEXT NOT NULL)",
  ).run();
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS accounts (name TEXT PRIMARY KEY COLLATE NOCASE, hash TEXT NOT NULL, updated_at TEXT NOT NULL)",
  ).run();
}

/** Le verrou est actif dès qu'au moins un compte est référencé en D1. */
async function lockActive(env: Env): Promise<boolean> {
  await ensureSchema(env);
  const ligne = await env.DB.prepare("SELECT name FROM accounts LIMIT 1").first<{ name: string }>();
  return ligne !== null;
}

/** Le cookie de session existe, a une signature valide et n'est pas expiré. */
async function hasValidSession(request: Request, env: Env): Promise<boolean> {
  const cookie = request.headers.get("cookie");
  if (!cookie) return false;
  for (const part of cookie.split(";")) {
    const egale = part.indexOf("=");
    if (egale > 0 && part.slice(0, egale).trim() === SESSION_COOKIE) {
      return await verifySession(part.slice(egale + 1).trim(), sessionKey(env));
    }
  }
  return false;
}

async function readBackup(env: Env): Promise<string | null> {
  await ensureSchema(env);
  const ligne = await env.DB.prepare("SELECT json FROM backup WHERE id = 1").first<{
    json: string;
  }>();
  return ligne?.json ?? null;
}

async function writeBackup(env: Env, json: string, updatedAt: string): Promise<void> {
  await ensureSchema(env);
  await env.DB.prepare(
    "INSERT INTO backup (id, json, updated_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at",
  )
    .bind(json, updatedAt)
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
  return jsonWithHeaders(data, statut, {});
}

function jsonWithHeaders(data: unknown, statut: number, extraHeaders: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status: statut,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...cors(),
      ...extraHeaders,
    },
  });
}

function sessionCookieValue(value: string, maxAgeSecondes: number): string {
  return `${SESSION_COOKIE}=${value}; Path=/; Max-Age=${maxAgeSecondes}; HttpOnly; Secure; SameSite=Strict`;
}

/**
 * Autorise l'API : en-tête x-glouton-code valide, OU session signée valide.
 * Sans ACCESS_CODE posé et sans verrou actif, l'API reste ouverte (historique).
 */
async function isAuthorized(request: Request, env: Env): Promise<boolean> {
  if (env.ACCESS_CODE && request.headers.get(ACCESS_HEADER) === env.ACCESS_CODE) return true;
  if (await hasValidSession(request, env)) return true;
  if (!env.ACCESS_CODE && !(await lockActive(env))) return true;
  return false;
}

/** POST /api/connexion : vérifie le couple utilisateur/mot de passe (hash PBKDF2 en D1) et pose le cookie signé. */
async function handleLogin(request: Request, env: Env): Promise<Response> {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return json({ error: "JSON invalide." }, 400);
  }
  const username = (payload as { username?: unknown } | null)?.username;
  const password = (payload as { password?: unknown } | null)?.password;
  if (typeof username !== "string" || username.trim() === "") {
    return json({ error: "Champ « utilisateur » requis." }, 400);
  }
  if (typeof password !== "string" || password === "") {
    return json({ error: "Champ « mot_de_passe » requis." }, 400);
  }
  await ensureSchema(env);
  if (!(await lockActive(env))) {
    return json(
      {
        error:
          "Aucun compte n'est défini côté serveur : lance `deno run -A cloudflare/add-account.ts` puis applique la commande wrangler affichée.",
      },
      503,
    );
  }
  const ligne = await env.DB.prepare("SELECT hash FROM accounts WHERE name = ? COLLATE NOCASE")
    .bind(username.trim())
    .first<{ hash: string }>();
  // Message identique pour « utilisateur inconnu » et « mauvais mot de passe » :
  // ne pas révéler quels noms sont référencés.
  if (!ligne || !(await verifyPassword(password, ligne.hash))) {
    return json({ error: "Utilisateur inconnu ou mot de passe incorrect." }, 401);
  }
  const expiresAt = Math.floor((Date.now() + SESSION_DURATION_MS) / 1000);
  const value = await signerSession(sessionKey(env), expiresAt);
  return jsonWithHeaders({ ok: true }, 200, {
    "set-cookie": sessionCookieValue(value, Math.floor(SESSION_DURATION_MS / 1000)),
  });
}

/** POST /api/deconnexion : expire le cookie de session. */
function handleLogout(): Response {
  return jsonWithHeaders({ ok: true }, 200, { "set-cookie": sessionCookieValue("", 0) });
}

/** Page de connexion servie par le Worker quand le verrou est actif et la session absente. */
function loginPage(): Response {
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
  fetch("/api/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      username: document.getElementById("user").value,
      password: document.getElementById("mdp").value
    })
  }).then(function (res) {
    if (res.ok) { location.reload(); return; }
    res.json().catch(function () { return null; }).then(function (data) {
      err.textContent = (data && data.error) ? data.error : "Connexion impossible (" + res.status + ").";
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

async function handleApi(request: Request, env: Env, url: URL): Promise<Response> {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors() });
  }

  if (url.pathname === "/api/health") {
    // Sonde publique (détection d'origine côté client) : n'expose que l'état du verrou.
    return json({ ok: true, service: "glouton", version: 4, locked: await lockActive(env) });
  }

  if (url.pathname === "/api/login" && request.method === "POST") {
    return await handleLogin(request, env);
  }

  if (url.pathname === "/api/logout" && request.method === "POST") {
    return handleLogout();
  }

  if (!(await isAuthorized(request, env))) {
    return json({ error: "Authentification requise : session expirée ou code d'accès invalide." }, 401);
  }

  if (url.pathname === "/api/recipes" && request.method === "GET") {
    const raw = await readBackup(env);
    if (raw === null) return json({ version: 3, recipes: [] });
    try {
      const stored = JSON.parse(raw) as Record<string, unknown>;
      // Normalise l'enveloppe en v3 (accepte les anciennes clés françaises v2 : recettes/supprimes/modifie_le).
      const envelope = Array.isArray(stored) ? { recipes: stored } : stored;
      return json({
        version: 3,
        updated_at:
          typeof envelope.updated_at === "string"
            ? envelope.updated_at
            : typeof envelope.modifie_le === "string"
              ? envelope.modifie_le
              : null,
        recipes: envelope.recipes ?? envelope.recettes ?? [],
        deleted: envelope.deleted ?? envelope.supprimes ?? [],
      });
    } catch {
      return json({ error: "Sauvegarde illisible côté serveur." }, 500);
    }
  }

  if (url.pathname === "/api/recipes" && request.method === "PUT") {
    const text = await request.text();
    if (text.length > MAX_BODY_SIZE) {
      return json({ error: "Corps trop volumineux (5 Mo max)." }, 413);
    }
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      return json({ error: "JSON invalide." }, 400);
    }
    // Enveloppe { version, recipes, deleted? } (accepte les anciennes clés françaises) ou tableau nu.
    const envelope = Array.isArray(raw) ? { recipes: raw } : (raw as Record<string, unknown>);
    let recipes: Recipe[];
    try {
      recipes = importJSON(JSON.stringify(envelope.recipes ?? envelope.recettes ?? [])); // même validation qu'un import
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : "JSON invalide." }, 400);
    }
    const tombstones = validateTombstones(envelope.deleted ?? envelope.supprimes);
    const now = new Date().toISOString();
    await writeBackup(env, JSON.stringify({ version: 3, updated_at: now, recipes, deleted: tombstones }), now);
    return json({ ok: true, total: recipes.length, deleted: tombstones.length });
  }

  return json({ error: "Route inconnue." }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await dispatch(request, env);
    } catch (e) {
      // Jamais de 500 « nue » de workerd : le JSON est lisible par la page de
      // connexion et console.error part dans `wrangler tail` / les logs CF.
      console.error("Erreur interne Glouton :", e);
      return json(
        { error: `Erreur interne côté serveur : ${e instanceof Error ? e.message : String(e)}` },
        500,
      );
    }
  },
};

async function dispatch(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname.startsWith("/api/")) return await handleApi(request, env, url);
  // Verrou « compte » : actif dès qu'un compte est référencé en D1.
  if (await lockActive(env) && !(await hasValidSession(request, env))) {
    if (request.method === "GET" || request.method === "HEAD") return loginPage();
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
