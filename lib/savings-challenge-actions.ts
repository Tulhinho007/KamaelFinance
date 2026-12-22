"use server";

import { prisma } from "@/lib/prisma";
import { requireActiveUserId } from "@/lib/actions";
import { revalidatePath } from "next/cache";

export type SavingsChallengeId =
  | "desafio_10k"
  | "desafio_100_depositos"
  | "desafio_6_meses"
  | "desafio_52_semanas"
  | "desafio_30_dias";

export type SixMonthsMode = "progressive" | "fixed";

export type SavingsChallengeState = {
  challengeId: SavingsChallengeId;
  marked: number[];
  markedDates: Record<string, string>;
  targetAmount?: number | null;
  mode?: SixMonthsMode | null;
  totalDays?: number | null;
  updatedAt: string | null;
};

const VALID_CHALLENGES: Record<
  SavingsChallengeId,
  { min: number; max: number; defaultTarget?: number; defaultDays?: number }
> = {
  desafio_10k: { min: 1, max: 141 },
  desafio_100_depositos: { min: 1, max: 100 },
  desafio_6_meses: { min: 1, max: 24, defaultTarget: 2000 },
  desafio_52_semanas: { min: 1, max: 52 },
  desafio_30_dias: { min: 1, max: 120, defaultDays: 30 },
};

function isValidChallengeId(id: string): id is SavingsChallengeId {
  return id in VALID_CHALLENGES;
}

function getSettingKey(userId: string, challengeId: SavingsChallengeId): string {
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
    if (
      validNumbers.has(n) &&
      typeof v === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(v)
    ) {
      result[String(n)] = v;
    }
  }
  return result;
}

function sanitizeTargetAmount(raw: unknown, fallback?: number): number | null {
  if (raw === undefined || raw === null) return fallback ?? null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 100) return fallback ?? null;
  return Math.min(1000000, Math.round(n * 100) / 100);
}

function sanitizeMode(raw: unknown, isSixMonths: boolean): SixMonthsMode | null {
  if (!isSixMonths) return null;
  return raw === "fixed" ? "fixed" : "progressive";
}

function sanitizeTotalDays(raw: unknown, fallback?: number): number | null {
  if (fallback === undefined) return null;
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n) || n < 5) return fallback;
  return Math.min(120, n);
}

export async function getSavingsChallengeProgressAction(
  challengeId: string = "desafio_10k"
): Promise<SavingsChallengeState> {
  if (!isValidChallengeId(challengeId)) {
    throw new Error("Desafio inválido.");
  }
  const bounds = VALID_CHALLENGES[challengeId];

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
        targetAmount: bounds.defaultTarget ?? null,
        mode: challengeId === "desafio_6_meses" ? "progressive" : null,
        totalDays: bounds.defaultDays ?? null,
        updatedAt: null,
      };
    }

    const parsed = JSON.parse(row.value);
    const marked = sanitizeMarked(parsed?.marked, bounds.min, bounds.max);
    const markedDates = sanitizeDates(parsed?.markedDates, new Set(marked));
    const targetAmount = sanitizeTargetAmount(
      parsed?.targetAmount,
      bounds.defaultTarget
    );
    const mode = sanitizeMode(parsed?.mode, challengeId === "desafio_6_meses");
    const totalDays = sanitizeTotalDays(parsed?.totalDays, bounds.defaultDays);

    return {
      challengeId,
      marked,
      markedDates,
      targetAmount,
      mode,
      totalDays,
      updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : null,
    };
  } catch (error) {
    console.error("Erro ao carregar progresso do desafio:", error);
    return {
      challengeId,
      marked: [],
      markedDates: {},
      targetAmount: bounds.defaultTarget ?? null,
      mode: challengeId === "desafio_6_meses" ? "progressive" : null,
      totalDays: bounds.defaultDays ?? null,
      updatedAt: null,
    };
  }
}

export async function getAllSavingsChallengesProgressAction(): Promise<
  Record<SavingsChallengeId, SavingsChallengeState>
> {
  const userId = await requireActiveUserId();
  const ids = Object.keys(VALID_CHALLENGES) as SavingsChallengeId[];
  const keys = ids.map((id) => getSettingKey(userId, id));

  const emptyResult: Record<SavingsChallengeId, SavingsChallengeState> = {
    desafio_10k: {
      challengeId: "desafio_10k",
      marked: [],
      markedDates: {},
      targetAmount: null,
      updatedAt: null,
    },
    desafio_100_depositos: {
      challengeId: "desafio_100_depositos",
      marked: [],
      markedDates: {},
      targetAmount: null,
      updatedAt: null,
    },
    desafio_6_meses: {
      challengeId: "desafio_6_meses",
      marked: [],
      markedDates: {},
      targetAmount: 2000,
      mode: "progressive",
      updatedAt: null,
    },
    desafio_52_semanas: {
      challengeId: "desafio_52_semanas",
      marked: [],
      markedDates: {},
      targetAmount: null,
      mode: null,
      totalDays: null,
      updatedAt: null,
    },
    desafio_30_dias: {
      challengeId: "desafio_30_dias",
      marked: [],
      markedDates: {},
      targetAmount: null,
      mode: null,
      totalDays: 30,
      updatedAt: null,
    },
  };

  try {
    const rows: { key: string; value: string; updatedAt: Date }[] = await (
      prisma as any
    ).systemSetting.findMany({
      where: { key: { in: keys } },
      select: { key: true, value: true, updatedAt: true },
    });

    for (const id of ids) {
      const key = getSettingKey(userId, id);
      const row = rows.find((r) => r.key === key);
      if (!row?.value) continue;
      const bounds = VALID_CHALLENGES[id];
      try {
        const parsed = JSON.parse(row.value);
        const marked = sanitizeMarked(parsed?.marked, bounds.min, bounds.max);
        const markedDates = sanitizeDates(parsed?.markedDates, new Set(marked));
        const targetAmount = sanitizeTargetAmount(
          parsed?.targetAmount,
          bounds.defaultTarget
        );
        const mode = sanitizeMode(parsed?.mode, id === "desafio_6_meses");
        const totalDays = sanitizeTotalDays(parsed?.totalDays, bounds.defaultDays);
        emptyResult[id] = {
          challengeId: id,
          marked,
          markedDates,
          targetAmount,
          mode,
          totalDays,
          updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : null,
        };
      } catch {
        // ignora JSON inválido
      }
    }
  } catch (error) {
    console.error("Erro ao carregar desafios do usuário:", error);
  }

  return emptyResult;
}

export async function saveSavingsChallengeProgressAction(input: {
  challengeId?: string;
  marked: number[];
  markedDates?: Record<string, string>;
  targetAmount?: number | null;
  mode?: SixMonthsMode | null;
  totalDays?: number | null;
}): Promise<{ success: boolean; marked: number[]; error?: string }> {
  const challengeId = input.challengeId || "desafio_10k";
  if (!isValidChallengeId(challengeId)) {
    return { success: false, marked: [], error: "Desafio inválido." };
  }
  const bounds = VALID_CHALLENGES[challengeId];

  try {
    const userId = await requireActiveUserId();
    const marked = sanitizeMarked(input.marked, bounds.min, bounds.max);
    const markedDates = sanitizeDates(input.markedDates, new Set(marked));
    const targetAmount = sanitizeTargetAmount(
      input.targetAmount,
      bounds.defaultTarget
    );
    const mode = sanitizeMode(input.mode, challengeId === "desafio_6_meses");
    const totalDays = sanitizeTotalDays(input.totalDays, bounds.defaultDays);
    const key = getSettingKey(userId, challengeId);

    const payload = JSON.stringify({
      marked,
      markedDates,
      ...(targetAmount !== null ? { targetAmount } : {}),
      ...(mode !== null ? { mode } : {}),
      ...(totalDays !== null ? { totalDays } : {}),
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
