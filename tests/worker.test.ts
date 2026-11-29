import { describe, it, expect } from "vitest";
import worker, { type Env, type D1Statement } from "../cloudflare/worker.ts";
import { hashPassword, signerSession } from "../cloudflare/auth.ts";
import { exportJSON } from "../src/storage.ts";
import { recipeTest } from "./testutils.ts";

/** D1 en mémoire : une table `backup` à une ligne + une table `accounts` (nom → hash). */
function inMemoryDb() {
  let ligne: { json: string; updated_at: string } | null = null;
  const accounts = new Map<string, string>();
  function statement(sql: string, args: unknown[]): D1Statement {
    return {
      bind(...a: unknown[]) {
        return statement(sql, a);
      },
      async first<T = unknown>(): Promise<T | null> {
        if (sql.startsWith("SELECT json FROM backup")) {
          return (ligne ? { json: ligne.json } : null) as T;
        }
        if (sql.startsWith("SELECT name FROM accounts LIMIT 1")) {
          const first = accounts.keys().next();
          return (first.done ? null : { name: first.value }) as T;
        }
        if (sql.startsWith("SELECT hash FROM accounts WHERE name")) {
          const hash = accounts.get(String(args[0]).toLowerCase());
          return (hash ? { hash } : null) as T;
        }
        return null;
      },
      async run(): Promise<unknown> {
        if (sql.startsWith("CREATE TABLE")) return { success: true };
        if (sql.startsWith("INSERT INTO backup")) {
          ligne = { json: String(args[0]), updated_at: String(args[1]) };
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
    _row: () => ligne,
    _setAccount: (name: string, hash: string) => {
      accounts.set(name.toLowerCase(), hash);
    },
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
  it("GET /api/health est public et répond ok", async () => {
    const res = await query("/api/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, service: "glouton" });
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

  it("sans ACCESS_CODE posé, l'API est ouverte", async () => {
    const e = env({ ACCESS_CODE: undefined });
    const res = await query("/api/recipes", {}, e);
    expect(res.status).toBe(200);
  });

  it("une exception interne → 500 JSON avec le message (lisible par la page de connexion)", async () => {
    const e = env({
      DB: {
        prepare: () => {
          throw new Error("D1 en carafe");
        },
      },
    });
    const res = await query("/api/health", {}, e);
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

describe("Worker — verrou par comptes (session signée)", () => {
  const USER = "alice";
  const PASSWORD = "mot-de-passe-de-test";

  /** Env avec un compte posé en D1 (verrou actif). Clé de session = ACCESS_CODE. */
  async function lockedEnv(extra: Partial<Env> = {}): Promise<Env> {
    const db = inMemoryDb();
    db._setAccount(USER, await hashPassword(PASSWORD));
    return {
      DB: db,
      ACCESS_CODE: "code-secret",
      ASSETS: {
        fetch: async () => new Response("<html>site</html>", { headers: { "content-type": "text/html" } }),
      },
      ...extra,
    };
  }

  function cookieFrom(res: Response): string {
    const sc = res.headers.get("set-cookie");
    expect(sc).toBeTruthy();
    return sc!.split(";")[0];
  }

  function login(username: string, password: string, e: Env): Promise<Response> {
    return query(
      "/api/login",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, password: password }),
      },
      e,
    );
  }

  it("sans compte posé en D1, le site reste ouvert (rétrocompatible)", async () => {
    expect((await query("/")).status).toBe(200);
    expect((await query("/api/recipes", { headers: CODE })).status).toBe(200);
  });

  it("verrou actif : GET / sans cookie → 401 + page de connexion HTML (utilisateur + mot de passe)", async () => {
    const e = await lockedEnv();
    const res = await query("/", {}, e);
    expect(res.status).toBe(401);
    expect(res.headers.get("content-type")).toContain("text/html");
    const html = await res.text();
    expect(html).toContain("Nom d'utilisateur");
    expect(html).toContain("Mot de passe");
    expect(html).toContain("/api/login");
  });

  it("/api/health reste public et annonce le verrou ; OPTIONS reste ouvert", async () => {
    const e = await lockedEnv();
    const res = await query("/api/health", {}, e);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, service: "glouton", locked: true });
    expect((await query("/api/recipes", { method: "OPTIONS" }, e)).status).toBe(204);
  });

  it("POST /api/login : mauvais mot de passe → 401 ; bon couple → 200 + cookie signé", async () => {
    const e = await lockedEnv();
    expect((await login(USER, "faux", e)).status).toBe(401);
    const good = await login(USER, PASSWORD, e);
    expect(good.status).toBe(200);
    expect(cookieFrom(good)).toMatch(/^glouton_session=\d+\.[0-9a-f]{64}$/);
    expect(good.headers.get("set-cookie")).toContain("HttpOnly");
  });

  it("utilisateur inconnu → 401 avec le même message que mauvais mot de passe", async () => {
    const e = await lockedEnv();
    const unknown = await login("bob", PASSWORD, e);
    const wrongPassword = await login(USER, "faux", e);
    expect(unknown.status).toBe(401);
    expect(wrongPassword.status).toBe(401);
    expect(await unknown.json()).toEqual(await wrongPassword.json());
  });

  it("le nom d'utilisateur est insensible à la casse", async () => {
    const e = await lockedEnv();
    expect((await login("ALICE", PASSWORD, e)).status).toBe(200);
  });

  it("le cookie de session ouvre le site et l'API sans x-glouton-code", async () => {
    const e = await lockedEnv();
    const cookie = cookieFrom(await login(USER, PASSWORD, e));
    expect((await query("/", { headers: { cookie } }, e)).status).toBe(200);
    expect((await query("/api/recipes", { headers: { cookie } }, e)).status).toBe(200);
  });

  it("verrou actif : /api/recipes sans code ni cookie → 401, avec le code → 200", async () => {
    const e = await lockedEnv();
    expect((await query("/api/recipes", {}, e)).status).toBe(401);
    expect((await query("/api/recipes", { headers: CODE }, e)).status).toBe(200);
  });

  it("cookie falsifié ou expiré → 401 sur le site", async () => {
    const e = await lockedEnv();
    const forged = `glouton_session=99999999999.${"0".repeat(64)}`;
    expect((await query("/", { headers: { cookie: forged } }, e)).status).toBe(401);
    const expiry = await signerSession("code-secret", Math.floor(Date.now() / 1000) - 10);
    expect((await query("/", { headers: { cookie: `glouton_session=${expiry}` } }, e)).status).toBe(401);
  });

  it("cookie signé avec une autre clé → 401", async () => {
    const e = await lockedEnv();
    const other = await signerSession("une-autre-cle", Math.floor(Date.now() / 1000) + 3600);
    expect((await query("/", { headers: { cookie: `glouton_session=${other}` } }, e)).status).toBe(401);
  });

  it("sans compte en D1, POST /api/login → 503 explicite", async () => {
    const res = await login(USER, "x", env());
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ error: expect.stringContaining("add-account") });
  });

  it("POST /api/login sans champ → 400 ; JSON invalide → 400", async () => {
    const e = await lockedEnv();
    const missingField = await query(
      "/api/login",
      { method: "POST", headers: { "content-type": "application/json" }, body: "{}" },
      e,
    );
    expect(missingField.status).toBe(400);
    const invalid = await query("/api/login", { method: "POST", body: "pas json" }, e);
    expect(invalid.status).toBe(400);
  });

  it("POST /api/logout → cookie expiré (Max-Age=0)", async () => {
    const res = await query("/api/logout", { method: "POST" });
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toContain("glouton_session=");
    expect(res.headers.get("set-cookie")).toContain("Max-Age=0");
  });
});
