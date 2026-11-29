import { describe, it, expect, vi, afterEach } from "vitest";
import {
  KEY_CLOUD,
  KEY_TOMBSTONES,
  addTombstone,
  detectWorkerOrigin,
  writeCloudConfig,
  writeTombstones,
  mergeTombstones,
  readCloudConfig,
  readTombstones,
  pushToCloud,
  pruneTombstones,
  pullFromCloud,
  type CloudConfig,
} from "../src/lib/sync.ts";
import { recipeTest } from "./testutils.ts";

function mockLocalStorage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  } as Storage;
}

const cfg: CloudConfig = { url: "https://glouton.test/", code: "code-secret", active: true };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("config cloud (localStorage)", () => {
  it("rien de stocké → null ; aller-retour ; JSON corrompu → null", () => {
    vi.stubGlobal("localStorage", mockLocalStorage());
    expect(readCloudConfig()).toBeNull();
    writeCloudConfig(cfg);
    expect(readCloudConfig()).toEqual({ url: "https://glouton.test/", code: "code-secret", active: true });
    localStorage.setItem(KEY_CLOUD, "{cassé");
    expect(readCloudConfig()).toBeNull();
  });
});

describe("pousserVersCloud", () => {
  it("PUT /api/recipes avec le code en en-tête, carnet + tombstones en enveloppe ; URL sans slash final", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, total: 1 }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const total = await pushToCloud(cfg, [recipeTest("r1")], [
      { id: "r9", deleted_at: "2026-11-28T00:00:00.000Z" },
    ]);
    expect(total).toBe(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://glouton.test/api/recipes"); // slash final nettoyé
    expect(init.method).toBe("PUT");
    const headers = init.headers as Record<string, string>;
    expect(headers["x-glouton-code"]).toBe("code-secret");
    const body = JSON.parse(String(init.body));
    expect(body.version).toBe(3);
    expect(body.recipes).toHaveLength(1);
    expect(body.deleted).toEqual([{ id: "r9", deleted_at: "2026-11-28T00:00:00.000Z" }]);
  });

  it("erreur HTTP → throw avec le message du serveur", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ error: "Code d'accès invalide ou manquant." }), { status: 401 }),
      ),
    );
    await expect(pushToCloud(cfg, [])).rejects.toThrow("Code d'accès invalide");
  });

  it("sans code configuré, l'en-tête n'est pas envoyé", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, total: 0 }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await pushToCloud({ ...cfg, code: "" }, []);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>)["x-glouton-code"]).toBeUndefined();
  });

  it("un token Keycloak est envoyé en Authorization: Bearer (auth par utilisateur)", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, total: 0 }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await pushToCloud(cfg, [], [], "tok-jwt-123");
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers["authorization"]).toBe("Bearer tok-jwt-123");
    expect(headers["x-glouton-code"]).toBe("code-secret"); // les deux peuvent coexister (repli)
    await pullFromCloud(cfg, "tok-jwt-123");
    const [, init2] = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
    expect((init2.headers as Record<string, string>)["authorization"]).toBe("Bearer tok-jwt-123");
  });
});

describe("tirerDepuisCloud", () => {
  it("GET /api/recipes, valide la réponse comme un import et rend recettes + tombstones", async () => {
    const r = recipeTest("r1");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            version: 3,
            updated_at: "2026-11-28T10:00:00.000Z",
            recipes: [r],
            deleted: [{ id: "r8", deleted_at: "2026-11-27T00:00:00.000Z" }, { id: 42 }],
          }),
          { status: 200 },
        ),
      ),
    );
    const remote = await pullFromCloud(cfg);
    expect(remote.recipes).toHaveLength(1);
    expect(remote.recipes[0].id).toBe("r1");
    expect(remote.recipes[0].steps[0].text).toBe("chauffer");
    expect(remote.tombstones).toEqual([{ id: "r8", deleted_at: "2026-11-27T00:00:00.000Z" }]);
    expect(remote.updated_at).toBe("2026-11-28T10:00:00.000Z");
  });

  it("réponse illisible → erreur explicite", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("pas du json", { status: 200 })));
    await expect(pullFromCloud(cfg)).rejects.toThrow("illisible");
  });

  it("erreur HTTP → throw avec le statut", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("nope", { status: 500, statusText: "Server Error" })));
    await expect(pullFromCloud(cfg)).rejects.toThrow("500");
  });
});

describe("tombstones de suppression (localStorage)", () => {
  it("lire/ecrire + ajout + fusion + prune", () => {
    vi.stubGlobal("localStorage", mockLocalStorage());
    expect(readTombstones()).toEqual([]);
    const t1 = addTombstone([], "r1", new Date("2026-11-01T00:00:00.000Z"));
    expect(t1).toEqual([{ id: "r1", deleted_at: "2026-11-01T00:00:00.000Z" }]);
    writeTombstones(t1);
    expect(readTombstones()).toEqual(t1);

    // fusion : par id, la date la plus récente gagne
    const merged = mergeTombstones(t1, [
      { id: "r1", deleted_at: "2026-11-20T00:00:00.000Z" },
      { id: "r2", deleted_at: "2026-11-15T00:00:00.000Z" },
    ]);
    expect(merged).toEqual([
      { id: "r2", deleted_at: "2026-11-15T00:00:00.000Z" },
      { id: "r1", deleted_at: "2026-11-20T00:00:00.000Z" },
    ]);

    // prune : tombstone vieille de plus de 90 jours supprimée
    const now = Date.parse("2026-11-28T12:00:00.000Z");
    const pruned = pruneTombstones(
      [
        { id: "vieux", deleted_at: "2026-01-01T00:00:00.000Z" },
        { id: "recent", deleted_at: "2026-11-20T00:00:00.000Z" },
      ],
      now,
    );
    expect(pruned).toEqual([{ id: "recent", deleted_at: "2026-11-20T00:00:00.000Z" }]);

    // JSON corrompu → liste vide
    localStorage.setItem(KEY_TOMBSTONES, "{cassé");
    expect(readTombstones()).toEqual([]);
  });
});

describe("detecterOrigineWorker", () => {
  it("renvoie une config active quand /api/health répond Glouton sur l'origine courante", async () => {
    vi.stubGlobal("location", { origin: "https://glouton.cygma.store", protocol: "https:" });
    const fetchMock = vi.fn(
      async (_url: string | URL | Request) =>
        new Response(JSON.stringify({ ok: true, service: "glouton", version: 5 }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const detected = await detectWorkerOrigin();
    expect(detected).toEqual({ url: "https://glouton.cygma.store", code: "", active: true });
    expect(fetchMock.mock.calls[0][0]).toBe("https://glouton.cygma.store/api/health");
  });

  it("renvoie null sur file:// sans appeler fetch (fichier unique reste local)", async () => {
    vi.stubGlobal("location", { origin: "null", protocol: "file:" });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await detectWorkerOrigin()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("renvoie null si l'origine ne répond pas Glouton (ex. GitHub Pages)", async () => {
    vi.stubGlobal("location", { origin: "https://cygma.github.io", protocol: "https:" });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("404", { status: 404 })));
    expect(await detectWorkerOrigin()).toBeNull();
  });

  it("renvoie null si le réseau échoue", async () => {
    vi.stubGlobal("location", { origin: "https://x.test", protocol: "https:" });
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new Error("réseau coupé");
    }));
    expect(await detectWorkerOrigin()).toBeNull();
  });
});
