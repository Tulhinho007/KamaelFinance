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
  type PresetChallengeConfig,
  type CustomChallenge,
  type CustomChallengeFrequency,
  type CustomChallengeMode,
} from "@/lib/savings-challenges-catalog";
import {
  getAllChallengesBundleAction,
  saveSavingsChallengeProgressAction,
  saveCustomChallengesListAction,
  type SavingsChallengeState,
} from "@/lib/savings-challenge-actions";
import { parseCurrencyInput } from "@/lib/constants";
import { CurrencyValue } from "@/components/currency-value";
import { usePrivacyMode } from "@/components/privacy-context";
import { useModal } from "@/components/ui/custom-dialog-provider";

const WEEKS_IN_YEAR = 52;
const PRESET_TARGETS_6M = [1000, 2000, 3000, 5000, 6000, 10000];
const PRESET_DAYS_30D = [10, 15, 30, 60];

type CatalogTab = "all" | "active" | ChallengeTier | "personalizados";
type GridFilter = "all" | "pending" | "done";
type SelectedTarget =
  | { type: "preset"; id: SavingsChallengeId }
  | { type: "custom"; id: string }
  | null;

type PresetProgressEntry = {
  marked: Set<number>;
  markedDates: Record<string, string>;
  targetAmount: number | null;
  mode: SixMonthsMode | null;
  totalDays: number | null;
  updatedAt: string | null;
};

type PresetStore = Record<SavingsChallengeId, PresetProgressEntry>;

const ICON_COMPONENTS: Record<PresetChallengeConfig["iconKey"], React.ElementType> = {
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

function buildInitialPresetStore(): PresetStore {
  const store = {} as PresetStore;
  for (const ch of PRESET_CHALLENGES) {
    store[ch.id] = {
      marked: new Set(),
      markedDates: {},
      targetAmount: ch.id === "desafio_6_meses" ? 0 : null,
      mode: ch.id === "desafio_6_meses" ? "progressive" : null,
      totalDays: ch.id === "desafio_30_dias" ? 30 : null,
      updatedAt: null,
    };
  }
  return store;
}

function computePresetSummary(
  cfg: PresetChallengeConfig,
  entry: PresetProgressEntry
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
      started: markedCount > 0 || target > 0,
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
    const pct = ch.targetAmount > 0 ? Math.min(100, (saved / ch.targetAmount) * 100) : 0;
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
  const pct = ch.targetAmount > 0 ? Math.min(100, (saved / ch.targetAmount) * 100) : 0;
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

export default function DesafiosFinanceirosPage() {
  const { showConfirm, showAlert } = useModal();
  const { isPrivate } = usePrivacyMode();

  const [presetStore, setPresetStore] = useState<PresetStore>(buildInitialPresetStore);
  const [customChallenges, setCustomChallenges] = useState<CustomChallenge[]>([]);
  const [catalogTab, setCatalogTab] = useState<CatalogTab>("all");
  const [selected, setSelected] = useState<SelectedTarget>(null);

  // Controles internos da tela do desafio aberto
  const [filter, setFilter] = useState<GridFilter>("all");
  const [suggestedNum, setSuggestedNum] = useState<number | null>(null);
  const [showTips, setShowTips] = useState<boolean>(false);
  const [invert52Order, setInvert52Order] = useState<boolean>(false);
  const [customTarget6mInput, setCustomTarget6mInput] = useState<string>("");
  const [customDays30Input, setCustomDays30Input] = useState<string>("30");

  // Depósito livre (desafios personalizados no modo "free")
  const [freeDepositVal, setFreeDepositVal] = useState<string>("");
  const [freeDepositDate, setFreeDepositDate] = useState<string>(
    () => new Date().toISOString().split("T")[0]
  );
  const [freeDepositNote, setFreeDepositNote] = useState<string>("");

  // Modal Criar / Editar Desafio Personalizado
  const [customModalOpen, setCustomModalOpen] = useState<boolean>(false);
  const [editingCustomId, setEditingCustomId] = useState<string | null>(null);
  const [formTitle, setFormTitle] = useState<string>("");
  const [formTarget, setFormTarget] = useState<string>("");
  const [formMode, setFormMode] = useState<CustomChallengeMode>("free");
  const [formDepositAmt, setFormDepositAmt] = useState<string>("");
  const [formFrequency, setFormFrequency] = useState<CustomChallengeFrequency>("livre");
  const [formStartDate, setFormStartDate] = useState<string>("");
  const [formEndDate, setFormEndDate] = useState<string>("");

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
          marked: number[];
          markedDates: Record<string, string>;
          targetAmount?: number | null;
          mode?: SixMonthsMode | null;
          totalDays?: number | null;
        }
      >
    >
  >({});

  useEffect(() => {
    document.title = "Desafios Financeiros | Kamael Finance";
    let active = true;

    getAllChallengesBundleAction()
      .then(({ presets, custom }) => {
        if (!active) return;
        const nextStore = buildInitialPresetStore();
        for (const ch of PRESET_CHALLENGES) {
          const item: SavingsChallengeState | undefined = presets[ch.id];
          if (!item) continue;
          nextStore[ch.id] = {
            marked: new Set(item.marked || []),
            markedDates: item.markedDates || {},
            targetAmount:
              ch.id === "desafio_6_meses" ? Number(item.targetAmount || 0) : null,
            mode:
              ch.id === "desafio_6_meses"
                ? item.mode === "fixed"
                  ? "fixed"
                  : "progressive"
                : null,
            totalDays: ch.id === "desafio_30_dias" ? item.totalDays || 30 : null,
            updatedAt: item.updatedAt || null,
          };
        }
        setPresetStore(nextStore);
        setCustomChallenges(custom || []);

        const t6m = nextStore.desafio_6_meses.targetAmount || 0;
        setCustomTarget6mInput(
          t6m > 0
            ? t6m.toLocaleString("pt-BR", {
                minimumFractionDigits: Number.isInteger(t6m) ? 0 : 2,
                maximumFractionDigits: 2,
              })
            : ""
        );
        setCustomDays30Input(String(nextStore.desafio_30_dias.totalDays || 30));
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
    };
  }, []);

  // Persistência debounced para desafios prontos
  const persistPresetDebounced = useCallback(
    (
      challengeId: SavingsChallengeId,
      nextMarked: number[],
      nextDates: Record<string, string>,
      nextTargetAmount?: number | null,
      nextMode?: SixMonthsMode | null,
      nextTotalDays?: number | null
    ) => {
      latestPresetPayloadRef.current[challengeId] = {
        marked: nextMarked,
        markedDates: nextDates,
        targetAmount: nextTargetAmount,
        mode: nextMode,
        totalDays: nextTotalDays,
      };
      setSaving(true);

      const existing = saveTimersRef.current[challengeId];
      if (existing) clearTimeout(existing);

      saveTimersRef.current[challengeId] = setTimeout(async () => {
        const snapshot = latestPresetPayloadRef.current[challengeId];
        if (!snapshot) return;
        try {
          const res = await saveSavingsChallengeProgressAction({
            challengeId,
            marked: snapshot.marked,
            markedDates: snapshot.markedDates,
            targetAmount: snapshot.targetAmount,
            mode: snapshot.mode,
            totalDays: snapshot.totalDays,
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
        } catch {
          showAlert("Erro ao sincronizar o desafio.", { variant: "error" });
        } finally {
          setSaving(false);
        }
      }, 300);
    },
    [showAlert]
  );

  // Persistência imediata para desafios personalizados
  const persistCustomList = useCallback(
    async (nextList: CustomChallenge[]) => {
      setCustomChallenges(nextList);
      setSaving(true);
      try {
        const res = await saveCustomChallengesListAction(nextList);
        if (!res.success) {
          showAlert(res.error || "Erro ao salvar desafios personalizados.", {
            variant: "error",
          });
        }
      } catch {
        showAlert("Erro ao sincronizar desafio personalizado.", {
          variant: "error",
        });
      } finally {
        setSaving(false);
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

  // ── Handlers do Modal Personalizado ──
  const openCreateCustomModal = () => {
    setEditingCustomId(null);
    setFormTitle("");
    setFormTarget("");
    setFormMode("free");
    setFormDepositAmt("");
    setFormFrequency("livre");
    setFormStartDate(new Date().toISOString().split("T")[0]);
    setFormEndDate("");
    setCustomModalOpen(true);
  };

  const openEditCustomModal = (ch: CustomChallenge) => {
    setEditingCustomId(ch.id);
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
    setCustomModalOpen(true);
  };

  const handleSubmitCustomModal = async (e: React.FormEvent) => {
    e.preventDefault();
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
        showAlert("Informe o valor de cada depósito para gerar os quadradinhos.", {
          variant: "warning",
        });
        return;
      }
      depositAmount = Math.min(targetAmount, parsedDep);
    }

    const nowIso = new Date().toISOString();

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
              updatedAt: nowIso,
            }
          : c
      );
      setCustomModalOpen(false);
      await persistCustomList(nextList);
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
        marked: [],
        markedDates: {},
        deposits: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setCustomModalOpen(false);
      await persistCustomList([created, ...customChallenges]);
      openChallenge({ type: "custom", id: newId });
    }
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
    await persistCustomList(nextList);
  };

  // ── Contagens para os filtros do catálogo ──
  const activeCount = useMemo(() => {
    let count = 0;
    for (const ch of PRESET_CHALLENGES) {
      if (computePresetSummary(ch, presetStore[ch.id]).started) count += 1;
    }
    for (const c of customChallenges) {
      if (computeCustomSummary(c).started) count += 1;
    }
    return count;
  }, [presetStore, customChallenges]);

  const totalGuardadoGeral = useMemo(() => {
    let sum = 0;
    for (const ch of PRESET_CHALLENGES) {
      sum += computePresetSummary(ch, presetStore[ch.id]).saved;
    }
    for (const c of customChallenges) {
      sum += computeCustomSummary(c).saved;
    }
    return Number(sum.toFixed(2));
  }, [presetStore, customChallenges]);

  // ── Renderização de card do catálogo ──
  const renderPresetCard = (cfg: PresetChallengeConfig) => {
    const Icon = ICON_COMPONENTS[cfg.iconKey] || Trophy;
    const summary = computePresetSummary(cfg, presetStore[cfg.id]);
    const isSixMonthsUnset = cfg.kind === "six_months" && summary.goal === 0;

    return (
      <button
        key={cfg.id}
        type="button"
        onClick={() => openChallenge({ type: "preset", id: cfg.id })}
        className="group text-left bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/[0.2] rounded-xl p-4 flex flex-col justify-between gap-3 transition-all cursor-pointer"
      >
        <div className="space-y-1.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-md bg-slate-100 dark:bg-zinc-800/80 border border-slate-200/70 dark:border-white/[0.06] flex items-center justify-center text-slate-600 dark:text-zinc-300 shrink-0">
                <Icon className="w-3.5 h-3.5" />
              </div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 truncate">
                {cfg.title}
              </h3>
            </div>
            <span className="text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100 shrink-0">
              {isSixMonthsUnset ? (
                <span className="text-slate-400 dark:text-zinc-500 font-medium">
                  Você define
                </span>
              ) : (
                <CurrencyValue value={summary.goal} subtleCents={false} />
              )}
            </span>
          </div>

          <p className="text-xs text-slate-500 dark:text-zinc-400 line-clamp-1">
            {cfg.shortDesc}
          </p>
        </div>

        <div className="space-y-1.5 pt-1">
          <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                summary.completed
                  ? "bg-emerald-500"
                  : summary.markedCount > 0
                  ? "bg-emerald-600 dark:bg-emerald-500"
                  : "bg-transparent"
              }`}
              style={{ width: `${Math.min(100, summary.pct)}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400 tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              {summary.completed ? (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                    Concluído
                  </span>
                </>
              ) : summary.markedCount > 0 ? (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  <span>
                    <CurrencyValue value={summary.saved} subtleCents={false} /> guardados
                  </span>
                </>
              ) : (
                <span>
                  {summary.markedCount}/{summary.totalCount} marcados
                </span>
              )}
            </span>

            <span className="inline-flex items-center gap-0.5 text-slate-400 group-hover:text-slate-900 dark:group-hover:text-zinc-100 transition-colors">
              <span>{summary.markedCount > 0 ? `${Math.round(summary.pct)}%` : "Abrir"}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </div>
      </button>
    );
  };

  const renderCustomCard = (ch: CustomChallenge) => {
    const summary = computeCustomSummary(ch);
    return (
      <button
        key={ch.id}
        type="button"
        onClick={() => openChallenge({ type: "custom", id: ch.id })}
        className="group text-left bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/[0.2] rounded-xl p-4 flex flex-col justify-between gap-3 transition-all cursor-pointer"
      >
        <div className="space-y-1.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-md bg-slate-100 dark:bg-zinc-800/80 border border-slate-200/70 dark:border-white/[0.06] flex items-center justify-center text-slate-600 dark:text-zinc-300 shrink-0">
                <Sparkles className="w-3.5 h-3.5" />
              </div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 truncate">
                {ch.title}
              </h3>
            </div>
            <span className="text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100 shrink-0">
              <CurrencyValue value={ch.targetAmount} subtleCents={false} />
            </span>
          </div>

          <p className="text-xs text-slate-500 dark:text-zinc-400 line-clamp-1">
            {ch.mode === "fixed_grid" && ch.depositAmount
              ? `Grade de ${summary.totalCount}× ${formatCompactMoney(ch.depositAmount)} · ${FREQUENCY_LABELS[ch.frequency]}`
              : `Depósitos livres · ${FREQUENCY_LABELS[ch.frequency]}`}
          </p>
        </div>

        <div className="space-y-1.5 pt-1">
          <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-300"
              style={{ width: `${Math.min(100, summary.pct)}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400 tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              {summary.completed ? (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                    Concluído
                  </span>
                </>
              ) : summary.saved > 0 ? (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  <span>
                    <CurrencyValue value={summary.saved} subtleCents={false} /> guardados
                  </span>
                </>
              ) : (
                <span>
                  {ch.mode === "fixed_grid"
                    ? `0/${summary.totalCount} marcados`
                    : "Nenhum depósito ainda"}
                </span>
              )}
            </span>

            <span className="inline-flex items-center gap-0.5 text-slate-400 group-hover:text-slate-900 dark:group-hover:text-zinc-100 transition-colors">
              <span>{summary.saved > 0 ? `${Math.round(summary.pct)}%` : "Abrir"}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </div>
      </button>
    );
  };

  // ── VISÃO 2A: DESAFIO PRONTO ABERTO ──
  const renderPresetDetail = (cfg: PresetChallengeConfig) => {
    const entry = presetStore[cfg.id];
    const markedSet = entry.marked;
    const markedDates = entry.markedDates;
    const tierInfo = TIER_META[cfg.tier];

    const target6m = Math.max(0, Number(entry.targetAmount || 0));
    const mode6m: SixMonthsMode = entry.mode === "fixed" ? "fixed" : "progressive";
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
    const faltaGuardar = Number(Math.max(0, summary.goal - summary.saved).toFixed(2));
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
    const quadsPorSemana = (faltamCount / WEEKS_IN_YEAR).toFixed(1).replace(".", ",");

    const visibleSquares = allSquares.filter((sq) => {
      const checked = markedSet.has(sq.id);
      if (filter === "pending") return !checked;
      if (filter === "done") return checked;
      return true;
    });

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
      setPresetStore((prev) => ({
        ...prev,
        [cfg.id]: { ...prev[cfg.id], marked: nextSet, markedDates: nextDates },
      }));
      persistPresetDebounced(
        cfg.id,
        nextMarked,
        nextDates,
        cfg.id === "desafio_6_meses" ? target6m : null,
        cfg.id === "desafio_6_meses" ? mode6m : null,
        cfg.id === "desafio_30_dias" ? days30 : null
      );
    };

    const handleChange6mTarget = (newVal: number, rawStr?: string) => {
      const safeVal =
        newVal <= 0 ? 0 : Math.min(1000000, Math.round(newVal * 100) / 100);
      setPresetStore((prev) => ({
        ...prev,
        desafio_6_meses: { ...prev.desafio_6_meses, targetAmount: safeVal },
      }));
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
      const curMarked = Array.from(presetStore.desafio_6_meses.marked).sort(
        (a, b) => a - b
      );
      persistPresetDebounced(
        "desafio_6_meses",
        curMarked,
        presetStore.desafio_6_meses.markedDates,
        safeVal,
        mode6m,
        null
      );
    };

    const handleChange6mMode = (nextMode: SixMonthsMode) => {
      setPresetStore((prev) => ({
        ...prev,
        desafio_6_meses: { ...prev.desafio_6_meses, mode: nextMode },
      }));
      const curMarked = Array.from(presetStore.desafio_6_meses.marked).sort(
        (a, b) => a - b
      );
      persistPresetDebounced(
        "desafio_6_meses",
        curMarked,
        presetStore.desafio_6_meses.markedDates,
        target6m,
        nextMode,
        null
      );
    };

    const handleChange30dCount = (nextDays: number, rawStr?: string) => {
      const safeDays = Math.max(5, Math.min(120, Math.round(nextDays)));
      setPresetStore((prev) => ({
        ...prev,
        desafio_30_dias: { ...prev.desafio_30_dias, totalDays: safeDays },
      }));
      setCustomDays30Input(rawStr !== undefined ? rawStr : String(safeDays));
      const curMarked = Array.from(presetStore.desafio_30_dias.marked).sort(
        (a, b) => a - b
      );
      persistPresetDebounced(
        "desafio_30_dias",
        curMarked,
        presetStore.desafio_30_dias.markedDates,
        null,
        null,
        safeDays
      );
    };

    const handleSuggest = () => {
      const remaining = allSquares.filter((sq) => !markedSet.has(sq.id));
      if (remaining.length === 0) return;
      const pick = remaining[Math.floor(Math.random() * remaining.length)];
      setSuggestedNum(pick.id);
      if (filter === "done") setFilter("all");
      setTimeout(() => {
        document
          .getElementById(`challenge-cell-${cfg.id}-${pick.id}`)
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 40);
    };

    const handleReset = async () => {
      if (markedSet.size === 0) return;
      const confirmed = await showConfirm(
        `Deseja desmarcar tudo e reiniciar o ${cfg.title} do zero?`,
        {
          title: "Reiniciar desafio",
          variant: "danger",
          confirmText: "Sim, reiniciar",
        }
      );
      if (!confirmed) return;
      setPresetStore((prev) => ({
        ...prev,
        [cfg.id]: { ...prev[cfg.id], marked: new Set(), markedDates: {} },
      }));
      setSuggestedNum(null);
      persistPresetDebounced(
        cfg.id,
        [],
        {},
        cfg.id === "desafio_6_meses" ? target6m : null,
        cfg.id === "desafio_6_meses" ? mode6m : null,
        cfg.id === "desafio_30_dias" ? days30 : null
      );
    };

    const suggestedSquareObj =
      suggestedNum !== null
        ? allSquares.find((s) => s.id === suggestedNum && !markedSet.has(s.id))
        : null;

    return (
      <div className="space-y-5">
        {/* Topo do desafio aberto */}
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
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-zinc-50">
                {cfg.title}
              </h1>
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-zinc-400">
                <span className={`w-1.5 h-1.5 rounded-full ${tierInfo.dotClass}`} />
                <span>{tierInfo.label}</span>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-zinc-400 self-start sm:self-auto">
            {saving ? (
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Salvando...</span>
              </span>
            ) : entry.updatedAt ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                <CloudCheck className="w-3.5 h-3.5" />
                <span>Progresso salvo</span>
              </span>
            ) : null}
          </div>
        </div>

        {/* Banner de conquista 100% */}
        {summary.completed && (
          <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-500/30 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                  Parabéns! {cfg.title} concluído!
                </h2>
                <p className="text-xs text-emerald-700 dark:text-emerald-300/80 mt-0.5">
                  Você completou todos os {summary.totalCount} depósitos e acumulou{" "}
                  <CurrencyValue value={summary.goal} subtleCents={false} />.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleReset}
              className="px-3 py-1.5 rounded-md border border-emerald-300 dark:border-emerald-500/40 text-xs font-medium text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/40 transition-colors cursor-pointer self-start sm:self-auto"
            >
              Começar novo ciclo
            </button>
          </div>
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
                    handleChange6mTarget(parsed > 0 ? Math.min(1000000, parsed) : 0);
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
                Sugerimos começar por <strong>30 dias (R$ 465)</strong>, ou ajuste para 10, 15, 60 ou qualquer número de dias (5 a 120).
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
                    <span className={isSelected ? "opacity-75" : "text-slate-400 dark:text-zinc-500"}>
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
                      faltamCount === 1 ? "depósito restante" : "depósitos restantes"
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
                      {days30 <= 31 ? "Repetindo/mês" : `${annualCycles30d}x no ano`}:{" "}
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
                ) : cfg.id === "desafio_10k" || cfg.id === "desafio_100_depositos" ? (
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
                <strong className="font-semibold">Dica extra:</strong> {cfg.extraTip}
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
                  : `${cfg.title} — ${formatCompactMoney(summary.goal)}`}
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
                  <span>{invert52Order ? "Invertida (R$ 52 → R$ 1)" : "Inverter (R$ 52 → R$ 1)"}</span>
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
                  Clique em um dos valores sugeridos (como R$ 2.000) ou digite qualquer valor que quiser juntar em 6 meses para gerar as 24 semanas automaticamente.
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
                          {isPrivate ? "R$ •••••" : formatCompactMoney(mesObj.totalMes)}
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
                                    {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                                  </span>
                                  <span className="font-medium">Semana {sem.semana}</span>
                                  {isChecked && dateLabel && (
                                    <span className="text-[10px] opacity-65 tabular-nums hidden sm:inline">
                                      · {dateLabel}
                                    </span>
                                  )}
                                </div>
                                <span className="font-semibold tabular-nums">
                                  {isPrivate ? "R$ •••" : formatCompactMoney(sem.valor)}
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
                    id={`challenge-cell-${cfg.id}-${sq.id}`}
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
    const faltaGuardar = Number(Math.max(0, ch.targetAmount - summary.saved).toFixed(2));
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

    const handleToggleCustomSquare = async (sqId: number) => {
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
          ? { ...item, marked: nextMarked, markedDates: nextDates, updatedAt: new Date().toISOString() }
          : item
      );
      await persistCustomList(nextList);
    };

    const handleAddFreeDeposit = async (e: React.FormEvent) => {
      e.preventDefault();
      const amount = parseCurrencyInput(freeDepositVal);
      if (!amount || amount <= 0) {
        showAlert("Informe um valor válido para o depósito.", { variant: "warning" });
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
          ? { ...item, deposits: [newDep, ...item.deposits], updatedAt: new Date().toISOString() }
          : item
      );
      await persistCustomList(nextList);
    };

    const handleDeleteFreeDeposit = async (depId: string) => {
      const nextList = customChallenges.map((item) =>
        item.id === ch.id
          ? {
              ...item,
              deposits: item.deposits.filter((d) => d.id !== depId),
              updatedAt: new Date().toISOString(),
            }
          : item
      );
      await persistCustomList(nextList);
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
          ? { ...item, marked: [], markedDates: {}, deposits: [], updatedAt: new Date().toISOString() }
          : item
      );
      await persistCustomList(nextList);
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
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-zinc-50">
                {ch.title}
              </h1>
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-zinc-400">
                <span className="w-1.5 h-1.5 rounded-full bg-violet-500" />
                <span>Personalizado · {FREQUENCY_LABELS[ch.frequency]}</span>
              </span>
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
            <button
              type="button"
              onClick={() => openEditCustomModal(ch)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-xs font-medium text-slate-700 dark:text-zinc-200 cursor-pointer transition-colors"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Editar</span>
            </button>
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
          <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-500/30 rounded-xl p-4 sm:p-5 flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                Meta batida! Parabéns por concluir &quot;{ch.title}&quot;!
              </h2>
              <p className="text-xs text-emerald-700 dark:text-emerald-300/80 mt-0.5">
                Você já acumulou <CurrencyValue value={summary.saved} subtleCents={false} /> da meta de{" "}
                <CurrencyValue value={ch.targetAmount} subtleCents={false} />.
              </p>
            </div>
          </div>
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
                Meta: <CurrencyValue value={ch.targetAmount} subtleCents={false} />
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
                {faltaGuardar <= 0 ? "Objetivo alcançado!" : "Guarde no seu ritmo"}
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
                  {" "}/ {summary.totalCount}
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
                      { id: "pending", label: `Faltam (${gridSquares.length - summary.markedCount})` },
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
                const dateLabel = formatShortBRDate(ch.markedDates[String(sq.id)]);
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
                  Guarde qualquer valor quando puder e registre aqui para acompanhar sua evolução.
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

            {/* Form rápido para registrar depósito livre */}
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

            {/* Histórico de depósitos */}
            {ch.deposits.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400 dark:text-zinc-500 border border-dashed border-slate-200 dark:border-white/[0.08] rounded-lg">
                Nenhum depósito registrado ainda. Comece guardando qualquer quantia acima!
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
  const activeCustomObj =
    selected?.type === "custom"
      ? customChallenges.find((c) => c.id === selected.id) || null
      : null;

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#09090b] px-4 py-6 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto pb-12">
        {loading ? (
          <div className="py-24 flex flex-col items-center justify-center gap-2 text-slate-400 dark:text-zinc-500 text-xs">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>Carregando desafios financeiros...</span>
          </div>
        ) : activePresetCfg ? (
          renderPresetDetail(activePresetCfg)
        ) : activeCustomObj ? (
          renderCustomDetail(activeCustomObj)
        ) : (
          /* ── VISÃO 1: CATÁLOGO CATEGORIZADO ───────────────────────────── */
          <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-zinc-50">
                  Desafios financeiros
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 mt-0.5">
                  Escolha um desafio pelo seu nível ou crie o seu próprio — sem obrigação diária, no seu ritmo.
                </p>
              </div>

              <div className="flex items-center gap-3 self-start sm:self-auto">
                {totalGuardadoGeral > 0 && (
                  <div className="text-right hidden sm:block">
                    <span className="text-[11px] text-slate-400 dark:text-zinc-500 block">
                      Total nos desafios
                    </span>
                    <span className="text-sm font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      <CurrencyValue value={totalGuardadoGeral} subtleCents={false} />
                    </span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={openCreateCustomModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-xs font-medium transition-colors cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Novo desafio</span>
                </button>
              </div>
            </div>

            {/* Filtros por categoria (limpos e sem barra de rolagem feia) */}
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "all", label: "Todos", count: PRESET_CHALLENGES.length + customChallenges.length },
                  ...(activeCount > 0
                    ? [{ id: "active" as const, label: "Em andamento", count: activeCount }]
                    : []),
                  { id: "iniciante", label: "Iniciante", count: PRESET_CHALLENGES.filter((c) => c.tier === "iniciante").length },
                  { id: "intermediario", label: "Intermediário", count: PRESET_CHALLENGES.filter((c) => c.tier === "intermediario").length },
                  { id: "avancado", label: "Avançado", count: PRESET_CHALLENGES.filter((c) => c.tier === "avancado").length },
                  { id: "personalizados", label: "Personalizados", count: customChallenges.length },
                ] as const
              ).map((tab) => {
                const active = catalogTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCatalogTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      active
                        ? "bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100"
                        : "bg-white dark:bg-zinc-900/70 text-slate-600 dark:text-zinc-300 border-slate-200 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-zinc-800/70"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className={`tabular-nums ${active ? "opacity-75" : "text-slate-400 dark:text-zinc-500"}`}>
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Conteúdo filtrado */}
            {catalogTab === "active" ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {customChallenges
                    .filter((c) => computeCustomSummary(c).started)
                    .map(renderCustomCard)}
                  {PRESET_CHALLENGES.filter(
                    (c) => computePresetSummary(c, presetStore[c.id]).started
                  ).map(renderPresetCard)}
                </div>
              </div>
            ) : catalogTab === "personalizados" ? (
              <div className="space-y-3">
                {customChallenges.length === 0 ? (
                  <div className="bg-white dark:bg-zinc-900/70 border border-dashed border-slate-200 dark:border-white/[0.1] rounded-xl p-10 text-center space-y-3">
                    <Sparkles className="w-7 h-7 text-slate-400 dark:text-zinc-500 mx-auto" />
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                        Crie seu próprio desafio financeiro
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 max-w-md mx-auto">
                        Defina o nome, valor da meta e escolha se prefere fazer depósitos livres ou uma grade de checkboxes com valor fixo.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={openCreateCustomModal}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-xs font-medium cursor-pointer transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Criar primeiro desafio</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {customChallenges.map(renderCustomCard)}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-7">
                {/* Personalizados no topo quando "Todos" e existir algum */}
                {catalogTab === "all" && customChallenges.length > 0 && (
                  <section className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-violet-500" />
                        <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                          Meus desafios personalizados
                        </h2>
                      </div>
                      <span className="text-xs text-slate-400 dark:text-zinc-500">
                        Criados por você
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                      {customChallenges.map(renderCustomCard)}
                    </div>
                  </section>
                )}

                {(["iniciante", "intermediario", "avancado"] as ChallengeTier[])
                  .filter((tier) => catalogTab === "all" || catalogTab === tier)
                  .map((tier) => {
                    const meta = TIER_META[tier];
                    const items = PRESET_CHALLENGES.filter((c) => c.tier === tier);
                    return (
                      <section key={tier} className="space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                          <div className="flex items-center gap-2">
                            <span className={`w-2 h-2 rounded-full ${meta.dotClass}`} />
                            <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                              {meta.label}
                            </h2>
                            <span className="text-xs font-medium text-slate-400 dark:text-zinc-500 tabular-nums">
                              · {meta.range}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-zinc-400">
                            {meta.description}
                          </p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                          {items.map(renderPresetCard)}
                        </div>
                      </section>
                    );
                  })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── MODAL CRIAR / EDITAR DESAFIO PERSONALIZADO ──────────────────── */}
      {customModalOpen && (
        <div
          onClick={() => setCustomModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl w-full max-w-md p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 max-h-[92vh] overflow-y-auto space-y-5 text-slate-900 dark:text-zinc-100"
          >
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mt-1 sm:hidden" />

            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.08]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-50">
                {editingCustomId ? "Editar desafio" : "Criar desafio personalizado"}
              </h3>
              <button
                type="button"
                onClick={() => setCustomModalOpen(false)}
                className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitCustomModal} className="space-y-4">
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
                      setFormFrequency(e.target.value as CustomChallengeFrequency)
                    }
                    className="w-full rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-2.5 py-2 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400 cursor-pointer"
                  >
                    {(Object.keys(FREQUENCY_LABELS) as CustomChallengeFrequency[]).map(
                      (k) => (
                        <option key={k} value={k}>
                          {FREQUENCY_LABELS[k]}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>

              {/* Modo: Depósitos livres vs Grade de checkboxes */}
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
                      setFormDepositAmt(e.target.value.replace(/[^0-9.,]/g, ""))
                    }
                    placeholder="Ex: 50,00"
                    className="w-full rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400"
                  />
                  {modalPreviewCount !== null && (
                    <p className="text-[11px] text-emerald-600 dark:text-emerald-400">
                      Serão gerados {modalPreviewCount}{" "}
                      {modalPreviewCount === 1 ? "quadradinho" : "quadradinhos"} para marcar.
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

              <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setCustomModalOpen(false)}
                  className="flex-1 py-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-xs font-medium cursor-pointer"
                >
                  {editingCustomId ? "Salvar alterações" : "Criar desafio"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
