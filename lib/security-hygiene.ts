/**
 * Security Hygiene & Input Controller Layer
 * Fornece validação de Honeypot, sanitização XSS/Injection e regras de higiene para dados recebidos.
 */

export interface HoneypotPayload {
  hp_website?: string;
  hp_confirm?: string;
  [key: string]: any;
}

/**
 * Verifica se campos do Honeypot foram preenchidos (indica ação de bot)
 */
export function isHoneypotTriggered(data: HoneypotPayload): boolean {
  if (!data) return false;
  const hpWeb = data.hp_website?.trim();
  const hpConf = data.hp_confirm?.trim();
  return Boolean(hpWeb || hpConf);
}

/**
 * Sanitiza uma string removendo tags HTML, scripts e padrões conhecidos de XSS / SQL Injection
 */
export function sanitizeInputString(input: string): string {
  if (!input || typeof input !== "string") return "";

  let cleaned = input.trim();

  // Remove tags HTML/XML
  cleaned = cleaned.replace(/<[^>]*>?/gm, "");

  // Remove esquemas javascript: ou data:
  cleaned = cleaned.replace(/javascript:/gi, "");
  cleaned = cleaned.replace(/vbscript:/gi, "");
  cleaned = cleaned.replace(/data:text\/html/gi, "");

  // Remove handlers de eventos como onload=, onerror=, onclick=
  cleaned = cleaned.replace(/on\w+\s*=/gi, "");

  // Escapa aspas para mitigar SQL/NoSQL Injection
  cleaned = cleaned.replace(/'/g, "''");

  return cleaned;
}

/**
 * Sanitiza todos os campos de texto de um objeto recursivamente
 */
export function sanitizePayload<T extends Record<string, any>>(data: T): T {
  if (!data || typeof data !== "object") return data;

  if (Array.isArray(data)) {
    return data.map((item) => sanitizePayload(item)) as unknown as T;
  }

  const cleaned: Record<string, any> = {};

  for (const [key, value] of Object.entries(data)) {
    if (typeof value === "string") {
      cleaned[key] = sanitizeInputString(value);
    } else if (typeof value === "object" && value !== null) {
      cleaned[key] = sanitizePayload(value);
    } else {
      cleaned[key] = value;
    }
  }

  return cleaned as T;
}

const DISPOSABLE_EMAIL_DOMAINS = new Set([
  "10minutemail.com",
  "10minutemail.net",
  "guerrillamail.com",
  "guerrillamail.net",
  "guerrillamail.org",
  "sharklasers.com",
  "mailinator.com",
  "tempmail.com",
  "temp-mail.org",
  "temp-mail.io",
  "yopmail.com",
  "yopmail.fr",
  "trashmail.com",
  "getnada.com",
  "dispostable.com",
  "maildrop.cc",
  "fakeinbox.com",
  "throwawaymail.com",
  "mohmal.com",
  "emailondeck.com",
  "minutemail.com",
  "tempail.com",
  "mytemp.email",
  "burnermail.io",
]);

/**
 * Valida a higiene de e-mail (formato básico e bloqueio de domínios descartáveis)
 */
export function validateEmailHygiene(
  email: string,
  options?: { blockDisposable?: boolean }
): { valid: boolean; error?: string } {
  if (!email) return { valid: false, error: "E-mail é obrigatório." };

  const cleaned = email.toLowerCase().trim();
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (!emailRegex.test(cleaned)) {
    return { valid: false, error: "Formato de e-mail inválido." };
  }

  if (options?.blockDisposable) {
    const domain = cleaned.split("@")[1] || "";
    if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) {
      return {
        valid: false,
        error: "E-mails temporários ou descartáveis não são permitidos. Use seu e-mail pessoal ou profissional.",
      };
    }
  }

  return { valid: true };
}

const COMMON_WEAK_PASSWORDS = new Set([
  "12345678",
  "123456789",
  "1234567890",
  "00000000",
  "11111111",
  "password",
  "password1",
  "password123",
  "qwerty123",
  "admin123",
  "senha123",
  "senha1234",
  "abc12345",
  "kamael123",
  "mudar123",
]);

export interface PasswordStrengthResult {
  minLength: boolean;
  hasLetter: boolean;
  hasNumber: boolean;
  hasSpecialOrUpper: boolean;
  notCommon: boolean;
  score: number; // 0..3
  label: "Não preenchida" | "Fraca" | "Média" | "Forte";
}

/**
 * Avalia critérios de força de senha para exibição em tempo real no front-end.
 */
export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const minLength = password.length >= 8;
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasNumber = /\d/.test(password);
  const hasSpecialOrUpper = /[^a-z0-9]/i.test(password) || /[A-Z]/.test(password);
  const notCommon = !COMMON_WEAK_PASSWORDS.has(password.toLowerCase().trim());

  if (!password) {
    return {
      minLength: false,
      hasLetter: false,
      hasNumber: false,
      hasSpecialOrUpper: false,
      notCommon: true,
      score: 0,
      label: "Não preenchida",
    };
  }

  let score = 0;
  if (minLength && notCommon) score += 1;
  if (hasLetter && hasNumber) score += 1;
  if (hasSpecialOrUpper && password.length >= 10) {
    score += 1;
  } else if (hasSpecialOrUpper && minLength && hasLetter && hasNumber) {
    score += 1;
  }

  const label = score <= 1 ? "Fraca" : score === 2 ? "Média" : "Forte";
  return {
    minLength,
    hasLetter,
    hasNumber,
    hasSpecialOrUpper,
    notCommon,
    score,
    label,
  };
}

/**
 * Valida a higiene de senha (mínimo 8 caracteres, letras + números e bloqueio de senhas comuns)
 */
export function validatePasswordHygiene(password: string): { valid: boolean; error?: string } {
  if (!password || password.length < 8) {
    return { valid: false, error: "A senha deve ter no mínimo 8 caracteres." };
  }

  if (password.length > 128) {
    return { valid: false, error: "A senha não pode ultrapassar 128 caracteres." };
  }

  if (COMMON_WEAK_PASSWORDS.has(password.toLowerCase().trim())) {
    return { valid: false, error: "Esta senha é muito comum e fácil de adivinhar. Escolha uma combinação mais segura." };
  }

  if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
    return { valid: false, error: "A senha deve conter pelo menos uma letra e um número." };
  }

  return { valid: true };
}
