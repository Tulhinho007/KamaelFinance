"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  Home,
  Coffee,
  PiggyBank,
  ShieldAlert,
  Sliders,
  HelpCircle,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Check,
  X,
} from "lucide-react";
import {
  getRealBudgetPillarsDataAction,
  type RealBudgetPillarsData,
} from "@/lib/budget-actions";
import { parseCurrencyInput } from "@/lib/constants";
import { usePeriod } from "@/components/period-context";
import { CurrencyValue, formatBRL } from "@/components/currency-value";

type BudgetPresetId =
  | "50_30_20"
  | "70_20_10"
  | "80_10_10"
  | "50_10_40"
  | "custom";

interface BudgetPreset {
  id: BudgetPresetId;
  ratio: string;
  label: string;
  necessidades: number;
  desejos: number;
  reserva: number;
  isDebtFocused?: boolean;
}

const PRESETS: BudgetPreset[] = [
  {
    id: "50_30_20",
    ratio: "50/30/20",
    label: "Equilíbrio",
    necessidades: 50,
    desejos: 30,
    reserva: 20,
  },
  {
    id: "70_20_10",
    ratio: "70/20/10",
    label: "Custo alto",
    necessidades: 70,
    desejos: 20,
    reserva: 10,
  },
  {
    id: "80_10_10",
    ratio: "80/10/10",
    label: "Essencial",
    necessidades: 80,
    desejos: 10,
    reserva: 10,
  },
  {
    id: "50_10_40",
    ratio: "50/10/40",
    label: "Dívidas",
    necessidades: 50,
    desejos: 10,
    reserva: 40,
    isDebtFocused: true,
  },
  {
    id: "custom",
    ratio: "Livre",
    label: "Personalizado",
    necessidades: 50,
    desejos: 30,
    reserva: 20,
  },
];

const SHORT_MONTHS = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
];

const STORAGE_KEY = "kamael_budget_guide_v2";

function formatInputFromNumber(value: number): string {
  if (!value || !Number.isFinite(value)) return "";
  return value.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function parseInput(val: string): number {
  const parsed = parseCurrencyInput(val);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function BudgetCalculator() {
  const { selectedMonth, selectedYear, prevMonth, nextMonth, prevYear, nextYear } =
    usePeriod();

  const [scope, setScope] = useState<"month" | "year">("month");
  const [presetId, setPresetId] = useState<BudgetPresetId>("50_30_20");
  const [customPct, setCustomPct] = useState({
    necessidades: 50,
    desejos: 30,
    reserva: 20,
  });

  const [incomeInput, setIncomeInput] = useState<string>("");
  const [compareMode, setCompareMode] = useState<boolean>(false);
  const [actualInputs, setActualInputs] = useState({
    necessidades: "",
    desejos: "",
    reserva: "",
  });

  const [openHelpKey, setOpenHelpKey] = useState<string | null>(null);
  const [realData, setRealData] = useState<RealBudgetPillarsData | null>(null);
  const [loadingReal, setLoadingReal] = useState<boolean>(false);
  const [justSynced, setJustSynced] = useState<boolean>(false);
  const [hydrated, setHydrated] = useState<boolean>(false);

  // Carrega preferências salvas localmente (preset, porcentagens custom e renda manual)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.presetId) setPresetId(parsed.presetId);
        if (parsed.customPct) setCustomPct(parsed.customPct);
        if (typeof parsed.incomeInput === "string") {
          setIncomeInput(parsed.incomeInput);
        }
      }
    } catch {
      // ignora erro de localStorage
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ presetId, customPct, incomeInput })
      );
    } catch {
      // ignora erro de localStorage
    }
  }, [hydrated, presetId, customPct, incomeInput]);

  const fetchRealPeriodData = useCallback(
    async (applyToFields = false) => {
      setLoadingReal(true);
      try {
        const data = await getRealBudgetPillarsDataAction({
          year: selectedYear,
          month: scope === "month" ? selectedMonth : null,
        });
        if (data?.success) {
          setRealData(data);
          if (applyToFields) {
            setIncomeInput(
              data.realIncome > 0 ? formatInputFromNumber(data.realIncome) : ""
            );
            setActualInputs({
              necessidades:
                data.actualNecessidades > 0
                  ? formatInputFromNumber(data.actualNecessidades)
                  : "",
              desejos:
                data.actualDesejos > 0
                  ? formatInputFromNumber(data.actualDesejos)
                  : "",
              reserva:
                data.actualReserva > 0
                  ? formatInputFromNumber(data.actualReserva)
                  : "",
            });
            setJustSynced(true);
            setTimeout(() => setJustSynced(false), 1800);
          }
        }
      } catch (err) {
        console.error("Erro ao sincronizar orçamento:", err);
      } finally {
        setLoadingReal(false);
      }
    },
    [selectedMonth, selectedYear, scope]
  );

  // Carrega dados reais do período selecionado em segundo plano
  useEffect(() => {
    fetchRealPeriodData(false);
  }, [fetchRealPeriodData]);

  // Se o usuário ainda não digitou renda e existem receitas reais no período, preenche na primeira carga
  useEffect(() => {
    if (!hydrated || !realData) return;
    if (!incomeInput && realData.realIncome > 0) {
      setIncomeInput(formatInputFromNumber(realData.realIncome));
    }
  }, [hydrated, realData]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleToggleCompare = () => {
    const next = !compareMode;
    setCompareMode(next);
    if (
      next &&
      realData &&
      !actualInputs.necessidades &&
      !actualInputs.desejos &&
      !actualInputs.reserva
    ) {
      setActualInputs({
        necessidades:
          realData.actualNecessidades > 0
            ? formatInputFromNumber(realData.actualNecessidades)
            : "",
        desejos:
          realData.actualDesejos > 0
            ? formatInputFromNumber(realData.actualDesejos)
            : "",
        reserva:
          realData.actualReserva > 0
            ? formatInputFromNumber(realData.actualReserva)
            : "",
      });
    }
  };

  const activePreset = useMemo(
    () => PRESETS.find((p) => p.id === presetId) || PRESETS[0],
    [presetId]
  );

  const pct = useMemo(() => {
    if (presetId === "custom") return customPct;
    return {
      necessidades: activePreset.necessidades,
      desejos: activePreset.desejos,
      reserva: activePreset.reserva,
    };
  }, [presetId, activePreset, customPct]);

  const customTotal =
    customPct.necessidades + customPct.desejos + customPct.reserva;

  const income = useMemo(() => parseInput(incomeInput), [incomeInput]);
  const hasIncome = income > 0;

  const actuals = useMemo(
    () => ({
      necessidades: parseInput(actualInputs.necessidades),
      desejos: parseInput(actualInputs.desejos),
      reserva: parseInput(actualInputs.reserva),
    }),
    [actualInputs]
  );

  const totalActual =
    actuals.necessidades + actuals.desejos + actuals.reserva;
  const balanceRemaining = income - totalActual;

  const normalizeCustomPct = () => {
    if (customTotal === 0) {
      setCustomPct({ necessidades: 50, desejos: 30, reserva: 20 });
      return;
    }
    const n = Math.round((customPct.necessidades / customTotal) * 100);
    const d = Math.round((customPct.desejos / customTotal) * 100);
    const r = Math.max(0, 100 - n - d);
    setCustomPct({ necessidades: n, desejos: d, reserva: r });
  };

  const pillars = useMemo(() => {
    const isDebt = Boolean(activePreset.isDebtFocused);
    return [
      {
        key: "necessidades" as const,
        title: "Essenciais",
        icon: Home,
        percentage: pct.necessidades,
        target: (income * pct.necessidades) / 100,
        actual: actuals.necessidades,
        dot: "bg-sky-500",
        bar: "bg-sky-500",
        iconText: "text-sky-600 dark:text-sky-400",
        examples: [
          "Aluguel, condomínio ou financiamento",
          "Água, luz, gás e internet",
          "Mercado e alimentação básica",
          "Transporte e saúde",
        ],
      },
      {
        key: "desejos" as const,
        title: "Estilo de vida",
        icon: Coffee,
        percentage: pct.desejos,
        target: (income * pct.desejos) / 100,
        actual: actuals.desejos,
        dot: "bg-amber-500",
        bar: "bg-amber-500",
        iconText: "text-amber-600 dark:text-amber-400",
        examples: [
          "Delivery, bares e restaurantes",
          "Streaming, jogos e assinaturas",
          "Compras não essenciais e roupas",
          "Viagens, lazer e passeios",
        ],
      },
      {
        key: "reserva" as const,
        title: isDebt ? "Quitar dívidas" : "Reserva e futuro",
        icon: isDebt ? ShieldAlert : PiggyBank,
        percentage: pct.reserva,
        target: (income * pct.reserva) / 100,
        actual: actuals.reserva,
        dot: "bg-emerald-500",
        bar: "bg-emerald-500",
        iconText: "text-emerald-600 dark:text-emerald-400",
        isGoalPillar: true,
        examples: isDebt
          ? [
              "Amortização de empréstimos",
              "Quitação de cartão / cheque especial",
              "Negociação de pendências",
              "Reserva mínima para emergências",
            ]
          : [
              "Reserva de emergência",
              "Renda fixa, ações, FIIs ou cripto",
              "Metas de médio e longo prazo",
              "Amortização de dívidas",
            ],
      },
    ];
  }, [activePreset.isDebtFocused, pct, income, actuals]);

  const periodLabel =
    scope === "month"
      ? `${SHORT_MONTHS[selectedMonth - 1]}/${selectedYear}`
      : `${selectedYear}`;

  return (
    <div className="max-w-5xl mx-auto space-y-5 pb-12">
      {/* ── CABEÇALHO LIMPO (DIRETO NO FUNDO) ───────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
            Guia orçamentário
          </h1>
          <p className="text-sm text-slate-500 dark:text-zinc-400 mt-0.5">
            Divida sua renda em 3 pilares e acompanhe sua meta.
          </p>
        </div>

        {/* Controle compacto de Período (Mês / Ano) */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setScope("month")}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                scope === "month"
                  ? "bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                  : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200"
              }`}
            >
              Mês
            </button>
            <button
              type="button"
              onClick={() => setScope("year")}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                scope === "year"
                  ? "bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                  : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200"
              }`}
            >
              Ano
            </button>
          </div>

          <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 px-1.5 py-1 text-xs font-medium text-slate-700 dark:text-zinc-200">
            <button
              type="button"
              onClick={scope === "month" ? prevMonth : prevYear}
              className="p-0.5 rounded hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-500 dark:text-zinc-400"
              aria-label="Período anterior"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="min-w-[66px] text-center tabular-nums">
              {periodLabel}
            </span>
            <button
              type="button"
              onClick={scope === "month" ? nextMonth : nextYear}
              className="p-0.5 rounded hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-500 dark:text-zinc-400"
              aria-label="Próximo período"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* ── SELETOR COMPACTO DE REGRA (1 LINHA) ─────────────────────────── */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1">
        {PRESETS.map((preset) => {
          const active = presetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                setPresetId(preset.id);
                if (preset.id !== "custom") {
                  setCustomPct({
                    necessidades: preset.necessidades,
                    desejos: preset.desejos,
                    reserva: preset.reserva,
                  });
                }
              }}
              className={`shrink-0 inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors ${
                active
                  ? "bg-slate-900 text-white border-slate-900 dark:bg-zinc-100 dark:text-zinc-900 dark:border-zinc-100"
                  : "bg-white dark:bg-zinc-900/70 text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-800/70"
              }`}
            >
              {preset.id === "custom" ? (
                <Sliders className="w-3.5 h-3.5 opacity-80" />
              ) : (
                <span
                  className={`tabular-nums font-semibold ${
                    active
                      ? "text-white dark:text-zinc-900"
                      : "text-slate-900 dark:text-zinc-100"
                  }`}
                >
                  {preset.ratio}
                </span>
              )}
              <span className={active ? "opacity-90" : "text-slate-500 dark:text-zinc-400"}>
                {preset.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* Sliders enxutos somente quando "Personalizado" está ativo */}
      {presetId === "custom" && (
        <div className="bg-white dark:bg-zinc-900/70 border border-slate-200/80 dark:border-zinc-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-slate-700 dark:text-zinc-200">
              Ajuste manual das proporções
            </span>
            <div className="flex items-center gap-2">
              <span
                className={`tabular-nums font-medium flex items-center gap-1.5 ${
                  customTotal === 100
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    customTotal === 100 ? "bg-emerald-500" : "bg-rose-500"
                  }`}
                />
                Total: {customTotal}%
              </span>
              {customTotal !== 100 && (
                <button
                  type="button"
                  onClick={normalizeCustomPct}
                  className="px-2 py-0.5 rounded-md border border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors"
                >
                  Ajustar para 100%
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {(
              [
                {
                  key: "necessidades",
                  label: "Essenciais",
                  accent: "accent-sky-500",
                },
                {
                  key: "desejos",
                  label: "Estilo de vida",
                  accent: "accent-amber-500",
                },
                {
                  key: "reserva",
                  label: "Reserva / Dívidas",
                  accent: "accent-emerald-500",
                },
              ] as const
            ).map((item) => (
              <div key={item.key} className="space-y-1">
                <div className="flex justify-between text-xs text-slate-600 dark:text-zinc-400">
                  <span>{item.label}</span>
                  <span className="font-semibold tabular-nums text-slate-900 dark:text-zinc-100">
                    {customPct[item.key]}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={customPct[item.key]}
                  onChange={(e) =>
                    setCustomPct((prev) => ({
                      ...prev,
                      [item.key]: Number(e.target.value),
                    }))
                  }
                  className={`w-full h-1.5 rounded-lg cursor-pointer ${item.accent}`}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── CARD ÚNICO: RENDA + AÇÕES + BARRA VISUAL ────────────────────── */}
      <div className="bg-white dark:bg-zinc-900/70 border border-slate-200/80 dark:border-zinc-800 rounded-xl p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          {/* Input de Renda */}
          <div className="flex-1 max-w-sm space-y-1.5">
            <label
              htmlFor="budget-income-input"
              className="text-xs font-medium text-slate-500 dark:text-zinc-400 block"
            >
              {scope === "month" ? "Renda líquida do mês" : "Renda líquida do ano"}
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-medium text-slate-400 dark:text-zinc-500">
                R$
              </span>
              <input
                id="budget-income-input"
                type="text"
                inputMode="decimal"
                placeholder="0,00"
                value={incomeInput}
                onChange={(e) => setIncomeInput(e.target.value)}
                className="w-full h-11 pl-10 pr-9 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/60 text-lg font-semibold tabular-nums text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-600 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-600 transition-colors"
              />
              {incomeInput && (
                <button
                  type="button"
                  onClick={() => setIncomeInput("")}
                  title="Limpar valor"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-slate-600 dark:hover:text-zinc-300"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Controles à direita: Puxar do período + Comparar gastos */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => fetchRealPeriodData(true)}
              disabled={loadingReal}
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-xs font-medium text-slate-700 dark:text-zinc-200 inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              {justSynced ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Puxado ({periodLabel})</span>
                </>
              ) : (
                <>
                  <RefreshCw
                    className={`w-3.5 h-3.5 text-slate-500 dark:text-zinc-400 ${
                      loadingReal ? "animate-spin" : ""
                    }`}
                  />
                  <span>Puxar de {periodLabel}</span>
                </>
              )}
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={compareMode}
              onClick={handleToggleCompare}
              className={`h-9 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-2 transition-colors ${
                compareMode
                  ? "border-slate-900 bg-slate-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                  : "border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800"
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  compareMode
                    ? "bg-emerald-400 dark:bg-emerald-600"
                    : "bg-slate-300 dark:bg-zinc-600"
                }`}
              />
              <span>Comparar com gastos reais</span>
            </button>
          </div>
        </div>

        {/* Barra empilhada proporcional */}
        <div className="space-y-2.5">
          <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden flex gap-0.5">
            {pillars.map((p) =>
              p.percentage > 0 ? (
                <div
                  key={p.key}
                  style={{ width: `${p.percentage}%` }}
                  className={`h-full transition-all duration-300 first:rounded-l-full last:rounded-r-full ${p.bar}`}
                  title={`${p.title}: ${p.percentage}%`}
                />
              ) : null
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs text-slate-500 dark:text-zinc-400">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              {pillars.map((p) => (
                <span key={p.key} className="inline-flex items-center gap-1.5">
                  <span className={`w-1.5 h-1.5 rounded-full ${p.dot}`} />
                  <span>{p.title}</span>
                  <span className="font-medium tabular-nums text-slate-700 dark:text-zinc-200">
                    {p.percentage}%
                  </span>
                </span>
              ))}
            </div>

            {compareMode && hasIncome && (
              <div className="flex items-center gap-3 tabular-nums">
                <span>
                  Lançado:{" "}
                  <strong className="font-semibold text-slate-800 dark:text-zinc-100">
                    <CurrencyValue value={totalActual} subtleCents={false} />
                  </strong>
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-zinc-200">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      balanceRemaining >= 0 ? "bg-emerald-500" : "bg-rose-500"
                    }`}
                  />
                  {balanceRemaining >= 0 ? "Folga" : "Acima"}:{" "}
                  <CurrencyValue
                    value={Math.abs(balanceRemaining)}
                    subtleCents={false}
                    className={
                      balanceRemaining >= 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-rose-600 dark:text-rose-400"
                    }
                  />
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── OS 3 PILARES (LIMPOS E DIRETOS) ─────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {pillars.map((pillar) => {
          const Icon = pillar.icon;
          const isHelpOpen = openHelpKey === pillar.key;
          const diff = pillar.actual - pillar.target;
          const pctUsed =
            pillar.target > 0 ? (pillar.actual / pillar.target) * 100 : 0;

          let statusDot = "bg-emerald-500";
          let statusLabel = "Dentro da meta";

          if (!hasIncome) {
            statusDot = "bg-slate-400";
            statusLabel = "Informe a renda";
          } else if (pillar.isGoalPillar) {
            if (pillar.actual >= pillar.target && pillar.target > 0) {
              statusDot = "bg-emerald-500";
              statusLabel = "Meta atingida";
            } else {
              statusDot = "bg-amber-500";
              statusLabel = `Faltam ${formatBRL(Math.abs(diff))}`;
            }
          } else if (diff > 0) {
            statusDot = "bg-rose-500";
            statusLabel = `Passou ${formatBRL(diff)}`;
          } else if (pctUsed >= 90) {
            statusDot = "bg-amber-500";
            statusLabel = `No limite (${Math.round(pctUsed)}%)`;
          } else {
            statusDot = "bg-emerald-500";
            statusLabel = `Livre ${formatBRL(Math.abs(diff))}`;
          }

          const progressBarColor =
            !pillar.isGoalPillar && diff > 0
              ? "bg-rose-500"
              : !pillar.isGoalPillar && pctUsed >= 90
              ? "bg-amber-500"
              : pillar.bar;

          return (
            <div
              key={pillar.key}
              className="bg-white dark:bg-zinc-900/70 border border-slate-200/80 dark:border-zinc-800 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              {/* Topo do card */}
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Icon className={`w-4 h-4 shrink-0 ${pillar.iconText}`} />
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 truncate">
                      {pillar.title}
                    </h2>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-xs font-semibold tabular-nums text-slate-500 dark:text-zinc-400">
                      {pillar.percentage}%
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setOpenHelpKey(isHelpOpen ? null : pillar.key)
                      }
                      aria-label={`Ver exemplos de ${pillar.title}`}
                      title="O que entra aqui?"
                      className={`p-1 rounded-md transition-colors ${
                        isHelpOpen
                          ? "bg-slate-100 dark:bg-zinc-800 text-slate-900 dark:text-zinc-100"
                          : "text-slate-400 hover:text-slate-600 dark:hover:text-zinc-300"
                      }`}
                    >
                      {isHelpOpen ? (
                        <X className="w-3.5 h-3.5" />
                      ) : (
                        <HelpCircle className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Valor Meta */}
                <div>
                  <span className="text-[11px] font-medium text-slate-400 dark:text-zinc-500 block">
                    {pillar.isGoalPillar
                      ? scope === "month"
                        ? "Meta do mês"
                        : "Meta do ano"
                      : scope === "month"
                      ? "Teto do mês"
                      : "Teto do ano"}
                  </span>
                  <div className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-zinc-100 mt-0.5">
                    <CurrencyValue value={hasIncome ? pillar.target : 0} />
                  </div>
                </div>

                {/* Modo comparativo (somente quando ativado) */}
                {compareMode && (
                  <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-zinc-800/80">
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
                        {pillar.isGoalPillar ? "Guardado / pago" : "Gasto atual"}
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 dark:text-zinc-500">
                          R$
                        </span>
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder="0,00"
                          value={actualInputs[pillar.key]}
                          onChange={(e) =>
                            setActualInputs((prev) => ({
                              ...prev,
                              [pillar.key]: e.target.value,
                            }))
                          }
                          className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/60 text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-600 transition-colors"
                        />
                      </div>
                    </div>

                    {/* Barra fina + status discreto */}
                    <div className="space-y-1.5">
                      <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
                        <div
                          style={{
                            width: `${hasIncome ? Math.min(pctUsed, 100) : 0}%`,
                          }}
                          className={`h-full rounded-full transition-all duration-300 ${progressBarColor}`}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-zinc-300 font-medium truncate">
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusDot}`}
                          />
                          <span className="truncate">{statusLabel}</span>
                        </span>
                        {hasIncome && (
                          <span className="tabular-nums text-slate-400 dark:text-zinc-500 shrink-0">
                            {Math.round(pctUsed)}%
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Exemplos sob demanda (só aparece se clicar no ícone ?) */}
              {isHelpOpen && (
                <div className="pt-3 border-t border-slate-100 dark:border-zinc-800/80 space-y-1.5">
                  <span className="text-[11px] font-medium text-slate-400 dark:text-zinc-500 block">
                    Exemplos:
                  </span>
                  <ul className="space-y-1 text-xs text-slate-600 dark:text-zinc-400">
                    {pillar.examples.map((ex) => (
                      <li key={ex} className="flex items-center gap-2">
                        <span
                          className={`w-1 h-1 rounded-full shrink-0 ${pillar.dot}`}
                        />
                        <span>{ex}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default BudgetCalculator;
