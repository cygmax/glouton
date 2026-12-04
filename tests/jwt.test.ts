import { describe, it, expect, beforeEach } from "vitest";
import { verifyAccessToken, clearJwksCache } from "../cloudflare/jwt.ts";

const ISSUER = "https://auth.test/realms/t";
const CLIENT = "glouton";

let privateKey: CryptoKey;
let publicJwk: JsonWebKey;

function b64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sign(claims: Record<string, unknown>, kid = "k1", key?: CryptoKey, alg = "RS256"): Promise<string> {
  const header = b64url(new TextEncoder().encode(JSON.stringify({ alg, typ: "JWT", kid })));
  const payload = b64url(new TextEncoder().encode(JSON.stringify(claims)));
  const sig = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key ?? privateKey,
    new TextEncoder().encode(`${header}.${payload}`),
  );
  return `${header}.${payload}.${b64url(new Uint8Array(sig))}`;
}

function claims(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { iss: ISSUER, aud: CLIENT, sub: "user-1", exp: 4_000_000_000, ...extra };
}

/** fetchImpl qui sert le JWKS (éventuellement en deux temps pour tester la rotation de kid). */
function jwksFetch(keys: JsonWebKey[], calls?: { n: number }) {
  return (async () => {
    if (calls) calls.n++;
    return new Response(JSON.stringify({ keys }), { status: 200 });
  }) as typeof fetch;
}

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
});

describe("verifyAccessToken (JWT Keycloak RS256)", () => {
  it("token valide → renvoie les claims (sub = utilisateur)", async () => {
    const token = await sign(claims());
    const got = await verifyAccessToken(token, {
      issuer: ISSUER,
      clientId: CLIENT,
      fetchImpl: jwksFetch([publicJwk]),
      now: () => 1_000_000_000_000,
    });
    expect(got).toMatchObject({ iss: ISSUER, aud: CLIENT, sub: "user-1" });
  });

  it("aud en tableau contenant le client → accepté", async () => {
    const token = await sign(claims({ aud: ["autre", CLIENT] }));
    const got = await verifyAccessToken(token, {
      issuer: ISSUER,
      clientId: CLIENT,
      fetchImpl: jwksFetch([publicJwk]),
      now: () => 1_000_000_000_000,
    });
    expect(got?.sub).toBe("user-1");
  });

  it("cas Keycloak standard : aud = \"account\" + azp = client → accepté", async () => {
    const token = await sign(claims({ aud: "account", azp: CLIENT }));
    const got = await verifyAccessToken(token, {
      issuer: ISSUER,
      clientId: CLIENT,
      fetchImpl: jwksFetch([publicJwk]),
      now: () => 1_000_000_000_000,
    });
    expect(got?.sub).toBe("user-1");
  });

  it("aud = \"account\" mais azp = autre client → null (token émis pour un autre client)", async () => {
    const token = await sign(claims({ aud: "account", azp: "autre-client" }));
    expect(
      await verifyAccessToken(token, {
        issuer: ISSUER,
        clientId: CLIENT,
        fetchImpl: jwksFetch([publicJwk]),
        now: () => 1_000_000_000_000,
      }),
    ).toBeNull();
  });

  it("ni aud ni azp ne contiennent le client → null", async () => {
    const token = await sign(claims({ aud: "account" }));
    expect(
      await verifyAccessToken(token, {
        issuer: ISSUER,
        clientId: CLIENT,
        fetchImpl: jwksFetch([publicJwk]),
        now: () => 1_000_000_000_000,
      }),
    ).toBeNull();
  });

  it("mauvaise signature → null", async () => {
    const autre = await crypto.subtle.generateKey(
      { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
      true,
      ["sign", "verify"],
    );
    const token = await sign(claims(), "k1", autre.privateKey);
    expect(
      await verifyAccessToken(token, { issuer: ISSUER, clientId: CLIENT, fetchImpl: jwksFetch([publicJwk]) }),
    ).toBeNull();
  });

  it("expiré → null ; mauvais iss → null ; mauvais aud → null ; alg non RS256 → null ; token malformé → null", async () => {
    const now = 1_000_000_000_000;
    const opts = { issuer: ISSUER, clientId: CLIENT, fetchImpl: jwksFetch([publicJwk]), now: () => now };
    expect(await verifyAccessToken(await sign(claims({ exp: 999 })), opts)).toBeNull();
    expect(await verifyAccessToken(await sign(claims({ iss: "https://evil.test" })), opts)).toBeNull();
    expect(await verifyAccessToken(await sign(claims({ aud: "autre-client" })), opts)).toBeNull();
    expect(await verifyAccessToken(await sign(claims(), "k1", undefined, "HS256"), opts)).toBeNull();
    expect(await verifyAccessToken("pas.un.jwt", opts)).toBeNull();
    expect(await verifyAccessToken("abc", opts)).toBeNull();
  });

  it("kid inconnu → re-fetch du JWKS (rotation de clé) puis valide", async () => {
    const calls = { n: 0 };
    // 1er appel : JWKS sans la clé k2 ; 2e appel (après re-fetch) : avec.
    const fetchImpl = (async () => {
      calls.n++;
      const keys = calls.n === 1 ? [publicJwk] : [{ ...publicJwk, kid: "k2" }];
      return new Response(JSON.stringify({ keys }), { status: 200 });
    }) as typeof fetch;
    const token = await sign(claims(), "k2");
    const got = await verifyAccessToken(token, { issuer: ISSUER, clientId: CLIENT, fetchImpl, now: () => 1_000_000_000_000 });
    expect(got?.sub).toBe("user-1");
    expect(calls.n).toBe(2);
  });

  it("JWKS illisible (HTTP 500) → null, pas d'exception", async () => {
    const fetchImpl = (async () => new Response("nope", { status: 500 })) as typeof fetch;
    const token = await sign(claims());
    expect(
      await verifyAccessToken(token, { issuer: ISSUER, clientId: CLIENT, fetchImpl, now: () => 1_000_000_000_000 }),
    ).toBeNull();
  });
});
