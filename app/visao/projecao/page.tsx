"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  Clock,
  Shield,
  TrendingUp,
  AlertTriangle,
  RotateCcw,
  Loader2,
  ChevronDown,
  Sparkles,
  Lightbulb,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ReferenceLine,
  CartesianGrid,
} from "recharts";
import {
  simulateTimeMachine,
  type FinancialVisionSnapshot,
} from "@/lib/financial-vision-types";
import { parseCurrencyInput } from "@/lib/constants";
import { CurrencyValue } from "@/components/currency-value";
import { usePrivacyMode } from "@/components/privacy-context";

function formatBRL(v: number): string {
  return (v || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

export default function Projecao12MesesPage() {
  const { isPrivate } = usePrivacyMode();
  const [snapshot, setSnapshot] = useState<FinancialVisionSnapshot | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [showTable, setShowTable] = useState<boolean>(false);
  const [showHowItWorks, setShowHowItWorks] = useState<boolean>(false);

  // Controles dos cenários "E se...?" (100% simulação — nunca altera dados reais)
  const [startingBalanceInput, setStartingBalanceInput] = useState<string>("");
  const [extraIncomeInput, setExtraIncomeInput] = useState<string>("0");
  const [expenseCutInput, setExpenseCutInput] = useState<string>("0");
  const [incomeLossMonths, setIncomeLossMonths] = useState<number>(0);
  const [incomeLossStart, setIncomeLossStart] = useState<number>(1);
  const [oneTimeType, setOneTimeType] = useState<"in" | "out">("in");
  const [oneTimeAmountInput, setOneTimeAmountInput] = useState<string>("0");
  const [oneTimeMonthOffset, setOneTimeMonthOffset] = useState<number>(5);

  useEffect(() => {
    document.title = "Projeção 12 Meses | Kamael Finance";
    let active = true;

    fetch("/api/visao-financeira", { cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw new Error("Falha ao carregar projeção");
        return r.json();
      })
      .then((data: FinancialVisionSnapshot) => {
        if (!active) return;
        setSnapshot(data);
        const startCash = Math.max(
          0,
          Number(
            (data.totalLiquidBalance + data.totalReservedInGoals).toFixed(2)
          )
        );
        setStartingBalanceInput(
          startCash > 0
            ? startCash.toLocaleString("pt-BR", {
                minimumFractionDigits: Number.isInteger(startCash) ? 0 : 2,
                maximumFractionDigits: 2,
              })
            : "0"
        );
      })
      .catch((err) => {
        console.error("Erro ao carregar Projeção 12 Meses:", err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const startingBalance = parseCurrencyInput(startingBalanceInput);
  const extraMonthlyIncome = parseCurrencyInput(extraIncomeInput);
  const monthlyExpenseCut = parseCurrencyInput(expenseCutInput);
  const rawOneTime = parseCurrencyInput(oneTimeAmountInput);
  const oneTimeAmount = oneTimeType === "out" ? -rawOneTime : rawOneTime;

  const hasScenarioActive =
    extraMonthlyIncome !== 0 ||
    monthlyExpenseCut !== 0 ||
    incomeLossMonths > 0 ||
    oneTimeAmount !== 0;

  const handleResetScenarios = () => {
    setExtraIncomeInput("0");
    setExpenseCutInput("0");
    setIncomeLossMonths(0);
    setIncomeLossStart(1);
    setOneTimeAmountInput("0");
    setOneTimeType("in");
    setOneTimeMonthOffset(5);
  };

  const result = useMemo(() => {
    return simulateTimeMachine({
      startingBalance,
      forecast12Months: snapshot?.forecast12Months || [],
      extraMonthlyIncome,
      monthlyExpenseCut,
      incomeLossMonths,
      incomeLossStartOffset: incomeLossStart,
      oneTimeAmount,
      oneTimeMonthOffset,
    });
  }, [
    startingBalance,
    snapshot,
    extraMonthlyIncome,
    monthlyExpenseCut,
    incomeLossMonths,
    incomeLossStart,
    oneTimeAmount,
    oneTimeMonthOffset,
  ]);

  const monthsOptions = snapshot?.forecast12Months || [];

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#09090b] px-4 py-6 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto pb-12 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-zinc-50">
              Projeção 12 Meses
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 mt-0.5">
              Veja para onde seu caixa vai no próximo ano e teste cenários
              &quot;E se...?&quot; sem alterar nenhum dado real da sua conta.
            </p>
          </div>

          {hasScenarioActive && (
            <button
              type="button"
              onClick={handleResetScenarios}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-xs font-medium text-slate-700 dark:text-zinc-200 transition-colors cursor-pointer self-start sm:self-auto"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Limpar cenários</span>
            </button>
          )}
        </div>

        {loading ? (
          <div className="py-24 flex flex-col items-center justify-center gap-2 text-slate-400 dark:text-zinc-500 text-xs">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>Construindo sua linha do tempo dos próximos 12 meses...</span>
          </div>
        ) : (
          <>
            {/* 4 KPIs Alinhados */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 flex flex-col">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                    Autonomia da reserva
                  </span>
                  <Shield className="w-4 h-4 text-emerald-500" />
                </div>
                <p className="text-2xl font-semibold text-slate-900 dark:text-zinc-50 tracking-tight tabular-nums mt-2">
                  {result.runwayMonths.toLocaleString("pt-BR")}{" "}
                  <span className="text-sm font-normal text-slate-400">
                    {result.runwayMonths === 1 ? "mês" : "meses"}
                  </span>
                </p>
                <div className="mt-auto pt-3">
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    Tempo aguentando sem renda (custo médio{" "}
                    <CurrencyValue
                      value={result.avgMonthlyOutflow}
                      subtleCents={false}
                    />
                    )
                  </p>
                </div>
              </div>

              <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 flex flex-col">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                    Caixa em 12 meses (atual)
                  </span>
                  <Clock className="w-4 h-4 text-slate-400 dark:text-zinc-500" />
                </div>
                <p
                  className={`text-2xl font-semibold tracking-tight mt-2 ${
                    result.baseFinalBalance < 0
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-slate-900 dark:text-zinc-50"
                  }`}
                >
                  <CurrencyValue value={result.baseFinalBalance} />
                </p>
                <div className="mt-auto pt-3">
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    Mantendo seu ritmo atual
                  </p>
                </div>
              </div>

              <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 flex flex-col">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                    Caixa simulado (&quot;E se...?&quot;)
                  </span>
                  <TrendingUp className="w-4 h-4 text-emerald-500" />
                </div>
                <p
                  className={`text-2xl font-semibold tracking-tight mt-2 ${
                    result.simFinalBalance < 0
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-emerald-600 dark:text-emerald-400"
                  }`}
                >
                  <CurrencyValue value={result.simFinalBalance} />
                </p>
                <div className="mt-auto pt-3">
                  <p className="text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                    {hasScenarioActive ? (
                      <>
                        Diferença:{" "}
                        <strong
                          className={
                            result.difference12m >= 0
                              ? "text-emerald-600 dark:text-emerald-400 font-medium"
                              : "text-rose-600 dark:text-rose-400 font-medium"
                          }
                        >
                          {result.difference12m >= 0 ? "+" : ""}
                          <CurrencyValue
                            value={result.difference12m}
                            subtleCents={false}
                          />
                        </strong>
                      </>
                    ) : (
                      "Ative um cenário abaixo para comparar"
                    )}
                  </p>
                </div>
              </div>

              <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 flex flex-col">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                    Menor caixa no ano
                  </span>
                  <AlertTriangle
                    className={`w-4 h-4 ${
                      result.lowestSimBalance < 0
                        ? "text-rose-500"
                        : "text-slate-400 dark:text-zinc-500"
                    }`}
                  />
                </div>
                <p
                  className={`text-2xl font-semibold tracking-tight mt-2 ${
                    result.lowestSimBalance < 0
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-slate-900 dark:text-zinc-50"
                  }`}
                >
                  <CurrencyValue value={result.lowestSimBalance} />
                </p>
                <div className="mt-auto pt-3">
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    Ponto mais baixo: {result.lowestSimMonthLabel}
                  </p>
                </div>
              </div>
            </div>

            {/* Como funciona + Base do cálculo usada (colapsável) */}
            <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl overflow-hidden">
              <button
                type="button"
                onClick={() => setShowHowItWorks((v) => !v)}
                className="w-full px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-zinc-800/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                  <Lightbulb className="w-4 h-4 text-amber-500 shrink-0" />
                  <span className="text-xs font-semibold text-slate-800 dark:text-zinc-100">
                    Como funciona esta projeção?
                  </span>
                  {snapshot && (
                    <span className="text-[11px] text-slate-400 dark:text-zinc-500 tabular-nums">
                      · Base usada: renda{" "}
                      <CurrencyValue
                        value={
                          snapshot.prefs.monthlyIncomeOverride ??
                          snapshot.avgMonthlyIncome
                        }
                        subtleCents={false}
                      />
                      /mês − gastos/faturas médios{" "}
                      <CurrencyValue
                        value={result.avgMonthlyOutflow}
                        subtleCents={false}
                      />
                      /mês
                    </span>
                  )}
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                    showHowItWorks ? "rotate-180" : ""
                  }`}
                />
              </button>

              {showHowItWorks && (
                <div className="px-4 sm:px-5 pb-4 pt-3 border-t border-slate-100 dark:border-white/[0.06] space-y-3 text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
                  <ul className="space-y-1.5 list-disc pl-4">
                    <li>
                      <strong className="text-slate-800 dark:text-zinc-100">
                        Quanto sua reserva aguenta:
                      </strong>{" "}
                      divide seu caixa/reserva inicial pelo seu custo médio
                      mensal — mostra quantos meses você consegue pagar tudo se
                      ficar sem renda hoje.
                    </li>
                    <li>
                      <strong className="text-slate-800 dark:text-zinc-100">
                        Caixa em 12 meses (atual):
                      </strong>{" "}
                      soma mês a mês sua renda menos contas fixas, assinaturas e
                      faturas futuras já lançadas nos cartões, partindo do seu
                      caixa inicial.
                    </li>
                    <li>
                      <strong className="text-slate-800 dark:text-zinc-100">
                        Cenários &quot;E se...?&quot;:
                      </strong>{" "}
                      permite testar sem risco o que acontece se você fizer uma
                      renda extra, cortar gastos, receber um 13º ou ficar alguns
                      meses sem salário — destacando em{" "}
                      <strong>Menor caixa no ano</strong> se algum mês ficaria
                      no vermelho.
                    </li>
                  </ul>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                      Testar exemplo rápido:
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        handleResetScenarios();
                        setIncomeLossMonths(3);
                        setIncomeLossStart(1);
                      }}
                      className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/[0.1] bg-slate-50 hover:bg-slate-100 dark:bg-zinc-950 dark:hover:bg-zinc-800 text-[11px] font-medium text-slate-700 dark:text-zinc-200 cursor-pointer"
                    >
                      3 meses sem renda
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleResetScenarios();
                        setExpenseCutInput("300");
                      }}
                      className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/[0.1] bg-slate-50 hover:bg-slate-100 dark:bg-zinc-950 dark:hover:bg-zinc-800 text-[11px] font-medium text-slate-700 dark:text-zinc-200 cursor-pointer"
                    >
                      Economizar R$ 300/mês
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleResetScenarios();
                        setExtraIncomeInput("500");
                      }}
                      className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/[0.1] bg-slate-50 hover:bg-slate-100 dark:bg-zinc-950 dark:hover:bg-zinc-800 text-[11px] font-medium text-slate-700 dark:text-zinc-200 cursor-pointer"
                    >
                      Renda extra +R$ 500/mês
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Painel de Cenários "E se...?" */}
            <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-500" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                  Simulador de cenários &quot;E se...?&quot;
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* Saldo / Reserva inicial */}
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block">
                    Caixa + reserva inicial (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={startingBalanceInput}
                    onChange={(e) =>
                      setStartingBalanceInput(
                        e.target.value.replace(/[^0-9.,]/g, "")
                      )
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-zinc-950 text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100"
                  />
                </div>

                {/* Aumento de renda */}
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block">
                    Renda extra por mês (+R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={extraIncomeInput}
                    onChange={(e) =>
                      setExtraIncomeInput(
                        e.target.value.replace(/[^0-9.,]/g, "")
                      )
                    }
                    placeholder="Ex: 500"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-zinc-950 text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100"
                  />
                  <div className="flex flex-wrap gap-1">
                    {[0, 500, 1000, 2000].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setExtraIncomeInput(String(v))}
                        className={`px-2 py-0.5 rounded text-[11px] border tabular-nums cursor-pointer ${
                          extraMonthlyIncome === v
                            ? "bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950"
                            : "border-slate-200 dark:border-white/[0.08] text-slate-500 dark:text-zinc-400"
                        }`}
                      >
                        {v === 0 ? "0" : `+${v}`}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Corte de gastos */}
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block">
                    Cortar gastos por mês (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={expenseCutInput}
                    onChange={(e) =>
                      setExpenseCutInput(e.target.value.replace(/[^0-9.,]/g, ""))
                    }
                    placeholder="Ex: 300"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-zinc-950 text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100"
                  />
                  <div className="flex flex-wrap gap-1">
                    {[0, 200, 500, 1000].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setExpenseCutInput(String(v))}
                        className={`px-2 py-0.5 rounded text-[11px] border tabular-nums cursor-pointer ${
                          monthlyExpenseCut === v
                            ? "bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950"
                            : "border-slate-200 dark:border-white/[0.08] text-slate-500 dark:text-zinc-400"
                        }`}
                      >
                        {v === 0 ? "0" : `-${v}`}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Meses sem renda (stress test) */}
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block">
                    Teste de estresse: meses sem renda
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      value={incomeLossMonths}
                      onChange={(e) =>
                        setIncomeLossMonths(Number(e.target.value))
                      }
                      className="h-9 px-2 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-zinc-950 text-xs text-slate-900 dark:text-zinc-100 cursor-pointer"
                    >
                      <option value={0}>0 meses</option>
                      <option value={1}>1 mês</option>
                      <option value={2}>2 meses</option>
                      <option value={3}>3 meses</option>
                      <option value={6}>6 meses</option>
                    </select>

                    <select
                      value={incomeLossStart}
                      disabled={incomeLossMonths === 0}
                      onChange={(e) =>
                        setIncomeLossStart(Number(e.target.value))
                      }
                      className="h-9 px-2 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-zinc-950 text-xs text-slate-900 dark:text-zinc-100 cursor-pointer disabled:opacity-40"
                    >
                      {monthsOptions.map((m, i) => (
                        <option key={m.key} value={i}>
                          A partir {m.shortLabel}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Evento único (13º / IPVA / bônus / viagem) */}
              <div className="pt-3 border-t border-slate-100 dark:border-white/[0.06] flex flex-wrap items-end gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
                    Evento único (ex: 13º salário, IPVA, bônus)
                  </label>
                  <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.08] rounded-lg text-xs">
                    <button
                      type="button"
                      onClick={() => setOneTimeType("in")}
                      className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                        oneTimeType === "in"
                          ? "bg-white dark:bg-zinc-800 text-emerald-600 dark:text-emerald-400"
                          : "text-slate-500"
                      }`}
                    >
                      + Entrada extra
                    </button>
                    <button
                      type="button"
                      onClick={() => setOneTimeType("out")}
                      className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                        oneTimeType === "out"
                          ? "bg-white dark:bg-zinc-800 text-rose-600 dark:text-rose-400"
                          : "text-slate-500"
                      }`}
                    >
                      - Gasto pontual
                    </button>
                  </div>
                </div>

                <input
                  type="text"
                  inputMode="decimal"
                  value={oneTimeAmountInput}
                  onChange={(e) =>
                    setOneTimeAmountInput(
                      e.target.value.replace(/[^0-9.,]/g, "")
                    )
                  }
                  placeholder="Valor (R$)"
                  className="w-32 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100"
                />

                <select
                  value={oneTimeMonthOffset}
                  onChange={(e) =>
                    setOneTimeMonthOffset(Number(e.target.value))
                  }
                  className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-xs text-slate-900 dark:text-zinc-100 cursor-pointer"
                >
                  {monthsOptions.map((m, i) => (
                    <option key={m.key} value={i}>
                      Em {m.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Gráfico de Linha do Tempo (12 meses) */}
            <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-zinc-100">
                    Evolução do saldo acumulado nos próximos 12 meses
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    Compara sua curva atual contra os cenários simulados acima.
                  </p>
                </div>

                <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-zinc-400">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-slate-400" />
                    Ritmo atual
                  </span>
                  {hasScenarioActive && (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" />
                      Cenário simulado
                    </span>
                  )}
                </div>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={result.points}
                    margin={{ top: 10, right: 8, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="rgba(148,163,184,0.18)"
                    />
                    <XAxis
                      dataKey="shortLabel"
                      tick={{ fontSize: 11, fill: "#94a3b8" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: "#94a3b8" }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) =>
                        isPrivate
                          ? "•••"
                          : `R$ ${Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(1)}k` : v}`
                      }
                    />
                    <ReferenceLine y={0} stroke="#f43f5e" strokeDasharray="4 4" />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const row = payload[0].payload;
                        return (
                          <div className="bg-zinc-950 text-zinc-100 border border-white/10 rounded-lg px-3 py-2 text-xs shadow-lg space-y-1">
                            <p className="font-semibold">
                              {row.label}
                              {row.isIncomeLossMonth ? " (sem renda)" : ""}
                            </p>
                            <p className="text-zinc-400 tabular-nums">
                              Ritmo atual:{" "}
                              {isPrivate
                                ? "R$ •••••"
                                : formatBRL(row.baseAccumulated)}
                            </p>
                            {hasScenarioActive && (
                              <p
                                className={`font-semibold tabular-nums ${
                                  row.simAccumulated < 0
                                    ? "text-rose-400"
                                    : "text-emerald-400"
                                }`}
                              >
                                Simulado:{" "}
                                {isPrivate
                                  ? "R$ •••••"
                                  : formatBRL(row.simAccumulated)}
                              </p>
                            )}
                          </div>
                        );
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="baseAccumulated"
                      stroke="#94a3b8"
                      fill="#94a3b8"
                      fillOpacity={0.14}
                      strokeWidth={2}
                    />
                    {hasScenarioActive && (
                      <Area
                        type="monotone"
                        dataKey="simAccumulated"
                        stroke="#10b981"
                        fill="#10b981"
                        fillOpacity={0.2}
                        strokeWidth={2}
                      />
                    )}
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              {/* Tabela detalhada retrátil */}
              <div className="border-t border-slate-100 dark:border-white/[0.06] pt-3">
                <button
                  type="button"
                  onClick={() => setShowTable((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                >
                  <span>
                    {showTable
                      ? "Ocultar tabela mês a mês"
                      : "Ver tabela mês a mês"}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${
                      showTable ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {showTable && (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="border-b border-slate-100 dark:border-white/[0.06] text-slate-400 dark:text-zinc-500">
                          <th className="py-2 font-medium">Mês</th>
                          <th className="py-2 font-medium text-right">
                            Saldo do mês (sim.)
                          </th>
                          <th className="py-2 font-medium text-right">
                            Caixa atual
                          </th>
                          <th className="py-2 font-medium text-right">
                            Caixa simulado
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05] tabular-nums">
                        {result.points.map((row) => (
                          <tr key={row.key}>
                            <td className="py-2 font-medium text-slate-800 dark:text-zinc-200">
                              {row.label}
                              {row.isIncomeLossMonth && (
                                <span className="ml-1.5 text-[10px] text-rose-500">
                                  sem renda
                                </span>
                              )}
                            </td>
                            <td
                              className={`py-2 text-right ${
                                row.simMonthlyNet < 0
                                  ? "text-rose-600 dark:text-rose-400"
                                  : "text-emerald-600 dark:text-emerald-400"
                              }`}
                            >
                              {row.simMonthlyNet >= 0 ? "+" : ""}
                              <CurrencyValue value={row.simMonthlyNet} />
                            </td>
                            <td className="py-2 text-right text-slate-500 dark:text-zinc-400">
                              <CurrencyValue value={row.baseAccumulated} />
                            </td>
                            <td
                              className={`py-2 text-right font-semibold ${
                                row.simAccumulated < 0
                                  ? "text-rose-600 dark:text-rose-400"
                                  : "text-slate-900 dark:text-zinc-100"
                              }`}
                            >
                              <CurrencyValue value={row.simAccumulated} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
