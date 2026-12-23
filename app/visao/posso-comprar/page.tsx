"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  ShoppingBag,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Clock,
  TrendingUp,
  Scale,
  SlidersHorizontal,
  Loader2,
  ChevronDown,
  Save,
  Lightbulb,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ReferenceLine,
  CartesianGrid,
  Cell,
} from "recharts";
import {
  simulatePurchaseImpact,
  type FinancialVisionSnapshot,
} from "@/lib/financial-vision-types";
import { parseCurrencyInput } from "@/lib/constants";
import { CurrencyValue } from "@/components/currency-value";
import { usePrivacyMode } from "@/components/privacy-context";
import { useModal } from "@/components/ui/custom-dialog-provider";

const QUICK_INSTALLMENTS = [2, 3, 6, 10, 12, 18];

function formatBRL(v: number): string {
  return (v || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

export default function PossoComprarPage() {
  const { isPrivate } = usePrivacyMode();
  const { showAlert } = useModal();

  const [snapshot, setSnapshot] = useState<FinancialVisionSnapshot | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [showBaseConfig, setShowBaseConfig] = useState<boolean>(false);
  const [showHowItWorks, setShowHowItWorks] = useState<boolean>(false);
  const [showTable, setShowTable] = useState<boolean>(false);
  const [savingPrefs, setSavingPrefs] = useState<boolean>(false);

  // Inputs da simulação
  const [itemName, setItemName] = useState<string>("");
  const [priceInput, setPriceInput] = useState<string>("");
  const [paymentMode, setPaymentMode] = useState<"installments" | "cash">(
    "installments"
  );
  const [installments, setInstallments] = useState<number>(12);
  const [monthlyInterestInput, setMonthlyInterestInput] = useState<string>("0");
  const [cashDiscountInput, setCashDiscountInput] = useState<string>("10");
  const [startMonthOffset, setStartMonthOffset] = useState<number>(1);

  // Preferências de base (renda, horas trabalhadas, CDI)
  const [incomeInput, setIncomeInput] = useState<string>("");
  const [workHoursInput, setWorkHoursInput] = useState<string>("176");
  const [cdiInput, setCdiInput] = useState<string>("13,25");

  useEffect(() => {
    document.title = "Posso Comprar? | Kamael Finance";
    let active = true;

    fetch("/api/visao-financeira", { cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw new Error("Falha ao carregar dados");
        return r.json();
      })
      .then((data: FinancialVisionSnapshot) => {
        if (!active) return;
        setSnapshot(data);
        const effIncome =
          data.prefs.monthlyIncomeOverride ?? data.avgMonthlyIncome;
        setIncomeInput(
          effIncome > 0
            ? effIncome.toLocaleString("pt-BR", {
                minimumFractionDigits: Number.isInteger(effIncome) ? 0 : 2,
                maximumFractionDigits: 2,
              })
            : ""
        );
        setWorkHoursInput(String(data.prefs.monthlyWorkHours || 176));
        setCdiInput(
          String(data.prefs.cdiAnnualRate || 13.25).replace(".", ",")
        );
      })
      .catch((err) => {
        console.error("Erro ao carregar Posso Comprar:", err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const parsedPrice = parseCurrencyInput(priceInput);
  const parsedInterest = parseCurrencyInput(monthlyInterestInput);
  const parsedDiscount = parseCurrencyInput(cashDiscountInput);
  const parsedIncome = parseCurrencyInput(incomeInput);
  const parsedWorkHours = Math.max(20, Math.round(Number(workHoursInput) || 176));
  const parsedCdi = Math.max(0, parseCurrencyInput(cdiInput) || 13.25);

  const baselineIncome =
    snapshot?.prefs.monthlyIncomeOverride ?? snapshot?.avgMonthlyIncome ?? 0;
  const effectiveMonthlyIncome =
    parsedIncome > 0 ? parsedIncome : baselineIncome;
  const incomeOverrideDelta = effectiveMonthlyIncome - baselineIncome;

  const simulation = useMemo(() => {
    return simulatePurchaseImpact({
      price: parsedPrice,
      paymentMode,
      installments,
      monthlyInterestRate: parsedInterest,
      cashDiscountPct: parsedDiscount,
      startMonthOffset,
      effectiveMonthlyIncome,
      monthlyWorkHours: parsedWorkHours,
      cdiAnnualRate: parsedCdi,
      forecast12Months: snapshot?.forecast12Months || [],
      incomeOverrideDelta,
    });
  }, [
    parsedPrice,
    paymentMode,
    installments,
    parsedInterest,
    parsedDiscount,
    startMonthOffset,
    effectiveMonthlyIncome,
    parsedWorkHours,
    parsedCdi,
    snapshot,
    incomeOverrideDelta,
  ]);

  const handleSavePrefs = async () => {
    setSavingPrefs(true);
    try {
      const res = await fetch("/api/visao-financeira", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "prefs",
          prefs: {
            monthlyIncomeOverride: parsedIncome > 0 ? parsedIncome : null,
            monthlyWorkHours: parsedWorkHours,
            cdiAnnualRate: parsedCdi,
          },
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        showAlert(data?.error || "Não foi possível salvar os parâmetros.", {
          variant: "error",
        });
      } else {
        setShowBaseConfig(false);
      }
    } catch {
      showAlert("Erro ao salvar os parâmetros.", { variant: "error" });
    } finally {
      setSavingPrefs(false);
    }
  };

  const verdictStyle =
    parsedPrice <= 0
      ? "bg-white dark:bg-zinc-900/70 border-slate-200 dark:border-white/[0.08]"
      : simulation.verdict === "APROVADA"
      ? "bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-500/30"
      : simulation.verdict === "ATENCAO"
      ? "bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-500/30"
      : "bg-rose-50/80 dark:bg-rose-950/30 border-rose-200 dark:border-rose-500/30";

  const VerdictIcon =
    parsedPrice <= 0
      ? ShoppingBag
      : simulation.verdict === "APROVADA"
      ? CheckCircle2
      : simulation.verdict === "ATENCAO"
      ? AlertTriangle
      : XCircle;

  const verdictIconColor =
    parsedPrice <= 0
      ? "text-slate-400 dark:text-zinc-500"
      : simulation.verdict === "APROVADA"
      ? "text-emerald-600 dark:text-emerald-400"
      : simulation.verdict === "ATENCAO"
      ? "text-amber-600 dark:text-amber-400"
      : "text-rose-600 dark:text-rose-400";

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#09090b] px-4 py-6 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto pb-12 space-y-6">
        {/* Cabeçalho */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-zinc-50">
              Posso Comprar?
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 mt-0.5">
              Teste o impacto real de qualquer compra nos seus próximos 12 meses
              antes de passar o cartão.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowBaseConfig((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-xs font-medium text-slate-700 dark:text-zinc-200 transition-colors cursor-pointer self-start sm:self-auto"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Base de renda &amp; horas</span>
          </button>
        </div>

        {loading ? (
          <div className="py-24 flex flex-col items-center justify-center gap-2 text-slate-400 dark:text-zinc-500 text-xs">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>Analisando suas receitas, contas fixas e parcelas...</span>
          </div>
        ) : (
          <>
            {/* Como funciona o simulador (colapsável para manter a tela limpa) */}
            <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl overflow-hidden">
              <button
                type="button"
                onClick={() => setShowHowItWorks((v) => !v)}
                className="w-full px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-zinc-800/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                  <Lightbulb className="w-4 h-4 text-amber-500 shrink-0" />
                  <span className="text-xs font-semibold text-slate-800 dark:text-zinc-100">
                    Como funciona o simulador &quot;Posso Comprar?&quot;
                  </span>
                  {effectiveMonthlyIncome > 0 && (
                    <span className="text-[11px] text-slate-400 dark:text-zinc-500 tabular-nums">
                      · Base: renda{" "}
                      <CurrencyValue
                        value={effectiveMonthlyIncome}
                        subtleCents={false}
                      />
                      /mês ({parsedWorkHours}h)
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
                <div className="px-4 sm:px-5 pb-4 pt-3 border-t border-slate-100 dark:border-white/[0.06] space-y-2.5 text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
                  <ul className="space-y-1.5 list-disc pl-4">
                    <li>
                      <strong className="text-slate-800 dark:text-zinc-100">
                        Veredito (Tranquilo / Atenção / Risco):
                      </strong>{" "}
                      o sistema puxa automaticamente sua renda mensal, desconta
                      contas fixas, assinaturas e todas as faturas futuras já
                      lançadas nos seus cartões e verifica se a nova parcela
                      deixa algum dos próximos 12 meses apertado ou no vermelho.
                    </li>
                    <li>
                      <strong className="text-slate-800 dark:text-zinc-100">
                        Custo em horas de vida:
                      </strong>{" "}
                      divide sua renda pelas horas trabalhadas no mês (ajustável
                      em <em>Base de renda &amp; horas</em>) para mostrar
                      quantas horas e dias de trabalho aquele item realmente
                      custa.
                    </li>
                    <li>
                      <strong className="text-slate-800 dark:text-zinc-100">
                        À vista vs. Parcelado (CDI):
                      </strong>{" "}
                      compara matematicamente o desconto à vista contra parcelar
                      e deixar o dinheiro rendendo em uma caixinha/CDB (já
                      descontando imposto de renda), indicando qual opção coloca
                      mais dinheiro no seu bolso.
                    </li>
                    <li>
                      <strong className="text-slate-800 dark:text-zinc-100">
                        Se você investisse esse valor:
                      </strong>{" "}
                      mostra quanto esse valor renderia em 1, 3 e 5 anos no CDI
                      líquido se fosse investido em vez de gasto.
                    </li>
                  </ul>
                  <p className="text-[11px] text-slate-400 dark:text-zinc-500">
                    Tudo aqui é 100% simulação — testar uma compra não cria
                    despesa nem altera suas faturas reais.
                  </p>
                </div>
              )}
            </div>

            {/* Painel retrátil de parâmetros base (renda, horas/mês, CDI) */}
            {(showBaseConfig || effectiveMonthlyIncome <= 0) && (
              <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                      Parâmetros da simulação
                    </h2>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                      {snapshot && snapshot.avgMonthlyIncome > 0
                        ? `Detectamos renda média de ${
                            isPrivate
                              ? "R$ •••••"
                              : formatBRL(snapshot.avgMonthlyIncome)
                          } e gastos fixos/assinaturas de ${
                            isPrivate
                              ? "R$ •••••"
                              : formatBRL(snapshot.avgMonthlyFixedExpenses)
                          }/mês. Ajuste abaixo se quiser simular outro cenário.`
                        : "Informe sua renda mensal abaixo para calcular sua folga e o custo em horas de trabalho."}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
                      Renda mensal (R$)
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={incomeInput}
                      onChange={(e) =>
                        setIncomeInput(e.target.value.replace(/[^0-9.,]/g, ""))
                      }
                      placeholder="Ex: 4.500,00"
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-zinc-950 text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
                      Horas trabalhadas / mês
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={workHoursInput}
                      onChange={(e) =>
                        setWorkHoursInput(
                          e.target.value.replace(/\D/g, "").slice(0, 3)
                        )
                      }
                      placeholder="176"
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-zinc-950 text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
                      CDI anual (% a.a.)
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={cdiInput}
                      onChange={(e) =>
                        setCdiInput(e.target.value.replace(/[^0-9.,]/g, ""))
                      }
                      placeholder="13,25"
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-zinc-950 text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={savingPrefs}
                    onClick={handleSavePrefs}
                    className="h-9 px-3.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                  >
                    {savingPrefs ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    <span>Salvar padrão</span>
                  </button>
                </div>
              </div>
            )}

            {/* Formulário da compra */}
            <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end">
                <div className="md:col-span-4 space-y-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block">
                    O que você quer comprar? (opcional)
                  </label>
                  <input
                    type="text"
                    value={itemName}
                    onChange={(e) => setItemName(e.target.value)}
                    placeholder="Ex: Celular, Notebook, Sofá..."
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/60 dark:bg-zinc-950 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400"
                  />
                </div>

                <div className="md:col-span-3 space-y-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block">
                    Valor do item (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={priceInput}
                    onChange={(e) =>
                      setPriceInput(e.target.value.replace(/[^0-9.,]/g, ""))
                    }
                    placeholder="Ex: 2.400,00"
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/60 dark:bg-zinc-950 text-sm font-semibold tabular-nums text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400"
                  />
                </div>

                <div className="md:col-span-3 space-y-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block">
                    Forma de pagamento
                  </label>
                  <div className="grid grid-cols-2 gap-1 p-1 h-10 rounded-lg bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.08] text-xs">
                    <button
                      type="button"
                      onClick={() => setPaymentMode("installments")}
                      className={`rounded-md font-medium transition-colors cursor-pointer ${
                        paymentMode === "installments"
                          ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-50 shadow-2xs"
                          : "text-slate-600 dark:text-zinc-400"
                      }`}
                    >
                      Parcelado
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMode("cash")}
                      className={`rounded-md font-medium transition-colors cursor-pointer ${
                        paymentMode === "cash"
                          ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-50 shadow-2xs"
                          : "text-slate-600 dark:text-zinc-400"
                      }`}
                    >
                      À vista
                    </button>
                  </div>
                </div>

                <div className="md:col-span-2 space-y-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block">
                    1º pagamento
                  </label>
                  <select
                    value={startMonthOffset}
                    onChange={(e) => setStartMonthOffset(Number(e.target.value))}
                    className="w-full h-10 px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/60 dark:bg-zinc-950 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400 cursor-pointer"
                  >
                    <option value={0}>Mês atual</option>
                    <option value={1}>Próximo mês</option>
                  </select>
                </div>
              </div>

              {/* Linha 2: Parcelas, Juros e Desconto à vista */}
              <div className="flex flex-wrap items-end justify-between gap-4 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
                <div className="space-y-1.5">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
                    Parcelas ({paymentMode === "cash" ? "usado no comparador" : "simulação"})
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {QUICK_INSTALLMENTS.map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setInstallments(n)}
                        className={`px-2.5 py-1.5 rounded-md text-xs font-medium border tabular-nums transition-colors cursor-pointer ${
                          installments === n
                            ? "bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100"
                            : "bg-slate-50 hover:bg-slate-100 dark:bg-zinc-950/60 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-white/[0.08]"
                        }`}
                      >
                        {n}x
                      </button>
                    ))}
                    <input
                      type="number"
                      min={1}
                      max={36}
                      value={installments}
                      onChange={(e) =>
                        setInstallments(
                          Math.max(1, Math.min(36, Number(e.target.value) || 1))
                        )
                      }
                      aria-label="Número de parcelas"
                      className="w-16 h-8 px-2 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-xs font-semibold tabular-nums text-center text-slate-900 dark:text-zinc-100"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-end gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
                      Juros parcelado (% a.m.)
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={monthlyInterestInput}
                      onChange={(e) =>
                        setMonthlyInterestInput(
                          e.target.value.replace(/[^0-9.,]/g, "")
                        )
                      }
                      placeholder="0"
                      className="w-28 h-8 px-2.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
                      Desconto à vista (%)
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={cashDiscountInput}
                      onChange={(e) =>
                        setCashDiscountInput(
                          e.target.value.replace(/[^0-9.,]/g, "")
                        )
                      }
                      placeholder="10"
                      className="w-28 h-8 px-2.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Banner de Veredito */}
            <div
              className={`border rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${verdictStyle}`}
            >
              <div className="flex items-start gap-3">
                <VerdictIcon
                  className={`w-6 h-6 shrink-0 mt-0.5 ${verdictIconColor}`}
                />
                <div className="space-y-1">
                  <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-zinc-50">
                    {itemName.trim() && parsedPrice > 0
                      ? `${itemName.trim()}: ${simulation.verdictTitle}`
                      : simulation.verdictTitle}
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
                    {simulation.verdictMessage}
                  </p>
                </div>
              </div>

              {parsedPrice > 0 && (
                <div className="text-left sm:text-right shrink-0">
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">
                    {paymentMode === "cash"
                      ? `À vista (${parsedDiscount}% desc.)`
                      : `${installments}x de`}
                  </span>
                  <span className="text-xl font-semibold text-slate-900 dark:text-zinc-50 tabular-nums">
                    <CurrencyValue
                      value={
                        paymentMode === "cash"
                          ? simulation.cashPrice
                          : simulation.installmentValue
                      }
                    />
                  </span>
                </div>
              )}
            </div>

            {/* 3 Cards de Impacto Real */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Card 1: Horas de Vida */}
              <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 flex flex-col">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                    Custo em horas de vida
                  </span>
                  <Clock className="w-4 h-4 text-slate-400 dark:text-zinc-500" />
                </div>
                <p className="text-2xl font-semibold text-slate-900 dark:text-zinc-50 tracking-tight tabular-nums mt-2">
                  {parsedPrice > 0 && simulation.hourlyRate > 0
                    ? `${simulation.workHoursCost.toLocaleString("pt-BR")}h`
                    : "—"}
                </p>
                <div className="mt-auto pt-3 space-y-0.5">
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    {parsedPrice > 0 && simulation.hourlyRate > 0 ? (
                      <>
                        Equivale a{" "}
                        <strong className="font-medium text-slate-800 dark:text-zinc-200">
                          {simulation.workDaysCost.toLocaleString("pt-BR")} dias
                        </strong>{" "}
                        de trabalho (8h/dia)
                      </>
                    ) : (
                      "Informe valor e renda mensal para calcular"
                    )}
                  </p>
                  {simulation.hourlyRate > 0 && (
                    <p className="text-[11px] text-slate-400 dark:text-zinc-500 tabular-nums">
                      Sua hora vale{" "}
                      {isPrivate ? "R$ •••" : formatBRL(simulation.hourlyRate)}
                    </p>
                  )}
                </div>
              </div>

              {/* Card 2: Comparador À vista vs. Parcelado no CDI */}
              <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 flex flex-col">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                    À vista vs. Parcelado (CDI)
                  </span>
                  <Scale className="w-4 h-4 text-slate-400 dark:text-zinc-500" />
                </div>
                <p className="text-xl font-semibold text-emerald-600 dark:text-emerald-400 tracking-tight mt-2">
                  {parsedPrice <= 0
                    ? "—"
                    : simulation.cashVsInstallmentWinner === "cash"
                    ? "Melhor pagar à vista"
                    : simulation.cashVsInstallmentWinner === "installments"
                    ? "Melhor parcelar + CDI"
                    : "Empate técnico"}
                </p>
                <div className="mt-auto pt-3">
                  <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed">
                    {simulation.cashVsInstallmentExplanation}
                  </p>
                </div>
              </div>

              {/* Card 3: Custo de Oportunidade */}
              <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 flex flex-col">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                    Se você investisse esse valor
                  </span>
                  <TrendingUp className="w-4 h-4 text-emerald-500" />
                </div>
                <p className="text-2xl font-semibold text-emerald-600 dark:text-emerald-400 tracking-tight mt-2">
                  {parsedPrice > 0 ? (
                    <CurrencyValue value={simulation.opportunity3Years} />
                  ) : (
                    "—"
                  )}
                </p>
                <div className="mt-auto pt-3 space-y-0.5">
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    Em 3 anos no CDI líquido ({cdiInput}% a.a.)
                  </p>
                  {parsedPrice > 0 && (
                    <p className="text-[11px] text-slate-400 dark:text-zinc-500 tabular-nums">
                      Em 1 ano:{" "}
                      {isPrivate
                        ? "R$ •••••"
                        : formatBRL(simulation.opportunity1Year)}{" "}
                      · Em 5 anos:{" "}
                      {isPrivate
                        ? "R$ •••••"
                        : formatBRL(simulation.opportunity5Years)}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Gráfico Antes vs Depois (12 meses) */}
            <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-zinc-100">
                    Folga mensal nos próximos 12 meses (Antes vs. Depois)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    Considera sua renda mensal menos gastos fixos, assinaturas e
                    faturas futuras já registradas nos cartões.
                  </p>
                </div>

                <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-zinc-400">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-slate-300 dark:bg-zinc-600" />
                    Antes
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" />
                    Depois (ok)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-rose-500" />
                    No vermelho
                  </span>
                </div>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={simulation.monthlyComparison}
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
                          : `R$ ${Math.round(v / 1000) !== 0 ? `${(v / 1000).toFixed(1)}k` : v}`
                      }
                    />
                    <ReferenceLine y={0} stroke="#64748b" strokeDasharray="4 4" />
                    <Tooltip
                      cursor={{ fill: "rgba(148,163,184,0.08)" }}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const row = payload[0].payload;
                        return (
                          <div className="bg-zinc-950 text-zinc-100 border border-white/10 rounded-lg px-3 py-2 text-xs shadow-lg space-y-1">
                            <p className="font-semibold">{row.label}</p>
                            <p className="text-zinc-400 tabular-nums">
                              Antes:{" "}
                              {isPrivate ? "R$ •••••" : formatBRL(row.freeBefore)}
                            </p>
                            {row.addedCost > 0 && (
                              <p className="text-amber-300 tabular-nums">
                                Nova parcela: -
                                {isPrivate ? "R$ •••" : formatBRL(row.addedCost)}
                              </p>
                            )}
                            <p
                              className={`font-semibold tabular-nums ${
                                row.freeAfter < 0
                                  ? "text-rose-400"
                                  : "text-emerald-400"
                              }`}
                            >
                              Depois:{" "}
                              {isPrivate ? "R$ •••••" : formatBRL(row.freeAfter)}
                            </p>
                          </div>
                        );
                      }}
                    />
                    <Bar
                      dataKey="freeBefore"
                      name="Antes"
                      fill="#94a3b8"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={22}
                    />
                    <Bar
                      dataKey="freeAfter"
                      name="Depois"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={22}
                    >
                      {simulation.monthlyComparison.map((entry) => (
                        <Cell
                          key={entry.key}
                          fill={entry.isNegativeAfter ? "#f43f5e" : "#10b981"}
                        />
                      ))}
                    </Bar>
                  </BarChart>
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
                      ? "Ocultar detalhamento mês a mês"
                      : "Ver detalhamento mês a mês"}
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
                            Folga atual
                          </th>
                          <th className="py-2 font-medium text-right">
                            Nova compra
                          </th>
                          <th className="py-2 font-medium text-right">
                            Folga depois
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05] tabular-nums">
                        {simulation.monthlyComparison.map((row) => (
                          <tr key={row.key}>
                            <td className="py-2 font-medium text-slate-800 dark:text-zinc-200">
                              {row.label}
                            </td>
                            <td className="py-2 text-right text-slate-600 dark:text-zinc-400">
                              <CurrencyValue value={row.freeBefore} />
                            </td>
                            <td className="py-2 text-right text-amber-600 dark:text-amber-400">
                              {row.addedCost > 0 ? (
                                <>
                                  -<CurrencyValue value={row.addedCost} />
                                </>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td
                              className={`py-2 text-right font-semibold ${
                                row.isNegativeAfter
                                  ? "text-rose-600 dark:text-rose-400"
                                  : "text-emerald-600 dark:text-emerald-400"
                              }`}
                            >
                              <CurrencyValue value={row.freeAfter} />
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
