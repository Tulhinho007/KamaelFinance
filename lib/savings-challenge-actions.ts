"use server";

import { prisma } from "@/lib/prisma";
import { requireActiveUserId } from "@/lib/actions";
import { revalidatePath } from "next/cache";

export type SavingsChallengeState = {
  challengeId: string;
  marked: number[];
  markedDates: Record<string, string>;
  updatedAt: string | null;
};

const VALID_CHALLENGES: Record<string, { min: number; max: number }> = {
  desafio_10k: { min: 1, max: 141 },
};

function getSettingKey(userId: string, challengeId: string): string {
  return `challenge_grid:${userId}:${challengeId}`;
}

function sanitizeMarked(
  rawMarked: unknown,
  min: number,
  max: number
): number[] {
  if (!Array.isArray(rawMarked)) return [];
  const validSet = new Set<number>();
  for (const item of rawMarked) {
    const n = Number(item);
    if (Number.isInteger(n) && n >= min && n <= max) {
      validSet.add(n);
    }
  }
  return Array.from(validSet).sort((a, b) => a - b);
}

function sanitizeDates(
  rawDates: unknown,
  validNumbers: Set<number>
): Record<string, string> {
  if (!rawDates || typeof rawDates !== "object") return {};
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawDates as Record<string, unknown>)) {
    const n = Number(k);
    if (validNumbers.has(n) && typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
      result[String(n)] = v;
    }
  }
  return result;
}

export async function getSavingsChallengeProgressAction(
  challengeId = "desafio_10k"
): Promise<SavingsChallengeState> {
  const bounds = VALID_CHALLENGES[challengeId];
  if (!bounds) {
    throw new Error("Desafio inválido.");
  }

  const userId = await requireActiveUserId();
  const key = getSettingKey(userId, challengeId);

  try {
    const row = await (prisma as any).systemSetting.findUnique({
      where: { key },
      select: { value: true, updatedAt: true },
    });

    if (!row?.value) {
      return {
        challengeId,
        marked: [],
        markedDates: {},
        updatedAt: null,
      };
    }

    const parsed = JSON.parse(row.value);
    const marked = sanitizeMarked(parsed?.marked, bounds.min, bounds.max);
    const markedDates = sanitizeDates(parsed?.markedDates, new Set(marked));

    return {
      challengeId,
      marked,
      markedDates,
      updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : null,
    };
  } catch (error) {
    console.error("Erro ao carregar progresso do desafio:", error);
    return {
      challengeId,
      marked: [],
      markedDates: {},
      updatedAt: null,
    };
  }
}

export async function saveSavingsChallengeProgressAction(input: {
  challengeId?: string;
  marked: number[];
  markedDates?: Record<string, string>;
}): Promise<{ success: boolean; marked: number[]; error?: string }> {
  const challengeId = input.challengeId || "desafio_10k";
  const bounds = VALID_CHALLENGES[challengeId];
  if (!bounds) {
    return { success: false, marked: [], error: "Desafio inválido." };
  }

  try {
    const userId = await requireActiveUserId();
    const marked = sanitizeMarked(input.marked, bounds.min, bounds.max);
    const markedDates = sanitizeDates(input.markedDates, new Set(marked));
    const key = getSettingKey(userId, challengeId);

    const payload = JSON.stringify({
      marked,
      markedDates,
      updatedAt: new Date().toISOString(),
    });

    await (prisma as any).systemSetting.upsert({
      where: { key },
      create: { key, value: payload },
      update: { value: payload },
    });

    revalidatePath("/desafios");
    return { success: true, marked };
  } catch (error) {
    console.error("Erro ao salvar progresso do desafio:", error);
    return {
      success: false,
      marked: [],
      error: "Não foi possível salvar seu progresso agora.",
    };
  }
}
