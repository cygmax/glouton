import { describe, it, expect } from "vitest";
import worker, { type Env, type StatementD1 } from "../cloudflare/worker.ts";
import { hacherMotDePasse, signerSession } from "../cloudflare/acces.ts";
import { exporterJSON } from "../src/storage.ts";
import { recetteTest } from "./testutils.ts";

/** D1 en mémoire : une table `sauvegarde` à une ligne + une table `comptes` (nom → hash). */
function dbMemoire() {
  let ligne: { json: string; modifie_le: string } | null = null;
  const comptes = new Map<string, string>();
  function statement(sql: string, args: unknown[]): StatementD1 {
    return {
      bind(...a: unknown[]) {
        return statement(sql, a);
      },
      async first<T = unknown>(): Promise<T | null> {
        if (sql.startsWith("SELECT json FROM sauvegarde")) {
          return (ligne ? { json: ligne.json } : null) as T;
        }
        if (sql.startsWith("SELECT nom FROM comptes LIMIT 1")) {
          const premier = comptes.keys().next();
          return (premier.done ? null : { nom: premier.value }) as T;
        }
        if (sql.startsWith("SELECT hash FROM comptes WHERE nom")) {
          const hash = comptes.get(String(args[0]).toLowerCase());
          return (hash ? { hash } : null) as T;
        }
        return null;
      },
      async run(): Promise<unknown> {
        if (sql.startsWith("CREATE TABLE")) return { success: true };
        if (sql.startsWith("INSERT INTO sauvegarde")) {
          ligne = { json: String(args[0]), modifie_le: String(args[1]) };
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
    _ligne: () => ligne,
    _definirCompte: (nom: string, hash: string) => {
      comptes.set(nom.toLowerCase(), hash);
    },
  };
}

function env(extra: Partial<Env> = {}): Env {
  return {
    DB: dbMemoire(),
    ACCES_CODE: "code-secret",
    ASSETS: {
      fetch: async () =>
        new Response("<html>site</html>", { headers: { "content-type": "text/html" } }),
    },
    ...extra,
  };
}

function requete(path: string, init: RequestInit = {}, e: Env = env()): Promise<Response> {
  return worker.fetch(new Request(`https://glouton.test${path}`, init), e);
}

const CODE = { "x-glouton-code": "code-secret" };

describe("Worker — API", () => {
  it("GET /api/sante est public et répond ok", async () => {
    const res = await requete("/api/sante");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, service: "glouton" });
  });

  it("GET /api/recettes sans code → 401 ; avec mauvais code → 401", async () => {
    expect((await requete("/api/recettes")).status).toBe(401);
    expect((await requete("/api/recettes", { headers: { "x-glouton-code": "faux" } })).status).toBe(401);
  });

  it("GET /api/recettes avec le bon code → enveloppe v2 vide au départ", async () => {
    const res = await requete("/api/recettes", { headers: CODE });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ version: 2, recettes: [] });
  });

  it("PUT valide → 200, puis GET rend les recettes (étapes en Etape[])", async () => {
    const e = env();
    const r = recetteTest("r1");
    const res = await requete(
      "/api/recettes",
      { method: "PUT", headers: { ...CODE, "content-type": "application/json" }, body: exporterJSON([r]) },
      e,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, total: 1 });

    const relu = await requete("/api/recettes", { headers: CODE }, e);
    const data = (await relu.json()) as { version: number; recettes: unknown[] };
    expect(data.version).toBe(2);
    expect(data.recettes).toHaveLength(1);
    const recette = data.recettes[0] as typeof r;
    expect(recette.titre).toBe("r1");
    expect(recette.etapes[0]).toMatchObject({ texte: "chauffer", groupe: null, minuteur: null });
  });

  it("PUT accepte l'ancien format v1 (étapes en texte) et le migre", async () => {
    const e = env();
    const ancienne = {
      titre: "Soupe",
      ingredients: [{ nom: "eau" }],
      etapes: ["chauffer"],
      durees_etapes: [10],
      categorie: "plat",
      difficulte: "facile",
    };
    const res = await requete(
      "/api/recettes",
      { method: "PUT", headers: { ...CODE, "content-type": "application/json" }, body: JSON.stringify([ancienne]) },
      e,
    );
    expect(res.status).toBe(200);
    const relu = (await (await requete("/api/recettes", { headers: CODE }, e)).json()) as {
      recettes: { etapes: { texte: string; minuteur: number | null }[] }[];
    };
    expect(relu.recettes[0].etapes[0]).toMatchObject({ texte: "chauffer", minuteur: 10 });
  });

  it("PUT avec tombstones → GET les rend ; entrées invalides filtrées", async () => {
    const e = env();
    const body = JSON.stringify({
      version: 2,
      recettes: [],
      supprimes: [
        { id: "r1", supprime_le: "2026-11-28T00:00:00.000Z" },
        { id: 42 },
        "x",
        { id: "", supprime_le: "2026-11-28T00:00:00.000Z" },
      ],
    });
    const res = await requete(
      "/api/recettes",
      { method: "PUT", headers: { ...CODE, "content-type": "application/json" }, body },
      e,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, total: 0, supprimes: 1 });
    const relu = (await (await requete("/api/recettes", { headers: CODE }, e)).json()) as {
      supprimes: unknown[];
    };
    expect(relu.supprimes).toEqual([{ id: "r1", supprime_le: "2026-11-28T00:00:00.000Z" }]);
  });

  it("PUT sans code → 401 ; JSON invalide → 400 ; trop volumineux → 413", async () => {
    expect(
      (await requete("/api/recettes", { method: "PUT", body: "{}" })).status,
    ).toBe(401);
    expect(
      (await requete("/api/recettes", {
        method: "PUT",
        headers: { ...CODE, "content-type": "application/json" },
        body: "pas du json",
      })).status,
    ).toBe(400);
    expect(
      (await requete("/api/recettes", {
        method: "PUT",
        headers: { ...CODE, "content-type": "application/json" },
        body: " ".repeat(6_000_000),
      })).status,
    ).toBe(413);
  });

  it("route /api inconnue → 404 ; OPTIONS → 204 (CORS)", async () => {
    expect((await requete("/api/xxx", { headers: CODE })).status).toBe(404);
    const res = await requete("/api/recettes", { method: "OPTIONS" });
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
  });

  it("sans ACCES_CODE posé, l'API est ouverte", async () => {
    const e = env({ ACCES_CODE: undefined });
    const res = await requete("/api/recettes", {}, e);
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
    const res = await requete("/api/sante", {}, e);
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ erreur: expect.stringContaining("D1 en carafe") });
  });
});

describe("Worker — assets", () => {
  it("les chemins hors /api/ sont servis depuis ASSETS", async () => {
    const res = await requete("/");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("<html>");
  });

  it("sans binding ASSETS → 503 explicite", async () => {
    const res = await requete("/", {}, env({ ASSETS: undefined }));
    expect(res.status).toBe(503);
  });
});

describe("Worker — verrou par comptes (session signée)", () => {
  const USER = "alice";
  const MDP = "mot-de-passe-de-test";

  /** Env avec un compte posé en D1 (verrou actif). Clé de session = ACCES_CODE. */
  async function envVerrouille(extra: Partial<Env> = {}): Promise<Env> {
    const db = dbMemoire();
    db._definirCompte(USER, await hacherMotDePasse(MDP));
    return {
      DB: db,
      ACCES_CODE: "code-secret",
      ASSETS: {
        fetch: async () => new Response("<html>site</html>", { headers: { "content-type": "text/html" } }),
      },
      ...extra,
    };
  }

  function cookieDe(res: Response): string {
    const sc = res.headers.get("set-cookie");
    expect(sc).toBeTruthy();
    return sc!.split(";")[0];
  }

  function connexion(utilisateur: string, mdp: string, e: Env): Promise<Response> {
    return requete(
      "/api/connexion",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ utilisateur, mot_de_passe: mdp }),
      },
      e,
    );
  }

  it("sans compte posé en D1, le site reste ouvert (rétrocompatible)", async () => {
    expect((await requete("/")).status).toBe(200);
    expect((await requete("/api/recettes", { headers: CODE })).status).toBe(200);
  });

  it("verrou actif : GET / sans cookie → 401 + page de connexion HTML (utilisateur + mot de passe)", async () => {
    const e = await envVerrouille();
    const res = await requete("/", {}, e);
    expect(res.status).toBe(401);
    expect(res.headers.get("content-type")).toContain("text/html");
    const html = await res.text();
    expect(html).toContain("Nom d'utilisateur");
    expect(html).toContain("Mot de passe");
    expect(html).toContain("/api/connexion");
  });

  it("/api/sante reste public et annonce le verrou ; OPTIONS reste ouvert", async () => {
    const e = await envVerrouille();
    const res = await requete("/api/sante", {}, e);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, service: "glouton", verrou: true });
    expect((await requete("/api/recettes", { method: "OPTIONS" }, e)).status).toBe(204);
  });

  it("POST /api/connexion : mauvais mot de passe → 401 ; bon couple → 200 + cookie signé", async () => {
    const e = await envVerrouille();
    expect((await connexion(USER, "faux", e)).status).toBe(401);
    const bon = await connexion(USER, MDP, e);
    expect(bon.status).toBe(200);
    expect(cookieDe(bon)).toMatch(/^glouton_session=\d+\.[0-9a-f]{64}$/);
    expect(bon.headers.get("set-cookie")).toContain("HttpOnly");
  });

  it("utilisateur inconnu → 401 avec le même message que mauvais mot de passe", async () => {
    const e = await envVerrouille();
    const inconnu = await connexion("bob", MDP, e);
    const fauxMdp = await connexion(USER, "faux", e);
    expect(inconnu.status).toBe(401);
    expect(fauxMdp.status).toBe(401);
    expect(await inconnu.json()).toEqual(await fauxMdp.json());
  });

  it("le nom d'utilisateur est insensible à la casse", async () => {
    const e = await envVerrouille();
    expect((await connexion("ALICE", MDP, e)).status).toBe(200);
  });

  it("le cookie de session ouvre le site et l'API sans x-glouton-code", async () => {
    const e = await envVerrouille();
    const cookie = cookieDe(await connexion(USER, MDP, e));
    expect((await requete("/", { headers: { cookie } }, e)).status).toBe(200);
    expect((await requete("/api/recettes", { headers: { cookie } }, e)).status).toBe(200);
  });

  it("verrou actif : /api/recettes sans code ni cookie → 401, avec le code → 200", async () => {
    const e = await envVerrouille();
    expect((await requete("/api/recettes", {}, e)).status).toBe(401);
    expect((await requete("/api/recettes", { headers: CODE }, e)).status).toBe(200);
  });

  it("cookie falsifié ou expiré → 401 sur le site", async () => {
    const e = await envVerrouille();
    const falsifie = `glouton_session=99999999999.${"0".repeat(64)}`;
    expect((await requete("/", { headers: { cookie: falsifie } }, e)).status).toBe(401);
    const expire = await signerSession("code-secret", Math.floor(Date.now() / 1000) - 10);
    expect((await requete("/", { headers: { cookie: `glouton_session=${expire}` } }, e)).status).toBe(401);
  });

  it("cookie signé avec une autre clé → 401", async () => {
    const e = await envVerrouille();
    const autre = await signerSession("une-autre-cle", Math.floor(Date.now() / 1000) + 3600);
    expect((await requete("/", { headers: { cookie: `glouton_session=${autre}` } }, e)).status).toBe(401);
  });

  it("sans compte en D1, POST /api/connexion → 503 explicite", async () => {
    const res = await connexion(USER, "x", env());
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ erreur: expect.stringContaining("ajouter-compte") });
  });

  it("POST /api/connexion sans champ → 400 ; JSON invalide → 400", async () => {
    const e = await envVerrouille();
    const sansChamp = await requete(
      "/api/connexion",
      { method: "POST", headers: { "content-type": "application/json" }, body: "{}" },
      e,
    );
    expect(sansChamp.status).toBe(400);
    const invalide = await requete("/api/connexion", { method: "POST", body: "pas json" }, e);
    expect(invalide.status).toBe(400);
  });

  it("POST /api/deconnexion → cookie expiré (Max-Age=0)", async () => {
    const res = await requete("/api/deconnexion", { method: "POST" });
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toContain("glouton_session=");
    expect(res.headers.get("set-cookie")).toContain("Max-Age=0");
  });
});
