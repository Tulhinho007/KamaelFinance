/**
 * Verificação server-side do Cloudflare Turnstile (anti-bot gratuito).
 *
 * Plug-and-play:
 * - Quando TURNSTILE_SECRET_KEY e NEXT_PUBLIC_TURNSTILE_SITE_KEY estiverem configuradas
 *   nas variáveis de ambiente (Vercel/.env), valida obrigatoriamente o token junto à Cloudflare.
 * - Enquanto não estiverem configuradas, não bloqueia o acesso e mantém as demais camadas
 *   de proteção (honeypot, rate-limit por IP, lockout e tempo mínimo).
 */

const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export function isTurnstileEnabledServer(): boolean {
  return Boolean(
    process.env.TURNSTILE_SECRET_KEY?.trim() &&
      process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim()
  );
}

export async function verifyTurnstileToken(
  token: string | undefined | null,
  ipAddress?: string
): Promise<{ success: boolean; error?: string }> {
  const secretKey = process.env.TURNSTILE_SECRET_KEY?.trim();
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim();

  // Modo plug-and-play: se ainda não foi configurado na Vercel, libera graciosamente
  if (!secretKey || !siteKey) {
    return { success: true };
  }

  if (!token || typeof token !== "string" || token.trim().length === 0) {
    return {
      success: false,
      error: "Conclua a verificação de segurança anti-bot antes de continuar.",
    };
  }

  try {
    const formData = new URLSearchParams();
    formData.append("secret", secretKey);
    formData.append("response", token.trim());
    if (ipAddress && ipAddress !== "unknown" && ipAddress !== "127.0.0.1" && ipAddress !== "::1") {
      formData.append("remoteip", ipAddress);
    }

    const res = await fetch(TURNSTILE_VERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: formData.toString(),
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      return {
        success: false,
        error: "Não foi possível validar a verificação de segurança. Tente novamente.",
      };
    }

    const data = (await res.json()) as { success?: boolean; "error-codes"?: string[] };
    if (!data.success) {
      return {
        success: false,
        error: "Verificação anti-bot expirada ou inválida. Tente novamente.",
      };
    }

    return { success: true };
  } catch (err) {
    console.error("Erro ao validar Cloudflare Turnstile:", err);
    return {
      success: false,
      error: "Tempo esgotado na verificação anti-bot. Tente novamente.",
    };
  }
}
