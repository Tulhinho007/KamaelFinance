import crypto from "crypto";

export const SESSION_COOKIE_NAME = "kamael_session";
const TOKEN_VERSION_PREFIX = "v1";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 dias

export interface SessionPayload {
  id: string;
  name: string;
  email: string;
  role: string;
  tokenVersion?: number;
  iat?: number;
  exp?: number;
  impersonatedBy?: {
    id: string;
    name: string;
    email: string;
    role: string;
  };
}

export function getSessionSecret(): string {
  const explicit =
    process.env.SESSION_SECRET?.trim() ||
    process.env.AUTH_SECRET?.trim();
  if (explicit) return explicit;

  // Deriva automaticamente um segredo exclusivo via SHA-256 a partir da DATABASE_URL já presente na Vercel
  const dbSeed = process.env.DATABASE_URL?.trim() || process.env.DIRECT_URL?.trim();
  if (dbSeed) {
    return crypto
      .createHash("sha256")
      .update(`kamael-finance:session-hmac:v2:${dbSeed}`)
      .digest("hex");
  }

  return process.env.AUTH_SALT?.trim() || "kamael_finance_dev_only_fallback_2026";
}

/**
 * Assina um payload de sessão com HMAC-SHA256 e carimbo de expiração (exp).
 * Formato: v1.<base64url(JSON)>.<base64url(HMAC-SHA256)>
 */
export function signSessionToken(payload: SessionPayload): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const enrichedPayload: SessionPayload = {
    ...payload,
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SECONDS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(enrichedPayload), "utf8").toString("base64url");
  const signingInput = `${TOKEN_VERSION_PREFIX}.${payloadB64}`;
  const signature = crypto
    .createHmac("sha256", getSessionSecret())
    .update(signingInput)
    .digest("base64url");
  return `${signingInput}.${signature}`;
}

/**
 * Verifica a assinatura HMAC-SHA256 de um cookie de sessão (tempo constante).
 * Rejeita qualquer JSON puro sem assinatura ou token adulterado.
 */
export function verifySessionToken(token: string | undefined | null): SessionPayload | null {
  if (!token || typeof token !== "string") return null;

  const parts = token.split(".");
  if (parts.length !== 3) return null;

  const [version, payloadB64, providedSig] = parts;
  if (version !== TOKEN_VERSION_PREFIX || !payloadB64 || !providedSig) return null;

  try {
    const signingInput = `${version}.${payloadB64}`;
    const expectedSig = crypto
      .createHmac("sha256", getSessionSecret())
      .update(signingInput)
      .digest("base64url");

    const providedBuf = Buffer.from(providedSig, "utf8");
    const expectedBuf = Buffer.from(expectedSig, "utf8");

    if (providedBuf.length !== expectedBuf.length) return null;
    if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null;

    const decoded = Buffer.from(payloadB64, "base64url").toString("utf8");
    const parsed = JSON.parse(decoded) as SessionPayload;

    if (!parsed || typeof parsed.id !== "string" || parsed.id.trim().length === 0) {
      return null;
    }

    // Valida expiração embutida no próprio token assinado (não depende apenas do maxAge do navegador)
    if (typeof parsed.exp === "number" && Math.floor(Date.now() / 1000) > parsed.exp) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  maxAge: 60 * 60 * 24 * 30, // 30 dias
  path: "/",
};
