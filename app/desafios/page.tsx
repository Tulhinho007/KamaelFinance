"use client";

import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import {
  Trophy,
  Check,
  RotateCcw,
  Shuffle,
  Loader2,
  Sparkles,
  CheckCircle2,
  CloudCheck,
  Lightbulb,
  PiggyBank,
  CalendarRange,
  Calendar,
  Flame,
  Coins,
  Wallet,
  TrendingUp,
  Target,
  ArrowDownUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Plus,
  Pencil,
  Trash2,
  X,
  CopyPlus,
  Landmark,
} from "lucide-react";
import {
  PRESET_CHALLENGES,
  PRESET_CHALLENGES_MAP,
  TIER_META,
  FREQUENCY_LABELS,
  gerarDesafio6Meses,
  gerarGradePersonalizada,
  getPresetSquares,
  getPresetTotalGoal,
  type ChallengeTier,
  type SavingsChallengeId,
  type SixMonthsMode,
  type SavingsChallengeState,
  type PresetChallengeConfig,
  type PresetChallengeCopy,
  type ChallengeWalletOption,
  type CustomChallenge,
  type CustomChallengeFrequency,
  type CustomChallengeMode,
} from "@/lib/savings-challenges-catalog";
import { parseCurrencyInput } from "@/lib/constants";
import { CurrencyValue } from "@/components/currency-value";
import { usePrivacyMode } from "@/components/privacy-context";
import { useModal } from "@/components/ui/custom-dialog-provider";

const WEEKS_IN_YEAR = 52;
const PRESET_TARGETS_6M = [1000, 2000, 3000, 5000, 6000, 10000];
const PRESET_DAYS_30D = [10, 15, 30, 60];
const CUSTOM_WALLET_SENTINEL = "__custom__";

type CatalogTab =
  | "all"
  | "active"
  | ChallengeTier
  | "personalizados"
  | "concluidos";

type GridFilter = "all" | "pending" | "done";

type SelectedTarget =
  | { type: "preset"; id: SavingsChallengeId }
  | { type: "copy"; id: string }
  | { type: "custom"; id: string }
  | null;

type PresetProgressEntry = {
  customTitle: string | null;
  marked: Set<number>;
  markedDates: Record<string, string>;
  targetAmount: number | null;
  mode: SixMonthsMode | null;
  totalDays: number | null;
  walletId: string | null;
  walletLabel: string | null;
  updatedAt: string | null;
};

type PresetStore = Record<SavingsChallengeId, PresetProgressEntry>;

const ICON_COMPONENTS: Record<
  PresetChallengeConfig["iconKey"],
  React.ElementType
> = {
  coins: Coins,
  sparkles: Sparkles,
  wallet: Wallet,
  flame: Flame,
  calendar: Calendar,
  calendar_range: CalendarRange,
  piggy: PiggyBank,
  trophy: Trophy,
  trending: TrendingUp,
  target: Target,
};

function formatShortBRDate(isoDate?: string | null): string {
  if (!isoDate) return "";
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function formatCompactMoney(val: number): string {
  const isInt = Number.isInteger(val);
  return val.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: isInt ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

function formatWalletOptionLabel(w: ChallengeWalletOption): string {
  if (w.bankName && w.bankName.trim() && w.bankName.trim() !== w.title.trim()) {
    return `${w.title} (${w.bankName})`;
  }
  return w.title;
}

function resolveWalletDisplay(
  walletId: string | null | undefined,
  walletLabel: string | null | undefined,
  wallets: ChallengeWalletOption[]
): string | null {
  if (walletId && walletId !== CUSTOM_WALLET_SENTINEL) {
    const found = wallets.find((w) => w.id === walletId);
    if (found) return formatWalletOptionLabel(found);
  }
  if (walletLabel && walletLabel.trim()) {
    return walletLabel.trim();
  }
  return null;
}

function buildInitialPresetStore(): PresetStore {
  const store = {} as PresetStore;
  for (const ch of PRESET_CHALLENGES) {
    store[ch.id] = {
      customTitle: null,
      marked: new Set(),
      markedDates: {},
      targetAmount: ch.id === "desafio_6_meses" ? 0 : null,
      mode: ch.id === "desafio_6_meses" ? "progressive" : null,
      totalDays: ch.id === "desafio_30_dias" ? 30 : null,
      walletId: null,
      walletLabel: null,
      updatedAt: null,
    };
  }
  return store;
}

function computePresetSummary(
  cfg: PresetChallengeConfig,
  entry: {
    marked: Set<number>;
    targetAmount?: number | null;
    mode?: SixMonthsMode | null;
    totalDays?: number | null;
  }
) {
  if (cfg.kind === "six_months") {
    const target = Math.max(0, Number(entry.targetAmount || 0));
    const mode: SixMonthsMode = entry.mode === "fixed" ? "fixed" : "progressive";
    const plan = gerarDesafio6Meses(target, mode);
    const valMap = new Map<number, number>();
    for (const m of plan) {
      for (const s of m.semanas) valMap.set(s.id, s.valor);
    }
    let saved = 0;
    entry.marked.forEach((id) => {
      saved += valMap.get(id) || 0;
    });
    saved = Number(saved.toFixed(2));
    const pct = target > 0 ? Math.min(100, (saved / target) * 100) : 0;
    const markedCount = entry.marked.size;
    return {
      saved,
      goal: target,
      pct,
      markedCount,
      totalCount: 24,
      started: markedCount > 0,
      completed: target > 0 && markedCount >= 24,
    };
  }

  const squares = getPresetSquares(cfg, { totalDays: entry.totalDays });
  const goal = getPresetTotalGoal(cfg, { totalDays: entry.totalDays });
  let saved = 0;
  let markedCount = 0;
  for (const sq of squares) {
    if (entry.marked.has(sq.id)) {
      saved += sq.amount;
      markedCount += 1;
    }
  }
  saved = Number(saved.toFixed(2));
  const pct = goal > 0 ? Math.min(100, (saved / goal) * 100) : 0;
  return {
    saved,
    goal,
    pct,
    markedCount,
    totalCount: squares.length,
    started: markedCount > 0,
    completed: squares.length > 0 && markedCount >= squares.length,
  };
}

function computeCustomSummary(ch: CustomChallenge) {
  if (ch.mode === "fixed_grid" && ch.depositAmount && ch.depositAmount > 0) {
    const squares = gerarGradePersonalizada(ch.targetAmount, ch.depositAmount);
    const markedSet = new Set(ch.marked);
    let saved = 0;
    let markedCount = 0;
    for (const sq of squares) {
      if (markedSet.has(sq.id)) {
        saved += sq.amount;
        markedCount += 1;
      }
    }
    saved = Number(saved.toFixed(2));
    const pct =
      ch.targetAmount > 0 ? Math.min(100, (saved / ch.targetAmount) * 100) : 0;
    return {
      saved,
      goal: ch.targetAmount,
      pct,
      markedCount,
      totalCount: squares.length,
      started: markedCount > 0,
      completed: markedCount >= squares.length && squares.length > 0,
    };
  }

  const saved = Number(
    ch.deposits.reduce((s, d) => s + Number(d.amount || 0), 0).toFixed(2)
  );
  const pct =
    ch.targetAmount > 0 ? Math.min(100, (saved / ch.targetAmount) * 100) : 0;
  return {
    saved,
    goal: ch.targetAmount,
    pct,
    markedCount: ch.deposits.length,
    totalCount: 0,
    started: ch.deposits.length > 0,
    completed: saved >= ch.targetAmount && ch.targetAmount > 0,
  };
}

async function postDesafiosApi(payload: Record<string, unknown>) {
  const response = await fetch("/api/desafios", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.success) {
    return {
      success: false,
      error: data?.error || "Não foi possível salvar seu progresso agora.",
    };
  }
  return data;
}

export default function DesafiosFinanceirosPage() {
  const { showConfirm, showAlert } = useModal();
  const { isPrivate } = usePrivacyMode();

  const [presetStore, setPresetStore] = useState<PresetStore>(
    buildInitialPresetStore
  );
  const [presetCopies, setPresetCopies] = useState<PresetChallengeCopy[]>([]);
  const [customChallenges, setCustomChallenges] = useState<CustomChallenge[]>(
    []
  );
  const [wallets, setWallets] = useState<ChallengeWalletOption[]>([]);
  const [catalogTab, setCatalogTab] = useState<CatalogTab>("all");
  const [selected, setSelected] = useState<SelectedTarget>(null);
  const [expandedGroups, setExpandedGroups] = useState<Set<SavingsChallengeId>>(
    () => new Set()
  );
  const [expandedTiers, setExpandedTiers] = useState<
    Set<ChallengeTier | "personalizados">
  >(() => new Set());

  const toggleGroupExpanded = (presetId: SavingsChallengeId) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(presetId)) next.delete(presetId);
      else next.add(presetId);
      return next;
    });
  };

  const toggleTierExpanded = (tierKey: ChallengeTier | "personalizados") => {
    setExpandedTiers((prev) => {
      const next = new Set(prev);
      if (next.has(tierKey)) next.delete(tierKey);
      else next.add(tierKey);
      return next;
    });
  };

  // Controles internos da tela do desafio aberto
  const [filter, setFilter] = useState<GridFilter>("all");
  const [suggestedNum, setSuggestedNum] = useState<number | null>(null);
  const [showTips, setShowTips] = useState<boolean>(false);
  const [invert52Order, setInvert52Order] = useState<boolean>(false);
  const [customTarget6mInput, setCustomTarget6mInput] = useState<string>("");
  const [customDays30Input, setCustomDays30Input] = useState<string>("30");

  // Estado local da barra de banco (evita disparar saves vazios ao selecionar "Outro local")
  const [walletModeCustom, setWalletModeCustom] = useState<boolean>(false);
  const [customWalletTextInput, setCustomWalletTextInput] =
    useState<string>("");

  // Depósito livre (desafios personalizados no modo "free")
  const [freeDepositVal, setFreeDepositVal] = useState<string>("");
  const [freeDepositDate, setFreeDepositDate] = useState<string>(
    () => new Date().toISOString().split("T")[0]
  );
  const [freeDepositNote, setFreeDepositNote] = useState<string>("");

  // Modal Criar / Editar / Duplicar
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [modalTab, setModalTab] = useState<"custom" | "duplicate" | "rename_preset">("custom");
  const [editingPresetId, setEditingPresetId] =
    useState<SavingsChallengeId | null>(null);
  const [editingCustomId, setEditingCustomId] = useState<string | null>(null);
  const [editingCopyId, setEditingCopyId] = useState<string | null>(null);

  // Campos de desafio personalizado
  const [formTitle, setFormTitle] = useState<string>("");
  const [formTarget, setFormTarget] = useState<string>("");
  const [formMode, setFormMode] = useState<CustomChallengeMode>("free");
  const [formDepositAmt, setFormDepositAmt] = useState<string>("");
  const [formFrequency, setFormFrequency] =
    useState<CustomChallengeFrequency>("livre");
  const [formStartDate, setFormStartDate] = useState<string>("");
  const [formEndDate, setFormEndDate] = useState<string>("");

  // Campos de duplicação / renomeação de modelo pronto
  const [dupPresetId, setDupPresetId] =
    useState<SavingsChallengeId>("desafio_moedinhas");
  const [dupLabel, setDupLabel] = useState<string>("");

  // Conta visual nos modais
  const [formWalletSelect, setFormWalletSelect] = useState<string>("");
  const [formWalletCustomLabel, setFormWalletCustomLabel] =
    useState<string>("");

  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);

  const saveTimersRef = useRef<
    Partial<Record<SavingsChallengeId, ReturnType<typeof setTimeout>>>
  >({});
  const latestPresetPayloadRef = useRef<
    Partial<
      Record<
        SavingsChallengeId,
        {
          customTitle?: string | null;
          marked: number[];
          markedDates: Record<string, string>;
          targetAmount?: number | null;
          mode?: SixMonthsMode | null;
          totalDays?: number | null;
          walletId?: string | null;
          walletLabel?: string | null;
        }
      >
    >
  >({});
  const copiesDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const customDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    document.title = "Desafios Financeiros | Kamael Finance";
    let active = true;

    fetch("/api/desafios", { cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw new Error("Falha ao carregar desafios");
        return r.json();
      })
      .then((bundle) => {
        if (!active) return;
        const { presets, presetCopies: copies, custom, wallets: walletList } =
          bundle || {};
        const nextStore = buildInitialPresetStore();
        if (presets) {
          for (const ch of PRESET_CHALLENGES) {
            const item: SavingsChallengeState | undefined = presets[ch.id];
            if (!item) continue;
            nextStore[ch.id] = {
              customTitle: item.customTitle || null,
              marked: new Set(item.marked || []),
              markedDates: item.markedDates || {},
              targetAmount:
                ch.id === "desafio_6_meses"
                  ? Number(item.targetAmount || 0)
                  : null,
              mode:
                ch.id === "desafio_6_meses"
                  ? item.mode === "fixed"
                    ? "fixed"
                    : "progressive"
                  : null,
              totalDays:
                ch.id === "desafio_30_dias" ? item.totalDays || 30 : null,
              walletId: item.walletId || null,
              walletLabel: item.walletLabel || null,
              updatedAt: item.updatedAt || null,
            };
          }
        }
        setPresetStore(nextStore);
        setPresetCopies(copies || []);
        setCustomChallenges(custom || []);
        setWallets(walletList || []);
      })
      .catch((err) => {
        console.error("Erro ao carregar desafios:", err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      Object.values(saveTimersRef.current).forEach((t) => {
        if (t) clearTimeout(t);
      });
      if (copiesDebounceRef.current) clearTimeout(copiesDebounceRef.current);
      if (customDebounceRef.current) clearTimeout(customDebounceRef.current);
    };
  }, []);

  // Sincroniza inputs auxiliares quando troca o desafio aberto
  useEffect(() => {
    if (!selected) return;
    if (selected.type === "preset") {
      const entry = presetStore[selected.id];
      if (selected.id === "desafio_6_meses") {
        const t = entry.targetAmount || 0;
        setCustomTarget6mInput(
          t > 0
            ? t.toLocaleString("pt-BR", {
                minimumFractionDigits: Number.isInteger(t) ? 0 : 2,
                maximumFractionDigits: 2,
              })
            : ""
        );
      }
      if (selected.id === "desafio_30_dias") {
        setCustomDays30Input(String(entry.totalDays || 30));
      }
      const isCustomW =
        entry.walletId === CUSTOM_WALLET_SENTINEL ||
        (!entry.walletId && Boolean(entry.walletLabel));
      setWalletModeCustom(isCustomW);
      setCustomWalletTextInput(isCustomW ? entry.walletLabel || "" : "");
    } else if (selected.type === "copy") {
      const copy = presetCopies.find((c) => c.id === selected.id);
      if (copy) {
        if (copy.presetId === "desafio_6_meses") {
          const t = copy.targetAmount || 0;
          setCustomTarget6mInput(
            t > 0
              ? t.toLocaleString("pt-BR", {
                  minimumFractionDigits: Number.isInteger(t) ? 0 : 2,
                  maximumFractionDigits: 2,
                })
              : ""
          );
        }
        if (copy.presetId === "desafio_30_dias") {
          setCustomDays30Input(String(copy.totalDays || 30));
        }
        const isCustomW =
          copy.walletId === CUSTOM_WALLET_SENTINEL ||
          (!copy.walletId && Boolean(copy.walletLabel));
        setWalletModeCustom(isCustomW);
        setCustomWalletTextInput(isCustomW ? copy.walletLabel || "" : "");
      }
    } else if (selected.type === "custom") {
      const ch = customChallenges.find((c) => c.id === selected.id);
      if (ch) {
        const isCustomW =
          ch.walletId === CUSTOM_WALLET_SENTINEL ||
          (!ch.walletId && Boolean(ch.walletLabel));
        setWalletModeCustom(isCustomW);
        setCustomWalletTextInput(isCustomW ? ch.walletLabel || "" : "");
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.type, selected?.id]);

  // Persistência debounced via API JSON para desafios prontos base
  const persistPresetDebounced = useCallback(
    (
      challengeId: SavingsChallengeId,
      nextMarked: number[],
      nextDates: Record<string, string>,
      opts?: {
        customTitle?: string | null;
        targetAmount?: number | null;
        mode?: SixMonthsMode | null;
        totalDays?: number | null;
        walletId?: string | null;
        walletLabel?: string | null;
      },
      delayMs = 280
    ) => {
      latestPresetPayloadRef.current[challengeId] = {
        customTitle: opts?.customTitle ?? null,
        marked: nextMarked,
        markedDates: nextDates,
        targetAmount: opts?.targetAmount ?? null,
        mode: opts?.mode ?? null,
        totalDays: opts?.totalDays ?? null,
        walletId: opts?.walletId ?? null,
        walletLabel: opts?.walletLabel ?? null,
      };
      setSaving(true);

      const existing = saveTimersRef.current[challengeId];
      if (existing) clearTimeout(existing);

      saveTimersRef.current[challengeId] = setTimeout(async () => {
        const snapshot = latestPresetPayloadRef.current[challengeId];
        if (!snapshot) return;
        try {
          const res = await postDesafiosApi({
            kind: "preset",
            challengeId,
            ...snapshot,
          });
          if (!res.success) {
            showAlert(res.error || "Não foi possível salvar seu progresso.", {
              variant: "error",
            });
          } else {
            setPresetStore((prev) => ({
              ...prev,
              [challengeId]: {
                ...prev[challengeId],
                updatedAt: new Date().toISOString(),
              },
            }));
          }
        } catch (err) {
          console.error("Erro ao sincronizar desafio:", err);
          showAlert("Erro ao sincronizar o desafio.", { variant: "error" });
        } finally {
          setSaving(false);
        }
      }, delayMs);
    },
    [showAlert]
  );

  // Persistência via API JSON para cópias de desafios prontos (com suporte a debounce)
  const persistPresetCopiesList = useCallback(
    (nextCopies: PresetChallengeCopy[], debounceMs = 0) => {
      setPresetCopies(nextCopies);
      setSaving(true);

      const runSave = async () => {
        try {
          const res = await postDesafiosApi({
            kind: "copies",
            copies: nextCopies,
          });
          if (!res.success) {
            showAlert(res.error || "Erro ao salvar cópia do desafio.", {
              variant: "error",
            });
          }
        } catch (err) {
          console.error("Erro ao sincronizar cópias:", err);
          showAlert("Erro ao sincronizar cópia do desafio.", {
            variant: "error",
          });
        } finally {
          setSaving(false);
        }
      };

      if (copiesDebounceRef.current) clearTimeout(copiesDebounceRef.current);
      if (debounceMs > 0) {
        copiesDebounceRef.current = setTimeout(runSave, debounceMs);
      } else {
        void runSave();
      }
    },
    [showAlert]
  );

  // Persistência via API JSON para desafios personalizados (com suporte a debounce)
  const persistCustomList = useCallback(
    (nextList: CustomChallenge[], debounceMs = 0) => {
      setCustomChallenges(nextList);
      setSaving(true);

      const runSave = async () => {
        try {
          const res = await postDesafiosApi({
            kind: "custom",
            custom: nextList,
          });
          if (!res.success) {
            showAlert(res.error || "Erro ao salvar desafios personalizados.", {
              variant: "error",
            });
          }
        } catch (err) {
          console.error("Erro ao sincronizar personalizados:", err);
          showAlert("Erro ao sincronizar desafio personalizado.", {
            variant: "error",
          });
        } finally {
          setSaving(false);
        }
      };

      if (customDebounceRef.current) clearTimeout(customDebounceRef.current);
      if (debounceMs > 0) {
        customDebounceRef.current = setTimeout(runSave, debounceMs);
      } else {
        void runSave();
      }
    },
    [showAlert]
  );

  const openChallenge = (target: SelectedTarget) => {
    setSelected(target);
    setFilter("all");
    setSuggestedNum(null);
    setShowTips(false);
    setFreeDepositVal("");
    setFreeDepositNote("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const suggestNextCopyLabel = (presetId: SavingsChallengeId): string => {
    const baseTitle = PRESET_CHALLENGES_MAP[presetId].title;
    const existingCount = presetCopies.filter(
      (c) => c.presetId === presetId
    ).length;
    return `${baseTitle} - ${existingCount + 2}ª vez`;
  };

  const prefillModalWallet = (
    walletId?: string | null,
    walletLabel?: string | null
  ) => {
    if (walletId && walletId !== CUSTOM_WALLET_SENTINEL) {
      setFormWalletSelect(walletId);
      setFormWalletCustomLabel("");
    } else if (walletLabel) {
      setFormWalletSelect(CUSTOM_WALLET_SENTINEL);
      setFormWalletCustomLabel(walletLabel);
    } else {
      setFormWalletSelect("");
      setFormWalletCustomLabel("");
    }
  };

  // ── Abertura dos modais ──
  const openCreateModal = (initialTab: "custom" | "duplicate" = "custom") => {
    setEditingPresetId(null);
    setEditingCustomId(null);
    setEditingCopyId(null);
    setModalTab(initialTab);
    setFormTitle("");
    setFormTarget("");
    setFormMode("free");
    setFormDepositAmt("");
    setFormFrequency("livre");
    setFormStartDate(new Date().toISOString().split("T")[0]);
    setFormEndDate("");
    setDupPresetId("desafio_moedinhas");
    setDupLabel(suggestNextCopyLabel("desafio_moedinhas"));
    prefillModalWallet(null, null);
    setModalOpen(true);
  };

  const openDuplicatePresetModal = (presetId: SavingsChallengeId) => {
    setEditingPresetId(null);
    setEditingCustomId(null);
    setEditingCopyId(null);
    setModalTab("duplicate");
    setDupPresetId(presetId);
    setDupLabel(suggestNextCopyLabel(presetId));
    prefillModalWallet(null, null);
    setModalOpen(true);
  };

  const openEditBasePresetModal = (presetId: SavingsChallengeId) => {
    const cfg = PRESET_CHALLENGES_MAP[presetId];
    const entry = presetStore[presetId];
    setEditingPresetId(presetId);
    setEditingCustomId(null);
    setEditingCopyId(null);
    setModalTab("rename_preset");
    setDupPresetId(presetId);
    setDupLabel(entry.customTitle || cfg.title);
    prefillModalWallet(entry.walletId, entry.walletLabel);
    setModalOpen(true);
  };

  const openEditCopyModal = (copy: PresetChallengeCopy) => {
    setEditingPresetId(null);
    setEditingCustomId(null);
    setEditingCopyId(copy.id);
    setModalTab("duplicate");
    setDupPresetId(copy.presetId);
    setDupLabel(copy.label);
    prefillModalWallet(copy.walletId, copy.walletLabel);
    setModalOpen(true);
  };

  const openEditCustomModal = (ch: CustomChallenge) => {
    setEditingPresetId(null);
    setEditingCopyId(null);
    setEditingCustomId(ch.id);
    setModalTab("custom");
    setFormTitle(ch.title);
    setFormTarget(
      ch.targetAmount.toLocaleString("pt-BR", {
        minimumFractionDigits: Number.isInteger(ch.targetAmount) ? 0 : 2,
        maximumFractionDigits: 2,
      })
    );
    setFormMode(ch.mode);
    setFormDepositAmt(
      ch.depositAmount
        ? ch.depositAmount.toLocaleString("pt-BR", {
            minimumFractionDigits: Number.isInteger(ch.depositAmount) ? 0 : 2,
            maximumFractionDigits: 2,
          })
        : ""
    );
    setFormFrequency(ch.frequency);
    setFormStartDate(ch.startDate || "");
    setFormEndDate(ch.endDate || "");
    prefillModalWallet(ch.walletId, ch.walletLabel);
    setModalOpen(true);
  };

  const handleDuplicateCustomChallenge = (ch: CustomChallenge) => {
    const nowIso = new Date().toISOString();
    const newId = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const copyObj: CustomChallenge = {
      id: newId,
      title: `${ch.title} (2)`,
      targetAmount: ch.targetAmount,
      mode: ch.mode,
      depositAmount: ch.depositAmount ?? null,
      frequency: ch.frequency,
      startDate: new Date().toISOString().split("T")[0],
      endDate: null,
      walletId: ch.walletId ?? null,
      walletLabel: ch.walletLabel ?? null,
      marked: [],
      markedDates: {},
      deposits: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    persistCustomList([copyObj, ...customChallenges]);
  };

  const extractModalWalletFields = (): {
    walletId: string | null;
    walletLabel: string | null;
  } => {
    if (!formWalletSelect) return { walletId: null, walletLabel: null };
    if (formWalletSelect === CUSTOM_WALLET_SENTINEL) {
      const lbl = formWalletCustomLabel.trim().slice(0, 60);
      return lbl
        ? { walletId: CUSTOM_WALLET_SENTINEL, walletLabel: lbl }
        : { walletId: null, walletLabel: null };
    }
    const found = wallets.find((w) => w.id === formWalletSelect);
    return {
      walletId: formWalletSelect,
      walletLabel: found ? formatWalletOptionLabel(found) : null,
    };
  };

  const handleSubmitModal = (e: React.FormEvent) => {
    e.preventDefault();
    const { walletId, walletLabel } = extractModalWalletFields();
    const nowIso = new Date().toISOString();

    // Editar título / conta de um desafio pronto original
    if (modalTab === "rename_preset" && editingPresetId) {
      const cfg = PRESET_CHALLENGES_MAP[editingPresetId];
      const entry = presetStore[editingPresetId];
      const trimmed = dupLabel.trim();
      const nextCustomTitle =
        trimmed && trimmed !== cfg.title ? trimmed.slice(0, 80) : null;
      const markedArr = Array.from(entry.marked).sort((a, b) => a - b);

      setPresetStore((prev) => ({
        ...prev,
        [editingPresetId]: {
          ...prev[editingPresetId],
          customTitle: nextCustomTitle,
          walletId,
          walletLabel,
        },
      }));
      setModalOpen(false);
      persistPresetDebounced(
        editingPresetId,
        markedArr,
        entry.markedDates,
        {
          customTitle: nextCustomTitle,
          targetAmount: entry.targetAmount,
          mode: entry.mode,
          totalDays: entry.totalDays,
          walletId,
          walletLabel,
        },
        0
      );
      return;
    }

    // Criar ou editar cópia de modelo pronto
    if (modalTab === "duplicate") {
      const label = dupLabel.trim() || suggestNextCopyLabel(dupPresetId);
      if (editingCopyId) {
        const nextCopies = presetCopies.map((c) =>
          c.id === editingCopyId
            ? { ...c, label, walletId, walletLabel, updatedAt: nowIso }
            : c
        );
        setModalOpen(false);
        persistPresetCopiesList(nextCopies);
        return;
      }

      const newCopyId = `copy-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const createdCopy: PresetChallengeCopy = {
        id: newCopyId,
        presetId: dupPresetId,
        label,
        marked: [],
        markedDates: {},
        targetAmount: dupPresetId === "desafio_6_meses" ? 0 : null,
        mode: dupPresetId === "desafio_6_meses" ? "progressive" : null,
        totalDays: dupPresetId === "desafio_30_dias" ? 30 : null,
        walletId,
        walletLabel,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setModalOpen(false);
      persistPresetCopiesList([createdCopy, ...presetCopies]);
      // Expande automaticamente a categoria e o grupo pai para mostrar a nova cópia alinhada abaixo dele
      const parentTier = PRESET_CHALLENGES_MAP[dupPresetId].tier;
      setExpandedTiers((prev) => {
        const next = new Set(prev);
        next.add(parentTier);
        return next;
      });
      setExpandedGroups((prev) => {
        const next = new Set(prev);
        next.add(dupPresetId);
        return next;
      });
      // Se estava na aba Concluídos, muda para Todos para ver a nova cópia
      if (catalogTab === "concluidos") {
        setCatalogTab("all");
      }
      return;
    }

    // Criar ou editar desafio personalizado
    const title = formTitle.trim();
    const targetAmount = parseCurrencyInput(formTarget);
    if (!title) {
      showAlert("Informe um nome para o desafio.", { variant: "warning" });
      return;
    }
    if (!targetAmount || targetAmount <= 0) {
      showAlert("Informe um valor de meta válido.", { variant: "warning" });
      return;
    }

    let depositAmount: number | null = null;
    if (formMode === "fixed_grid") {
      const parsedDep = parseCurrencyInput(formDepositAmt);
      if (!parsedDep || parsedDep <= 0) {
        showAlert(
          "Informe o valor de cada depósito para gerar os quadradinhos.",
          { variant: "warning" }
        );
        return;
      }
      depositAmount = Math.min(targetAmount, parsedDep);
    }

    if (editingCustomId) {
      const nextList = customChallenges.map((c) =>
        c.id === editingCustomId
          ? {
              ...c,
              title,
              targetAmount,
              mode: formMode,
              depositAmount,
              frequency: formFrequency,
              startDate: formStartDate || null,
              endDate: formEndDate || null,
              walletId,
              walletLabel,
              updatedAt: nowIso,
            }
          : c
      );
      setModalOpen(false);
      persistCustomList(nextList);
    } else {
      const newId = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const created: CustomChallenge = {
        id: newId,
        title,
        targetAmount,
        mode: formMode,
        depositAmount,
        frequency: formFrequency,
        startDate: formStartDate || null,
        endDate: formEndDate || null,
        walletId,
        walletLabel,
        marked: [],
        markedDates: {},
        deposits: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setModalOpen(false);
      persistCustomList([created, ...customChallenges]);
      openChallenge({ type: "custom", id: newId });
    }
  };

  const handleDeleteCopyChallenge = async (copy: PresetChallengeCopy) => {
    const confirmed = await showConfirm(
      `Deseja excluir permanentemente o desafio "${copy.label}"?`,
      {
        title: "Excluir cópia do desafio",
        variant: "danger",
        confirmText: "Excluir",
      }
    );
    if (!confirmed) return;

    const nextCopies = presetCopies.filter((c) => c.id !== copy.id);
    setSelected(null);
    persistPresetCopiesList(nextCopies);
  };

  const handleDeleteCustomChallenge = async (ch: CustomChallenge) => {
    const confirmed = await showConfirm(
      `Deseja excluir permanentemente o desafio "${ch.title}"?`,
      {
        title: "Excluir desafio",
        variant: "danger",
        confirmText: "Excluir",
      }
    );
    if (!confirmed) return;

    const nextList = customChallenges.filter((c) => c.id !== ch.id);
    setSelected(null);
    persistCustomList(nextList);
  };

  // ── Contagens e classificações do catálogo ──
  const catalogStats = useMemo(() => {
    let activeCount = 0;
    let completedCount = 0;
    let nonCompletedTotal = 0;
    let totalGuardadoGeral = 0;
    let totalGuardadoAtivos = 0;
    let totalGuardadoConcluidos = 0;
    const tierCounts: Record<ChallengeTier, number> = {
      iniciante: 0,
      intermediario: 0,
      avancado: 0,
    };
    const tierActiveCounts: Record<ChallengeTier, number> = {
      iniciante: 0,
      intermediario: 0,
      avancado: 0,
    };
    let customActiveTabCount = 0;
    let customStartedCount = 0;

    for (const ch of PRESET_CHALLENGES) {
      const s = computePresetSummary(ch, presetStore[ch.id]);
      totalGuardadoGeral += s.saved;
      if (s.completed) {
        completedCount += 1;
        totalGuardadoConcluidos += s.saved;
      } else {
        nonCompletedTotal += 1;
        tierCounts[ch.tier] += 1;
        totalGuardadoAtivos += s.saved;
        if (s.started) {
          activeCount += 1;
          tierActiveCounts[ch.tier] += 1;
        }
      }
    }

    for (const copy of presetCopies) {
      const cfg = PRESET_CHALLENGES_MAP[copy.presetId];
      if (!cfg) continue;
      const s = computePresetSummary(cfg, {
        marked: new Set(copy.marked),
        targetAmount: copy.targetAmount,
        mode: copy.mode,
        totalDays: copy.totalDays,
      });
      totalGuardadoGeral += s.saved;
      if (s.completed) {
        completedCount += 1;
        totalGuardadoConcluidos += s.saved;
      } else {
        nonCompletedTotal += 1;
        tierCounts[cfg.tier] += 1;
        totalGuardadoAtivos += s.saved;
        if (s.started) {
          activeCount += 1;
          tierActiveCounts[cfg.tier] += 1;
        }
      }
    }

    for (const c of customChallenges) {
      const s = computeCustomSummary(c);
      totalGuardadoGeral += s.saved;
      if (s.completed) {
        completedCount += 1;
        totalGuardadoConcluidos += s.saved;
      } else {
        nonCompletedTotal += 1;
        customActiveTabCount += 1;
        totalGuardadoAtivos += s.saved;
        if (s.started) {
          activeCount += 1;
          customStartedCount += 1;
        }
      }
    }

    return {
      activeCount,
      completedCount,
      nonCompletedTotal,
      tierCounts,
      tierActiveCounts,
      customActiveTabCount,
      customStartedCount,
      totalGuardadoGeral: Number(totalGuardadoGeral.toFixed(2)),
      totalGuardadoAtivos: Number(totalGuardadoAtivos.toFixed(2)),
      totalGuardadoConcluidos: Number(totalGuardadoConcluidos.toFixed(2)),
    };
  }, [presetStore, presetCopies, customChallenges]);

  // ── Barra compacta: Conta onde está guardando (100% visual) ──
  const renderWalletVisualBar = (
    walletId: string | null | undefined,
    walletLabel: string | null | undefined,
    onCommitWallet: (
      nextId: string | null,
      nextLabel: string | null,
      debounced?: boolean
    ) => void
  ) => {
    const selectValue = walletModeCustom
      ? CUSTOM_WALLET_SENTINEL
      : walletId && walletId !== CUSTOM_WALLET_SENTINEL
      ? walletId
      : walletLabel
      ? CUSTOM_WALLET_SENTINEL
      : "";

    return (
      <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-md bg-slate-100 dark:bg-zinc-800/80 border border-slate-200/70 dark:border-white/[0.06] flex items-center justify-center text-slate-600 dark:text-zinc-300 shrink-0">
            <Landmark className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <span className="text-xs font-semibold text-slate-800 dark:text-zinc-100 block">
              Onde estou guardando esse dinheiro
            </span>
            <span className="text-[11px] text-slate-400 dark:text-zinc-500 block">
              Apenas referência visual · não altera o saldo das suas contas
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="Conta onde está guardando o dinheiro"
            value={selectValue}
            onChange={(e) => {
              const val = e.target.value;
              if (!val) {
                setWalletModeCustom(false);
                setCustomWalletTextInput("");
                onCommitWallet(null, null, false);
              } else if (val === CUSTOM_WALLET_SENTINEL) {
                setWalletModeCustom(true);
                // Não salva vazio; salva assim que o usuário digitar
                if (customWalletTextInput.trim()) {
                  onCommitWallet(
                    CUSTOM_WALLET_SENTINEL,
                    customWalletTextInput.trim(),
                    false
                  );
                }
              } else {
                const found = wallets.find((w) => w.id === val);
                setWalletModeCustom(false);
                setCustomWalletTextInput("");
                onCommitWallet(
                  val,
                  found ? formatWalletOptionLabel(found) : null,
                  false
                );
              }
            }}
            className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-zinc-950 text-xs text-slate-800 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400 cursor-pointer max-w-[230px] truncate"
          >
            <option value="">Não definida (opcional)</option>
            {wallets.map((w) => (
              <option key={w.id} value={w.id}>
                {formatWalletOptionLabel(w)}
              </option>
            ))}
            <option value={CUSTOM_WALLET_SENTINEL}>
              Outro local (digitar)...
            </option>
          </select>

          {selectValue === CUSTOM_WALLET_SENTINEL && (
            <input
              type="text"
              value={customWalletTextInput}
              onChange={(e) => {
                const txt = e.target.value.slice(0, 60);
                setCustomWalletTextInput(txt);
                onCommitWallet(
                  txt.trim() ? CUSTOM_WALLET_SENTINEL : null,
                  txt.trim() || null,
                  true
                );
              }}
              placeholder="Ex: Caixinha Nubank, Cofrinho..."
              className="h-8 w-48 px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400"
            />
          )}
        </div>
      </div>
    );
  };

  // ── LINHA LIMPA DE DESAFIO NO CATÁLOGO (somente título + ações discretas) ──
  const renderPresetOrCopyRow = (
    cfg: PresetChallengeConfig,
    opts: {
      copy?: PresetChallengeCopy;
      inCompletedTab?: boolean;
    } = {}
  ) => {
    const copy = opts.copy;
    const Icon = ICON_COMPONENTS[cfg.iconKey] || Trophy;
    const baseEntry = presetStore[cfg.id];
    const entry = copy
      ? {
          marked: new Set(copy.marked),
          targetAmount: copy.targetAmount,
          mode: copy.mode,
          totalDays: copy.totalDays,
          walletId: copy.walletId,
          walletLabel: copy.walletLabel,
        }
      : baseEntry;

    const summary = computePresetSummary(cfg, entry);
    const isSixMonthsUnset = cfg.kind === "six_months" && summary.goal === 0;
    const title = copy ? copy.label : baseEntry.customTitle || cfg.title;
    const walletName = resolveWalletDisplay(
      entry.walletId,
      entry.walletLabel,
      wallets
    );

    const handleOpen = () =>
      openChallenge(
        copy ? { type: "copy", id: copy.id } : { type: "preset", id: cfg.id }
      );

    return (
      <div
        key={copy ? copy.id : cfg.id}
        role="button"
        tabIndex={0}
        onClick={handleOpen}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            handleOpen();
          }
        }}
        className="group px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/90 dark:hover:bg-zinc-800/40 transition-colors cursor-pointer"
      >
        {/* Esquerda: ícone sutil + título (+ badges mínimos só se houver progresso/conta) */}
        <div className="flex items-center gap-2.5 min-w-0">
          <Icon className="w-4 h-4 text-slate-400 dark:text-zinc-500 group-hover:text-slate-700 dark:group-hover:text-zinc-200 transition-colors shrink-0" />
          <span className="text-sm font-medium text-slate-900 dark:text-zinc-100 truncate">
            {title}
          </span>

          {summary.completed ? (
            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              <span>Concluído</span>
            </span>
          ) : summary.markedCount > 0 ? (
            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              <span>{Math.round(summary.pct)}%</span>
            </span>
          ) : null}

          {walletName && (
            <span className="hidden md:inline-flex items-center gap-1 text-[11px] text-slate-400 dark:text-zinc-500 truncate max-w-[160px] shrink-0">
              <Landmark className="w-3 h-3 shrink-0" />
              <span className="truncate">{walletName}</span>
            </span>
          )}
        </div>

        {/* Direita: valor + editar título + duplicar + seta */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <span className="text-xs font-medium tabular-nums text-slate-500 dark:text-zinc-400 mr-1">
            {isSixMonthsUnset ? (
              <span className="text-slate-400 dark:text-zinc-500">
                Você define
              </span>
            ) : (
              <CurrencyValue value={summary.goal} subtleCents={false} />
            )}
          </span>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (copy) {
                openEditCopyModal(copy);
              } else {
                openEditBasePresetModal(cfg.id);
              }
            }}
            title="Editar título"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 hover:bg-slate-200/70 dark:text-zinc-500 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openDuplicatePresetModal(cfg.id);
            }}
            title={
              opts.inCompletedTab
                ? "Iniciar nova rodada deste desafio"
                : "Duplicar este desafio"
            }
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 hover:bg-slate-200/70 dark:text-zinc-500 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <CopyPlus className="w-3.5 h-3.5" />
          </button>

          <ChevronRight className="w-4 h-4 text-slate-300 dark:text-zinc-600 group-hover:text-slate-700 dark:group-hover:text-zinc-200 transition-colors" />
        </div>
      </div>
    );
  };

  // ── GRUPO EXPANSÍVEL POR MODELO (mantém a lista sempre limpa mesmo com várias cópias) ──
  const renderPresetGroup = (cfg: PresetChallengeConfig) => {
    const Icon = ICON_COMPONENTS[cfg.iconKey] || Trophy;
    const baseEntry = presetStore[cfg.id];
    const baseSummary = computePresetSummary(cfg, baseEntry);
    const baseOpen = !baseSummary.completed;

    const openCopies = presetCopies.filter((copy) => {
      if (copy.presetId !== cfg.id) return false;
      return !computePresetSummary(cfg, {
        marked: new Set(copy.marked),
        targetAmount: copy.targetAmount,
        mode: copy.mode,
        totalDays: copy.totalDays,
      }).completed;
    });

    const totalOpen = (baseOpen ? 1 : 0) + openCopies.length;
    if (totalOpen === 0) return null;

    // Caso 1: apenas 1 desafio aberto neste modelo -> 1 clique abre direto, mostrando badge 0 ou 1
    if (totalOpen === 1) {
      const singleCopy = baseOpen ? null : openCopies[0];
      const entry = singleCopy
        ? {
            marked: new Set(singleCopy.marked),
            targetAmount: singleCopy.targetAmount,
            mode: singleCopy.mode,
            totalDays: singleCopy.totalDays,
            walletId: singleCopy.walletId,
            walletLabel: singleCopy.walletLabel,
          }
        : baseEntry;
      const summary = singleCopy
        ? computePresetSummary(cfg, entry)
        : baseSummary;
      const isSixMonthsUnset = cfg.kind === "six_months" && summary.goal === 0;
      const title = singleCopy
        ? singleCopy.label
        : baseEntry.customTitle || cfg.title;
      const walletName = resolveWalletDisplay(
        entry.walletId,
        entry.walletLabel,
        wallets
      );
      const activeBadgeCount = summary.started ? 1 : 0;

      const handleOpen = () =>
        openChallenge(
          singleCopy
            ? { type: "copy", id: singleCopy.id }
            : { type: "preset", id: cfg.id }
        );

      return (
        <div
          key={cfg.id}
          role="button"
          tabIndex={0}
          onClick={handleOpen}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              handleOpen();
            }
          }}
          className="group px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/90 dark:hover:bg-zinc-800/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Icon className="w-4 h-4 text-slate-400 dark:text-zinc-500 group-hover:text-slate-700 dark:group-hover:text-zinc-200 transition-colors shrink-0" />
            <span className="text-sm font-medium text-slate-900 dark:text-zinc-100 truncate">
              {title}
            </span>
            <span
              title={
                activeBadgeCount === 1
                  ? "1 desafio em andamento neste modelo"
                  : "0 desafios iniciados neste modelo"
              }
              className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-medium tabular-nums shrink-0 ${
                activeBadgeCount > 0
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30"
                  : "bg-slate-100 text-slate-400 dark:bg-zinc-800/80 dark:text-zinc-500"
              }`}
            >
              {activeBadgeCount}
            </span>

            {summary.markedCount > 0 && (
              <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
                <span>{Math.round(summary.pct)}%</span>
              </span>
            )}

            {walletName && (
              <span className="hidden md:inline-flex items-center gap-1 text-[11px] text-slate-400 dark:text-zinc-500 truncate max-w-[160px] shrink-0">
                <Landmark className="w-3 h-3 shrink-0" />
                <span className="truncate">{walletName}</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <span className="text-xs font-medium tabular-nums text-slate-500 dark:text-zinc-400 mr-1">
              {isSixMonthsUnset ? (
                <span className="text-slate-400 dark:text-zinc-500">
                  Você define
                </span>
              ) : (
                <CurrencyValue value={summary.goal} subtleCents={false} />
              )}
            </span>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (singleCopy) {
                  openEditCopyModal(singleCopy);
                } else {
                  openEditBasePresetModal(cfg.id);
                }
              }}
              title="Editar título"
              className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 hover:bg-slate-200/70 dark:text-zinc-500 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openDuplicatePresetModal(cfg.id);
              }}
              title="Duplicar este desafio"
              className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 hover:bg-slate-200/70 dark:text-zinc-500 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <CopyPlus className="w-3.5 h-3.5" />
            </button>

            <ChevronRight className="w-4 h-4 text-slate-300 dark:text-zinc-600 group-hover:text-slate-700 dark:group-hover:text-zinc-200 transition-colors" />
          </div>
        </div>
      );
    }

    // Caso 2: 2 ou mais desafios deste mesmo modelo -> Título pai expansível com setinha + contador + sub-itens alinhados
    const isExpanded = expandedGroups.has(cfg.id);
    const defaultGoal =
      cfg.kind === "six_months" ? 0 : getPresetTotalGoal(cfg);

    const subItems: Array<{
      key: string;
      title: string;
      summary: ReturnType<typeof computePresetSummary>;
      walletName: string | null;
      copy: PresetChallengeCopy | null;
      onOpen: () => void;
    }> = [];

    if (baseOpen) {
      subItems.push({
        key: `base-${cfg.id}`,
        title: baseEntry.customTitle || `${cfg.title} - 1ª vez`,
        summary: baseSummary,
        walletName: resolveWalletDisplay(
          baseEntry.walletId,
          baseEntry.walletLabel,
          wallets
        ),
        copy: null,
        onOpen: () => openChallenge({ type: "preset", id: cfg.id }),
      });
    }

    // Mostra cópias na ordem cronológica de criação (2ª vez, 3ª vez...)
    const orderedCopies = [...openCopies].reverse();
    for (const copy of orderedCopies) {
      subItems.push({
        key: copy.id,
        title: copy.label,
        summary: computePresetSummary(cfg, {
          marked: new Set(copy.marked),
          targetAmount: copy.targetAmount,
          mode: copy.mode,
          totalDays: copy.totalDays,
        }),
        walletName: resolveWalletDisplay(
          copy.walletId,
          copy.walletLabel,
          wallets
        ),
        copy,
        onOpen: () => openChallenge({ type: "copy", id: copy.id }),
      });
    }

    const anyStarted = subItems.some((it) => it.summary.started);

    return (
      <div key={cfg.id}>
        {/* Linha título pai (colapsável/expansível) */}
        <div
          role="button"
          tabIndex={0}
          aria-expanded={isExpanded}
          onClick={() => toggleGroupExpanded(cfg.id)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              toggleGroupExpanded(cfg.id);
            }
          }}
          className="group px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/90 dark:hover:bg-zinc-800/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <ChevronDown
              className={`w-4 h-4 text-slate-400 dark:text-zinc-500 transition-transform duration-150 shrink-0 ${
                isExpanded ? "rotate-0" : "-rotate-90"
              }`}
            />
            <Icon className="w-4 h-4 text-slate-500 dark:text-zinc-400 shrink-0" />
            <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100 truncate">
              {cfg.title}
            </span>
            <span
              title={`Este desafio possui ${totalOpen} rodadas/cópias abertas`}
              className={`inline-flex items-center justify-center min-w-[22px] h-5 px-1.5 rounded-full text-[11px] font-semibold tabular-nums shrink-0 ${
                anyStarted
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30"
                  : "bg-slate-100 text-slate-700 border border-slate-200/80 dark:bg-zinc-800 dark:text-zinc-200 dark:border-white/[0.08]"
              }`}
            >
              {totalOpen}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {defaultGoal > 0 && (
              <span className="text-xs font-medium tabular-nums text-slate-400 dark:text-zinc-500 mr-1">
                <CurrencyValue value={defaultGoal} subtleCents={false} />
              </span>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openDuplicatePresetModal(cfg.id);
              }}
              title="Duplicar este desafio"
              className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 hover:bg-slate-200/70 dark:text-zinc-500 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <CopyPlus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Sub-desafios alinhados abaixo do título pai */}
        {isExpanded && (
          <div className="bg-slate-50/60 dark:bg-zinc-950/40 border-t border-slate-100 dark:border-white/[0.05] pl-6 sm:pl-9">
            <div className="border-l-2 border-slate-200 dark:border-zinc-700/80 divide-y divide-slate-100 dark:divide-white/[0.05]">
              {subItems.map((sub) => {
                const isSubSixMonthsUnset =
                  cfg.kind === "six_months" && sub.summary.goal === 0;
                return (
                  <div
                    key={sub.key}
                    role="button"
                    tabIndex={0}
                    onClick={sub.onOpen}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        sub.onOpen();
                      }
                    }}
                    className="group/sub px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-white/90 dark:hover:bg-zinc-900/70 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          sub.summary.started
                            ? "bg-emerald-500"
                            : "bg-slate-300 dark:bg-zinc-600"
                        }`}
                      />
                      <span className="text-xs sm:text-sm font-medium text-slate-800 dark:text-zinc-200 truncate">
                        {sub.title}
                      </span>

                      {sub.summary.markedCount > 0 && (
                        <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
                          {Math.round(sub.summary.pct)}%
                        </span>
                      )}

                      {sub.walletName && (
                        <span className="hidden md:inline-flex items-center gap-1 text-[11px] text-slate-400 dark:text-zinc-500 truncate max-w-[150px] shrink-0">
                          <Landmark className="w-3 h-3 shrink-0" />
                          <span className="truncate">{sub.walletName}</span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                      <span className="text-xs font-medium tabular-nums text-slate-500 dark:text-zinc-400 mr-1">
                        {isSubSixMonthsUnset ? (
                          <span className="text-slate-400 dark:text-zinc-500">
                            Você define
                          </span>
                        ) : (
                          <CurrencyValue
                            value={sub.summary.goal}
                            subtleCents={false}
                          />
                        )}
                      </span>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (sub.copy) {
                            openEditCopyModal(sub.copy);
                          } else {
                            openEditBasePresetModal(cfg.id);
                          }
                        }}
                        title="Editar título"
                        className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 hover:bg-slate-200/70 dark:text-zinc-500 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>

                      {sub.copy && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteCopyChallenge(sub.copy!);
                          }}
                          title="Excluir esta cópia"
                          className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:text-zinc-500 dark:hover:text-rose-400 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <ChevronRight className="w-4 h-4 text-slate-300 dark:text-zinc-600 group-hover/sub:text-slate-700 dark:group-hover/sub:text-zinc-200 transition-colors" />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderCustomRow = (ch: CustomChallenge) => {
    const summary = computeCustomSummary(ch);
    const walletName = resolveWalletDisplay(
      ch.walletId,
      ch.walletLabel,
      wallets
    );

    return (
      <div
        key={ch.id}
        role="button"
        tabIndex={0}
        onClick={() => openChallenge({ type: "custom", id: ch.id })}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openChallenge({ type: "custom", id: ch.id });
          }
        }}
        className="group px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/90 dark:hover:bg-zinc-800/40 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Sparkles className="w-4 h-4 text-slate-400 dark:text-zinc-500 group-hover:text-slate-700 dark:group-hover:text-zinc-200 transition-colors shrink-0" />
          <span className="text-sm font-medium text-slate-900 dark:text-zinc-100 truncate">
            {ch.title}
          </span>

          {summary.completed ? (
            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              <span>Concluído</span>
            </span>
          ) : summary.saved > 0 ? (
            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              <span>{Math.round(summary.pct)}%</span>
            </span>
          ) : null}

          {walletName && (
            <span className="hidden md:inline-flex items-center gap-1 text-[11px] text-slate-400 dark:text-zinc-500 truncate max-w-[160px] shrink-0">
              <Landmark className="w-3 h-3 shrink-0" />
              <span className="truncate">{walletName}</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <span className="text-xs font-medium tabular-nums text-slate-500 dark:text-zinc-400 mr-1">
            <CurrencyValue value={ch.targetAmount} subtleCents={false} />
          </span>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openEditCustomModal(ch);
            }}
            title="Editar desafio"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 hover:bg-slate-200/70 dark:text-zinc-500 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleDuplicateCustomChallenge(ch);
            }}
            title="Duplicar este desafio"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 hover:bg-slate-200/70 dark:text-zinc-500 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <CopyPlus className="w-3.5 h-3.5" />
          </button>

          <ChevronRight className="w-4 h-4 text-slate-300 dark:text-zinc-600 group-hover:text-slate-700 dark:group-hover:text-zinc-200 transition-colors" />
        </div>
      </div>
    );
  };

  // ── VISÃO 2A: DESAFIO PRONTO (BASE OU CÓPIA) ABERTO ──
  const renderPresetOrCopyDetail = (
    cfg: PresetChallengeConfig,
    copy: PresetChallengeCopy | null
  ) => {
    const isCopy = Boolean(copy);
    const entry: PresetProgressEntry = copy
      ? {
          customTitle: copy.label,
          marked: new Set(copy.marked),
          markedDates: copy.markedDates || {},
          targetAmount:
            cfg.id === "desafio_6_meses" ? Number(copy.targetAmount || 0) : null,
          mode:
            cfg.id === "desafio_6_meses"
              ? copy.mode === "fixed"
                ? "fixed"
                : "progressive"
              : null,
          totalDays: cfg.id === "desafio_30_dias" ? copy.totalDays || 30 : null,
          walletId: copy.walletId || null,
          walletLabel: copy.walletLabel || null,
          updatedAt: copy.updatedAt || null,
        }
      : presetStore[cfg.id];

    const displayTitle = copy
      ? copy.label
      : entry.customTitle || cfg.title;
    const markedSet = entry.marked;
    const markedDates = entry.markedDates;
    const tierInfo = TIER_META[cfg.tier];

    const target6m = Math.max(0, Number(entry.targetAmount || 0));
    const mode6m: SixMonthsMode =
      entry.mode === "fixed" ? "fixed" : "progressive";
    const plan6m =
      cfg.kind === "six_months" ? gerarDesafio6Meses(target6m, mode6m) : [];

    const days30 = entry.totalDays || 30;
    const allSquares =
      cfg.kind === "six_months"
        ? []
        : getPresetSquares(cfg, {
            totalDays: days30,
            invert: cfg.allowInvert ? invert52Order : false,
          });

    const summary = computePresetSummary(cfg, entry);
    const faltaGuardar = Number(
      Math.max(0, summary.goal - summary.saved).toFixed(2)
    );
    const faltamCount = Math.max(0, summary.totalCount - summary.markedCount);

    const annualCycles30d =
      cfg.id === "desafio_30_dias"
        ? days30 <= 31
          ? 12
          : Math.max(1, Math.floor(365 / days30))
        : 1;
    const projecaoAnual30d = summary.goal * annualCycles30d;

    const valorPorSemana =
      cfg.kind === "six_months"
        ? faltamCount > 0 && target6m > 0
          ? Math.round(faltaGuardar / faltamCount)
          : 0
        : Math.round(faltaGuardar / WEEKS_IN_YEAR);
    const quadsPorSemana = (faltamCount / WEEKS_IN_YEAR)
      .toFixed(1)
      .replace(".", ",");

    const visibleSquares = allSquares.filter((sq) => {
      const checked = markedSet.has(sq.id);
      if (filter === "pending") return !checked;
      if (filter === "done") return checked;
      return true;
    });

    const savePatch = (
      patch: {
        customTitle?: string | null;
        marked?: number[];
        markedDates?: Record<string, string>;
        targetAmount?: number | null;
        mode?: SixMonthsMode | null;
        totalDays?: number | null;
        walletId?: string | null;
        walletLabel?: string | null;
      },
      debounceMs = 280
    ) => {
      const nextCustomTitle =
        patch.customTitle !== undefined ? patch.customTitle : entry.customTitle;
      const nextMarked =
        patch.marked ?? Array.from(markedSet).sort((a, b) => a - b);
      const nextDates = patch.markedDates ?? markedDates;
      const nextTarget =
        patch.targetAmount !== undefined
          ? patch.targetAmount
          : cfg.id === "desafio_6_meses"
          ? target6m
          : null;
      const nextMode =
        patch.mode !== undefined
          ? patch.mode
          : cfg.id === "desafio_6_meses"
          ? mode6m
          : null;
      const nextDays =
        patch.totalDays !== undefined
          ? patch.totalDays
          : cfg.id === "desafio_30_dias"
          ? days30
          : null;
      const nextWalletId =
        patch.walletId !== undefined ? patch.walletId : entry.walletId;
      const nextWalletLabel =
        patch.walletLabel !== undefined ? patch.walletLabel : entry.walletLabel;

      if (copy) {
        const nextCopies = presetCopies.map((c) =>
          c.id === copy.id
            ? {
                ...c,
                marked: nextMarked,
                markedDates: nextDates,
                targetAmount: nextTarget,
                mode: nextMode,
                totalDays: nextDays,
                walletId: nextWalletId,
                walletLabel: nextWalletLabel,
                updatedAt: new Date().toISOString(),
              }
            : c
        );
        persistPresetCopiesList(nextCopies, debounceMs);
      } else {
        setPresetStore((prev) => ({
          ...prev,
          [cfg.id]: {
            ...prev[cfg.id],
            customTitle: nextCustomTitle,
            marked: new Set(nextMarked),
            markedDates: nextDates,
            targetAmount: nextTarget,
            mode: nextMode,
            totalDays: nextDays,
            walletId: nextWalletId,
            walletLabel: nextWalletLabel,
          },
        }));
        persistPresetDebounced(
          cfg.id,
          nextMarked,
          nextDates,
          {
            customTitle: nextCustomTitle,
            targetAmount: nextTarget,
            mode: nextMode,
            totalDays: nextDays,
            walletId: nextWalletId,
            walletLabel: nextWalletLabel,
          },
          debounceMs
        );
      }
    };

    const handleTogglePresetSquare = (sqId: number) => {
      const todayStr = new Date().toISOString().split("T")[0];
      const nextSet = new Set(markedSet);
      const nextDates = { ...markedDates };
      if (nextSet.has(sqId)) {
        nextSet.delete(sqId);
        delete nextDates[String(sqId)];
      } else {
        nextSet.add(sqId);
        nextDates[String(sqId)] = todayStr;
        if (suggestedNum === sqId) setSuggestedNum(null);
      }
      const nextMarked = Array.from(nextSet).sort((a, b) => a - b);
      savePatch({ marked: nextMarked, markedDates: nextDates }, 280);
    };

    const handleChange6mTarget = (newVal: number, rawStr?: string) => {
      const safeVal =
        newVal <= 0 ? 0 : Math.min(1000000, Math.round(newVal * 100) / 100);
      if (rawStr !== undefined) {
        setCustomTarget6mInput(rawStr);
      } else {
        setCustomTarget6mInput(
          safeVal > 0
            ? safeVal.toLocaleString("pt-BR", {
                minimumFractionDigits: Number.isInteger(safeVal) ? 0 : 2,
                maximumFractionDigits: 2,
              })
            : ""
        );
      }
      savePatch({ targetAmount: safeVal }, 350);
    };

    const handleChange6mMode = (nextMode: SixMonthsMode) => {
      savePatch({ mode: nextMode }, 150);
    };

    const handleChange30dCount = (nextDays: number, rawStr?: string) => {
      const safeDays = Math.max(5, Math.min(120, Math.round(nextDays)));
      setCustomDays30Input(rawStr !== undefined ? rawStr : String(safeDays));
      savePatch({ totalDays: safeDays }, 300);
    };

    const handleSuggest = () => {
      const remaining = allSquares.filter((sq) => !markedSet.has(sq.id));
      if (remaining.length === 0) return;
      const pick = remaining[Math.floor(Math.random() * remaining.length)];
      setSuggestedNum(pick.id);
      if (filter === "done") setFilter("all");
      setTimeout(() => {
        document
          .getElementById(`challenge-cell-${copy ? copy.id : cfg.id}-${pick.id}`)
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 40);
    };

    const handleReset = async () => {
      if (markedSet.size === 0) return;
      const confirmed = await showConfirm(
        `Deseja desmarcar tudo e reiniciar "${displayTitle}" do zero?`,
        {
          title: "Reiniciar desafio",
          variant: "danger",
          confirmText: "Sim, reiniciar",
        }
      );
      if (!confirmed) return;
      setSuggestedNum(null);
      if (cfg.kind === "six_months") {
        setCustomTarget6mInput("");
        savePatch({ marked: [], markedDates: {}, targetAmount: 0 }, 0);
      } else {
        savePatch({ marked: [], markedDates: {} }, 0);
      }
    };

    const suggestedSquareObj =
      suggestedNum !== null
        ? allSquares.find((s) => s.id === suggestedNum && !markedSet.has(s.id))
        : null;

    return (
      <div className="space-y-5">
        {/* Topo do desafio aberto (sem botão de duplicar aqui dentro) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => openChallenge(null)}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Voltar aos desafios</span>
            </button>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-zinc-50">
                {displayTitle}
              </h1>
              <button
                type="button"
                onClick={() =>
                  copy ? openEditCopyModal(copy) : openEditBasePresetModal(cfg.id)
                }
                title="Editar título"
                className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 hover:bg-slate-200/70 dark:text-zinc-500 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-zinc-400">
                <span className={`w-1.5 h-1.5 rounded-full ${tierInfo.dotClass}`} />
                <span>{tierInfo.label}</span>
              </span>
              {summary.completed && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Concluído</span>
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            {saving ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-zinc-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Salvando...</span>
              </span>
            ) : entry.updatedAt ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400">
                <CloudCheck className="w-3.5 h-3.5" />
                <span>Progresso salvo</span>
              </span>
            ) : null}

            {isCopy && copy && (
              <button
                type="button"
                onClick={() => handleDeleteCopyChallenge(copy)}
                title="Excluir esta cópia"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-600 dark:bg-zinc-900 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 text-xs font-medium text-slate-500 dark:text-zinc-400 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Banner de conquista 100% */}
        {summary.completed && (
          <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-500/30 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                  Parabéns! {displayTitle} concluído!
                </h2>
                <p className="text-xs text-emerald-700 dark:text-emerald-300/80 mt-0.5">
                  Você completou todos os {summary.totalCount} depósitos e
                  acumulou{" "}
                  <CurrencyValue value={summary.goal} subtleCents={false} />.
                  Este desafio já foi movido para a aba{" "}
                  <strong>Concluídos</strong>.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setCatalogTab("concluidos");
                openChallenge(null);
              }}
              className="px-3 py-1.5 rounded-md border border-emerald-300 dark:border-emerald-500/40 text-xs font-medium text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/40 transition-colors cursor-pointer self-start sm:self-auto shrink-0"
            >
              Ver Concluídos
            </button>
          </div>
        )}

        {/* Conta onde o dinheiro está guardado (100% visual) */}
        {renderWalletVisualBar(
          entry.walletId,
          entry.walletLabel,
          (nextId, nextLabel, debounced) =>
            savePatch(
              { walletId: nextId, walletLabel: nextLabel },
              debounced ? 500 : 0
            )
        )}

        {/* Seletor de valor (Desafio dos 6 meses — começa em 0!) */}
        {cfg.kind === "six_months" && (
          <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <span className="text-xs font-semibold text-slate-900 dark:text-zinc-100 block">
                  Escolha o valor e o formato dos depósitos em 6 meses
                </span>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  {target6m <= 0
                    ? "Selecione um valor abaixo ou digite quanto deseja juntar em 6 meses para montar as 24 semanas."
                    : mode6m === "fixed"
                    ? `24 depósitos semanais fixos de ${formatCompactMoney(
                        Number((target6m / 24).toFixed(2))
                      )} para fechar exatamente ${formatCompactMoney(target6m)}.`
                    : "As 24 parcelas semanais crescem gradualmente a cada mês mantendo a proporção exata."}
                </p>
              </div>

              <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.08] rounded-lg text-xs self-start lg:self-auto shrink-0">
                <button
                  type="button"
                  onClick={() => handleChange6mMode("progressive")}
                  className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                    mode6m === "progressive"
                      ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-50 shadow-2xs"
                      : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200"
                  }`}
                >
                  Progressivo
                </button>
                <button
                  type="button"
                  onClick={() => handleChange6mMode("fixed")}
                  className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                    mode6m === "fixed"
                      ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-50 shadow-2xs"
                      : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200"
                  }`}
                >
                  Parcelas fixas
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
              {PRESET_TARGETS_6M.map((presetVal) => {
                const isSelected = target6m === presetVal;
                return (
                  <button
                    key={presetVal}
                    type="button"
                    onClick={() => handleChange6mTarget(presetVal)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium border tabular-nums transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100"
                        : "bg-slate-50 hover:bg-slate-100 dark:bg-zinc-950/60 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-white/[0.08]"
                    }`}
                  >
                    R$ {presetVal.toLocaleString("pt-BR")}
                  </button>
                );
              })}

              <div className="relative w-40">
                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400 dark:text-zinc-500">
                  R$
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label="Valor personalizado da meta em 6 meses"
                  value={customTarget6mInput}
                  onChange={(e) => {
                    const cleaned = e.target.value.replace(/[^0-9.,]/g, "");
                    setCustomTarget6mInput(cleaned);
                    if (!cleaned.trim()) {
                      handleChange6mTarget(0, "");
                      return;
                    }
                    const parsed = parseCurrencyInput(cleaned);
                    if (parsed > 0 && parsed <= 1000000) {
                      handleChange6mTarget(parsed, cleaned);
                    }
                  }}
                  onBlur={() => {
                    if (!customTarget6mInput.trim()) {
                      handleChange6mTarget(0, "");
                      return;
                    }
                    const parsed = parseCurrencyInput(customTarget6mInput);
                    handleChange6mTarget(
                      parsed > 0 ? Math.min(1000000, parsed) : 0
                    );
                  }}
                  placeholder="Digite um valor"
                  className="w-full h-8 pl-8 pr-7 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100 placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400"
                />
                {customTarget6mInput && (
                  <button
                    type="button"
                    onClick={() => handleChange6mTarget(0, "")}
                    title="Limpar valor"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Seletor de dias (Desafio dos 30 dias) */}
        {cfg.id === "desafio_30_dias" && (
          <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-xs font-semibold text-slate-900 dark:text-zinc-100 block">
                Escolha a duração do desafio diário
              </span>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Sugerimos começar por <strong>30 dias (R$ 465)</strong>, ou
                ajuste para 10, 15, 60 ou qualquer número de dias (5 a 120).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {PRESET_DAYS_30D.map((d) => {
                const isSelected = days30 === d;
                const sumVal = (d * (d + 1)) / 2;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => handleChange30dCount(d)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium border tabular-nums transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                      isSelected
                        ? "bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100"
                        : "bg-slate-50 hover:bg-slate-100 dark:bg-zinc-950/60 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-white/[0.08]"
                    }`}
                  >
                    <span>{d} dias</span>
                    <span
                      className={
                        isSelected
                          ? "opacity-75"
                          : "text-slate-400 dark:text-zinc-500"
                      }
                    >
                      · R$ {sumVal.toLocaleString("pt-BR")}
                    </span>
                  </button>
                );
              })}

              <div className="relative w-28">
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label="Quantidade personalizada de dias"
                  value={customDays30Input}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, "").slice(0, 3);
                    setCustomDays30Input(digits);
                    const n = Number(digits);
                    if (n >= 5 && n <= 120) handleChange30dCount(n, digits);
                  }}
                  onBlur={() => {
                    const n = Number(customDays30Input);
                    handleChange30dCount(n >= 5 ? Math.min(120, n) : 30);
                  }}
                  placeholder="Dias"
                  className="w-full h-8 pl-2.5 pr-10 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400"
                />
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-slate-400 dark:text-zinc-500 pointer-events-none">
                  dias
                </span>
              </div>
            </div>
          </div>
        )}

        {/* 4 KPIs Alinhados */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 flex flex-col">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
              Total guardado
            </span>
            <p className="text-2xl font-semibold text-emerald-600 dark:text-emerald-400 tracking-tight mt-2">
              <CurrencyValue
                value={summary.saved}
                subtleCents={cfg.kind === "six_months"}
              />
            </p>
            <div className="mt-auto pt-3">
              <p className="text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                Meta total:{" "}
                <CurrencyValue value={summary.goal} subtleCents={false} />
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 flex flex-col">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
              Falta guardar
            </span>
            <p className="text-2xl font-semibold text-slate-900 dark:text-zinc-50 tracking-tight mt-2">
              <CurrencyValue
                value={faltaGuardar}
                subtleCents={cfg.kind === "six_months"}
              />
            </p>
            <div className="mt-auto pt-3">
              <p className="text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                {cfg.kind === "six_months" && target6m <= 0
                  ? "Defina o valor da meta acima"
                  : faltamCount === 0
                  ? "Meta totalmente alcançada"
                  : `${faltamCount} ${
                      faltamCount === 1
                        ? "depósito restante"
                        : "depósitos restantes"
                    }`}
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 flex flex-col">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
              Progresso da meta
            </span>
            <p className="text-2xl font-semibold text-emerald-600 dark:text-emerald-400 tracking-tight tabular-nums mt-2">
              {summary.pct.toFixed(1).replace(".", ",")}%
            </p>
            <div className="mt-auto pt-3 space-y-1.5">
              <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-300"
                  style={{ width: `${Math.min(100, summary.pct)}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-400 dark:text-zinc-500">
                {cfg.paceSubtitle}
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 flex flex-col">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
              {cfg.kind === "six_months"
                ? "Semanas concluídas"
                : cfg.id === "desafio_30_dias"
                ? "Dias e projeção anual"
                : "Depósitos concluídos"}
            </span>
            <p className="text-2xl font-semibold text-slate-900 dark:text-zinc-50 tracking-tight tabular-nums mt-2">
              {summary.markedCount}{" "}
              <span className="text-base font-medium text-slate-400 dark:text-zinc-500">
                / {summary.totalCount}
              </span>
            </p>
            <div className="mt-auto pt-3">
              <p className="text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                {cfg.id === "desafio_30_dias" ? (
                  isPrivate ? (
                    "Repetindo em 1 ano: R$ •••••"
                  ) : (
                    <>
                      {days30 <= 31
                        ? "Repetindo/mês"
                        : `${annualCycles30d}x no ano`}
                      :{" "}
                      <strong className="font-medium text-emerald-600 dark:text-emerald-400">
                        R$ {projecaoAnual30d.toLocaleString("pt-BR")}/ano
                      </strong>
                    </>
                  )
                ) : cfg.kind === "six_months" ? (
                  target6m <= 0 ? (
                    "Aguardando valor da meta"
                  ) : faltamCount === 0 ? (
                    "100% concluído"
                  ) : isPrivate ? (
                    "Média restante: R$ •••/sem"
                  ) : (
                    `Média restante: R$ ${valorPorSemana.toLocaleString("pt-BR")}/sem`
                  )
                ) : cfg.id === "desafio_10k" ||
                  cfg.id === "desafio_100_depositos" ? (
                  faltamCount === 0 ? (
                    "100% concluído"
                  ) : isPrivate ? (
                    `Meta 1 ano: R$ •••/sem (${quadsPorSemana} quad./sem)`
                  ) : (
                    `Meta 1 ano: R$ ${valorPorSemana.toLocaleString("pt-BR")}/sem (${quadsPorSemana} quad./sem)`
                  )
                ) : faltamCount === 0 ? (
                  "100% concluído"
                ) : (
                  "Sem pressão — marque quando puder"
                )}
              </p>
            </div>
          </div>
        </div>

        {/* Como funciona (colapsável) */}
        <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowTips((v) => !v)}
            className="w-full px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-zinc-800/40 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Lightbulb className="w-4 h-4 text-amber-500 shrink-0" />
              <span className="text-xs font-semibold text-slate-800 dark:text-zinc-100">
                Como funciona o {cfg.title} e dica para render mais
              </span>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                showTips ? "rotate-180" : ""
              }`}
            />
          </button>

          {showTips && (
            <div className="px-4 sm:px-5 pb-4 pt-2 border-t border-slate-100 dark:border-white/[0.06] space-y-3 text-xs text-slate-600 dark:text-zinc-300">
              <ul className="space-y-1.5 list-disc pl-4 leading-relaxed">
                {cfg.howItWorks.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ul>
              <div className="p-3 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-500/25 text-emerald-900 dark:text-emerald-200 leading-relaxed">
                <strong className="font-semibold">Dica extra:</strong>{" "}
                {cfg.extraTip}
              </div>
            </div>
          )}
        </div>

        {/* Grade / Cronograma Interativo */}
        <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-4 sm:p-6 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-zinc-100">
                {cfg.kind === "six_months"
                  ? mode6m === "fixed"
                    ? "Cronograma com parcelas fixas — 6 meses"
                    : "Cronograma progressivo — 6 meses"
                  : cfg.id === "desafio_30_dias"
                  ? `Grade de ${days30} dias — R$ 1 a R$ ${days30} (${formatCompactMoney(summary.goal)})`
                  : `${displayTitle} — ${formatCompactMoney(summary.goal)}`}
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                {cfg.gridSubtitle}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.08] rounded-lg text-xs">
                {(
                  [
                    { id: "all", label: `Todos (${summary.totalCount})` },
                    { id: "pending", label: `Faltam (${faltamCount})` },
                    { id: "done", label: `Guardados (${summary.markedCount})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer tabular-nums ${
                      filter === tab.id
                        ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-50 shadow-2xs"
                        : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {cfg.allowInvert && (
                <button
                  type="button"
                  onClick={() => setInvert52Order((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                    invert52Order
                      ? "bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100"
                      : "border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200"
                  }`}
                >
                  <ArrowDownUp className="w-3.5 h-3.5" />
                  <span>
                    {invert52Order
                      ? "Invertida (R$ 52 → R$ 1)"
                      : "Inverter (R$ 52 → R$ 1)"}
                  </span>
                </button>
              )}

              {cfg.allowSortRandom && faltamCount > 0 && (
                <button
                  type="button"
                  onClick={handleSuggest}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-xs font-medium text-slate-700 dark:text-zinc-200 transition-colors cursor-pointer"
                >
                  <Shuffle className="w-3.5 h-3.5 text-slate-500 dark:text-zinc-400" />
                  <span>Sortear valor</span>
                </button>
              )}

              {summary.markedCount > 0 && (
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-600 dark:bg-zinc-900 dark:hover:bg-rose-950/40 dark:hover:border-rose-500/30 dark:hover:text-rose-400 text-xs font-medium text-slate-500 dark:text-zinc-400 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Zerar</span>
                </button>
              )}
            </div>
          </div>

          {suggestedSquareObj && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-500/30 text-xs">
              <span className="text-amber-900 dark:text-amber-200">
                Valor sorteado para hoje:{" "}
                <strong className="font-semibold tabular-nums">
                  {formatCompactMoney(suggestedSquareObj.amount)}
                </strong>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleTogglePresetSquare(suggestedSquareObj.id)}
                  className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-medium transition-colors cursor-pointer"
                >
                  Marcar {formatCompactMoney(suggestedSquareObj.amount)}
                </button>
                <button
                  type="button"
                  onClick={() => setSuggestedNum(null)}
                  className="text-amber-700 dark:text-amber-300 hover:underline cursor-pointer"
                >
                  Fechar
                </button>
              </div>
            </div>
          )}

          {cfg.kind === "six_months" ? (
            target6m <= 0 ? (
              <div className="py-12 px-4 text-center rounded-lg border border-dashed border-slate-200 dark:border-white/[0.1] bg-slate-50/60 dark:bg-zinc-950/40 space-y-2">
                <CalendarRange className="w-7 h-7 text-slate-400 dark:text-zinc-500 mx-auto" />
                <p className="text-sm font-medium text-slate-800 dark:text-zinc-200">
                  Escolha o valor da sua meta acima
                </p>
                <p className="text-xs text-slate-500 dark:text-zinc-400 max-w-md mx-auto">
                  Clique em um dos valores sugeridos (como R$ 2.000) ou digite
                  qualquer valor que quiser juntar em 6 meses para gerar as 24
                  semanas automaticamente.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {plan6m.map((mesObj) => {
                  const semanasFiltradas = mesObj.semanas.filter((s) => {
                    const checked = markedSet.has(s.id);
                    if (filter === "pending") return !checked;
                    if (filter === "done") return checked;
                    return true;
                  });
                  const doneInMonth = mesObj.semanas.filter((s) =>
                    markedSet.has(s.id)
                  ).length;
                  const monthCompleted = doneInMonth === 4;

                  return (
                    <div
                      key={mesObj.mes}
                      className={`rounded-xl border p-4 space-y-3 transition-colors ${
                        monthCompleted
                          ? "bg-emerald-50/50 dark:bg-emerald-950/15 border-emerald-300/80 dark:border-emerald-500/30"
                          : "bg-slate-50/60 dark:bg-zinc-950/40 border-slate-200 dark:border-white/[0.08]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200/80 dark:border-white/[0.06]">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                            {mesObj.mes}º mês
                          </span>
                          <span
                            className={`text-[11px] font-medium tabular-nums ${
                              monthCompleted
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-slate-400 dark:text-zinc-500"
                            }`}
                          >
                            ({doneInMonth}/4)
                          </span>
                        </div>
                        <span className="text-xs font-semibold tabular-nums text-slate-700 dark:text-zinc-200">
                          {isPrivate
                            ? "R$ •••••"
                            : formatCompactMoney(mesObj.totalMes)}
                        </span>
                      </div>

                      {semanasFiltradas.length === 0 ? (
                        <p className="py-4 text-center text-[11px] text-slate-400 dark:text-zinc-500">
                          {filter === "pending"
                            ? "Mês totalmente concluído!"
                            : "Nenhuma semana marcada neste mês."}
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {semanasFiltradas.map((sem) => {
                            const isChecked = markedSet.has(sem.id);
                            const dateLabel = formatShortBRDate(
                              markedDates[String(sem.id)]
                            );
                            return (
                              <button
                                key={sem.id}
                                type="button"
                                role="checkbox"
                                aria-checked={isChecked}
                                onClick={() => handleTogglePresetSquare(sem.id)}
                                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg border text-xs transition-all cursor-pointer select-none active:scale-[0.99] ${
                                  isChecked
                                    ? "bg-emerald-100/90 border-emerald-400/90 text-emerald-950 dark:bg-emerald-500/20 dark:border-emerald-500/50 dark:text-emerald-100"
                                    : "bg-white dark:bg-zinc-900/80 border-slate-200/90 dark:border-white/[0.08] text-slate-800 dark:text-zinc-200 hover:border-emerald-400/70 hover:bg-emerald-50/40 dark:hover:border-emerald-500/40 dark:hover:bg-emerald-500/10"
                                }`}
                              >
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`w-4 h-4 rounded-[4px] flex items-center justify-center border shrink-0 transition-colors ${
                                      isChecked
                                        ? "bg-emerald-700 border-emerald-700 dark:bg-emerald-500 dark:border-emerald-500 text-white"
                                        : "bg-white dark:bg-zinc-950 border-slate-300 dark:border-zinc-600"
                                    }`}
                                  >
                                    {isChecked && (
                                      <Check className="w-3 h-3 stroke-[3]" />
                                    )}
                                  </span>
                                  <span className="font-medium">
                                    Semana {sem.semana}
                                  </span>
                                  {isChecked && dateLabel && (
                                    <span className="text-[10px] opacity-65 tabular-nums hidden sm:inline">
                                      · {dateLabel}
                                    </span>
                                  )}
                                </div>
                                <span className="font-semibold tabular-nums">
                                  {isPrivate
                                    ? "R$ •••"
                                    : formatCompactMoney(sem.valor)}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )
          ) : visibleSquares.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-zinc-400">
              {filter === "done"
                ? "Nenhum quadradinho marcado ainda. Clique em um valor para começar!"
                : "Todos os quadradinhos já foram marcados!"}
            </div>
          ) : (
            <div
              className={`grid gap-1.5 sm:gap-2 ${
                allSquares.length <= 12
                  ? "grid-cols-3 sm:grid-cols-4 md:grid-cols-6"
                  : "grid-cols-5 sm:grid-cols-7 md:grid-cols-10"
              }`}
            >
              {visibleSquares.map((sq) => {
                const isChecked = markedSet.has(sq.id);
                const isSuggested = suggestedNum === sq.id && !isChecked;
                const dateLabel = formatShortBRDate(markedDates[String(sq.id)]);

                return (
                  <button
                    key={sq.id}
                    id={`challenge-cell-${copy ? copy.id : cfg.id}-${sq.id}`}
                    type="button"
                    role="checkbox"
                    aria-checked={isChecked}
                    onClick={() => handleTogglePresetSquare(sq.id)}
                    title={
                      isChecked
                        ? `${formatCompactMoney(sq.amount)} guardado${dateLabel ? ` em ${dateLabel}` : ""} — clique para desmarcar`
                        : `Marcar ${formatCompactMoney(sq.amount)} como guardado`
                    }
                    className={`group flex flex-col items-center justify-center gap-1.5 py-2.5 px-1 rounded-lg border transition-all cursor-pointer select-none active:scale-95 ${
                      isChecked
                        ? "bg-emerald-100/90 border-emerald-400/90 text-emerald-950 dark:bg-emerald-500/20 dark:border-emerald-500/50 dark:text-emerald-100"
                        : isSuggested
                        ? "bg-amber-50 dark:bg-amber-500/15 border-amber-400 text-amber-950 dark:text-amber-100 ring-2 ring-amber-400/70"
                        : "bg-white dark:bg-zinc-950/60 border-slate-200/90 dark:border-white/[0.08] text-slate-800 dark:text-zinc-200 hover:border-emerald-400/70 hover:bg-emerald-50/40 dark:hover:border-emerald-500/40 dark:hover:bg-emerald-500/10"
                    }`}
                  >
                    <span className="text-xs font-semibold tabular-nums leading-none">
                      {formatCompactMoney(sq.amount)}
                    </span>
                    {sq.sublabel && (
                      <span className="text-[10px] opacity-60 tabular-nums leading-none">
                        {sq.sublabel}
                      </span>
                    )}
                    <span
                      className={`w-4 h-4 rounded-[4px] flex items-center justify-center border transition-colors ${
                        isChecked
                          ? "bg-emerald-700 border-emerald-700 dark:bg-emerald-500 dark:border-emerald-500 text-white"
                          : "bg-white dark:bg-zinc-900 border-slate-300 dark:border-zinc-600 group-hover:border-emerald-500"
                      }`}
                    >
                      {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  };

  // ── VISÃO 2B: DESAFIO PERSONALIZADO ABERTO ──
  const renderCustomDetail = (ch: CustomChallenge) => {
    const summary = computeCustomSummary(ch);
    const faltaGuardar = Number(
      Math.max(0, ch.targetAmount - summary.saved).toFixed(2)
    );
    const gridSquares =
      ch.mode === "fixed_grid" && ch.depositAmount
        ? gerarGradePersonalizada(ch.targetAmount, ch.depositAmount)
        : [];
    const markedSet = new Set(ch.marked);

    const visibleSquares = gridSquares.filter((sq) => {
      const checked = markedSet.has(sq.id);
      if (filter === "pending") return !checked;
      if (filter === "done") return checked;
      return true;
    });

    const handleChangeCustomWallet = (
      nextId: string | null,
      nextLabel: string | null,
      debounced?: boolean
    ) => {
      const nextList = customChallenges.map((item) =>
        item.id === ch.id
          ? {
              ...item,
              walletId: nextId,
              walletLabel: nextLabel,
              updatedAt: new Date().toISOString(),
            }
          : item
      );
      persistCustomList(nextList, debounced ? 500 : 0);
    };

    const handleToggleCustomSquare = (sqId: number) => {
      const todayStr = new Date().toISOString().split("T")[0];
      const nextSet = new Set(markedSet);
      const nextDates = { ...ch.markedDates };
      if (nextSet.has(sqId)) {
        nextSet.delete(sqId);
        delete nextDates[String(sqId)];
      } else {
        nextSet.add(sqId);
        nextDates[String(sqId)] = todayStr;
      }
      const nextMarked = Array.from(nextSet).sort((a, b) => a - b);
      const nextList = customChallenges.map((item) =>
        item.id === ch.id
          ? {
              ...item,
              marked: nextMarked,
              markedDates: nextDates,
              updatedAt: new Date().toISOString(),
            }
          : item
      );
      persistCustomList(nextList, 250);
    };

    const handleAddFreeDeposit = (e: React.FormEvent) => {
      e.preventDefault();
      const amount = parseCurrencyInput(freeDepositVal);
      if (!amount || amount <= 0) {
        showAlert("Informe um valor válido para o depósito.", {
          variant: "warning",
        });
        return;
      }
      const newDep = {
        id: `dep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        amount: Math.round(amount * 100) / 100,
        date: freeDepositDate || new Date().toISOString().split("T")[0],
        note: freeDepositNote.trim() || undefined,
      };
      setFreeDepositVal("");
      setFreeDepositNote("");
      const nextList = customChallenges.map((item) =>
        item.id === ch.id
          ? {
              ...item,
              deposits: [newDep, ...item.deposits],
              updatedAt: new Date().toISOString(),
            }
          : item
      );
      persistCustomList(nextList, 0);
    };

    const handleDeleteFreeDeposit = (depId: string) => {
      const nextList = customChallenges.map((item) =>
        item.id === ch.id
          ? {
              ...item,
              deposits: item.deposits.filter((d) => d.id !== depId),
              updatedAt: new Date().toISOString(),
            }
          : item
      );
      persistCustomList(nextList, 0);
    };

    const handleResetCustom = async () => {
      const confirmed = await showConfirm(
        `Deseja zerar todo o progresso de "${ch.title}"?`,
        {
          title: "Zerar desafio",
          variant: "danger",
          confirmText: "Sim, zerar",
        }
      );
      if (!confirmed) return;
      const nextList = customChallenges.map((item) =>
        item.id === ch.id
          ? {
              ...item,
              marked: [],
              markedDates: {},
              deposits: [],
              updatedAt: new Date().toISOString(),
            }
          : item
      );
      persistCustomList(nextList, 0);
    };

    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => openChallenge(null)}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Voltar aos desafios</span>
            </button>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-zinc-50">
                {ch.title}
              </h1>
              <button
                type="button"
                onClick={() => openEditCustomModal(ch)}
                title="Editar desafio"
                className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 hover:bg-slate-200/70 dark:text-zinc-500 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-zinc-400">
                <span className="w-1.5 h-1.5 rounded-full bg-violet-500" />
                <span>Personalizado · {FREQUENCY_LABELS[ch.frequency]}</span>
              </span>
              {summary.completed && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Concluído</span>
                </span>
              )}
            </div>
            {(ch.startDate || ch.endDate) && (
              <p className="text-xs text-slate-400 dark:text-zinc-500 tabular-nums">
                {ch.startDate ? `Início: ${formatShortBRDate(ch.startDate)}` : ""}
                {ch.startDate && ch.endDate ? " · " : ""}
                {ch.endDate ? `Meta até: ${formatShortBRDate(ch.endDate)}` : ""}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            {saving && (
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-zinc-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Salvando...</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => handleDeleteCustomChallenge(ch)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-600 dark:bg-zinc-900 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 text-xs font-medium text-slate-500 dark:text-zinc-400 cursor-pointer transition-colors"
              title="Excluir desafio"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {summary.completed && (
          <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-500/30 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                  Meta batida! Parabéns por concluir &quot;{ch.title}&quot;!
                </h2>
                <p className="text-xs text-emerald-700 dark:text-emerald-300/80 mt-0.5">
                  Você acumulou{" "}
                  <CurrencyValue value={summary.saved} subtleCents={false} /> da
                  meta de{" "}
                  <CurrencyValue value={ch.targetAmount} subtleCents={false} />.
                  Este desafio já está na aba <strong>Concluídos</strong>.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setCatalogTab("concluidos");
                openChallenge(null);
              }}
              className="px-3 py-1.5 rounded-md border border-emerald-300 dark:border-emerald-500/40 text-xs font-medium text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/40 transition-colors cursor-pointer self-start sm:self-auto shrink-0"
            >
              Ver Concluídos
            </button>
          </div>
        )}

        {/* Conta onde está guardando (apenas visual) */}
        {renderWalletVisualBar(
          ch.walletId,
          ch.walletLabel,
          handleChangeCustomWallet
        )}

        {/* 4 KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 flex flex-col">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
              Total guardado
            </span>
            <p className="text-2xl font-semibold text-emerald-600 dark:text-emerald-400 tracking-tight mt-2">
              <CurrencyValue value={summary.saved} />
            </p>
            <div className="mt-auto pt-3">
              <p className="text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                Meta:{" "}
                <CurrencyValue value={ch.targetAmount} subtleCents={false} />
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 flex flex-col">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
              Falta guardar
            </span>
            <p className="text-2xl font-semibold text-slate-900 dark:text-zinc-50 tracking-tight mt-2">
              <CurrencyValue value={faltaGuardar} />
            </p>
            <div className="mt-auto pt-3">
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                {faltaGuardar <= 0
                  ? "Objetivo alcançado!"
                  : "Guarde no seu ritmo"}
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 flex flex-col">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
              Progresso da meta
            </span>
            <p className="text-2xl font-semibold text-emerald-600 dark:text-emerald-400 tracking-tight tabular-nums mt-2">
              {summary.pct.toFixed(1).replace(".", ",")}%
            </p>
            <div className="mt-auto pt-3 space-y-1.5">
              <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-300"
                  style={{ width: `${Math.min(100, summary.pct)}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-400 dark:text-zinc-500">
                {FREQUENCY_LABELS[ch.frequency]}
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 flex flex-col">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
              Depósitos realizados
            </span>
            <p className="text-2xl font-semibold text-slate-900 dark:text-zinc-50 tracking-tight tabular-nums mt-2">
              {summary.markedCount}
              {ch.mode === "fixed_grid" && (
                <span className="text-base font-medium text-slate-400 dark:text-zinc-500">
                  {" "}
                  / {summary.totalCount}
                </span>
              )}
            </p>
            <div className="mt-auto pt-3">
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                {ch.mode === "fixed_grid" && ch.depositAmount
                  ? `Parcela base: ${formatCompactMoney(ch.depositAmount)}`
                  : "Depósitos livres"}
              </p>
            </div>
          </div>
        </div>

        {/* Corpo: Grade de Checkboxes OU Depósitos Livres */}
        {ch.mode === "fixed_grid" ? (
          <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-4 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
              <div>
                <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-zinc-100">
                  Grade personalizada ({gridSquares.length} depósitos)
                </h2>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  Clique em cada quadradinho ao fazer seu depósito.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.08] rounded-lg text-xs">
                  {(
                    [
                      { id: "all", label: `Todos (${gridSquares.length})` },
                      {
                        id: "pending",
                        label: `Faltam (${gridSquares.length - summary.markedCount})`,
                      },
                      {
                        id: "done",
                        label: `Guardados (${summary.markedCount})`,
                      },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFilter(tab.id)}
                      className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer tabular-nums ${
                        filter === tab.id
                          ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-50 shadow-2xs"
                          : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                {summary.markedCount > 0 && (
                  <button
                    type="button"
                    onClick={handleResetCustom}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-500 hover:text-rose-600 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Zerar</span>
                  </button>
                )}
              </div>
            </div>

            <div
              className={`grid gap-1.5 sm:gap-2 ${
                gridSquares.length <= 12
                  ? "grid-cols-3 sm:grid-cols-4 md:grid-cols-6"
                  : "grid-cols-5 sm:grid-cols-7 md:grid-cols-10"
              }`}
            >
              {visibleSquares.map((sq) => {
                const isChecked = markedSet.has(sq.id);
                const dateLabel = formatShortBRDate(
                  ch.markedDates[String(sq.id)]
                );
                return (
                  <button
                    key={sq.id}
                    type="button"
                    role="checkbox"
                    aria-checked={isChecked}
                    onClick={() => handleToggleCustomSquare(sq.id)}
                    title={
                      isChecked
                        ? `Guardado${dateLabel ? ` em ${dateLabel}` : ""} — clique para desmarcar`
                        : `Marcar ${formatCompactMoney(sq.amount)}`
                    }
                    className={`group flex flex-col items-center justify-center gap-1.5 py-2.5 px-1 rounded-lg border transition-all cursor-pointer select-none active:scale-95 ${
                      isChecked
                        ? "bg-emerald-100/90 border-emerald-400/90 text-emerald-950 dark:bg-emerald-500/20 dark:border-emerald-500/50 dark:text-emerald-100"
                        : "bg-white dark:bg-zinc-950/60 border-slate-200/90 dark:border-white/[0.08] text-slate-800 dark:text-zinc-200 hover:border-emerald-400/70 hover:bg-emerald-50/40"
                    }`}
                  >
                    <span className="text-xs font-semibold tabular-nums leading-none">
                      {formatCompactMoney(sq.amount)}
                    </span>
                    <span className="text-[10px] opacity-60 tabular-nums leading-none">
                      {sq.sublabel}
                    </span>
                    <span
                      className={`w-4 h-4 rounded-[4px] flex items-center justify-center border transition-colors ${
                        isChecked
                          ? "bg-emerald-700 border-emerald-700 dark:bg-emerald-500 dark:border-emerald-500 text-white"
                          : "bg-white dark:bg-zinc-900 border-slate-300 dark:border-zinc-600"
                      }`}
                    >
                      {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-4 sm:p-6 space-y-5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-white/[0.08]">
              <div>
                <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-zinc-100">
                  Depósitos livres
                </h2>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  Guarde qualquer valor quando puder e registre aqui para
                  acompanhar sua evolução.
                </p>
              </div>
              {ch.deposits.length > 0 && (
                <button
                  type="button"
                  onClick={handleResetCustom}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-500 hover:text-rose-600 cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Zerar</span>
                </button>
              )}
            </div>

            <form
              onSubmit={handleAddFreeDeposit}
              className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
            >
              <div className="sm:col-span-3 space-y-1">
                <label className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
                  Valor guardado (R$)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={freeDepositVal}
                  onChange={(e) =>
                    setFreeDepositVal(e.target.value.replace(/[^0-9.,]/g, ""))
                  }
                  placeholder="Ex: 50,00"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-zinc-950 text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400"
                />
              </div>

              <div className="sm:col-span-3 space-y-1">
                <label className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
                  Data
                </label>
                <input
                  type="date"
                  value={freeDepositDate}
                  onChange={(e) => setFreeDepositDate(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-zinc-950 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400 [color-scheme:light] dark:[color-scheme:dark]"
                />
              </div>

              <div className="sm:col-span-4 space-y-1">
                <label className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
                  Observação (opcional)
                </label>
                <input
                  type="text"
                  value={freeDepositNote}
                  onChange={(e) => setFreeDepositNote(e.target.value)}
                  placeholder="Ex: Sobra da semana, freela..."
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-zinc-950 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400"
                />
              </div>

              <div className="sm:col-span-2">
                <button
                  type="submit"
                  className="w-full h-9 px-3 rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Guardar</span>
                </button>
              </div>
            </form>

            {ch.deposits.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400 dark:text-zinc-500 border border-dashed border-slate-200 dark:border-white/[0.08] rounded-lg">
                Nenhum depósito registrado ainda. Comece guardando qualquer
                quantia acima!
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-white/[0.06] border border-slate-200/80 dark:border-white/[0.06] rounded-lg overflow-hidden">
                {ch.deposits.map((dep) => (
                  <div
                    key={dep.id}
                    className="flex items-center justify-between px-3.5 py-2.5 bg-white dark:bg-zinc-950/40 text-xs gap-3"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        +<CurrencyValue value={dep.amount} />
                      </span>
                      <span className="text-slate-400 dark:text-zinc-500 ml-2 tabular-nums">
                        {formatShortBRDate(dep.date)}
                      </span>
                      {dep.note && (
                        <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate mt-0.5">
                          {dep.note}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteFreeDeposit(dep.id)}
                      className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer shrink-0"
                      title="Remover depósito"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  // Preview de quadradinhos no modal personalizado
  const modalPreviewCount = useMemo(() => {
    if (formMode !== "fixed_grid") return null;
    const t = parseCurrencyInput(formTarget);
    const d = parseCurrencyInput(formDepositAmt);
    if (!t || !d || t <= 0 || d <= 0) return null;
    return Math.min(200, Math.max(1, Math.ceil(t / d)));
  }, [formMode, formTarget, formDepositAmt]);

  const activePresetCfg =
    selected?.type === "preset" ? PRESET_CHALLENGES_MAP[selected.id] : null;
  const activeCopyObj =
    selected?.type === "copy"
      ? presetCopies.find((c) => c.id === selected.id) || null
      : null;
  const activeCopyCfg = activeCopyObj
    ? PRESET_CHALLENGES_MAP[activeCopyObj.presetId]
    : null;
  const activeCustomObj =
    selected?.type === "custom"
      ? customChallenges.find((c) => c.id === selected.id) || null
      : null;

  const completedPresets = PRESET_CHALLENGES.filter(
    (c) => computePresetSummary(c, presetStore[c.id]).completed
  );
  const completedCopies = presetCopies.filter((copy) => {
    const cfg = PRESET_CHALLENGES_MAP[copy.presetId];
    if (!cfg) return false;
    return computePresetSummary(cfg, {
      marked: new Set(copy.marked),
      targetAmount: copy.targetAmount,
      mode: copy.mode,
      totalDays: copy.totalDays,
    }).completed;
  });
  const completedCustom = customChallenges.filter(
    (c) => computeCustomSummary(c).completed
  );
  const openCustom = customChallenges.filter(
    (c) => !computeCustomSummary(c).completed
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#09090b] px-4 py-6 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto pb-12">
        {loading ? (
          <div className="py-24 flex flex-col items-center justify-center gap-2 text-slate-400 dark:text-zinc-500 text-xs">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>Carregando desafios financeiros...</span>
          </div>
        ) : activePresetCfg ? (
          renderPresetOrCopyDetail(activePresetCfg, null)
        ) : activeCopyObj && activeCopyCfg ? (
          renderPresetOrCopyDetail(activeCopyCfg, activeCopyObj)
        ) : activeCustomObj ? (
          renderCustomDetail(activeCustomObj)
        ) : (
          /* ── VISÃO 1: LISTA LIMPA POR CATEGORIA ───────────────────────── */
          <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-zinc-50">
                  Desafios financeiros
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 mt-0.5">
                  Selecione um desafio para começar — sem obrigação diária, no
                  seu ritmo.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => openCreateModal("duplicate")}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 text-xs font-medium transition-colors cursor-pointer shrink-0"
                >
                  <CopyPlus className="w-3.5 h-3.5" />
                  <span>Duplicar desafio</span>
                </button>

                <button
                  type="button"
                  onClick={() => openCreateModal("custom")}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-xs font-medium transition-colors cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Novo desafio</span>
                </button>
              </div>
            </div>

            {/* 2 Cards de Resumo Global no topo: Total Juntando (ativos) + Desafios Concluídos */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Card 1: Total R$ juntando em todos os desafios ativos */}
              <div
                role={catalogStats.activeCount > 0 ? "button" : undefined}
                tabIndex={catalogStats.activeCount > 0 ? 0 : undefined}
                onClick={() => {
                  if (catalogStats.activeCount > 0) {
                    setCatalogTab((prev) => (prev === "active" ? "all" : "active"));
                  }
                }}
                onKeyDown={(e) => {
                  if (
                    catalogStats.activeCount > 0 &&
                    (e.key === "Enter" || e.key === " ")
                  ) {
                    e.preventDefault();
                    setCatalogTab((prev) => (prev === "active" ? "all" : "active"));
                  }
                }}
                className={`bg-white dark:bg-zinc-900/70 border rounded-xl p-5 flex flex-col transition-all ${
                  catalogTab === "active"
                    ? "border-emerald-500/70 ring-1 ring-emerald-500/20"
                    : "border-slate-200 dark:border-white/[0.08]"
                } ${
                  catalogStats.activeCount > 0
                    ? "hover:border-slate-300 dark:hover:border-white/[0.2] cursor-pointer"
                    : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                    Total juntando (desafios ativos)
                  </span>
                  <PiggyBank className="w-4 h-4 text-emerald-500 shrink-0" />
                </div>
                <p className="text-2xl sm:text-3xl font-semibold text-emerald-600 dark:text-emerald-400 tracking-tight mt-2">
                  <CurrencyValue value={catalogStats.totalGuardadoAtivos} />
                </p>
                <div className="mt-auto pt-3 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-zinc-400">
                  <span>
                    {catalogStats.activeCount === 0
                      ? "Nenhum desafio em andamento ainda"
                      : `Somando ${catalogStats.activeCount} ${
                          catalogStats.activeCount === 1
                            ? "desafio ativo"
                            : "desafios ativos"
                        }`}
                  </span>
                  {catalogStats.activeCount > 0 && (
                    <span className="inline-flex items-center gap-0.5 text-slate-400 dark:text-zinc-500 shrink-0">
                      <span>
                        {catalogTab === "active" ? "Ver todos" : "Ver ativos"}
                      </span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  )}
                </div>
              </div>

              {/* Card 2: Desafios concluídos (clicável para abrir a aba/lista de concluídos) */}
              <div
                role="button"
                tabIndex={0}
                onClick={() =>
                  setCatalogTab((prev) =>
                    prev === "concluidos" ? "all" : "concluidos"
                  )
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setCatalogTab((prev) =>
                      prev === "concluidos" ? "all" : "concluidos"
                    );
                  }
                }}
                className={`bg-white dark:bg-zinc-900/70 border rounded-xl p-5 flex flex-col transition-all cursor-pointer ${
                  catalogTab === "concluidos"
                    ? "border-zinc-900 dark:border-zinc-200 ring-1 ring-zinc-900/15 dark:ring-white/20"
                    : "border-slate-200 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/[0.2]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                    Desafios concluídos
                  </span>
                  <Trophy
                    className={`w-4 h-4 shrink-0 ${
                      catalogStats.completedCount > 0
                        ? "text-amber-500"
                        : "text-slate-400 dark:text-zinc-500"
                    }`}
                  />
                </div>
                <p className="text-2xl sm:text-3xl font-semibold text-slate-900 dark:text-zinc-50 tracking-tight tabular-nums mt-2">
                  {catalogStats.completedCount}
                </p>
                <div className="mt-auto pt-3 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-zinc-400">
                  <span className="truncate">
                    {catalogStats.completedCount > 0 ? (
                      <>
                        Total concluído:{" "}
                        <strong className="font-medium text-emerald-600 dark:text-emerald-400 tabular-nums">
                          <CurrencyValue
                            value={catalogStats.totalGuardadoConcluidos}
                            subtleCents={false}
                          />
                        </strong>
                      </>
                    ) : (
                      "Complete 100% de um desafio para registrar"
                    )}
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-slate-400 dark:text-zinc-500 shrink-0">
                    <span>
                      {catalogTab === "concluidos"
                        ? "Voltar"
                        : "Ver concluídos"}
                    </span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            </div>

            {/* Filtros por categoria (Concluídos agora é o card grande acima) */}
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  {
                    id: "all" as const,
                    label: "Todas categorias",
                    count: catalogStats.nonCompletedTotal,
                  },
                  ...(catalogStats.activeCount > 0
                    ? [
                        {
                          id: "active" as const,
                          label: "Em andamento",
                          count: catalogStats.activeCount,
                        },
                      ]
                    : []),
                  {
                    id: "iniciante" as const,
                    label: "Iniciante",
                    count: catalogStats.tierCounts.iniciante,
                  },
                  {
                    id: "intermediario" as const,
                    label: "Intermediário",
                    count: catalogStats.tierCounts.intermediario,
                  },
                  {
                    id: "avancado" as const,
                    label: "Avançado",
                    count: catalogStats.tierCounts.avancado,
                  },
                  {
                    id: "personalizados" as const,
                    label: "Personalizados",
                    count: catalogStats.customActiveTabCount,
                  },
                ] as const
              ).map((tab) => {
                const active = catalogTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setCatalogTab(tab.id);
                      if (
                        tab.id === "iniciante" ||
                        tab.id === "intermediario" ||
                        tab.id === "avancado" ||
                        tab.id === "personalizados"
                      ) {
                        setExpandedTiers((prev) => {
                          const next = new Set(prev);
                          next.add(tab.id);
                          return next;
                        });
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      active
                        ? "bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100"
                        : "bg-white dark:bg-zinc-900/70 text-slate-600 dark:text-zinc-300 border-slate-200 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-zinc-800/70"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`tabular-nums ${
                        active
                          ? "opacity-75"
                          : "text-slate-400 dark:text-zinc-500"
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Conteúdo em listas limpas */}
            {catalogTab === "concluidos" ? (
              <div className="space-y-3">
                {catalogStats.completedCount === 0 ? (
                  <div className="bg-white dark:bg-zinc-900/70 border border-dashed border-slate-200 dark:border-white/[0.1] rounded-xl p-10 text-center space-y-2">
                    <Trophy className="w-6 h-6 text-slate-400 dark:text-zinc-500 mx-auto" />
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                      Nenhum desafio concluído ainda
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 max-w-md mx-auto">
                      Quando você completar 100% de um desafio, ele vem
                      automaticamente para esta aba.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/80 dark:border-emerald-500/25 rounded-xl px-4 py-3 flex items-center justify-between gap-2 text-xs text-emerald-900 dark:text-emerald-200">
                      <div className="flex items-center gap-2">
                        <Trophy className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span>
                          <strong>
                            {catalogStats.completedCount}{" "}
                            {catalogStats.completedCount === 1
                              ? "desafio concluído"
                              : "desafios concluídos"}
                          </strong>{" "}
                          · Total acumulado:{" "}
                          <strong className="tabular-nums">
                            <CurrencyValue
                              value={catalogStats.totalGuardadoConcluidos}
                              subtleCents={false}
                            />
                          </strong>
                        </span>
                      </div>
                    </div>

                    <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl divide-y divide-slate-100 dark:divide-white/[0.06] overflow-hidden">
                      {completedCustom.map(renderCustomRow)}
                      {completedCopies.map((copy) => {
                        const cfg = PRESET_CHALLENGES_MAP[copy.presetId];
                        return cfg
                          ? renderPresetOrCopyRow(cfg, {
                              copy,
                              inCompletedTab: true,
                            })
                          : null;
                      })}
                      {completedPresets.map((cfg) =>
                        renderPresetOrCopyRow(cfg, { inCompletedTab: true })
                      )}
                    </div>
                  </>
                )}
              </div>
            ) : catalogTab === "active" ? (
              <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl divide-y divide-slate-100 dark:divide-white/[0.06] overflow-hidden">
                {openCustom
                  .filter((c) => computeCustomSummary(c).started)
                  .map(renderCustomRow)}
                {presetCopies
                  .filter((copy) => {
                    const cfg = PRESET_CHALLENGES_MAP[copy.presetId];
                    if (!cfg) return false;
                    const s = computePresetSummary(cfg, {
                      marked: new Set(copy.marked),
                      targetAmount: copy.targetAmount,
                      mode: copy.mode,
                      totalDays: copy.totalDays,
                    });
                    return s.started && !s.completed;
                  })
                  .map((copy) =>
                    renderPresetOrCopyRow(
                      PRESET_CHALLENGES_MAP[copy.presetId],
                      { copy }
                    )
                  )}
                {PRESET_CHALLENGES.filter((c) => {
                  const s = computePresetSummary(c, presetStore[c.id]);
                  return s.started && !s.completed;
                }).map((cfg) => renderPresetOrCopyRow(cfg))}
              </div>
            ) : catalogTab === "personalizados" ? (
              openCustom.length === 0 ? (
                <div className="bg-white dark:bg-zinc-900/70 border border-dashed border-slate-200 dark:border-white/[0.1] rounded-xl p-10 text-center space-y-3">
                  <Sparkles className="w-6 h-6 text-slate-400 dark:text-zinc-500 mx-auto" />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                      Nenhum desafio personalizado ainda
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 max-w-md mx-auto">
                      Crie um desafio com seu nome, meta e depósitos livres ou
                      grade de checkboxes.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openCreateModal("custom")}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-xs font-medium cursor-pointer transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Criar desafio personalizado</span>
                  </button>
                </div>
              ) : (
                <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl divide-y divide-slate-100 dark:divide-white/[0.06] overflow-hidden">
                  {openCustom.map(renderCustomRow)}
                </div>
              )
            ) : (
              <div className="space-y-3">
                {/* Dropdown: Personalizados (quando na aba Todas categorias e existir algum) */}
                {catalogTab === "all" && openCustom.length > 0 && (
                  <section className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl overflow-hidden">
                    <button
                      type="button"
                      aria-expanded={expandedTiers.has("personalizados")}
                      onClick={() => toggleTierExpanded("personalizados")}
                      className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-zinc-800/40 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-2 h-2 rounded-full bg-violet-500 shrink-0" />
                        <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                          Personalizados
                        </span>
                        <span className="text-xs text-slate-400 dark:text-zinc-500 hidden sm:inline">
                          · Criados por você
                        </span>
                        {catalogStats.customStartedCount > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30 tabular-nums shrink-0">
                            {catalogStats.customStartedCount}{" "}
                            {catalogStats.customStartedCount === 1
                              ? "ativo"
                              : "ativos"}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs text-slate-400 dark:text-zinc-500 tabular-nums">
                          {openCustom.length}{" "}
                          {openCustom.length === 1 ? "desafio" : "desafios"}
                        </span>
                        <ChevronDown
                          className={`w-4 h-4 text-slate-400 dark:text-zinc-500 transition-transform duration-150 ${
                            expandedTiers.has("personalizados")
                              ? "rotate-180"
                              : "rotate-0"
                          }`}
                        />
                      </div>
                    </button>

                    {expandedTiers.has("personalizados") && (
                      <div className="border-t border-slate-100 dark:border-white/[0.06] divide-y divide-slate-100 dark:divide-white/[0.06]">
                        {openCustom.map(renderCustomRow)}
                      </div>
                    )}
                  </section>
                )}

                {/* Dropdowns das categorias: Iniciante, Intermediário e Avançado */}
                {(
                  ["iniciante", "intermediario", "avancado"] as ChallengeTier[]
                )
                  .filter((tier) => catalogTab === "all" || catalogTab === tier)
                  .map((tier) => {
                    const meta = TIER_META[tier];
                    const tierPresets = PRESET_CHALLENGES.filter(
                      (c) => c.tier === tier
                    );
                    const hasAnyOpenInTier = tierPresets.some((c) => {
                      const baseOpen = !computePresetSummary(
                        c,
                        presetStore[c.id]
                      ).completed;
                      if (baseOpen) return true;
                      return presetCopies.some(
                        (copy) =>
                          copy.presetId === c.id &&
                          !computePresetSummary(c, {
                            marked: new Set(copy.marked),
                            targetAmount: copy.targetAmount,
                            mode: copy.mode,
                            totalDays: copy.totalDays,
                          }).completed
                      );
                    });

                    const isTierOpen = expandedTiers.has(tier);
                    const tierOpenCount = catalogStats.tierCounts[tier];
                    const tierActiveCount = catalogStats.tierActiveCounts[tier];

                    return (
                      <section
                        key={tier}
                        className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl overflow-hidden"
                      >
                        <button
                          type="button"
                          aria-expanded={isTierOpen}
                          onClick={() => toggleTierExpanded(tier)}
                          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-zinc-800/40 transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`}
                            />
                            <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                              {meta.label}
                            </span>
                            <span className="text-xs text-slate-400 dark:text-zinc-500 tabular-nums">
                              · {meta.range}
                            </span>
                            {tierActiveCount > 0 && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30 tabular-nums shrink-0">
                                {tierActiveCount}{" "}
                                {tierActiveCount === 1 ? "ativo" : "ativos"}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-xs text-slate-400 dark:text-zinc-500 tabular-nums">
                              {tierOpenCount}{" "}
                              {tierOpenCount === 1 ? "desafio" : "desafios"}
                            </span>
                            <ChevronDown
                              className={`w-4 h-4 text-slate-400 dark:text-zinc-500 transition-transform duration-150 ${
                                isTierOpen ? "rotate-180" : "rotate-0"
                              }`}
                            />
                          </div>
                        </button>

                        {isTierOpen && (
                          <div className="border-t border-slate-100 dark:border-white/[0.06]">
                            {!hasAnyOpenInTier ? (
                              <div className="p-5 text-center space-y-1.5">
                                <p className="text-xs text-slate-500 dark:text-zinc-400">
                                  Todos os desafios deste nível já estão em{" "}
                                  <strong>Concluídos</strong>.
                                </p>
                                <button
                                  type="button"
                                  onClick={() => openCreateModal("duplicate")}
                                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                                >
                                  <CopyPlus className="w-3.5 h-3.5" />
                                  <span>
                                    Duplicar um modelo para nova rodada
                                  </span>
                                </button>
                              </div>
                            ) : (
                              <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                                {tierPresets.map((cfg) =>
                                  renderPresetGroup(cfg)
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </section>
                    );
                  })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── MODAL CRIAR / EDITAR TÍTULO / DUPLICAR ──────────────────────── */}
      {modalOpen && (
        <div
          onClick={() => setModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl w-full max-w-md p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 max-h-[92vh] overflow-y-auto space-y-5 text-slate-900 dark:text-zinc-100"
          >
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mt-1 sm:hidden" />

            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.08]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-50">
                {editingPresetId
                  ? "Editar título do desafio"
                  : editingCustomId
                  ? "Editar desafio personalizado"
                  : editingCopyId
                  ? "Editar título do desafio"
                  : modalTab === "duplicate"
                  ? "Duplicar desafio"
                  : "Novo desafio"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!editingPresetId && !editingCustomId && !editingCopyId && (
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.08] text-xs">
                <button
                  type="button"
                  onClick={() => setModalTab("custom")}
                  className={`py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                    modalTab === "custom"
                      ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-50 shadow-2xs"
                      : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200"
                  }`}
                >
                  Criar do zero
                </button>
                <button
                  type="button"
                  onClick={() => setModalTab("duplicate")}
                  className={`py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                    modalTab === "duplicate"
                      ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-50 shadow-2xs"
                      : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200"
                  }`}
                >
                  Duplicar modelo pronto
                </button>
              </div>
            )}

            <form onSubmit={handleSubmitModal} className="space-y-4">
              {modalTab === "rename_preset" && editingPresetId ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-slate-700 dark:text-zinc-300">
                      Título do desafio
                    </label>
                    {dupLabel.trim() !==
                      PRESET_CHALLENGES_MAP[editingPresetId].title && (
                      <button
                        type="button"
                        onClick={() =>
                          setDupLabel(
                            PRESET_CHALLENGES_MAP[editingPresetId].title
                          )
                        }
                        className="text-[11px] text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 cursor-pointer"
                      >
                        Restaurar padrão
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={dupLabel}
                    onChange={(e) => setDupLabel(e.target.value)}
                    placeholder="Ex: Desafio 30 - 1ª vez"
                    className="w-full rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400"
                  />
                </div>
              ) : modalTab === "duplicate" ? (
                <>
                  {!editingCopyId && (
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block">
                        Qual desafio deseja duplicar?
                      </label>
                      <select
                        value={dupPresetId}
                        onChange={(e) => {
                          const nextId = e.target.value as SavingsChallengeId;
                          setDupPresetId(nextId);
                          setDupLabel(suggestNextCopyLabel(nextId));
                        }}
                        className="w-full rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-2.5 py-2 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400 cursor-pointer"
                      >
                        {(
                          [
                            "iniciante",
                            "intermediario",
                            "avancado",
                          ] as ChallengeTier[]
                        ).map((tier) => (
                          <optgroup key={tier} label={TIER_META[tier].label}>
                            {PRESET_CHALLENGES.filter(
                              (c) => c.tier === tier
                            ).map((c) => (
                              <option key={c.id} value={c.id}>
                                {presetStore[c.id]?.customTitle || c.title}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block">
                      Título deste desafio
                    </label>
                    <input
                      type="text"
                      required
                      autoFocus
                      value={dupLabel}
                      onChange={(e) => setDupLabel(e.target.value)}
                      placeholder="Ex: Desafio 30 - 2ª vez"
                      className="w-full rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block">
                      Nome do desafio
                    </label>
                    <input
                      type="text"
                      required
                      autoFocus
                      value={formTitle}
                      onChange={(e) => setFormTitle(e.target.value)}
                      placeholder="Ex: Juntar R$ 800 para celular, Viagem..."
                      className="w-full rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block">
                        Valor da meta (R$)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        required
                        value={formTarget}
                        onChange={(e) =>
                          setFormTarget(e.target.value.replace(/[^0-9.,]/g, ""))
                        }
                        placeholder="Ex: 800,00"
                        className="w-full rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block">
                        Frequência sugerida
                      </label>
                      <select
                        value={formFrequency}
                        onChange={(e) =>
                          setFormFrequency(
                            e.target.value as CustomChallengeFrequency
                          )
                        }
                        className="w-full rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-2.5 py-2 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400 cursor-pointer"
                      >
                        {(
                          Object.keys(
                            FREQUENCY_LABELS
                          ) as CustomChallengeFrequency[]
                        ).map((k) => (
                          <option key={k} value={k}>
                            {FREQUENCY_LABELS[k]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block">
                      Como prefere acompanhar?
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setFormMode("free")}
                        className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                          formMode === "free"
                            ? "border-zinc-900 dark:border-zinc-200 bg-slate-50 dark:bg-zinc-800/80"
                            : "border-slate-200 dark:border-white/[0.08] bg-white dark:bg-zinc-950"
                        }`}
                      >
                        <span className="text-xs font-semibold block text-slate-900 dark:text-zinc-100">
                          Depósitos livres
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                          Guarde qualquer valor quando puder
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setFormMode("fixed_grid")}
                        className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                          formMode === "fixed_grid"
                            ? "border-zinc-900 dark:border-zinc-200 bg-slate-50 dark:bg-zinc-800/80"
                            : "border-slate-200 dark:border-white/[0.08] bg-white dark:bg-zinc-950"
                        }`}
                      >
                        <span className="text-xs font-semibold block text-slate-900 dark:text-zinc-100">
                          Grade de checkboxes
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                          Quadradinhos de valor fixo
                        </span>
                      </button>
                    </div>
                  </div>

                  {formMode === "fixed_grid" && (
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block">
                        Valor de cada depósito (R$)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        required
                        value={formDepositAmt}
                        onChange={(e) =>
                          setFormDepositAmt(
                            e.target.value.replace(/[^0-9.,]/g, "")
                          )
                        }
                        placeholder="Ex: 50,00"
                        className="w-full rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400"
                      />
                      {modalPreviewCount !== null && (
                        <p className="text-[11px] text-emerald-600 dark:text-emerald-400">
                          Serão gerados {modalPreviewCount}{" "}
                          {modalPreviewCount === 1
                            ? "quadradinho"
                            : "quadradinhos"}{" "}
                          para marcar.
                        </p>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block">
                        Início (opcional)
                      </label>
                      <input
                        type="date"
                        value={formStartDate}
                        onChange={(e) => setFormStartDate(e.target.value)}
                        className="w-full rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 [color-scheme:light] dark:[color-scheme:dark]"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block">
                        Término (opcional)
                      </label>
                      <input
                        type="date"
                        value={formEndDate}
                        onChange={(e) => setFormEndDate(e.target.value)}
                        className="w-full rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 [color-scheme:light] dark:[color-scheme:dark]"
                      />
                    </div>
                  </div>
                </>
              )}

              {/* Conta visual opcional */}
              <div className="space-y-1.5 pt-1 border-t border-slate-100 dark:border-white/[0.06]">
                <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block">
                  Onde vai guardar esse dinheiro? (opcional)
                </label>
                <select
                  value={formWalletSelect}
                  onChange={(e) => setFormWalletSelect(e.target.value)}
                  className="w-full rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-2.5 py-2 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400 cursor-pointer"
                >
                  <option value="">Não definida</option>
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {formatWalletOptionLabel(w)}
                    </option>
                  ))}
                  <option value={CUSTOM_WALLET_SENTINEL}>
                    Outro local (digitar)...
                  </option>
                </select>
                {formWalletSelect === CUSTOM_WALLET_SENTINEL && (
                  <input
                    type="text"
                    value={formWalletCustomLabel}
                    onChange={(e) =>
                      setFormWalletCustomLabel(e.target.value.slice(0, 60))
                    }
                    placeholder="Ex: Caixinha Nubank, Cofrinho em casa..."
                    className="w-full rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400"
                  />
                )}
                <p className="text-[11px] text-slate-400 dark:text-zinc-500">
                  Apenas referência visual — não altera o saldo das suas contas.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-600 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-xs font-medium cursor-pointer transition-colors"
                >
                  {editingPresetId || editingCustomId || editingCopyId
                    ? "Salvar alterações"
                    : modalTab === "duplicate"
                    ? "Duplicar"
                    : "Criar desafio"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
