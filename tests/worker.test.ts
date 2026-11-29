import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import worker, { type Env, type D1Statement } from "../cloudflare/worker.ts";
import { clearJwksCache } from "../cloudflare/jwt.ts";
import { exportJSON } from "../src/storage.ts";
import { recipeTest } from "./testutils.ts";

/** D1 en mémoire : table `backup` indexée par user_id (une ligne par utilisateur). */
function inMemoryDb() {
  const rows = new Map<string, { json: string; updated_at: string }>();
  function statement(sql: string, args: unknown[]): D1Statement {
    return {
      bind(...a: unknown[]) {
        return statement(sql, a);
      },
      async first<T = unknown>(): Promise<T | null> {
        if (sql.startsWith("SELECT json FROM backup")) {
          const row = rows.get(String(args[0]));
          return (row ? { json: row.json } : null) as T;
        }
        return null;
      },
      async run(): Promise<unknown> {
        if (sql.startsWith("CREATE TABLE")) return { success: true };
        if (sql.startsWith("INSERT INTO backup")) {
          rows.set(String(args[0]), { json: String(args[1]), updated_at: String(args[2]) });
          return { success: true };
        }
        throw new Error(`SQL inattendu dans le mock : ${sql}`);
      },
    };
  }
  return {
    prepare(sql: string) {
      return statement(sql, []);
    },
    _rows: () => rows,
  };
}

function env(extra: Partial<Env> = {}): Env {
  return {
    DB: inMemoryDb(),
    ACCESS_CODE: "code-secret",
    ASSETS: {
      fetch: async () =>
        new Response("<html>site</html>", { headers: { "content-type": "text/html" } }),
    },
    ...extra,
  };
}

function query(path: string, init: RequestInit = {}, e: Env = env()): Promise<Response> {
  return worker.fetch(new Request(`https://glouton.test${path}`, init), e);
}

const CODE = { "x-glouton-code": "code-secret" };

describe("Worker — API", () => {
  it("GET /api/health est public et répond ok (version 5, sans champ locked)", async () => {
    const res = await query("/api/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, service: "glouton", version: 5 });
  });

  it("GET /api/recipes sans code → 401 ; avec mauvais code → 401", async () => {
    expect((await query("/api/recipes")).status).toBe(401);
    expect((await query("/api/recipes", { headers: { "x-glouton-code": "faux" } })).status).toBe(401);
  });

  it("GET /api/recipes avec le bon code → enveloppe v3 vide au départ", async () => {
    const res = await query("/api/recipes", { headers: CODE });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ version: 3, recipes: [] });
  });

  it("PUT valide → 200, puis GET rend les recettes (étapes en Etape[])", async () => {
    const e = env();
    const r = recipeTest("r1");
    const res = await query(
      "/api/recipes",
      { method: "PUT", headers: { ...CODE, "content-type": "application/json" }, body: exportJSON([r]) },
      e,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, total: 1 });

    const reread = await query("/api/recipes", { headers: CODE }, e);
    const data = (await reread.json()) as { version: number; recipes: unknown[] };
    expect(data.version).toBe(3);
    expect(data.recipes).toHaveLength(1);
    const recipe = data.recipes[0] as typeof r;
    expect(recipe.title).toBe("r1");
    expect(recipe.steps[0]).toMatchObject({ text: "chauffer", group: null, timer: null });
  });

  it("PUT accepte l'ancien format v1 français (champs + enum + étapes en texte) et le migre", async () => {
    const e = env();
    // Clés françaises historiques, volontairement en dur (test de rétrocompatibilité).
    const old = {
      titre: "Soupe",
      ingredients: [{ nom: "eau" }],
      etapes: ["chauffer"],
      durees_etapes: [10],
      categorie: "plat",
      difficulte: "facile",
    };
    const res = await query(
      "/api/recipes",
      { method: "PUT", headers: { ...CODE, "content-type": "application/json" }, body: JSON.stringify([old]) },
      e,
    );
    expect(res.status).toBe(200);
    const reread = (await (await query("/api/recipes", { headers: CODE }, e)).json()) as {
      recipes: { category: string; difficulty: string; steps: { text: string; timer: number | null }[] }[];
    };
    expect(reread.recipes[0].category).toBe("main");
    expect(reread.recipes[0].difficulty).toBe("easy");
    expect(reread.recipes[0].steps[0]).toMatchObject({ text: "chauffer", timer: 10 });
  });

  it("PUT accepte l'ancienne enveloppe française (recettes/supprimes/modifie_le) et la normalise en v3", async () => {
    const e = env();
    const body = JSON.stringify({
      version: 2,
      modifie_le: "2026-11-28T00:00:00.000Z",
      recettes: [{ titre: "Soupe", ingredients: [{ nom: "eau" }], etapes: ["chauffer"], categorie: "plat", difficulte: "facile" }],
      supprimes: [{ id: "r1", supprime_le: "2026-11-28T00:00:00.000Z" }],
    });
    const res = await query(
      "/api/recipes",
      { method: "PUT", headers: { ...CODE, "content-type": "application/json" }, body },
      e,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, total: 1, deleted: 1 });
    const reread = (await (await query("/api/recipes", { headers: CODE }, e)).json()) as {
      version: number;
      updated_at: string;
      recipes: { title: string }[];
      deleted: { id: string; deleted_at: string }[];
    };
    expect(reread.version).toBe(3);
    expect(reread.updated_at).toBeTruthy();
    expect(reread.recipes[0].title).toBe("Soupe");
    expect(reread.deleted).toEqual([{ id: "r1", deleted_at: "2026-11-28T00:00:00.000Z" }]);
  });

  it("PUT avec tombstones (deleted) → GET les rend ; entrées invalides filtrées", async () => {
    const e = env();
    const body = JSON.stringify({
      version: 3,
      recipes: [],
      deleted: [
        { id: "r1", deleted_at: "2026-11-28T00:00:00.000Z" },
        { id: 42 },
        "x",
        { id: "", deleted_at: "2026-11-28T00:00:00.000Z" },
      ],
    });
    const res = await query(
      "/api/recipes",
      { method: "PUT", headers: { ...CODE, "content-type": "application/json" }, body },
      e,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, total: 0, deleted: 1 });
    const reread = (await (await query("/api/recipes", { headers: CODE }, e)).json()) as {
      deleted: unknown[];
    };
    expect(reread.deleted).toEqual([{ id: "r1", deleted_at: "2026-11-28T00:00:00.000Z" }]);
  });

  it("PUT : une recette dont l'id est dans deleted est retirée du stockage (jamais ressuscitée au GET)", async () => {
    const e = env();
    const body = JSON.stringify({
      version: 3,
      recipes: [recipeTest("r1")],
      deleted: [{ id: "r1", deleted_at: "2026-11-29T00:00:00.000Z" }],
    });
    const res = await query(
      "/api/recipes",
      { method: "PUT", headers: { ...CODE, "content-type": "application/json" }, body },
      e,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, total: 0, deleted: 1 });
    const reread = (await (await query("/api/recipes", { headers: CODE }, e)).json()) as {
      recipes: unknown[];
      deleted: unknown[];
    };
    expect(reread.recipes).toEqual([]);
    expect(reread.deleted).toEqual([{ id: "r1", deleted_at: "2026-11-29T00:00:00.000Z" }]);
  });

  it("PUT sans code → 401 ; JSON invalide → 400 ; trop volumineux → 413", async () => {
    expect(
      (await query("/api/recipes", { method: "PUT", body: "{}" })).status,
    ).toBe(401);
    expect(
      (await query("/api/recipes", {
        method: "PUT",
        headers: { ...CODE, "content-type": "application/json" },
        body: "pas du json",
      })).status,
    ).toBe(400);
    expect(
      (await query("/api/recipes", {
        method: "PUT",
        headers: { ...CODE, "content-type": "application/json" },
        body: " ".repeat(6_000_000),
      })).status,
    ).toBe(413);
  });

  it("route /api inconnue → 404 ; OPTIONS → 204 (CORS)", async () => {
    expect((await query("/api/xxx", { headers: CODE })).status).toBe(404);
    const res = await query("/api/recipes", { method: "OPTIONS" });
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
  });

  it("sans ACCESS_CODE ni Bearer valide → 401 (l'API n'est plus ouverte)", async () => {
    const e = env({ ACCESS_CODE: undefined });
    expect((await query("/api/recipes", {}, e)).status).toBe(401);
    expect(
      (await query("/api/recipes", { headers: { authorization: "Bearer jeton-invalide" } }, e)).status,
    ).toBe(401);
  });

  it("une exception interne → 500 JSON avec le message (lisible côté client)", async () => {
    const e = env({
      DB: {
        prepare: () => {
          throw new Error("D1 en carafe");
        },
      },
    });
    const res = await query("/api/recipes", { headers: CODE }, e);
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ error: expect.stringContaining("D1 en carafe") });
  });
});

describe("Worker — assets", () => {
  it("les chemins hors /api/ sont servis depuis ASSETS", async () => {
    const res = await query("/");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("<html>");
  });

  it("sans binding ASSETS → 503 explicite", async () => {
    const res = await query("/", {}, env({ ASSETS: undefined }));
    expect(res.status).toBe(503);
  });
});


/** --- Auth JWT Keycloak : sauvegarde isolée par utilisateur (sub) --- */

const ISSUER = "https://auth.test/realms/t";
let privateKey: CryptoKey;
let publicJwk: JsonWebKey & { kid: string };

function b64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function signToken(claims: Record<string, unknown>, kid = "k1", key?: CryptoKey): Promise<string> {
  const header = b64url(new TextEncoder().encode(JSON.stringify({ alg: "RS256", typ: "JWT", kid })));
  const payload = b64url(new TextEncoder().encode(JSON.stringify(claims)));
  const sig = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key ?? privateKey,
    new TextEncoder().encode(`${header}.${payload}`),
  );
  return `${header}.${payload}.${b64url(new Uint8Array(sig))}`;
}

function claims(sub: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    iss: ISSUER,
    aud: "glouton",
    sub,
    exp: Math.floor(Date.now() / 1000) + 3600,
    ...extra,
  };
}

describe("Worker — auth JWT Keycloak (backup par utilisateur)", () => {
  beforeEach(async () => {
    clearJwksCache();
    const pair = await crypto.subtle.generateKey(
      { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
      true,
      ["sign", "verify"],
    );
    privateKey = pair.privateKey;
    const pub = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as JsonWebKey;
    publicJwk = { ...pub, kid: "k1", alg: "RS256", use: "sig" } as JsonWebKey & { kid: string };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ keys: [publicJwk] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      ),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearJwksCache();
  });

  function jwtEnv(): Env {
    return env({ KEYCLOAK_ISSUER: ISSUER, KEYCLOAK_CLIENT_ID: "glouton" });
  }

  it("Bearer valide → 200 ; chaque sub a sa propre sauvegarde (isolation A/B)", async () => {
    const e = jwtEnv();
    const tokenA = `Bearer ${await signToken(claims("user-a"))}`;
    const tokenB = `Bearer ${await signToken(claims("user-b"))}`;
    const put = await query(
      "/api/recipes",
      {
        method: "PUT",
        headers: { authorization: tokenA, "content-type": "application/json" },
        body: exportJSON([recipeTest("rA")]),
      },
      e,
    );
    expect(put.status).toBe(200);
    const a = (await (await query("/api/recipes", { headers: { authorization: tokenA } }, e)).json()) as {
      recipes: { id: string }[];
    };
    expect(a.recipes.map((r) => r.id)).toEqual(["rA"]);
    const b = await (await query("/api/recipes", { headers: { authorization: tokenB } }, e)).json();
    expect(b).toEqual({ version: 3, recipes: [] });
  });

  it("Bearer falsifié / expiré / mauvais iss / mauvais aud → 401", async () => {
    const e = jwtEnv();
    const autrePair = await crypto.subtle.generateKey(
      { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
      true,
      ["sign", "verify"],
    );
    const cas: [string, Promise<string>][] = [
      ["mauvaise signature", signToken(claims("u"), "k1", autrePair.privateKey)],
      ["expiré", signToken(claims("u", { exp: Math.floor(Date.now() / 1000) - 10 }))],
      ["mauvais iss", signToken(claims("u", { iss: "https://evil.test/realms/x" }))],
      ["mauvais aud", signToken(claims("u", { aud: "autre-client" }))],
    ];
    for (const [nom, token] of cas) {
      const res = await query("/api/recipes", { headers: { authorization: `Bearer ${await token}` } }, e);
      expect(res.status, nom).toBe(401);
    }
  });

  it("le code d'accès (ACCESS_CODE) écrit dans le bucket 'shared', séparé des utilisateurs Keycloak", async () => {
    const e = jwtEnv(); // ACCESS_CODE = "code-secret" (posé par env())
    const put = await query(
      "/api/recipes",
      { method: "PUT", headers: { ...CODE, "content-type": "application/json" }, body: exportJSON([recipeTest("rShared")]) },
      e,
    );
    expect(put.status).toBe(200);
    const shared = (await (await query("/api/recipes", { headers: CODE }, e)).json()) as {
      recipes: { id: string }[];
    };
    expect(shared.recipes.map((r) => r.id)).toEqual(["rShared"]);
    const tokenA = `Bearer ${await signToken(claims("user-a"))}`;
    const a = await (await query("/api/recipes", { headers: { authorization: tokenA } }, e)).json();
    expect(a).toEqual({ version: 3, recipes: [] });
  });
});
