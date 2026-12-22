"use server";

import { prisma } from "@/lib/prisma";
import { requireActiveUserId } from "@/lib/actions";
import { revalidatePath } from "next/cache";
import {
  PRESET_CHALLENGES,
  PRESET_CHALLENGES_MAP,
  type SavingsChallengeId,
  type SixMonthsMode,
  type PresetChallengeCopy,
  type ChallengeWalletOption,
  type CustomChallenge,
  type CustomChallengeFrequency,
  type CustomChallengeMode,
  type CustomFreeDeposit,
} from "@/lib/savings-challenges-catalog";

export type {
  SavingsChallengeId,
  SixMonthsMode,
  PresetChallengeCopy,
  ChallengeWalletOption,
  CustomChallenge,
  CustomChallengeFrequency,
  CustomChallengeMode,
  CustomFreeDeposit,
};

export type SavingsChallengeState = {
  challengeId: SavingsChallengeId;
  marked: number[];
  markedDates: Record<string, string>;
  targetAmount?: number | null;
  mode?: SixMonthsMode | null;
  totalDays?: number | null;
  walletId?: string | null;
  walletLabel?: string | null;
  updatedAt: string | null;
};

function isValidChallengeId(id: string): id is SavingsChallengeId {
  return id in PRESET_CHALLENGES_MAP;
}

function getSettingKey(userId: string, challengeId: SavingsChallengeId): string {
  return `challenge_grid:${userId}:${challengeId}`;
}

function getCustomListKey(userId: string): string {
  return `challenge_custom_list:${userId}`;
}

function getPresetCopiesKey(userId: string): string {
  return `challenge_preset_copies:${userId}`;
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

function sanitizeTargetAmount(raw: unknown, isSixMonths: boolean): number | null {
  if (!isSixMonths) return null;
  if (raw === undefined || raw === null || raw === "") return 0;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(1000000, Math.round(n * 100) / 100);
}

function sanitizeMode(raw: unknown, isSixMonths: boolean): SixMonthsMode | null {
  if (!isSixMonths) return null;
  return raw === "fixed" ? "fixed" : "progressive";
}

function sanitizeTotalDays(raw: unknown, isDailyCustom: boolean): number | null {
  if (!isDailyCustom) return null;
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n) || n < 5) return 30;
  return Math.min(120, n);
}

function sanitizeWalletId(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().slice(0, 64);
  return trimmed.length > 0 ? trimmed : null;
}

function sanitizeWalletLabel(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().slice(0, 60);
  return trimmed.length > 0 ? trimmed : null;
}

function buildEmptyPresetState(id: SavingsChallengeId): SavingsChallengeState {
  return {
    challengeId: id,
    marked: [],
    markedDates: {},
    targetAmount: id === "desafio_6_meses" ? 0 : null,
    mode: id === "desafio_6_meses" ? "progressive" : null,
    totalDays: id === "desafio_30_dias" ? 30 : null,
    walletId: null,
    walletLabel: null,
    updatedAt: null,
  };
}

function sanitizePresetCopiesList(raw: unknown): PresetChallengeCopy[] {
  if (!Array.isArray(raw)) return [];
  const sanitized: PresetChallengeCopy[] = [];

  for (const item of raw.slice(0, 50)) {
    if (!item || typeof item !== "object") continue;
    const obj = item as any;
    const presetId = String(obj.presetId || "");
    if (!isValidChallengeId(presetId)) continue;
    const cfg = PRESET_CHALLENGES_MAP[presetId];
    const label = String(obj.label || cfg.title).trim().slice(0, 80);
    if (!label) continue;

    const marked = sanitizeMarked(obj.marked, 1, cfg.maxSquaresAllowed);
    const markedDates = sanitizeDates(obj.markedDates, new Set(marked));
    const targetAmount = sanitizeTargetAmount(
      obj.targetAmount,
      presetId === "desafio_6_meses"
    );
    const mode = sanitizeMode(obj.mode, presetId === "desafio_6_meses");
    const totalDays = sanitizeTotalDays(
      obj.totalDays,
      presetId === "desafio_30_dias"
    );

    sanitized.push({
      id: String(obj.id || crypto.randomUUID()),
      presetId,
      label,
      marked,
      markedDates,
      targetAmount,
      mode,
      totalDays,
      walletId: sanitizeWalletId(obj.walletId),
      walletLabel: sanitizeWalletLabel(obj.walletLabel),
      createdAt:
        typeof obj.createdAt === "string"
          ? obj.createdAt
          : new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  }

  return sanitized;
}

export async function getAllChallengesBundleAction(): Promise<{
  presets: Record<SavingsChallengeId, SavingsChallengeState>;
  presetCopies: PresetChallengeCopy[];
  custom: CustomChallenge[];
  wallets: ChallengeWalletOption[];
}> {
  const userId = await requireActiveUserId();
  const ids = PRESET_CHALLENGES.map((c) => c.id);
  const presetKeys = ids.map((id) => getSettingKey(userId, id));
  const customKey = getCustomListKey(userId);
  const copiesKey = getPresetCopiesKey(userId);

  const presets = {} as Record<SavingsChallengeId, SavingsChallengeState>;
  for (const id of ids) {
    presets[id] = buildEmptyPresetState(id);
  }
  let presetCopies: PresetChallengeCopy[] = [];
  let custom: CustomChallenge[] = [];
  let wallets: ChallengeWalletOption[] = [];

  try {
    const [rows, rawWallets] = await Promise.all([
      (prisma as any).systemSetting.findMany({
        where: { key: { in: [...presetKeys, customKey, copiesKey] } },
        select: { key: true, value: true, updatedAt: true },
      }) as Promise<{ key: string; value: string; updatedAt: Date }[]>,
      prisma.wallet.findMany({
        where: { userId },
        select: { id: true, title: true, bankName: true, walletType: true },
        orderBy: { title: "asc" },
      }),
    ]);

    wallets = rawWallets
      .filter(
        (w) =>
          w.walletType !== "CREDIT_CARD" &&
          w.walletType !== "credit_card"
      )
      .map((w) => ({
        id: w.id,
        title: w.title,
        bankName: w.bankName,
        walletType: w.walletType,
      }));

    for (const id of ids) {
      const key = getSettingKey(userId, id);
      const row = rows.find((r) => r.key === key);
      if (!row?.value) continue;
      const cfg = PRESET_CHALLENGES_MAP[id];
      try {
        const parsed = JSON.parse(row.value);
        const marked = sanitizeMarked(parsed?.marked, 1, cfg.maxSquaresAllowed);
        const markedDates = sanitizeDates(parsed?.markedDates, new Set(marked));
        const targetAmount = sanitizeTargetAmount(
          parsed?.targetAmount,
          id === "desafio_6_meses"
        );
        const mode = sanitizeMode(parsed?.mode, id === "desafio_6_meses");
        const totalDays = sanitizeTotalDays(
          parsed?.totalDays,
          id === "desafio_30_dias"
        );
        presets[id] = {
          challengeId: id,
          marked,
          markedDates,
          targetAmount,
          mode,
          totalDays,
          walletId: sanitizeWalletId(parsed?.walletId),
          walletLabel: sanitizeWalletLabel(parsed?.walletLabel),
          updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : null,
        };
      } catch {
        // ignora JSON inválido
      }
    }

    const copiesRow = rows.find((r) => r.key === copiesKey);
    if (copiesRow?.value) {
      try {
        const parsed = JSON.parse(copiesRow.value);
        presetCopies = sanitizePresetCopiesList(parsed);
      } catch {
        presetCopies = [];
      }
    }

    const customRow = rows.find((r) => r.key === customKey);
    if (customRow?.value) {
      try {
        const parsed = JSON.parse(customRow.value);
        if (Array.isArray(parsed)) {
          custom = parsed;
        }
      } catch {
        custom = [];
      }
    }
  } catch (error) {
    console.error("Erro ao carregar desafios financeiros:", error);
  }

  return { presets, presetCopies, custom, wallets };
}

export async function saveSavingsChallengeProgressAction(input: {
  challengeId: string;
  marked: number[];
  markedDates?: Record<string, string>;
  targetAmount?: number | null;
  mode?: SixMonthsMode | null;
  totalDays?: number | null;
  walletId?: string | null;
  walletLabel?: string | null;
}): Promise<{ success: boolean; marked: number[]; error?: string }> {
  if (!isValidChallengeId(input.challengeId)) {
    return { success: false, marked: [], error: "Desafio inválido." };
  }
  const challengeId = input.challengeId;
  const cfg = PRESET_CHALLENGES_MAP[challengeId];

  try {
    const userId = await requireActiveUserId();
    const marked = sanitizeMarked(input.marked, 1, cfg.maxSquaresAllowed);
    const markedDates = sanitizeDates(input.markedDates, new Set(marked));
    const targetAmount = sanitizeTargetAmount(
      input.targetAmount,
      challengeId === "desafio_6_meses"
    );
    const mode = sanitizeMode(input.mode, challengeId === "desafio_6_meses");
    const totalDays = sanitizeTotalDays(
      input.totalDays,
      challengeId === "desafio_30_dias"
    );
    const walletId = sanitizeWalletId(input.walletId);
    const walletLabel = sanitizeWalletLabel(input.walletLabel);
    const key = getSettingKey(userId, challengeId);

    const payload = JSON.stringify({
      marked,
      markedDates,
      ...(targetAmount !== null ? { targetAmount } : {}),
      ...(mode !== null ? { mode } : {}),
      ...(totalDays !== null ? { totalDays } : {}),
      walletId,
      walletLabel,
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

export async function savePresetCopiesListAction(
  copies: PresetChallengeCopy[]
): Promise<{ success: boolean; presetCopies: PresetChallengeCopy[]; error?: string }> {
  try {
    const userId = await requireActiveUserId();
    const cleaned = sanitizePresetCopiesList(copies);
    const key = getPresetCopiesKey(userId);
    const payload = JSON.stringify(cleaned);

    await (prisma as any).systemSetting.upsert({
      where: { key },
      create: { key, value: payload },
      update: { value: payload },
    });

    revalidatePath("/desafios");
    return { success: true, presetCopies: cleaned };
  } catch (error) {
    console.error("Erro ao salvar cópias de desafios:", error);
    return {
      success: false,
      presetCopies: [],
      error: "Não foi possível salvar as cópias dos desafios agora.",
    };
  }
}

function sanitizeCustomList(raw: unknown): CustomChallenge[] {
  if (!Array.isArray(raw)) return [];
  const validFreqs = new Set<CustomChallengeFrequency>([
    "livre",
    "diario",
    "semanal",
    "quinzenal",
    "mensal",
  ]);
  const sanitized: CustomChallenge[] = [];

  for (const item of raw.slice(0, 50)) {
    if (!item || typeof item !== "object") continue;
    const obj = item as any;
    const title = String(obj.title || "").trim().slice(0, 80);
    const targetAmount = Math.min(
      10000000,
      Math.max(1, Math.round(Number(obj.targetAmount || 0) * 100) / 100)
    );
    if (!title || !Number.isFinite(targetAmount) || targetAmount <= 0) continue;

    const mode: CustomChallengeMode =
      obj.mode === "fixed_grid" ? "fixed_grid" : "free";
    const depositAmount =
      mode === "fixed_grid" && Number(obj.depositAmount) > 0
        ? Math.min(
            targetAmount,
            Math.max(1, Math.round(Number(obj.depositAmount) * 100) / 100)
          )
        : null;

    const frequency: CustomChallengeFrequency = validFreqs.has(obj.frequency)
      ? obj.frequency
      : "livre";

    const startDate =
      typeof obj.startDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(obj.startDate)
        ? obj.startDate
        : null;
    const endDate =
      typeof obj.endDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(obj.endDate)
        ? obj.endDate
        : null;

    const marked = sanitizeMarked(obj.marked, 1, 200);
    const markedDates = sanitizeDates(obj.markedDates, new Set(marked));

    const deposits: CustomFreeDeposit[] = Array.isArray(obj.deposits)
      ? obj.deposits
          .slice(0, 500)
          .filter((d: any) => d && Number(d.amount) > 0)
          .map((d: any) => ({
            id: String(d.id || crypto.randomUUID()),
            amount: Math.round(Number(d.amount) * 100) / 100,
            date:
              typeof d.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.date)
                ? d.date
                : new Date().toISOString().split("T")[0],
            note: d.note ? String(d.note).trim().slice(0, 120) : undefined,
          }))
      : [];

    sanitized.push({
      id: String(obj.id || crypto.randomUUID()),
      title,
      targetAmount,
      mode,
      depositAmount,
      frequency,
      startDate,
      endDate,
      walletId: sanitizeWalletId(obj.walletId),
      walletLabel: sanitizeWalletLabel(obj.walletLabel),
      marked,
      markedDates,
      deposits,
      createdAt:
        typeof obj.createdAt === "string"
          ? obj.createdAt
          : new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  }

  return sanitized;
}

export async function saveCustomChallengesListAction(
  challenges: CustomChallenge[]
): Promise<{ success: boolean; custom: CustomChallenge[]; error?: string }> {
  try {
    const userId = await requireActiveUserId();
    const cleaned = sanitizeCustomList(challenges);
    const key = getCustomListKey(userId);
    const payload = JSON.stringify(cleaned);

    await (prisma as any).systemSetting.upsert({
      where: { key },
      create: { key, value: payload },
      update: { value: payload },
    });

    revalidatePath("/desafios");
    return { success: true, custom: cleaned };
  } catch (error) {
    console.error("Erro ao salvar desafios personalizados:", error);
    return {
      success: false,
      custom: [],
      error: "Não foi possível salvar seus desafios personalizados.",
    };
  }
}
