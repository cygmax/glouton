/**
 * Verrou par mot de passe du Worker Glouton (cloudflare/worker.ts).
 *
 * - Mot de passe : hash PBKDF2-SHA-256 stocké en D1 (table `acces`), jamais en
 *   clair. Posé via cloudflare/definir-mot-de-passe.ts.
 * - Session : cookie `glouton_session = <expiration unix>.<HMAC-SHA-256>`, signé
 *   avec le secret SESSION_SECRET (repli : ACCES_CODE), vérifié à chaque requête.
 *
 * Module sans dépendance : importé aussi par le script de pose du mot de passe
 * et par les tests.
 */

/**
 * PBKDF2-HMAC-SHA-256 : 100 000 itérations. OWASP recommande 600 000, mais chaque
 * itération consomme du temps CPU compté dans la limite du plan Workers (10 ms
 * sur le plan gratuit) : 600 000 levait une exception « CPU time limit » → 500.
 * Le nombre d'itérations est stocké DANS le hash, donc verifierMotDePasse accepte
 * les anciens hash à 600 000 comme les nouveaux à 100 000.
 */
const ITERATIONS_PBKDF2 = 100_000;
const TAILLE_SEL_OCTETS = 16;
const TAILLE_HASH_OCTETS = 32;
/** Durée de validité d'une session : 30 jours. */
export const DUREE_SESSION_MS = 30 * 24 * 3600 * 1000;

const encodeur = new TextEncoder();

export function hexa(octets: Uint8Array): string {
  let out = "";
  for (const o of octets) out += o.toString(16).padStart(2, "0");
  return out;
}

function depuisHex(h: string): Uint8Array {
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** Comparaison en temps constant (évite les attaques temporelles sur la signature). */
function egaliteConstante(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function pbkdf2(motDePasse: string, sel: Uint8Array, iterations: number): Promise<Uint8Array> {
  const cle = await crypto.subtle.importKey("raw", encodeur.encode(motDePasse), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: sel as BufferSource, iterations },
    cle,
    TAILLE_HASH_OCTETS * 8,
  );
  return new Uint8Array(bits);
}

/** Hash stockable en D1 : `pbkdf2$<iterations>$<sel hex>$<hash hex>`. */
export async function hacherMotDePasse(motDePasse: string, sel?: Uint8Array): Promise<string> {
  const s = sel ?? crypto.getRandomValues(new Uint8Array(TAILLE_SEL_OCTETS));
  const hash = await pbkdf2(motDePasse, s, ITERATIONS_PBKDF2);
  return `pbkdf2$${ITERATIONS_PBKDF2}$${hexa(s)}$${hexa(hash)}`;
}

/** Vérifie un mot de passe contre un hash stocké (comparaison en temps constant). */
export async function verifierMotDePasse(motDePasse: string, stocke: string): Promise<boolean> {
  const parties = stocke.split("$");
  if (parties.length !== 4 || parties[0] !== "pbkdf2") return false;
  const iterations = Number(parties[1]);
  if (!Number.isInteger(iterations) || iterations < 1 || iterations > 10_000_000) return false;
  if (parties[2].length !== TAILLE_SEL_OCTETS * 2 || parties[3].length !== TAILLE_HASH_OCTETS * 2) {
    return false;
  }
  const hash = await pbkdf2(motDePasse, depuisHex(parties[2]), iterations);
  return egaliteConstante(hexa(hash), parties[3].toLowerCase());
}

async function hmacSha256(cle: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encodeur.encode(cle),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, encodeur.encode(message));
  return hexa(new Uint8Array(sig));
}

/** Signe une session : `<expire_le en secondes unix>.<HMAC hex>`. */
export async function signerSession(cle: string, expireLeSecondes: number): Promise<string> {
  const sig = await hmacSha256(cle, `glouton.session.${expireLeSecondes}`);
  return `${expireLeSecondes}.${sig}`;
}

/** Vérifie un cookie de session : signature valide ET date d'expiration dans le futur. */
export async function verifierSession(
  valeur: string,
  cle: string,
  maintenantMs: number = Date.now(),
): Promise<boolean> {
  const i = valeur.indexOf(".");
  if (i <= 0) return false;
  const expireLe = Number(valeur.slice(0, i));
  if (!Number.isInteger(expireLe) || expireLe <= 0) return false;
  if (expireLe * 1000 <= maintenantMs) return false;
  const sig = valeur.slice(i + 1);
  const attendu = await hmacSha256(cle, `glouton.session.${expireLe}`);
  return egaliteConstante(sig.toLowerCase(), attendu);
}
