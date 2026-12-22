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
  ArrowDownUp,
  ChevronDown,
} from "lucide-react";
import {
  getAllSavingsChallengesProgressAction,
  saveSavingsChallengeProgressAction,
  type SavingsChallengeId,
  type SixMonthsMode,
} from "@/lib/savings-challenge-actions";
import { parseCurrencyInput } from "@/lib/constants";
import { CurrencyValue } from "@/components/currency-value";
import { usePrivacyMode } from "@/components/privacy-context";
import { useModal } from "@/components/ui/custom-dialog-provider";

const WEEKS_IN_YEAR = 52;

type GridFilter = "all" | "pending" | "done";

interface MesDesafio6Meses {
  mes: number;
  semanas: { id: number; semana: number; valor: number }[];
  totalMes: number;
}

// Matriz base proporcional à tabela original (Total = R$ 2.000,00)
const BASE_DESAFIO_6M = [
  [80, 55, 80, 55],
  [85, 65, 85, 65],
  [95, 65, 95, 65],
  [105, 60, 105, 60],
  [115, 70, 115, 70],
  [130, 75, 130, 75],
];
const TOTAL_BASE_6M = 2000;
const PRESET_TARGETS_6M = [1000, 2000, 3000, 5000, 6000, 10000];
const PRESET_DAYS_30D = [10, 15, 30, 60];

function calcularTotalDiario(totalDias: number): number {
  return (totalDias * (totalDias + 1)) / 2;
}

function gerarDesafio6Meses(
  metaTotal: number,
  mode: SixMonthsMode = "progressive"
): MesDesafio6Meses[] {
  const safeMeta = Math.max(100, Math.min(1000000, metaTotal || TOTAL_BASE_6M));

  if (mode === "fixed") {
    const totalWeeks = 24;
    const baseWeek = Number((safeMeta / totalWeeks).toFixed(2));
    let somaAcumulada = 0;

    const resultado: MesDesafio6Meses[] = Array.from({ length: 6 }, (_, mIdx) => {
      const valores = [baseWeek, baseWeek, baseWeek, baseWeek];
      const totalMes = Number(valores.reduce((acc, v) => acc + v, 0).toFixed(2));
      somaAcumulada = Number((somaAcumulada + totalMes).toFixed(2));
      return {
        mes: mIdx + 1,
        semanas: valores.map((valor, sIdx) => ({
          id: mIdx * 4 + sIdx + 1,
          semana: sIdx + 1,
          valor,
        })),
        totalMes,
      };
    });

    const diferenca = Number((safeMeta - somaAcumulada).toFixed(2));
    if (diferenca !== 0) {
      const ultimoMes = resultado[resultado.length - 1];
      ultimoMes.semanas[3].valor = Number(
        (ultimoMes.semanas[3].valor + diferenca).toFixed(2)
      );
      ultimoMes.totalMes = Number((ultimoMes.totalMes + diferenca).toFixed(2));
    }

    return resultado;
  }

  const useIntegers = Number.isInteger(safeMeta) && safeMeta >= 200;
  const fator = safeMeta / TOTAL_BASE_6M;
  let somaAcumulada = 0;

  const resultado: MesDesafio6Meses[] = BASE_DESAFIO_6M.map((semanasBase, mIdx) => {
    const valores = semanasBase.map((valor) =>
      useIntegers ? Math.round(valor * fator) : Number((valor * fator).toFixed(2))
    );
    const totalMes = Number(valores.reduce((acc, v) => acc + v, 0).toFixed(2));
    somaAcumulada = Number((somaAcumulada + totalMes).toFixed(2));

    return {
      mes: mIdx + 1,
      semanas: valores.map((valor, sIdx) => ({
        id: mIdx * 4 + sIdx + 1, // 1..24
        semana: sIdx + 1,
        valor,
      })),
      totalMes,
    };
  });

  // Ajuste fino na última semana do 6º mês para a soma fechar 100% exata com a meta
  const diferenca = Number((safeMeta - somaAcumulada).toFixed(2));
  if (diferenca !== 0) {
    const ultimoMes = resultado[resultado.length - 1];
    ultimoMes.semanas[3].valor = Number(
      (ultimoMes.semanas[3].valor + diferenca).toFixed(2)
    );
    ultimoMes.totalMes = Number((ultimoMes.totalMes + diferenca).toFixed(2));
  }

  return resultado;
}

interface ChallengeConfig {
  id: SavingsChallengeId;
  title: string;
  shortLabel: string;
  kind: "grid" | "six_months";
  totalSquares: number;
  fixedGoalAmount?: number;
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
    kind: "grid",
    totalSquares: 141,
    fixedGoalAmount: (141 * 142) / 2, // R$ 10.011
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
    kind: "grid",
    totalSquares: 100,
    fixedGoalAmount: (100 * 101) / 2, // R$ 5.050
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
  {
    id: "desafio_6_meses",
    title: "Desafio dos 6 meses",
    shortLabel: "Desafio dos 6 meses",
    kind: "six_months",
    totalSquares: 24,
    gridTitle: "Cronograma progressivo — 6 meses (4 semanas por mês)",
    gridSubtitle:
      "Escolha o valor que deseja juntar em 6 meses e marque cada semana conforme fizer os depósitos.",
    paceSubtitle: "6 meses · 4 depósitos por mês (24 semanas)",
    howItWorks: [
      "O objetivo é juntar o valor total escolhido ao longo de 6 meses, fazendo 4 depósitos por mês (um por semana).",
      "Os valores aumentam gradualmente a cada mês para criar o hábito aos poucos e alternam entre semanas mais pesadas (1ª e 3ª) e mais leves (2ª e 4ª).",
      "Assim você não sobrecarrega o orçamento em um único momento do mês e chega ao final com a meta batida.",
    ],
    extraTip:
      "Deixando os depósitos em uma caixinha ou CDB de liquidez diária, os juros compostos dos 6 meses garantem um bônus acima da meta escolhida.",
    icon: CalendarRange,
  },
  {
    id: "desafio_52_semanas",
    title: "Desafio das 52 semanas",
    shortLabel: "52 semanas",
    kind: "grid",
    totalSquares: 52,
    fixedGoalAmount: (52 * 53) / 2, // R$ 1.378
    gridTitle: "Grade das 52 semanas — R$ 1 a R$ 52 (Total: R$ 1.378)",
    gridSubtitle:
      "Guarde R$ 1 na 1ª semana, R$ 2 na 2ª e assim por diante até R$ 52 na 52ª semana. Você também pode inverter a ordem para começar pelos valores maiores.",
    paceSubtitle: "1 ano completo (1 depósito por semana)",
    howItWorks: [
      "Na 1ª semana você guarda R$ 1, na 2ª semana guarda R$ 2, na 3ª guarda R$ 3 e assim por diante até R$ 52 na última semana, acumulando R$ 1.378,00 em 1 ano.",
      "Dica de ouro: use o botão 'Ordem invertida (R$ 52 → R$ 1)' para começar pelos valores mais altos no início do ano e chegar em dezembro guardando apenas trocados, sem sofrer no fim do ano.",
      "Sempre que depositar o valor da semana, clique no quadradinho correspondente para pintar de verde.",
    ],
    extraTip:
      "Guardando esses depósitos semanais em uma caixinha ou CDB de liquidez diária, os rendimentos ao longo das 52 semanas fazem você encerrar o ano com ainda mais que R$ 1.378,00.",
    icon: Calendar,
  },
  {
    id: "desafio_30_dias",
    title: "Desafio dos 30 dias",
    shortLabel: "Desafio dos 30 dias",
    kind: "grid",
    totalSquares: 30,
    fixedGoalAmount: 465,
    gridTitle: "Grade diária — marque livremente conforme depositar",
    gridSubtitle:
      "No dia 1 guarde R$ 1, no dia 2 guarde R$ 2 e assim por diante. Você pode marcar qualquer dia livremente (maiores quando cair salário, menores nos dias de aperto).",
    paceSubtitle: "Disciplina diária · Comece leve",
    howItWorks: [
      "Esse é um dos melhores desafios para criar o hábito de juntar dinheiro, porque exige pouquíssimo no início e treina a disciplina diária sem pesar no orçamento.",
      "A regra é simples: guarde o valor correspondente ao número do dia — dia 1 = R$ 1,00; dia 2 = R$ 2,00; até chegar ao último dia (em 30 dias, R$ 30,00 = R$ 465,00 no mês).",
      "Você tem liberdade total: pode marcar qualquer dia fora de ordem (ex.: pagar R$ 30 quando cair o salário e R$ 1 nos dias de aperto) e até escolher 10, 15, 30 ou 60 dias.",
    ],
    extraTip:
      "Repetindo o desafio de 30 dias (R$ 465,00) todos os meses, ao final de 1 ano você acumula R$ 5.580,00 — e ainda mais se guardar em uma conta ou CDB que renda diariamente.",
    icon: Flame,
  },
];

type ProgressEntry = {
  marked: Set<number>;
  markedDates: Record<string, string>;
  targetAmount: number | null;
  mode: SixMonthsMode | null;
  totalDays: number | null;
  updatedAt: string | null;
};

type ProgressStore = Record<SavingsChallengeId, ProgressEntry>;

function formatShortBRDate(isoDate?: string): string {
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

export default function DesafiosFinanceirosPage() {
  const { showConfirm, showAlert } = useModal();
  const { isPrivate } = usePrivacyMode();

  const [activeId, setActiveId] = useState<SavingsChallengeId>("desafio_10k");
  const [store, setStore] = useState<ProgressStore>({
    desafio_10k: { marked: new Set(), markedDates: {}, targetAmount: null, mode: null, totalDays: null, updatedAt: null },
    desafio_100_depositos: {
      marked: new Set(),
      markedDates: {},
      targetAmount: null,
      mode: null,
      totalDays: null,
      updatedAt: null,
    },
    desafio_6_meses: {
      marked: new Set(),
      markedDates: {},
      targetAmount: 2000,
      mode: "progressive",
      totalDays: null,
      updatedAt: null,
    },
    desafio_52_semanas: {
      marked: new Set(),
      markedDates: {},
      targetAmount: null,
      mode: null,
      totalDays: null,
      updatedAt: null,
    },
    desafio_30_dias: {
      marked: new Set(),
      markedDates: {},
      targetAmount: null,
      mode: null,
      totalDays: 30,
      updatedAt: null,
    },
  });
  const [customTargetInput, setCustomTargetInput] = useState<string>("2.000");
  const [customDaysInput, setCustomDaysInput] = useState<string>("30");
  const [invert52Order, setInvert52Order] = useState<boolean>(false);
  const [filter, setFilter] = useState<GridFilter>("all");
  const [suggestedNum, setSuggestedNum] = useState<number | null>(null);
  const [showTips, setShowTips] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);

  const saveTimersRef = useRef<
    Partial<Record<SavingsChallengeId, ReturnType<typeof setTimeout>>>
  >({});
  const latestPayloadRef = useRef<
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
  >({
    desafio_10k: { marked: [], markedDates: {}, targetAmount: null, mode: null, totalDays: null },
    desafio_100_depositos: { marked: [], markedDates: {}, targetAmount: null, mode: null, totalDays: null },
    desafio_6_meses: { marked: [], markedDates: {}, targetAmount: 2000, mode: "progressive", totalDays: null },
    desafio_52_semanas: { marked: [], markedDates: {}, targetAmount: null, mode: null, totalDays: null },
    desafio_30_dias: { marked: [], markedDates: {}, targetAmount: null, mode: null, totalDays: 30 },
  });

  useEffect(() => {
    document.title = "Desafios Financeiros | Kamael Finance";
    let active = true;

    getAllSavingsChallengesProgressAction()
      .then((all) => {
        if (!active) return;
        const target6m = all.desafio_6_meses?.targetAmount || 2000;
        const mode6m: SixMonthsMode =
          all.desafio_6_meses?.mode === "fixed" ? "fixed" : "progressive";
        const days30 = all.desafio_30_dias?.totalDays || 30;
        const nextStore: ProgressStore = {
          desafio_10k: {
            marked: new Set(all.desafio_10k?.marked || []),
            markedDates: all.desafio_10k?.markedDates || {},
            targetAmount: null,
            mode: null,
            totalDays: null,
            updatedAt: all.desafio_10k?.updatedAt || null,
          },
          desafio_100_depositos: {
            marked: new Set(all.desafio_100_depositos?.marked || []),
            markedDates: all.desafio_100_depositos?.markedDates || {},
            targetAmount: null,
            mode: null,
            totalDays: null,
            updatedAt: all.desafio_100_depositos?.updatedAt || null,
          },
          desafio_6_meses: {
            marked: new Set(all.desafio_6_meses?.marked || []),
            markedDates: all.desafio_6_meses?.markedDates || {},
            targetAmount: target6m,
            mode: mode6m,
            totalDays: null,
            updatedAt: all.desafio_6_meses?.updatedAt || null,
          },
          desafio_52_semanas: {
            marked: new Set(all.desafio_52_semanas?.marked || []),
            markedDates: all.desafio_52_semanas?.markedDates || {},
            targetAmount: null,
            mode: null,
            totalDays: null,
            updatedAt: all.desafio_52_semanas?.updatedAt || null,
          },
          desafio_30_dias: {
            marked: new Set(all.desafio_30_dias?.marked || []),
            markedDates: all.desafio_30_dias?.markedDates || {},
            targetAmount: null,
            mode: null,
            totalDays: days30,
            updatedAt: all.desafio_30_dias?.updatedAt || null,
          },
        };
        setStore(nextStore);
        setCustomDaysInput(String(days30));
        setCustomTargetInput(
          target6m.toLocaleString("pt-BR", {
            minimumFractionDigits: Number.isInteger(target6m) ? 0 : 2,
            maximumFractionDigits: 2,
          })
        );
        latestPayloadRef.current = {
          desafio_10k: {
            marked: all.desafio_10k?.marked || [],
            markedDates: all.desafio_10k?.markedDates || {},
            targetAmount: null,
            mode: null,
            totalDays: null,
          },
          desafio_100_depositos: {
            marked: all.desafio_100_depositos?.marked || [],
            markedDates: all.desafio_100_depositos?.markedDates || {},
            targetAmount: null,
            mode: null,
            totalDays: null,
          },
          desafio_6_meses: {
            marked: all.desafio_6_meses?.marked || [],
            markedDates: all.desafio_6_meses?.markedDates || {},
            targetAmount: target6m,
            mode: mode6m,
            totalDays: null,
          },
          desafio_52_semanas: {
            marked: all.desafio_52_semanas?.marked || [],
            markedDates: all.desafio_52_semanas?.markedDates || {},
            targetAmount: null,
            mode: null,
            totalDays: null,
          },
          desafio_30_dias: {
            marked: all.desafio_30_dias?.marked || [],
            markedDates: all.desafio_30_dias?.markedDates || {},
            targetAmount: null,
            mode: null,
            totalDays: days30,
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

  const target6Meses = store.desafio_6_meses.targetAmount || 2000;
  const mode6Meses: SixMonthsMode =
    store.desafio_6_meses.mode === "fixed" ? "fixed" : "progressive";
  const meses6Plan = useMemo(
    () => gerarDesafio6Meses(target6Meses, mode6Meses),
    [target6Meses, mode6Meses]
  );
  const weekAmountById = useMemo(() => {
    const map = new Map<number, number>();
    for (const m of meses6Plan) {
      for (const s of m.semanas) {
        map.set(s.id, s.valor);
      }
    }
    return map;
  }, [meses6Plan]);

  const days30Total = store.desafio_30_dias.totalDays || 30;
  const activeSquaresCount =
    activeChallenge.id === "desafio_30_dias"
      ? days30Total
      : activeChallenge.totalSquares;

  const activeTotalGoal =
    activeChallenge.kind === "six_months"
      ? target6Meses
      : activeChallenge.id === "desafio_30_dias"
      ? calcularTotalDiario(days30Total)
      : activeChallenge.fixedGoalAmount || 0;

  const allNumbers = useMemo(
    () => Array.from({ length: activeSquaresCount }, (_, i) => i + 1),
    [activeSquaresCount]
  );

  const persistDebounced = useCallback(
    (
      challengeId: SavingsChallengeId,
      nextMarked: number[],
      nextDates: Record<string, string>,
      nextTargetAmount?: number | null,
      nextMode?: SixMonthsMode | null,
      nextTotalDays?: number | null
    ) => {
      latestPayloadRef.current[challengeId] = {
        marked: nextMarked,
        markedDates: nextDates,
        targetAmount: nextTargetAmount,
        mode: nextMode,
        totalDays: nextTotalDays,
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
            targetAmount: snapshot.targetAmount,
            mode: snapshot.mode,
            totalDays: snapshot.totalDays,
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

  const handleChange6MesesTarget = (newVal: number, formattedStr?: string) => {
    const safeVal = Math.max(100, Math.min(1000000, Math.round(newVal * 100) / 100));
    setStore((prev) => ({
      ...prev,
      desafio_6_meses: {
        ...prev.desafio_6_meses,
        targetAmount: safeVal,
      },
    }));
    if (formattedStr !== undefined) {
      setCustomTargetInput(formattedStr);
    } else {
      setCustomTargetInput(
        safeVal.toLocaleString("pt-BR", {
          minimumFractionDigits: Number.isInteger(safeVal) ? 0 : 2,
          maximumFractionDigits: 2,
        })
      );
    }
    const curMarked = Array.from(store.desafio_6_meses.marked).sort((a, b) => a - b);
    persistDebounced(
      "desafio_6_meses",
      curMarked,
      store.desafio_6_meses.markedDates,
      safeVal,
      mode6Meses
    );
  };

  const handleChange6MesesMode = (nextMode: SixMonthsMode) => {
    setStore((prev) => ({
      ...prev,
      desafio_6_meses: {
        ...prev.desafio_6_meses,
        mode: nextMode,
      },
    }));
    const curMarked = Array.from(store.desafio_6_meses.marked).sort((a, b) => a - b);
    persistDebounced(
      "desafio_6_meses",
      curMarked,
      store.desafio_6_meses.markedDates,
      target6Meses,
      nextMode
    );
  };

  const handleChange30DiasCount = (nextDays: number, rawStr?: string) => {
    const safeDays = Math.max(5, Math.min(120, Math.round(nextDays)));
    setStore((prev) => ({
      ...prev,
      desafio_30_dias: {
        ...prev.desafio_30_dias,
        totalDays: safeDays,
      },
    }));
    setCustomDaysInput(rawStr !== undefined ? rawStr : String(safeDays));
    const curMarked = Array.from(store.desafio_30_dias.marked).sort((a, b) => a - b);
    persistDebounced(
      "desafio_30_dias",
      curMarked,
      store.desafio_30_dias.markedDates,
      null,
      null,
      safeDays
    );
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
    persistDebounced(
      activeChallenge.id,
      nextMarked,
      nextDates,
      activeChallenge.id === "desafio_6_meses" ? target6Meses : null,
      activeChallenge.id === "desafio_6_meses" ? mode6Meses : null,
      activeChallenge.id === "desafio_30_dias" ? days30Total : null
    );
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
      const el = document.getElementById(
        `challenge-cell-${activeChallenge.id}-${pick}`
      );
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 40);
  };

  const handleResetChallenge = async () => {
    if (markedSet.size === 0) return;
    const confirmed = await showConfirm(
      `Deseja desmarcar todas as marcações e reiniciar o ${activeChallenge.title} do zero?`,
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
    persistDebounced(
      activeChallenge.id,
      [],
      {},
      activeChallenge.id === "desafio_6_meses" ? target6Meses : null,
      activeChallenge.id === "desafio_6_meses" ? mode6Meses : null,
      activeChallenge.id === "desafio_30_dias" ? days30Total : null
    );
  };

  const stats = useMemo(() => {
    let totalGuardado = 0;
    let marcadosCount = 0;

    if (activeChallenge.kind === "six_months") {
      markedSet.forEach((id) => {
        totalGuardado += weekAmountById.get(id) || 0;
        marcadosCount += 1;
      });
      totalGuardado = Number(totalGuardado.toFixed(2));
    } else {
      markedSet.forEach((n) => {
        if (n <= activeSquaresCount) {
          totalGuardado += n;
          marcadosCount += 1;
        }
      });
    }

    const faltaGuardar = Number(Math.max(0, activeTotalGoal - totalGuardado).toFixed(2));
    const progressoPct =
      activeTotalGoal > 0 ? (totalGuardado / activeTotalGoal) * 100 : 0;
    const faltamCount = Math.max(0, activeSquaresCount - marcadosCount);
    const valorPorSemana =
      activeChallenge.kind === "six_months"
        ? faltamCount > 0
          ? Math.round(faltaGuardar / faltamCount)
          : 0
        : Math.round(faltaGuardar / WEEKS_IN_YEAR);
    const quadsPorSemana = (faltamCount / WEEKS_IN_YEAR)
      .toFixed(1)
      .replace(".", ",");

    const annualCycles =
      activeChallenge.id === "desafio_30_dias"
        ? days30Total <= 31
          ? 12
          : Math.max(1, Math.floor(365 / days30Total))
        : 1;
    const projecaoAnual30d = activeTotalGoal * annualCycles;

    return {
      totalGuardado,
      faltaGuardar,
      progressoPct,
      marcadosCount,
      faltamCount,
      valorPorSemana,
      quadsPorSemana,
      projecaoAnual30d,
      annualCycles,
      isCompleted: marcadosCount === activeSquaresCount && activeSquaresCount > 0,
    };
  }, [
    markedSet,
    activeChallenge,
    activeTotalGoal,
    activeSquaresCount,
    weekAmountById,
    days30Total,
  ]);

  const visibleNumbers = useMemo(() => {
    const ordered =
      activeChallenge.id === "desafio_52_semanas" && invert52Order
        ? [...allNumbers].reverse()
        : allNumbers;
    if (filter === "pending") return ordered.filter((n) => !markedSet.has(n));
    if (filter === "done") return ordered.filter((n) => markedSet.has(n));
    return ordered;
  }, [filter, allNumbers, markedSet, activeChallenge.id, invert52Order]);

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
              Marque cada depósito assim que guardar o dinheiro e acompanhe sua evolução até bater a meta.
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
            const totalForTab =
              ch.id === "desafio_30_dias"
                ? store.desafio_30_dias.totalDays || 30
                : ch.totalSquares;
            const count =
              ch.id === "desafio_30_dias"
                ? Array.from(store.desafio_30_dias.marked).filter((n) => n <= totalForTab).length
                : store[ch.id].marked.size;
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
                  ({count}/{totalForTab})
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
                  Você concluiu todos os {activeSquaresCount} depósitos e acumulou{" "}
                  <CurrencyValue value={activeTotalGoal} subtleCents={false} />.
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

        {/* ── SELETOR DE DIAS PERSONALIZÁVEL (EXCLUSIVO DESAFIO DOS 30 DIAS) ─ */}
        {activeChallenge.id === "desafio_30_dias" && (
          <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-xs font-semibold text-slate-900 dark:text-zinc-100 block">
                Escolha a duração do seu desafio diário
              </span>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Sugerimos começar por <strong>30 dias (R$ 465)</strong>, mas você pode ajustar para 10, 15, 60 ou qualquer quantidade de dias (5 a 120).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {PRESET_DAYS_30D.map((d) => {
                const selected = days30Total === d;
                const sumVal = calcularTotalDiario(d);
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => handleChange30DiasCount(d)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium border tabular-nums transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                      selected
                        ? "bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100"
                        : "bg-slate-50 hover:bg-slate-100 dark:bg-zinc-950/60 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-white/[0.08]"
                    }`}
                  >
                    <span>{d} dias</span>
                    <span className={selected ? "opacity-75" : "text-slate-400 dark:text-zinc-500"}>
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
                  value={customDaysInput}
                  onChange={(e) => {
                    const onlyDigits = e.target.value.replace(/\D/g, "").slice(0, 3);
                    setCustomDaysInput(onlyDigits);
                    const n = Number(onlyDigits);
                    if (n >= 5 && n <= 120) {
                      handleChange30DiasCount(n, onlyDigits);
                    }
                  }}
                  onBlur={() => {
                    const n = Number(customDaysInput);
                    const safe = n >= 5 ? Math.min(120, n) : 30;
                    handleChange30DiasCount(safe);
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

        {/* ── SELETOR DE META + FORMATO (EXCLUSIVO DESAFIO DOS 6 MESES) ──── */}
        {activeChallenge.kind === "six_months" && (
          <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <span className="text-xs font-semibold text-slate-900 dark:text-zinc-100 block">
                  Escolha o valor e o formato dos depósitos em 6 meses
                </span>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  {mode6Meses === "fixed"
                    ? `24 depósitos semanais fixos de ${formatCompactMoney(
                        Number((target6Meses / 24).toFixed(2))
                      )} para fechar exatamente ${formatCompactMoney(target6Meses)}.`
                    : "As 24 parcelas semanais crescem gradualmente a cada mês mantendo a proporção exata."}
                </p>
              </div>

              {/* Alternador: Progressivo vs Parcelas fixas */}
              <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.08] rounded-lg text-xs self-start lg:self-auto shrink-0">
                <button
                  type="button"
                  onClick={() => handleChange6MesesMode("progressive")}
                  className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                    mode6Meses === "progressive"
                      ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-50 shadow-2xs"
                      : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200"
                  }`}
                >
                  Progressivo
                </button>
                <button
                  type="button"
                  onClick={() => handleChange6MesesMode("fixed")}
                  className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                    mode6Meses === "fixed"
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
                const selected = target6Meses === presetVal;
                return (
                  <button
                    key={presetVal}
                    type="button"
                    onClick={() => handleChange6MesesTarget(presetVal)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium border tabular-nums transition-colors cursor-pointer ${
                      selected
                        ? "bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100"
                        : "bg-slate-50 hover:bg-slate-100 dark:bg-zinc-950/60 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-white/[0.08]"
                    }`}
                  >
                    R$ {presetVal.toLocaleString("pt-BR")}
                  </button>
                );
              })}

              {/* Input livre de meta personalizada */}
              <div className="relative w-36">
                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400 dark:text-zinc-500">
                  R$
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label="Valor personalizado da meta em 6 meses"
                  value={customTargetInput}
                  onChange={(e) => {
                    const cleaned = e.target.value.replace(/[^0-9.,]/g, "");
                    setCustomTargetInput(cleaned);
                    const parsed = parseCurrencyInput(cleaned);
                    if (parsed >= 100 && parsed <= 1000000) {
                      handleChange6MesesTarget(parsed, cleaned);
                    }
                  }}
                  onBlur={() => {
                    const parsed = parseCurrencyInput(customTargetInput);
                    const safe = parsed >= 100 ? Math.min(1000000, parsed) : 2000;
                    handleChange6MesesTarget(safe);
                  }}
                  placeholder="Outro valor"
                  className="w-full h-8 pl-8 pr-2.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400"
                />
              </div>
            </div>
          </div>
        )}

        {/* ── 3. OS 4 CARDS DE RESUMO (ALINHADOS PELA MESMA BASE) ────────── */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 flex flex-col">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
              Total guardado
            </span>
            <p className="text-2xl font-semibold text-emerald-600 dark:text-emerald-400 tracking-tight mt-2">
              <CurrencyValue
                value={stats.totalGuardado}
                subtleCents={activeChallenge.kind === "six_months"}
              />
            </p>
            <div className="mt-auto pt-3">
              <p className="text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                Meta total:{" "}
                <CurrencyValue
                  value={activeTotalGoal}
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
              <CurrencyValue
                value={stats.faltaGuardar}
                subtleCents={activeChallenge.kind === "six_months"}
              />
            </p>
            <div className="mt-auto pt-3">
              <p className="text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                {stats.faltamCount === 0
                  ? "Meta totalmente alcançada"
                  : activeChallenge.kind === "six_months"
                  ? `${stats.faltamCount} ${
                      stats.faltamCount === 1
                        ? "semana restante"
                        : "semanas restantes"
                    }`
                  : activeChallenge.id === "desafio_30_dias"
                  ? `${stats.faltamCount} ${
                      stats.faltamCount === 1 ? "dia restante" : "dias restantes"
                    }`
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
              {activeChallenge.kind === "six_months"
                ? "Semanas concluídas"
                : activeChallenge.id === "desafio_30_dias"
                ? "Dias concluídos e projeção anual"
                : "Quadradinhos e meta (1 ano)"}
            </span>
            <p className="text-2xl font-semibold text-slate-900 dark:text-zinc-50 tracking-tight tabular-nums mt-2">
              {stats.marcadosCount}{" "}
              <span className="text-base font-medium text-slate-400 dark:text-zinc-500">
                / {activeSquaresCount}
              </span>
            </p>
            <div className="mt-auto pt-3">
              <p className="text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                {activeChallenge.id === "desafio_30_dias" ? (
                  isPrivate ? (
                    "Repetindo em 1 ano: R$ •••••"
                  ) : (
                    <>
                      {days30Total <= 31 ? "Repetindo/mês" : `${stats.annualCycles}x no ano`}:{" "}
                      <strong className="font-medium text-emerald-600 dark:text-emerald-400">
                        R$ {stats.projecaoAnual30d.toLocaleString("pt-BR")}/ano
                      </strong>
                    </>
                  )
                ) : stats.faltamCount === 0 ? (
                  "100% concluído"
                ) : activeChallenge.kind === "six_months" ? (
                  isPrivate ? (
                    "Média restante: R$ •••/sem"
                  ) : (
                    `Média restante: R$ ${stats.valorPorSemana.toLocaleString("pt-BR")}/sem`
                  )
                ) : isPrivate ? (
                  `Meta 1 ano: R$ •••/sem (${stats.quadsPorSemana} quad./sem)`
                ) : (
                  `Meta 1 ano: R$ ${stats.valorPorSemana.toLocaleString("pt-BR")}/sem (${stats.quadsPorSemana} quad./sem)`
                )}
              </p>
            </div>
          </div>
        </div>

        {/* ── 3.5. COMO FUNCIONA + DICA EXTRA (COLAPSÁVEL) ───────────────── */}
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

        {/* ── 4. ÁREA PRINCIPAL DO DESAFIO ───────────────────────────────── */}
        <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-4 sm:p-6 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-white/[0.08]">
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-zinc-100">
                {activeChallenge.kind === "six_months"
                  ? mode6Meses === "fixed"
                    ? "Cronograma com parcelas fixas — 6 meses (4 semanas por mês)"
                    : "Cronograma progressivo — 6 meses (4 semanas por mês)"
                  : activeChallenge.id === "desafio_30_dias"
                  ? `Grade de ${days30Total} dias — R$ 1 a R$ ${days30Total} (Total: R$ ${activeTotalGoal.toLocaleString("pt-BR")})`
                  : activeChallenge.gridTitle}
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                {activeChallenge.gridSubtitle}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.08] rounded-lg text-xs">
                {(
                  [
                    { id: "all", label: `Todos (${activeSquaresCount})` },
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

              {activeChallenge.id === "desafio_52_semanas" && (
                <button
                  type="button"
                  onClick={() => setInvert52Order((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                    invert52Order
                      ? "bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100"
                      : "border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200"
                  }`}
                  title="Inverter ordem: comece pelos R$ 52 para não sofrer no fim do ano"
                >
                  <ArrowDownUp className="w-3.5 h-3.5" />
                  <span>{invert52Order ? "Invertida (R$ 52 → R$ 1)" : "Inverter (R$ 52 → R$ 1)"}</span>
                </button>
              )}

              {activeChallenge.kind === "grid" && stats.faltamCount > 0 && (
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

          {activeChallenge.kind === "grid" &&
            suggestedNum !== null &&
            !markedSet.has(suggestedNum) && (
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
              <span>Carregando desafio...</span>
            </div>
          ) : activeChallenge.kind === "six_months" ? (
            /* ── VISÃO EM 6 CARDS MENSAIS (DESAFIO DOS 6 MESES) ─────────── */
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {meses6Plan.map((mesObj) => {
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
                    {/* Cabeçalho do mês */}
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

                    {/* 4 semanas do mês */}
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
                              id={`challenge-cell-desafio_6_meses-${sem.id}`}
                              type="button"
                              role="checkbox"
                              aria-checked={isChecked}
                              onClick={() => handleToggleSquare(sem.id)}
                              title={
                                isChecked
                                  ? `Guardado${dateLabel ? ` em ${dateLabel}` : ""} — clique para desmarcar`
                                  : `Marcar ${sem.semana}ª semana do ${mesObj.mes}º mês como guardada`
                              }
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
          ) : visibleNumbers.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-zinc-400">
              {filter === "done"
                ? "Nenhum quadradinho marcado ainda. Clique em um valor para começar!"
                : "Todos os quadradinhos já foram marcados!"}
            </div>
          ) : (
            /* ── VISÃO EM GRADE (10 MIL E 100 DEPÓSITOS) ────────────────── */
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
                    {activeChallenge.id === "desafio_52_semanas" && (
                      <span className="text-[10px] opacity-60 tabular-nums leading-none">
                        Sem. {invert52Order ? 53 - num : num}
                      </span>
                    )}
                    {activeChallenge.id === "desafio_30_dias" && (
                      <span className="text-[10px] opacity-60 tabular-nums leading-none">
                        Dia {num}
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
    </div>
  );
}
