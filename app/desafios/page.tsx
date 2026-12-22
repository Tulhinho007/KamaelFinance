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
  ChevronDown,
} from "lucide-react";
import {
  getAllSavingsChallengesProgressAction,
  saveSavingsChallengeProgressAction,
  type SavingsChallengeId,
} from "@/lib/savings-challenge-actions";
import { CurrencyValue } from "@/components/currency-value";
import { usePrivacyMode } from "@/components/privacy-context";
import { useModal } from "@/components/ui/custom-dialog-provider";

const WEEKS_IN_YEAR = 52;

type GridFilter = "all" | "pending" | "done";

interface ChallengeConfig {
  id: SavingsChallengeId;
  title: string;
  shortLabel: string;
  totalSquares: number;
  totalGoalAmount: number;
  gridTitle: string;
  gridSubtitle: string;
  paceSubtitle: string;
  howItWorks: string[];
  extraTip: string;
  icon: React.ElementType;
}

const CHALLENGES: ChallengeConfig[] = [
  {
    id: "desafio_10k",
    title: "Desafio 10 Mil",
    shortLabel: "Desafio 10 Mil",
    totalSquares: 141,
    totalGoalAmount: (141 * 142) / 2, // R$ 10.011
    gridTitle: "Grade do Desafio 10 Mil — R$ 1 a R$ 141",
    gridSubtitle:
      "Clique em qualquer quadradinho ao guardar o valor correspondente para pintar de verde.",
    paceSubtitle: "Prazo sugerido: 1 ano (52 semanas)",
    howItWorks: [
      "Escolha um valor disponível de R$ 1 a R$ 141 sempre que separar dinheiro e marque o quadradinho.",
      "Não precisa seguir a ordem: nos dias apertados marque valores menores e, quando entrar dinheiro extra, elimine os maiores.",
    ],
    extraTip:
      "Guarde os depósitos em uma caixinha ou CDB de liquidez diária — com os juros, você fecha o desafio com ainda mais que R$ 10.011,00.",
    icon: Trophy,
  },
  {
    id: "desafio_100_depositos",
    title: "Desafio dos 100 Depósitos",
    shortLabel: "Desafio dos 100 Depósitos",
    totalSquares: 100,
    totalGoalAmount: (100 * 101) / 2, // R$ 5.050
    gridTitle: "Grade dos 100 Depósitos — R$ 1 a R$ 100",
    gridSubtitle:
      "Junte R$ 5.050,00 sem sentir tanto no bolso: escolha qualquer número, transfira o valor em reais e marque.",
    paceSubtitle: "No seu ritmo (diário, semanal ou quando sobrar)",
    howItWorks: [
      "Você escolhe a frequência que fizer sentido: todo dia, toda semana ou sempre que sobrar um dinheiro.",
      "A cada depósito, escolha um número da tabela, transfira esse valor em reais (ex: escolheu o 37, guarda R$ 37) e marque.",
      "Não precisa ir na ordem de 1 a 100: nos dias de aperto risque os menores (1 a 10); quando cair salário ou dinheiro extra, aproveite para eliminar os maiores (80, 90, 100).",
    ],
    extraTip:
      "Guarde esse dinheiro em uma conta que renda diariamente (como uma caixinha ou CDB de liquidez diária) — no final do desafio, você ainda vai ter um pouco mais que os R$ 5.050,00 por causa dos juros.",
    icon: PiggyBank,
  },
];

type ProgressStore = Record<
  SavingsChallengeId,
  {
    marked: Set<number>;
    markedDates: Record<string, string>;
    updatedAt: string | null;
  }
>;

function formatShortBRDate(isoDate?: string): string {
  if (!isoDate) return "";
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export default function DesafiosFinanceirosPage() {
  const { showConfirm, showAlert } = useModal();
  const { isPrivate } = usePrivacyMode();

  const [activeId, setActiveId] = useState<SavingsChallengeId>("desafio_10k");
  const [store, setStore] = useState<ProgressStore>({
    desafio_10k: { marked: new Set(), markedDates: {}, updatedAt: null },
    desafio_100_depositos: { marked: new Set(), markedDates: {}, updatedAt: null },
  });
  const [filter, setFilter] = useState<GridFilter>("all");
  const [suggestedNum, setSuggestedNum] = useState<number | null>(null);
  const [showTips, setShowTips] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);

  const saveTimersRef = useRef<
    Partial<Record<SavingsChallengeId, ReturnType<typeof setTimeout>>>
  >({});
  const latestPayloadRef = useRef<
    Record<SavingsChallengeId, { marked: number[]; markedDates: Record<string, string> }>
  >({
    desafio_10k: { marked: [], markedDates: {} },
    desafio_100_depositos: { marked: [], markedDates: {} },
  });

  useEffect(() => {
    document.title = "Desafios Financeiros | Kamael Finance";
    let active = true;

    getAllSavingsChallengesProgressAction()
      .then((all) => {
        if (!active) return;
        const nextStore: ProgressStore = {
          desafio_10k: {
            marked: new Set(all.desafio_10k?.marked || []),
            markedDates: all.desafio_10k?.markedDates || {},
            updatedAt: all.desafio_10k?.updatedAt || null,
          },
          desafio_100_depositos: {
            marked: new Set(all.desafio_100_depositos?.marked || []),
            markedDates: all.desafio_100_depositos?.markedDates || {},
            updatedAt: all.desafio_100_depositos?.updatedAt || null,
          },
        };
        setStore(nextStore);
        latestPayloadRef.current = {
          desafio_10k: {
            marked: all.desafio_10k?.marked || [],
            markedDates: all.desafio_10k?.markedDates || {},
          },
          desafio_100_depositos: {
            marked: all.desafio_100_depositos?.marked || [],
            markedDates: all.desafio_100_depositos?.markedDates || {},
          },
        };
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

  const activeChallenge = useMemo(
    () => CHALLENGES.find((c) => c.id === activeId) || CHALLENGES[0],
    [activeId]
  );

  const activeProgress = store[activeChallenge.id];
  const markedSet = activeProgress.marked;
  const markedDates = activeProgress.markedDates;

  const allNumbers = useMemo(
    () =>
      Array.from({ length: activeChallenge.totalSquares }, (_, i) => i + 1),
    [activeChallenge.totalSquares]
  );

  const persistDebounced = useCallback(
    (
      challengeId: SavingsChallengeId,
      nextMarked: number[],
      nextDates: Record<string, string>
    ) => {
      latestPayloadRef.current[challengeId] = {
        marked: nextMarked,
        markedDates: nextDates,
      };
      setSaving(true);

      const existingTimer = saveTimersRef.current[challengeId];
      if (existingTimer) clearTimeout(existingTimer);

      saveTimersRef.current[challengeId] = setTimeout(async () => {
        const snapshot = latestPayloadRef.current[challengeId];
        try {
          const res = await saveSavingsChallengeProgressAction({
            challengeId,
            marked: snapshot.marked,
            markedDates: snapshot.markedDates,
          });
          if (!res.success) {
            showAlert(res.error || "Não foi possível salvar seu progresso.", {
              variant: "error",
            });
          } else {
            setStore((prev) => ({
              ...prev,
              [challengeId]: {
                ...prev[challengeId],
                updatedAt: new Date().toISOString(),
              },
            }));
          }
        } catch {
          showAlert("Erro ao sincronizar o desafio com o servidor.", {
            variant: "error",
          });
        } finally {
          setSaving(false);
        }
      }, 350);
    },
    [showAlert]
  );

  const handleSelectChallenge = (id: SavingsChallengeId) => {
    setActiveId(id);
    setFilter("all");
    setSuggestedNum(null);
  };

  const handleToggleSquare = (num: number) => {
    const todayStr = new Date().toISOString().split("T")[0];
    const nextSet = new Set(markedSet);
    const nextDates = { ...markedDates };

    if (nextSet.has(num)) {
      nextSet.delete(num);
      delete nextDates[String(num)];
    } else {
      nextSet.add(num);
      nextDates[String(num)] = todayStr;
      if (suggestedNum === num) {
        setSuggestedNum(null);
      }
    }

    const nextMarked = Array.from(nextSet).sort((a, b) => a - b);
    setStore((prev) => ({
      ...prev,
      [activeChallenge.id]: {
        ...prev[activeChallenge.id],
        marked: nextSet,
        markedDates: nextDates,
      },
    }));
    persistDebounced(activeChallenge.id, nextMarked, nextDates);
  };

  const handleSuggestRandom = () => {
    const remaining = allNumbers.filter((n) => !markedSet.has(n));
    if (remaining.length === 0) return;
    const pick = remaining[Math.floor(Math.random() * remaining.length)];
    setSuggestedNum(pick);
    if (filter === "done") {
      setFilter("all");
    }
    setTimeout(() => {
      const el = document.getElementById(`challenge-cell-${activeChallenge.id}-${pick}`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 40);
  };

  const handleResetChallenge = async () => {
    if (markedSet.size === 0) return;
    const confirmed = await showConfirm(
      `Deseja desmarcar todos os quadradinhos e reiniciar o ${activeChallenge.title} do zero?`,
      {
        title: "Reiniciar desafio",
        variant: "danger",
        confirmText: "Sim, reiniciar",
      }
    );
    if (!confirmed) return;

    setStore((prev) => ({
      ...prev,
      [activeChallenge.id]: {
        ...prev[activeChallenge.id],
        marked: new Set(),
        markedDates: {},
      },
    }));
    setSuggestedNum(null);
    persistDebounced(activeChallenge.id, [], {});
  };

  const stats = useMemo(() => {
    let totalGuardado = 0;
    markedSet.forEach((n) => {
      totalGuardado += n;
    });
    const faltaGuardar = Math.max(
      0,
      activeChallenge.totalGoalAmount - totalGuardado
    );
    const progressoPct = (totalGuardado / activeChallenge.totalGoalAmount) * 100;
    const marcadosCount = markedSet.size;
    const faltamCount = activeChallenge.totalSquares - marcadosCount;
    const valorPorSemana = Math.round(faltaGuardar / WEEKS_IN_YEAR);
    const quadsPorSemana = (faltamCount / WEEKS_IN_YEAR)
      .toFixed(1)
      .replace(".", ",");

    return {
      totalGuardado,
      faltaGuardar,
      progressoPct,
      marcadosCount,
      faltamCount,
      valorPorSemana,
      quadsPorSemana,
      isCompleted: marcadosCount === activeChallenge.totalSquares,
    };
  }, [markedSet, activeChallenge]);

  const visibleNumbers = useMemo(() => {
    if (filter === "pending") return allNumbers.filter((n) => !markedSet.has(n));
    if (filter === "done") return allNumbers.filter((n) => markedSet.has(n));
    return allNumbers;
  }, [filter, allNumbers, markedSet]);

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#09090b] px-4 py-6 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto space-y-5 pb-12">
        {/* ── 1. CABEÇALHO LIMPO ─────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-zinc-50">
              Desafios financeiros
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 mt-0.5">
              Marque cada valor assim que guardar o dinheiro e acompanhe sua evolução até bater a meta.
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto text-xs text-slate-500 dark:text-zinc-400">
            {saving ? (
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Salvando...</span>
              </span>
            ) : activeProgress.updatedAt ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                <CloudCheck className="w-3.5 h-3.5" />
                <span>Progresso salvo</span>
              </span>
            ) : null}
          </div>
        </div>

        {/* ── 2. SELETOR DE DESAFIOS ─────────────────────────────────────── */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {CHALLENGES.map((ch) => {
            const Icon = ch.icon;
            const isSelected = activeId === ch.id;
            const count = store[ch.id].marked.size;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => handleSelectChallenge(ch.id)}
                className={`shrink-0 inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100"
                    : "bg-white dark:bg-zinc-900/70 text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-zinc-800/70"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{ch.shortLabel}</span>
                <span
                  className={`tabular-nums ${
                    isSelected ? "opacity-75" : "text-slate-400 dark:text-zinc-500"
                  }`}
                >
                  ({count}/{ch.totalSquares})
                </span>
              </button>
            );
          })}

          <span className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-dashed border-slate-200 dark:border-white/[0.1] text-slate-400 dark:text-zinc-500">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Novos desafios em breve</span>
          </span>
        </div>

        {/* ── BANNER DE CONQUISTA 100% ───────────────────────────────────── */}
        {stats.isCompleted && (
          <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-500/30 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                  Parabéns! {activeChallenge.title} concluído!
                </h2>
                <p className="text-xs text-emerald-700 dark:text-emerald-300/80 mt-0.5">
                  Você marcou todos os {activeChallenge.totalSquares} quadradinhos e acumulou{" "}
                  <CurrencyValue value={activeChallenge.totalGoalAmount} subtleCents={false} />.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleResetChallenge}
              className="px-3 py-1.5 rounded-md border border-emerald-300 dark:border-emerald-500/40 text-xs font-medium text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/40 transition-colors cursor-pointer self-start sm:self-auto"
            >
              Começar novo ciclo
            </button>
          </div>
        )}

        {/* ── 3. OS 4 CARDS DE RESUMO (ALINHADOS PELA MESMA BASE) ────────── */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 flex flex-col">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
              Total guardado
            </span>
            <p className="text-2xl font-semibold text-emerald-600 dark:text-emerald-400 tracking-tight mt-2">
              <CurrencyValue value={stats.totalGuardado} subtleCents={false} />
            </p>
            <div className="mt-auto pt-3">
              <p className="text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                Meta total:{" "}
                <CurrencyValue
                  value={activeChallenge.totalGoalAmount}
                  subtleCents={false}
                />
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 flex flex-col">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
              Falta guardar
            </span>
            <p className="text-2xl font-semibold text-slate-900 dark:text-zinc-50 tracking-tight mt-2">
              <CurrencyValue value={stats.faltaGuardar} subtleCents={false} />
            </p>
            <div className="mt-auto pt-3">
              <p className="text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                {stats.faltamCount === 0
                  ? "Meta totalmente alcançada"
                  : `${stats.faltamCount} ${
                      stats.faltamCount === 1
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
              {stats.progressoPct.toFixed(1).replace(".", ",")}%
            </p>
            <div className="mt-auto pt-3 space-y-1.5">
              <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-300"
                  style={{ width: `${Math.min(100, stats.progressoPct)}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-400 dark:text-zinc-500">
                {activeChallenge.paceSubtitle}
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 flex flex-col">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
              Quadradinhos e meta (1 ano)
            </span>
            <p className="text-2xl font-semibold text-slate-900 dark:text-zinc-50 tracking-tight tabular-nums mt-2">
              {stats.marcadosCount}{" "}
              <span className="text-base font-medium text-slate-400 dark:text-zinc-500">
                / {activeChallenge.totalSquares}
              </span>
            </p>
            <div className="mt-auto pt-3">
              <p className="text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                {stats.faltamCount === 0
                  ? "100% concluído"
                  : isPrivate
                  ? `Meta 1 ano: R$ •••/sem (${stats.quadsPorSemana} quad./sem)`
                  : `Meta 1 ano: R$ ${stats.valorPorSemana.toLocaleString("pt-BR")}/sem (${stats.quadsPorSemana} quad./sem)`}
              </p>
            </div>
          </div>
        </div>

        {/* ── 3.5. COMO FUNCIONA + DICA EXTRA (COLAPSÁVEL PARA ZERO POLUIÇÃO) */}
        <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowTips((v) => !v)}
            className="w-full px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-zinc-800/40 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Lightbulb className="w-4 h-4 text-amber-500 shrink-0" />
              <span className="text-xs font-semibold text-slate-800 dark:text-zinc-100">
                Como funciona o {activeChallenge.title} e dica para render mais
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
                {activeChallenge.howItWorks.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ul>
              <div className="p-3 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-500/25 text-emerald-900 dark:text-emerald-200 leading-relaxed">
                <strong className="font-semibold">Dica extra:</strong>{" "}
                {activeChallenge.extraTip}
              </div>
            </div>
          )}
        </div>

        {/* ── 4. GRADE INTERATIVA DO DESAFIO ─────────────────────────────── */}
        <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-4 sm:p-6 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-zinc-100">
                {activeChallenge.gridTitle}
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                {activeChallenge.gridSubtitle}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.08] rounded-lg text-xs">
                {(
                  [
                    { id: "all", label: `Todos (${activeChallenge.totalSquares})` },
                    { id: "pending", label: `Faltam (${stats.faltamCount})` },
                    { id: "done", label: `Guardados (${stats.marcadosCount})` },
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

              {stats.faltamCount > 0 && (
                <button
                  type="button"
                  onClick={handleSuggestRandom}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-xs font-medium text-slate-700 dark:text-zinc-200 transition-colors cursor-pointer"
                  title="Sortear um valor pendente para guardar hoje"
                >
                  <Shuffle className="w-3.5 h-3.5 text-slate-500 dark:text-zinc-400" />
                  <span>Sortear valor</span>
                </button>
              )}

              {stats.marcadosCount > 0 && (
                <button
                  type="button"
                  onClick={handleResetChallenge}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-600 dark:bg-zinc-900 dark:hover:bg-rose-950/40 dark:hover:border-rose-500/30 dark:hover:text-rose-400 text-xs font-medium text-slate-500 dark:text-zinc-400 transition-colors cursor-pointer"
                  title="Zerar marcações do desafio"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Zerar</span>
                </button>
              )}
            </div>
          </div>

          {suggestedNum !== null && !markedSet.has(suggestedNum) && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-500/30 text-xs">
              <span className="text-amber-900 dark:text-amber-200">
                Valor sorteado para hoje:{" "}
                <strong className="font-semibold tabular-nums">
                  R$ {suggestedNum}
                </strong>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleToggleSquare(suggestedNum)}
                  className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-medium transition-colors cursor-pointer"
                >
                  Marcar R$ {suggestedNum} como guardado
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

          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-400 dark:text-zinc-500 text-xs">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Carregando grade do desafio...</span>
            </div>
          ) : visibleNumbers.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-zinc-400">
              {filter === "done"
                ? "Nenhum quadradinho marcado ainda. Clique em um valor para começar!"
                : "Todos os quadradinhos já foram marcados!"}
            </div>
          ) : (
            <div className="grid grid-cols-5 sm:grid-cols-7 md:grid-cols-10 gap-1.5 sm:gap-2">
              {visibleNumbers.map((num) => {
                const isChecked = markedSet.has(num);
                const isSuggested = suggestedNum === num && !isChecked;
                const dateLabel = formatShortBRDate(markedDates[String(num)]);

                return (
                  <button
                    key={num}
                    id={`challenge-cell-${activeChallenge.id}-${num}`}
                    type="button"
                    role="checkbox"
                    aria-checked={isChecked}
                    onClick={() => handleToggleSquare(num)}
                    title={
                      isChecked
                        ? `R$ ${num} guardado${dateLabel ? ` em ${dateLabel}` : ""} — clique para desmarcar`
                        : `Marcar R$ ${num} como guardado`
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
                      R$ {num}
                    </span>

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
    </div>
  );
}
