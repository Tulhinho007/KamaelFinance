import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// Rate limiting simplificado em memória para middleware
const rateLimitMap = new Map<string, { count: number; expiresAt: number }>();

function applyRateLimit(ip: string, limit = 100, windowMs = 60 * 1000): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(ip);

  if (!entry || entry.expiresAt < now) {
    rateLimitMap.set(ip, { count: 1, expiresAt: now + windowMs });
    return true;
  }

  if (entry.count >= limit) {
    return false;
  }

  entry.count += 1;
  return true;
}

// Padrões de injeção maliciosa (SQL, NoSQL, XSS)
const MALICIOUS_PATTERNS = [
  /<script[\s>]/i,
  /javascript:/i,
  /union\s+select/i,
  /select\s+.*\s+from/i,
  /drop\s+table/i,
  /exec\(\s*$/i,
  /\$where/i,
  /\$gt/i,
];

function containsMaliciousPayload(urlStr: string): boolean {
  return MALICIOUS_PATTERNS.some((pattern) => pattern.test(urlStr));
}

const SESSION_COOKIE_NAME = "kamael_session";

async function getEdgeSessionSecret(): Promise<string> {
  const explicit =
    process.env.SESSION_SECRET?.trim() ||
    process.env.AUTH_SECRET?.trim();
  if (explicit) return explicit;

  // Mesma derivação SHA-256 do servidor (lib/session-crypto.ts), sem exigir variável extra na Vercel
  const dbSeed = process.env.DATABASE_URL?.trim() || process.env.DIRECT_URL?.trim();
  if (dbSeed) {
    const data = new TextEncoder().encode(`kamael-finance:session-hmac:v2:${dbSeed}`);
    const digest = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  return process.env.AUTH_SALT?.trim() || "kamael_finance_dev_only_fallback_2026";
}

function base64UrlToUint8Array(b64url: string): Uint8Array | null {
  try {
    const base64 = b64url.replace(/-/g, "+").replace(/_/g, "/");
    const pad = base64.length % 4 === 0 ? "" : "=".repeat(4 - (base64.length % 4));
    const binary = atob(base64 + pad);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function isValidSignedSessionEdge(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [version, payloadB64, sigB64] = parts;
  if (version !== "v1" || !payloadB64 || !sigB64) return false;

  const sigBytes = base64UrlToUint8Array(sigB64);
  if (!sigBytes) return false;

  try {
    const encoder = new TextEncoder();
    const secret = await getEdgeSessionSecret();
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes.buffer as ArrayBuffer,
      encoder.encode(`${version}.${payloadB64}`)
    );
    if (!valid) return false;

    // Verifica expiração embutida no payload (exp) diretamente no Edge
    const payloadBytes = base64UrlToUint8Array(payloadB64);
    if (!payloadBytes) return false;
    const payloadJson = new TextDecoder().decode(payloadBytes);
    const parsed = JSON.parse(payloadJson) as { id?: string; exp?: number };
    if (!parsed?.id) return false;
    if (typeof parsed.exp === "number" && Math.floor(Date.now() / 1000) > parsed.exp) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const xff = request.headers.get("x-forwarded-for") || "";
  const ip = xff.split(",")[0]?.trim() || request.headers.get("x-real-ip")?.trim() || "127.0.0.1";

  // 1. Hardening Layer: Proteção contra Payloads Maliciosos na URL / Query
  const fullUrl = `${pathname}${search}`;
  if (containsMaliciousPayload(fullUrl)) {
    return new NextResponse("Acesso bloqueado por motivo de segurança (Payload suspeito detectado).", {
      status: 403,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  // 2. Rate Limiting por IP (ignorado em ambiente de desenvolvimento local para evitar bloqueios no Next.js/Turbopack)
  const isDev = process.env.NODE_ENV === "development";
  const isLocalIp = ip === "127.0.0.1" || ip === "::1" || ip === "localhost";

  if (!isDev && !isLocalIp && !applyRateLimit(ip, 300, 60 * 1000)) {
    return new NextResponse("Muitas requisições. Aguarde um momento.", {
      status: 429,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const sessionCookie = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const isPublicRoute =
    pathname === "/login" ||
    pathname === "/cadastro" ||
    pathname === "/privacidade" ||
    pathname === "/termos" ||
    pathname === "/manifest.json" ||
    pathname === "/sw.js" ||
    pathname === "/icon.svg" ||
    pathname.startsWith("/icon");

  // Verifica assinatura criptográfica HMAC-SHA256 do cookie de sessão
  const hasValidSession = await isValidSignedSessionEdge(sessionCookie);

  // Se o usuário NÃO tiver sessão assinada válida e tentar acessar uma rota protegida -> redireciona para /login
  if (!hasValidSession && !isPublicRoute) {
    const loginUrl = new URL("/login", request.url);
    const redirectResponse = NextResponse.redirect(loginUrl);
    if (sessionCookie) {
      // Limpa cookies antigos sem assinatura ou adulterados
      redirectResponse.cookies.delete(SESSION_COOKIE_NAME);
    }
    return redirectResponse;
  }

  const response = NextResponse.next();
  if (sessionCookie && !hasValidSession) {
    response.cookies.delete(SESSION_COOKIE_NAME);
  }

  // 3. Security Hardening Headers (CSP principal configurado de forma oficial e unificada no next.config.ts)
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-XSS-Protection", "1; mode=block");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");

  return response;
}

export const config = {
  matcher: [
    /*
     * Intercepta todas as rotas do app exceto arquivos estáticos, imagens, fontes,
     * requisições internas do Next.js, manifest PWA e service worker.
     */
    "/((?!api|_next/static|_next/image|favicon.ico|manifest.json|sw.js|icon.svg|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2|json)$).*)",
  ],
};
