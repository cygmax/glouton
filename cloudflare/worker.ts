/**
 * Worker Cloudflare de Glouton.
 *
 * Deux rôles :
 *  1. Servir le site (build Vite dans ../dist, binding ASSETS) — remplace
 *     l'hébergement GitHub Pages.
 *  2. Une petite API JSON adossée à D1 (binding DB, table `backup`) pour
 *     synchroniser le carnet :
 *       GET  /api/health     → { ok: true, service: "glouton", version: 5 } (sonde, publique)
 *       GET  /api/recipes    → la backup du carnet (enveloppe v3)
 *       PUT  /api/recipes    → remplace la backup (corps validé comme un import)
 *
 * Authentification : les comptes utilisateurs (login + mot de passe) sont
 * gérés par **Keycloak côté client** (src/keycloak.ts, init dans main.tsx) —
 * le Worker ne sert plus de page de connexion. Si le secret ACCESS_CODE est
 * posé (wrangler secret put ACCESS_CODE), toutes les routes /api/* (sauf
 * /api/health) exigent l'en-tête `x-glouton-code` — utile pour la synchro
 * depuis la version « fichier unique » (file://), qui n'a pas de token Keycloak.
 *
 * L'app reste « local-first » : le cloud n'est qu'une backup/synchro
 * optionnelle, jamais une dépendance.
 */
import { importJSON } from "../src/storage.ts";
import type { Recipe } from "../src/types.ts";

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
};

const MAX_BODY_SIZE = 5_000_000; // 5 Mo, comme l'import de fichier
const ACCESS_HEADER = "x-glouton-code";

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
  return new Response(JSON.stringify(data), {
    status: statut,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...cors(),
    },
  });
}

/**
 * Autorise l'API : en-tête x-glouton-code valide si ACCESS_CODE est posé.
 * Sans ACCESS_CODE, l'API reste ouverte (historique).
 */
function isAuthorized(request: Request, env: Env): boolean {
  if (!env.ACCESS_CODE) return true;
  return request.headers.get(ACCESS_HEADER) === env.ACCESS_CODE;
}

async function handleApi(request: Request, env: Env, url: URL): Promise<Response> {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors() });
  }

  if (url.pathname === "/api/health") {
    // Sonde publique (détection d'origine côté client).
    return json({ ok: true, service: "glouton", version: 5 });
  }

  if (!isAuthorized(request, env)) {
    return json({ error: "Authentification requise : code d'accès invalide." }, 401);
  }

  if (url.pathname === "/api/recipes" && request.method === "GET") {
    const raw = await readBackup(env);
    if (raw === null) return json({ version: 3, recipes: [] });
    try {
      const stored = JSON.parse(raw) as Record<string, unknown>;
      // Normalise l'enveloppe en v3 (accepte les anciennes clés françaises v2 : recettes/supprimes/modifie_le).
      const envelope = Array.isArray(stored) ? { recipes: stored } : stored;
      const tombstones = validateTombstones(envelope.deleted ?? envelope.supprimes);
      const deletedIds = new Set(tombstones.map((s) => s.id));
      // Une recette tombstonée ne doit jamais être renvoyée, même si elle traîne
      // encore dans `recipes` (état transitoire d'avant la correction).
      const allRecipes = envelope.recipes ?? envelope.recettes ?? [];
      const recipes = Array.isArray(allRecipes)
        ? allRecipes.filter(
            (r) => typeof r === "object" && r !== null && !deletedIds.has((r as { id?: unknown }).id as string),
          )
        : [];
      return json({
        version: 3,
        updated_at:
          typeof envelope.updated_at === "string"
            ? envelope.updated_at
            : typeof envelope.modifie_le === "string"
              ? envelope.modifie_le
              : null,
        recipes,
        deleted: tombstones,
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
    // Nettoie : une recette tombstonée est retirée de `recipes` (les tombstones
    // restent dans `deleted`, c'est eux qui propagent la suppression).
    const deletedIds = new Set(tombstones.map((s) => s.id));
    recipes = recipes.filter((r) => !deletedIds.has(r.id));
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
      // Jamais de 500 « nue » de workerd : le JSON est lisible côté client et
      // console.error part dans `wrangler tail` / les logs CF.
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
  // Le reste est servi depuis les assets (build Vite). L'app utilise le
  // routage par hash (#/…), donc aucune route profonde côté serveur.
  if (env.ASSETS) return await env.ASSETS.fetch(request);
  return new Response("Glouton : assets absents — lancer `npm run build:pwa` avant le deploy.", {
    status: 503,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
