import crypto from "crypto";

const SCRYPT_PREFIX = "scrypt";
const SCRYPT_KEYLEN = 64;
const SCRYPT_OPTIONS: crypto.ScryptOptions = {
  N: 16384,
  r: 8,
  p: 1,
};

/**
 * Compara duas strings em tempo constante (via digest SHA-256)
 * para evitar vazamento de comprimento ou timing attacks.
 */
export function timingSafeEqualStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(a, "utf8").digest();
  const hashB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

/**
 * Gera hash de senha forte usando scrypt com salt aleatório único por usuário (16 bytes).
 * Formato armazenado: scrypt$<saltHex>$<derivedKeyHex>
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto
    .scryptSync(password, salt, SCRYPT_KEYLEN, SCRYPT_OPTIONS)
    .toString("hex");
  return `${SCRYPT_PREFIX}$${salt}$${derived}`;
}

/**
 * Hash legado PBKDF2-SHA512 usado apenas para verificar contas antigas
 * e migrá-las automaticamente para scrypt no próximo login.
 */
function hashLegacyPbkdf2(password: string): string {
  const salt = process.env.AUTH_SALT || "kamael_finance_salt_2026";
  return crypto.pbkdf2Sync(password, salt, 10000, 64, "sha512").toString("hex");
}

/**
 * Verifica uma senha contra o hash salvo no banco.
 * Suporta o formato novo (scrypt com salt individual) e o formato legado (PBKDF2),
 * sinalizando `needsUpgrade: true` para regravar automaticamente no formato mais forte.
 */
export function verifyPassword(
  password: string,
  storedHash: string | null | undefined
): { valid: boolean; needsUpgrade: boolean } {
  if (!password || !storedHash) {
    return { valid: false, needsUpgrade: false };
  }

  // Formato novo: scrypt$<salt>$<hash>
  if (storedHash.startsWith(`${SCRYPT_PREFIX}$`)) {
    const parts = storedHash.split("$");
    if (parts.length !== 3) {
      return { valid: false, needsUpgrade: false };
    }
    const [, salt, expectedHex] = parts;
    if (!salt || !expectedHex) {
      return { valid: false, needsUpgrade: false };
    }

    try {
      const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, SCRYPT_OPTIONS);
      const expected = Buffer.from(expectedHex, "hex");
      if (derived.length !== expected.length) {
        return { valid: false, needsUpgrade: false };
      }
      return {
        valid: crypto.timingSafeEqual(derived, expected),
        needsUpgrade: false,
      };
    } catch {
      return { valid: false, needsUpgrade: false };
    }
  }

  // Formato legado: PBKDF2-SHA512 (hex de 128 caracteres)
  const legacyCandidate = hashLegacyPbkdf2(password);
  const validLegacy = timingSafeEqualStrings(legacyCandidate, storedHash);
  return {
    valid: validLegacy,
    needsUpgrade: validLegacy,
  };
}
