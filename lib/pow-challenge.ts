import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { getSessionSecret } from "@/lib/session-crypto";
import { timingSafeEqualStrings } from "@/lib/password-crypto";

export interface PowChallenge {
  salt: string;
  expiresAt: number;
  difficulty: number;
  sig: string;
}

export interface PowSolution extends PowChallenge {
  nonce: number;
}

const POW_DIFFICULTY_BITS = 14; // ~16.384 hashes em média (~60-180ms no navegador, custoso para bots em massa)
const POW_TTL_MS = 10 * 60 * 1000; // Desafio válido por 10 minutos

function getPowSigningKey(): string {
  return `kamael-pow-v1:${getSessionSecret()}`;
}

function signChallengeParts(salt: string, expiresAt: number, difficulty: number): string {
  return crypto
    .createHmac("sha256", getPowSigningKey())
    .update(`${salt}.${expiresAt}.${difficulty}`)
    .digest("base64url");
}

/**
 * Verifica se o digest SHA-256 começa com pelo menos `bits` zeros binários.
 */
export function hasLeadingZeroBits(digest: Buffer, bits: number): boolean {
  const fullBytes = Math.floor(bits / 8);
  const remainingBits = bits % 8;

  for (let i = 0; i < fullBytes; i++) {
    if (digest[i] !== 0) return false;
  }

  if (remainingBits > 0) {
    const mask = 0xff << (8 - remainingBits);
    if ((digest[fullBytes] & mask) !== 0) return false;
  }

  return true;
}

/**
 * Emite um desafio criptográfico assinado de curta duração para o navegador resolver.
 */
export function createPowChallenge(): PowChallenge {
  const salt = crypto.randomBytes(16).toString("hex");
  const expiresAt = Date.now() + POW_TTL_MS;
  const difficulty = POW_DIFFICULTY_BITS;
  const sig = signChallengeParts(salt, expiresAt, difficulty);

  return { salt, expiresAt, difficulty, sig };
}

/**
 * Valida a prova de trabalho (Proof-of-Work SHA-256) enviada pelo navegador:
 * 1. Verifica assinatura HMAC do desafio (não pode ser forjado pelo atacante).
 * 2. Verifica validade temporal (expira em 10 min).
 * 3. Verifica dificuldade mínima e prova SHA-256.
 * 4. Garante uso único (proteção contra replay via banco).
 */
export async function verifyPowSolution(
  solution: PowSolution | undefined | null
): Promise<{ valid: boolean; error?: string }> {
  if (
    !solution ||
    typeof solution.salt !== "string" ||
    typeof solution.expiresAt !== "number" ||
    typeof solution.difficulty !== "number" ||
    typeof solution.sig !== "string" ||
    typeof solution.nonce !== "number"
  ) {
    return {
      valid: false,
      error: "Verificação de segurança do navegador ausente. Aguarde um instante e tente novamente.",
    };
  }

  if (!/^[a-f0-9]{32}$/i.test(solution.salt)) {
    return { valid: false, error: "Desafio de segurança inválido. Recarregue a página." };
  }

  if (solution.difficulty < POW_DIFFICULTY_BITS || solution.difficulty > 24) {
    return { valid: false, error: "Parâmetro de segurança inválido." };
  }

  if (!Number.isInteger(solution.nonce) || solution.nonce < 0 || solution.nonce > 50_000_000) {
    return { valid: false, error: "Prova de segurança inválida." };
  }

  if (Date.now() > solution.expiresAt) {
    return {
      valid: false,
      error: "A verificação de segurança expirou. Tente enviar novamente.",
    };
  }

  const expectedSig = signChallengeParts(solution.salt, solution.expiresAt, solution.difficulty);
  if (!timingSafeEqualStrings(solution.sig, expectedSig)) {
    return { valid: false, error: "Assinatura de verificação inválida." };
  }

  // Valida o hash SHA-256 (exatamente o mesmo algoritmo que o cliente executa)
  const digest = crypto
    .createHash("sha256")
    .update(`${solution.salt}:${solution.nonce}`, "utf8")
    .digest();

  if (!hasLeadingZeroBits(digest, solution.difficulty)) {
    return { valid: false, error: "Falha na validação anti-bot. Tente novamente." };
  }

  // Proteção contra replay (cada desafio só pode ser usado uma vez)
  try {
    const alreadyUsed = await prisma.auditLog.findFirst({
      where: {
        action: "POW_CONSUMED",
        details: solution.salt,
      },
      select: { id: true },
    });

    if (alreadyUsed) {
      return {
        valid: false,
        error: "Este desafio de segurança já foi utilizado. Tente novamente.",
      };
    }

    await prisma.auditLog.create({
      data: {
        userId: null,
        action: "POW_CONSUMED",
        details: solution.salt,
      },
    });
  } catch (err) {
    // Em falha transitória de banco no log, mantém validação criptográfica já aprovada
    console.warn("Aviso ao registrar consumo do desafio PoW:", err);
  }

  return { valid: true };
}
