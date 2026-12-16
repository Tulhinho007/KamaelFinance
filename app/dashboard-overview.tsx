"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  PieChart, Pie, Cell, Tooltip, ResponsiveContainer,
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Legend, LineChart, Line
} from "recharts";
import {
  Plus, TrendingUp, TrendingDown, DollarSign, Target, CreditCard,
  Building2, Zap, ChevronRight, ChevronLeft, CheckCircle2, Clock, AlertCircle,
  Sparkles, ArrowUpRight, ArrowDownRight, X, History, Calendar, FileText, Filter, HelpCircle,
  Wallet, ChevronDown, Check, FileBarChart2
} from "lucide-react";
import { usePeriod } from "@/components/period-context";
import { NewPurchaseModal } from "@/components/new-purchase-modal";
import { OFXReconciliationModal } from "@/components/ofx-reconciliation-modal";
import { MonthlyReportModal, MonthlyReportData } from "@/components/monthly-report-modal";
import { MetricInfoModal, MetricKey } from "@/components/metric-info-modal";
import { CurrencyValue } from "@/components/currency-value";
import { CardContaFluxo } from "@/components/card-conta-fluxo";
import { InjectBalanceModal, BalanceMovementOrigin } from "@/components/inject-balance-modal";
import { UpcomingDueAlertBanner } from "@/components/upcoming-due-alert-banner";
import { useModal } from "@/components/ui/custom-dialog-provider";
import {
  getDashboardBundleAction, createRevenueAction, addAporteAction,
  payCommitmentAction,
  MonthlyCashFlowRollForwardResult
} from "@/lib/actions";
import { getConsolidatedMonthBills } from "@/lib/bills-data";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function walletIcon(type: string) {
  if (type === "CREDIT_CARD") return CreditCard;
  if (type === "TICKET")      return Zap;
  return Building2;
}

// Tooltip customizado adaptável (estilo Stripe / Linear / Raycast)
const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-white/95 dark:bg-zinc-950/95 text-slate-900 dark:text-white rounded-xl border border-slate-200/80 dark:border-white/[0.08] backdrop-blur-md p-3 shadow-xl dark:shadow-2xl text-xs space-y-1.5 select-none">
        {label && <p className="font-semibold text-slate-600 dark:text-zinc-400 border-b border-slate-100 dark:border-white/[0.06] pb-1 mb-1">{label}</p>}
        {payload.map((p: any, idx: number) => (
          <div key={idx} className="flex items-center justify-between gap-4 font-tnum tabular-nums">
            <span className="flex items-center gap-1.5 text-slate-600 dark:text-zinc-300">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: p.color || p.fill }} />
              {p.name}:
            </span>
            <span className="font-semibold text-slate-900 dark:text-white tracking-tight">{brl(Number(p.value))}</span>
          </div>
        ))}
      </div>
    );
  }
  return null;
};

export function DashboardOverview() {
  const { selectedMonth, selectedYear, setPeriod, goToCurrentMonth } = usePeriod();
  const { showAlert } = useModal();

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const [selectedDashboardYear, setSelectedDashboardYear] = useState<number>(() => selectedYear || new Date().getFullYear());
  const [monthlyRollForward, setMonthlyRollForward] = useState<MonthlyCashFlowRollForwardResult | null>(null);

  // Conciliação OFX & Modal de Detalhamento do Cálculo (Auditoria)
  const [ofxModalOpen, setOfxModalOpen] = useState(false);
  const [activeMetricModal, setActiveMetricModal] = useState<MetricKey | null>(null);

  // Modais de ação rápida
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);
  const [revenueModalOpen, setRevenueModalOpen]   = useState(false);
  const [aporteModalOpen, setAporteModalOpen]     = useState(false);
  const [historyModalOpen, setHistoryModalOpen]   = useState(false);
  const [selectedGoalId, setSelectedGoalId]       = useState("");


  // Menu suspenso de Novo Lançamento (ação primária unificada)
  const [newEntryMenuOpen, setNewEntryMenuOpen] = useState(false);
  const newEntryMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (newEntryMenuRef.current && !newEntryMenuRef.current.contains(e.target as Node)) {
        setNewEntryMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Form states
  const [injectModalOpen, setInjectModalOpen]   = useState(false);
  const [injectOrigin, setInjectOrigin]         = useState<BalanceMovementOrigin>("DEPOSITO");
  const [injectTipoOperacao, setInjectTipoOperacao] = useState<"ENTRADA" | "SAIDA">("ENTRADA");
  const [revDesc, setRevDesc]         = useState("Salário");
  const [revCategory, setRevCategory] = useState("Salário");
  const [revAmount, setRevAmount]     = useState<number | "">("");
  const [revDate, setRevDate]         = useState(new Date().toISOString().split("T")[0]);
  const [revCompetenceMonth, setRevCompetenceMonth] = useState<number>(() => new Date().getMonth() + 1);
  const [revCompetenceYear, setRevCompetenceYear]   = useState<number>(() => selectedYear || new Date().getFullYear());
  const [revCompetenceSuggested, setRevCompetenceSuggested] = useState(false);
  const [savingRev, setSavingRev]     = useState(false);
  const [dashboardWallets, setDashboardWallets] = useState<any[]>([]);
  const [revWalletId, setRevWalletId] = useState<string>("");

  // Garante que, ao retornar de qualquer outra página para o Dashboard, o contexto sempre volte ao mês atual corrente
  useEffect(() => {
    if (goToCurrentMonth) {
      goToCurrentMonth();
    }
  }, []);

  const checkAndSuggestSalaryCompetence = (dateStr: string, desc: string, cat?: string) => {
    if (!dateStr) return;
    const isSalary = (cat && cat.toLowerCase().includes("salário")) ||
                     (desc && desc.toLowerCase().includes("salário")) ||
                     (desc && desc.toLowerCase().includes("salario"));
    if (isSalary) {
      const parts = dateStr.split("-");
      if (parts.length >= 3) {
        const y = Number(parts[0]);
        const m = Number(parts[1]);
        const d = Number(parts[2]);
        if (d >= 1 && d <= 10) {
          let prevM = m - 1;
          let prevY = y;
          if (prevM < 1) { prevM = 12; prevY = y - 1; }
          setRevCompetenceMonth(prevM);
          setRevCompetenceYear(prevY);
          setRevCompetenceSuggested(true);
          return;
        }
      }
    }
    setRevCompetenceSuggested(false);
  };

  const handleRevDateChange = (val: string) => {
    setRevDate(val);
    checkAndSuggestSalaryCompetence(val, revDesc, revCategory);
  };

  const handleRevDescChange = (val: string) => {
    setRevDesc(val);
    checkAndSuggestSalaryCompetence(revDate, val, revCategory);
  };

  const handleRevCategoryChange = (val: string) => {
    setRevCategory(val);
    checkAndSuggestSalaryCompetence(revDate, revDesc, val);
  };

  const [aporteAmount, setAporteAmount] = useState<number | "">("");
  const [savingAporte, setSavingAporte] = useState(false);

  // Baixa rápida de contas pendentes direto do Dashboard
  const [quickPayBill, setQuickPayBill] = useState<{ id: string; descricao: string; valor: number; categoria: string } | null>(null);
  const [quickPayWalletId, setQuickPayWalletId] = useState<string>("");
  const [quickPaying, setQuickPaying] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);

  const handleConfirmQuickPay = async () => {
    if (!quickPayBill) return;
    const bankList = (data?.cards || []).filter(
      (c: any) => c.walletType === "CONTA_CORRENTE" || c.walletType === "CONTA" || c.walletType === "DEBITO"
    );
    const chosenId = quickPayWalletId || bankList[0]?.id;
    if (!chosenId) {
      showAlert("Cadastre uma conta bancária antes de confirmar o pagamento.", { variant: "warning" });
      return;
    }

    setQuickPaying(true);
    try {
      const todayStr = new Date().toISOString().split("T")[0];
      await payCommitmentAction({
        commitmentId: quickPayBill.id,
        formaPagamento: "SALDO_CONTA",
        contaBancariaId: chosenId,
        dataBaixa: todayStr,
      });
      const chosenBank = bankList.find((c: any) => c.id === chosenId);
      const bankLabel = chosenBank?.bankName || chosenBank?.title || "conta bancária";
      setQuickPayBill(null);
      await loadDashboardData();
      showAlert(`Pagamento de "${quickPayBill.descricao}" confirmado via ${bankLabel}!`, { variant: "success" });
    } catch (err: any) {
      console.error("Erro na baixa rápida do Dashboard:", err);
      showAlert(err?.message || "Erro ao registrar pagamento.", { variant: "error" });
    } finally {
      setQuickPaying(false);
    }
  };

  // Sincronização se o ano mudar externamente (via PeriodContext)
  useEffect(() => {
    if (selectedYear && selectedYear !== selectedDashboardYear) {
      setSelectedDashboardYear(selectedYear);
    }
  }, [selectedYear]);

  const handleYearChange = (newYear: number) => {
    setSelectedDashboardYear(newYear);
    setPeriod(0, newYear);
  };

  const handleGoToCurrentYear = () => {
    const curYear = new Date().getFullYear();
    setSelectedDashboardYear(curYear);
    setPeriod(0, curYear);
  };

  const loadDashboardData = async (skipLoadingState = false) => {
    if (!skipLoadingState) setLoading(true);
    setError(null);
    try {
      // ⚡ Chamada consolidada no escopo anual (month = null)
      const { overview, wallets: wList, cashFlow: rollForwardRes } = await getDashboardBundleAction(
        selectedDashboardYear,
        null
      );
      setData(overview);
      setMonthlyRollForward(rollForwardRes || null);
      const walletsData = wList || [];
      setDashboardWallets(walletsData);
      const defaultBank = walletsData.find((w: any) => w.walletType !== "CREDIT_CARD" && (w as any).tipo !== "CREDITO" && w.walletType !== "TICKET" && w.walletType !== "BENEFICIO");
      if (defaultBank) {
        setRevWalletId(prev => prev || defaultBank.id);
      }
      // Persiste no cache da sessão para abertura instantânea (0ms) no próximo carregamento
      try {
        const cacheKey = `kamael_dash_${selectedDashboardYear}_annual`;
        sessionStorage.setItem(cacheKey, JSON.stringify({ overview, wallets: walletsData, cashFlow: rollForwardRes }));
      } catch (cacheErr) {}
    } catch (err: any) {
      console.error(err);
      setError(err?.message || "Erro ao carregar dados do painel.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let hasCache = false;
    try {
      const cacheKey = `kamael_dash_${selectedDashboardYear}_annual`;
      const cachedStr = sessionStorage.getItem(cacheKey);
      if (cachedStr) {
        const cached = JSON.parse(cachedStr);
        if (cached?.overview) {
          setData(cached.overview);
          setMonthlyRollForward(cached.cashFlow || null);
          setDashboardWallets(cached.wallets || []);
          setLoading(false);
          hasCache = true;
        }
      }
    } catch (cacheErr) {}
    loadDashboardData(hasCache);
  }, [selectedDashboardYear]);

  const handleRevenueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(revAmount);
    if (!revDesc || val <= 0 || !revDate) return;
    setSavingRev(true);
    try {
      const compDateStr = `${revCompetenceYear}-${String(revCompetenceMonth).padStart(2, "0")}-01`;
      await createRevenueAction(
        revDesc,
        val,
        revDate,
        revWalletId || undefined,
        "COMPLETED",
        compDateStr,
        revCategory,
        revCompetenceMonth,
        revCompetenceYear
      );
      await loadDashboardData();
      setRevenueModalOpen(false);
      setRevDesc("Salário");
      setRevCategory("Salário");
      setRevAmount("");
    } catch (err) {
      console.error(err);
      showAlert("Erro ao lançar receita.", { variant: "error" });
    } finally {
      setSavingRev(false);
    }
  };

  const handleAporteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(aporteAmount);
    if (!selectedGoalId || val <= 0) return;
    setSavingAporte(true);
    try {
      await addAporteAction(selectedGoalId, val);
      await loadDashboardData();
      setAporteModalOpen(false);
      setAporteAmount("");
    } catch (err) {
      console.error(err);
      showAlert("Erro ao realizar aporte.", { variant: "error" });
    } finally {
      setSavingAporte(false);
    }
  };

  if (error && !data) {
    return (
      <div className="p-6 md:p-10 max-w-7xl mx-auto flex flex-col items-center justify-center min-h-[50vh] text-center gap-4">
        <div className="w-14 h-14 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 flex items-center justify-center text-rose-600">
          <AlertCircle className="w-7 h-7" />
        </div>
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Não foi possível carregar os dados</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm">{error}</p>
        </div>
        <button
          onClick={() => loadDashboardData(false)}
          className="mt-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl transition-all shadow-md cursor-pointer"
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  if (loading && !data) {
    return (
      <div className="p-6 md:p-10 max-w-7xl mx-auto flex flex-col gap-6 animate-pulse select-none">
        {/* Header skeleton */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-white/[0.08]">
          <div className="space-y-2">
            <div className="h-7 bg-slate-200 dark:bg-zinc-800 rounded-lg w-48" />
            <div className="h-4 bg-slate-100 dark:bg-zinc-800/60 rounded w-64" />
          </div>
          <div className="h-10 bg-slate-200 dark:bg-zinc-800 rounded-xl w-72" />
        </div>

        {/* 3 KPI cards skeleton */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6 my-4 md:my-6">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-36 bg-white dark:bg-zinc-900/60 rounded-2xl border border-slate-200/60 dark:border-white/[0.08] p-5 space-y-3">
              <div className="h-4 bg-slate-200 dark:bg-zinc-800 rounded w-28" />
              <div className="h-8 bg-slate-200 dark:bg-zinc-800 rounded w-44" />
              <div className="h-3 bg-slate-100 dark:bg-zinc-800/60 rounded w-36" />
            </div>
          ))}
        </div>

        {/* Carousel / Contas skeleton */}
        <div className="h-44 bg-white dark:bg-zinc-900/60 rounded-2xl border border-slate-200/60 dark:border-white/[0.08] p-6 space-y-4">
          <div className="h-5 bg-slate-200 dark:bg-zinc-800 rounded w-44" />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-24 bg-slate-100 dark:bg-zinc-800/60 rounded-xl" />
            ))}
          </div>
        </div>

        {/* Charts skeleton */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-72 bg-white dark:bg-zinc-900/60 rounded-2xl border border-slate-200/60 dark:border-white/[0.08] p-6" />
          <div className="h-72 bg-white dark:bg-zinc-900/60 rounded-2xl border border-slate-200/60 dark:border-white/[0.08] p-6" />
        </div>
      </div>
    );
  }

  const today = new Date();

  const rawUpcoming: any[] = data?.upcomingBills ?? (data?.cards || [])
    .filter((c: any) => c.walletType === "CREDIT_CARD" && c.faturaAtual > 0 && !c.isPaid)
    .map((c: any) => ({
      id: c.id,
      title: c.title,
      valor: c.faturaAtual,
      vencimento: c.vencimentoStr || `${String(c.vencimento).padStart(2, "0")}/${String(today.getMonth() + 1).padStart(2, "0")}/${selectedDashboardYear}`,
      isPast: !!c.isPast,
      statusLabel: c.isPast ? "VENCIDA" : "PENDENTE",
      statusBadgeVariant: c.isPast ? "overdue" : "pending",
    }));

  const upcomingBills: any[] = (rawUpcoming || []).filter(
    (b: any) => !b.isPaid && b.statusLabel !== "PAGO" && b.statusLabel !== "PAGA" && Number(b.valor || 0) > 0
  );

  return (
    <div className="p-4 sm:p-6 md:p-10 max-w-7xl mx-auto flex flex-col gap-6 md:gap-8 relative font-sans text-slate-900 dark:text-zinc-100">
      
      {/* ── 0. BANNER DE ALERTAS DE VENCIMENTO IMINENTE (D-3 e D-1) ─────────── */}
      <UpcomingDueAlertBanner bills={upcomingBills} />

      {/* ── 1. CABEÇALHO & SELETOR DE PERÍODO (EXCLUSIVO ANUAL) ── */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 bg-white dark:bg-zinc-900/60 backdrop-blur-md border border-slate-200/60 dark:border-white/[0.08] rounded-2xl p-4 sm:p-5 shadow-sm shadow-slate-200/50 dark:shadow-lg dark:shadow-black/20">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-zinc-100 tracking-tight">
              Dashboard Financeiro
            </h1>
            <span className="bg-indigo-50 border border-indigo-200/60 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-400 dark:border-indigo-500/20 font-semibold text-[11px] px-2.5 py-0.5 rounded-full uppercase tracking-wider">
              ANO {selectedDashboardYear}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 font-normal">
            Detalhamento consolidado das movimentações do ano de {selectedDashboardYear}.
          </p>
        </div>

        {/* Barra de Filtros Exclusiva por Ano */}
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 w-full lg:w-auto">
          <div className="flex items-center gap-2 flex-1 sm:flex-initial flex-wrap">
            {/* Navegador de Ano: < [Dropdown] > */}
            <div className="flex items-center bg-white dark:bg-zinc-900/80 border border-slate-200/80 dark:border-white/[0.08] rounded-xl p-0.5 shadow-2xs">
              <button
                type="button"
                onClick={() => handleYearChange(selectedDashboardYear - 1)}
                className="p-1.5 hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 transition-colors cursor-pointer"
                title="Ano anterior"
              >
                <ChevronLeft className="w-4 h-4" strokeWidth={1.75} />
              </button>

              <select
                value={selectedDashboardYear}
                onChange={(e) => handleYearChange(Number(e.target.value))}
                className="bg-transparent text-slate-800 dark:text-zinc-100 text-xs font-semibold px-2 py-1.5 focus:outline-none cursor-pointer min-w-[96px] text-center"
              >
                {[2022, 2023, 2024, 2025, 2026, 2027, 2028].map(y => (
                  <option key={y} value={y} className="bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100">Ano {y}</option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => handleYearChange(selectedDashboardYear + 1)}
                className="p-1.5 hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 transition-colors cursor-pointer"
                title="Próximo ano"
              >
                <ChevronRight className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            {/* Botão Ano Atual: Secundário Neutro */}
            <button
              type="button"
              onClick={handleGoToCurrentYear}
              className={`px-3 py-2 text-xs font-medium rounded-xl transition-all cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap border shadow-2xs ${
                selectedDashboardYear === new Date().getFullYear()
                  ? "bg-slate-100 text-slate-900 border-slate-300 dark:bg-zinc-800 dark:border-white/[0.12] dark:text-zinc-100"
                  : "bg-white hover:bg-slate-50 text-slate-700 border-slate-200 dark:bg-zinc-900/80 dark:hover:bg-zinc-800 dark:text-zinc-300 dark:border-white/[0.08]"
              }`}
              title="Ir para o Ano Atual"
            >
              <Calendar className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-400" strokeWidth={1.75} />
              Ano Atual
            </button>
          </div>

          {/* Botões de Ação Rápida */}
          <div className="flex items-center gap-2 w-full lg:w-auto mt-1 sm:mt-0 relative flex-wrap" ref={newEntryMenuRef}>
            {/* Botão Secundário Neutro: Resumo do Mês (PDF / CSV) */}
            <button
              type="button"
              onClick={() => setReportModalOpen(true)}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 px-3.5 py-2 rounded-xl font-medium text-xs shadow-2xs cursor-pointer transition-all dark:bg-zinc-900/80 dark:hover:bg-zinc-800 dark:text-zinc-300 dark:border-white/[0.08]"
              title="Visualizar e exportar fechamento mensal em PDF ou CSV"
            >
              <FileBarChart2 className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" strokeWidth={1.75} />
              Resumo
            </button>

            {/* Botão Secundário Neutro: Conciliação */}
            <button
              onClick={() => setOfxModalOpen(true)}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 px-3.5 py-2 rounded-xl font-medium text-xs shadow-2xs cursor-pointer transition-all dark:bg-zinc-900/80 dark:hover:bg-zinc-800 dark:text-zinc-300 dark:border-white/[0.08]"
            >
              <FileText className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-400" strokeWidth={1.75} />
              Conciliação
            </button>

            {/* Botão Primário em Destaque: + Novo Lançamento */}
            <div className="relative flex-1 sm:flex-initial">
              <button
                type="button"
                onClick={() => setNewEntryMenuOpen((prev) => !prev)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-xl font-semibold text-xs shadow-sm shadow-indigo-600/20 hover:shadow-indigo-600/30 cursor-pointer transition-all"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={2} />
                <span>Novo Lançamento</span>
                <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${newEntryMenuOpen ? "rotate-180" : ""}`} strokeWidth={2} />
              </button>

              {newEntryMenuOpen && (
                <div className="absolute right-0 top-full mt-2 w-52 bg-white dark:bg-zinc-950/95 border border-slate-200/80 dark:border-white/[0.1] rounded-xl shadow-xl dark:shadow-2xl backdrop-blur-md py-1.5 z-40 animate-in fade-in zoom-in-95 duration-150">
                  <button
                    type="button"
                    onClick={() => {
                      setNewEntryMenuOpen(false);
                      setPurchaseModalOpen(true);
                    }}
                    className="w-full text-left px-3.5 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-50 dark:text-zinc-200 dark:hover:text-white dark:hover:bg-zinc-800/80 flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <div className="w-2 h-2 rounded-full bg-rose-500 shadow-sm" />
                    <span>+ Nova Despesa</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewEntryMenuOpen(false);
                      setRevenueModalOpen(true);
                    }}
                    className="w-full text-left px-3.5 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-50 dark:text-zinc-200 dark:hover:text-white dark:hover:bg-zinc-800/80 flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <div className="w-2 h-2 rounded-full bg-emerald-500 shadow-sm" />
                    <span>+ Nova Receita</span>
                  </button>
                  <div className="my-1 border-t border-slate-100 dark:border-white/[0.08]" />
                  <button
                    type="button"
                    onClick={() => {
                      setNewEntryMenuOpen(false);
                      setInjectTipoOperacao("ENTRADA");
                      setInjectModalOpen(true);
                    }}
                    className="w-full text-left px-3.5 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-50 dark:text-zinc-200 dark:hover:text-white dark:hover:bg-zinc-800/80 flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5 text-indigo-500 flex-shrink-0" strokeWidth={2} />
                    <span>Adicionar Saldo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewEntryMenuOpen(false);
                      setInjectTipoOperacao("SAIDA");
                      setInjectModalOpen(true);
                    }}
                    className="w-full text-left px-3.5 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-50 dark:text-zinc-200 dark:hover:text-white dark:hover:bg-zinc-800/80 flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <ArrowDownRight className="w-3.5 h-3.5 text-amber-500 flex-shrink-0" strokeWidth={2} />
                    <span>Retirar / Abater Saldo</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ── 1.5. CARDS DE DESTAQUE: SALDO CONSOLIDADO & CARTÕES DE CRÉDITO ──────────── */}
      {(() => {
        const bankAccounts = (data?.cards || []).filter(
          (c: any) => c.walletType === "CONTA_CORRENTE" || c.walletType === "CONTA" || c.walletType === "DEBITO"
        );
        const contasBancarias = bankAccounts.map((c: any) => {
          const rawSaldo = Number(c.balance ?? c.currentRealBalance ?? c.saldoAtual ?? c.finalBalance ?? c.limitTotal ?? 0);
          return {
            id: c.id,
            banco: c.bankName || c.title,
            saldo: rawSaldo,
          };
        });
        const totalRealBalanceCalculated = contasBancarias.reduce(
          (sum: number, c: any) => sum + (Number(c.saldo) || 0),
          0
        );
        const saldoConsolidado = totalRealBalanceCalculated;

        const hoje = new Date();
        const targetYear = selectedDashboardYear || selectedYear || hoje.getFullYear();
        const isCurrentYear = targetYear === hoje.getFullYear();
        const currentMonthReal = hoje.getMonth() + 1;

        // No Dashboard principal, os cards de liquidação (Total a Pagar e Saldo Previsto)
        // sempre devem refletir o mês atual corrente em tempo real no ano vigente
        const targetMonth = isCurrentYear
          ? currentMonthReal
          : (selectedMonth && selectedMonth >= 1 && selectedMonth <= 12 ? selectedMonth : currentMonthReal);
        const targetMonthIndex = targetMonth - 1;

        // Mês selecionado / atual de referência
        const dataAtual = new Date(targetYear, targetMonthIndex, 1);
        const chaveMesAtual = `${targetYear}-${targetMonthIndex}`;
        const nomeMesAtual = new Intl.DateTimeFormat("pt-BR", { month: "long" }).format(dataAtual);

        // ── Despesas e Faturas Consolidadas (Compartilhadas com a tela de Contas / Gestão de Caixa) ──
        const despesasPendentes: any[] = data?.despesasPendentes || data?.pendingCommitments || [];
        const consolidatedMonthBills = getConsolidatedMonthBills(targetMonth, targetYear, despesasPendentes);

        // Passo 3: Consolidar no Total a Pagar do Mês apenas as faturas cujo vencimento ocorra no mês selecionado
        const creditCardInvoices = (data?.cards || [])
          .filter((c: any) => c.walletType === "CREDIT_CARD" && Number(c.faturaAtual || 0) > 0 && !c.isPaid)
          .map((c: any) => ({
            id: c.id,
            nome: c.title || c.bankName || "Cartão",
            valor: Number(c.faturaAtual || 0),
          }));

        const faturasCartoes = creditCardInvoices.length > 0 ? creditCardInvoices : consolidatedMonthBills.faturasCartoes;
        const totalGeralCartoesMes = faturasCartoes.reduce((s: number, f: any) => s + Number(f.valor || 0), 0);

        // Contas Fixas Pendentes do Mês Atual (ex: Camila, Tim Celular, Treino, Tim Live, Fonte Bira)
        const contasPendentesMes = consolidatedMonthBills.contasFixasPendentes;
        const totalContasFixasPendentes = consolidatedMonthBills.totalContasFixasPendentes;

        // ── 1. Saldo Geral Consolidado (soma das contas bancárias ativas) ──
        const saldoAtual = Number(saldoConsolidado || totalRealBalanceCalculated || 0);

        // ── 2. Receitas Previstas (campo real de entradas/receitas PENDENTES do mês) ──
        const receitasPrevistas = Number(
          data?.receitasPendentesMes ??
          data?.receitasPrevistasMes ??
          monthlyRollForward?.receitasPendentes ??
          0
        );

        // ── 3. Total a Pagar = Faturas de Cartão do Mês + Contas Fixas Pendentes do Mês ──
        const totalAPagar = Math.round((totalGeralCartoesMes + totalContasFixasPendentes) * 100) / 100;
        const totalItensALiquidar = faturasCartoes.length + contasPendentesMes.length;

        // ── 4. Saldo Previsto = Saldo Geral Consolidado (R$ 855,80) + Receitas Previstas - Total a Pagar (R$ 1.190,71) ──
        const saldoPrevistoFinal = saldoAtual + receitasPrevistas - totalAPagar;

        // Verifica se fecha positivo ou negativo
        const isPositivo = saldoPrevistoFinal >= 0;

        return (
          <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6 my-4 md:my-6">
            {/* CARD 1: SALDO CONSOLIDADO */}
            <div className="rounded-2xl border border-slate-200/70 dark:border-white/[0.08] bg-white dark:bg-zinc-900/70 backdrop-blur-md p-5 shadow-sm dark:shadow-lg dark:shadow-black/30 hover:border-slate-300 dark:hover:border-white/[0.14] transition-all flex flex-col justify-between h-full">
              <div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                      Saldo Consolidado
                    </span>
                    <span className="rounded-full bg-blue-50 dark:bg-blue-500/10 px-2 py-0.5 text-[10px] font-semibold text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-500/20">
                      Tempo Real
                    </span>
                  </div>
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-500/20">
                    <Wallet className="w-4 h-4" strokeWidth={1.75} />
                  </div>
                </div>

                <div className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 dark:text-zinc-100 font-tnum tabular-nums">
                  <CurrencyValue value={saldoAtual} />
                </div>

                {/* Detalhamento das contas bancárias */}
                <div className="mt-3 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between text-slate-500 dark:text-zinc-400">
                    <span>Contas Bancárias Ativas:</span>
                    <span className="font-semibold text-slate-800 dark:text-zinc-200 font-tnum tabular-nums">
                      {contasBancarias.length} {contasBancarias.length === 1 ? "conta" : "contas"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-500 dark:text-zinc-400">
                    <span>Disponibilidade:</span>
                    <span className="font-semibold text-blue-600 dark:text-blue-400">
                      Imediata
                    </span>
                  </div>
                </div>
              </div>

              {/* Rodapé */}
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-white/[0.06] flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400">
                <span>Disponibilidade em conta</span>
                <span className="font-medium text-slate-600 dark:text-zinc-300">Tempo real</span>
              </div>
            </div>

            {/* CARD 2: TOTAL A PAGAR (UNIFICADO: CARTÕES + CONTAS FIXAS PENDENTES DO MÊS) */}
            <div className="rounded-2xl border border-slate-200/70 dark:border-white/[0.08] bg-white dark:bg-zinc-900/70 backdrop-blur-md p-5 shadow-sm dark:shadow-lg dark:shadow-black/30 hover:border-slate-300 dark:hover:border-white/[0.14] transition-all flex flex-col justify-between h-full">
              <div>
                {/* Cabeçalho */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                      Total a Pagar
                    </span>
                    <span className="rounded-full bg-rose-50 dark:bg-rose-500/10 px-2 py-0.5 text-[10px] font-semibold text-rose-600 dark:text-rose-400 border border-rose-100 dark:border-rose-500/20 capitalize">
                      {nomeMesAtual}
                    </span>
                  </div>
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-100 dark:border-rose-500/20">
                    <CreditCard className="w-4 h-4" strokeWidth={1.75} />
                  </div>
                </div>

                {/* Valor Total Grande */}
                <div className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 dark:text-zinc-100 font-tnum tabular-nums">
                  <CurrencyValue value={totalAPagar} />
                </div>

                {/* Detalhamento Miúdo */}
                <div className="mt-3 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between text-slate-500 dark:text-zinc-400">
                    <span className="capitalize">Fatura do Cartão ({nomeMesAtual}):</span>
                    <span className="font-semibold text-slate-800 dark:text-zinc-200 font-tnum tabular-nums">
                      <CurrencyValue value={totalGeralCartoesMes} />
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-500 dark:text-zinc-400">
                    <span className="capitalize">Contas Fixas Pendentes ({nomeMesAtual}):</span>
                    <span className="font-semibold text-slate-800 dark:text-zinc-200 font-tnum tabular-nums">
                      <CurrencyValue value={totalContasFixasPendentes} />
                    </span>
                  </div>
                </div>
              </div>

              {/* Rodapé */}
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-white/[0.06] flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400">
                <span>Faturas + Contas Fixas</span>
                <span className="font-semibold text-rose-600 dark:text-rose-400">
                  {totalItensALiquidar}{" "}
                  {totalItensALiquidar === 1 ? "item a liquidar" : "itens a liquidar"}
                </span>
              </div>
            </div>

            {/* CARD 3: SALDO PREVISTO (PROJEÇÃO FINAL DO MÊS) */}
            <div className="rounded-2xl border border-slate-200/70 dark:border-white/[0.08] bg-white dark:bg-zinc-900/70 backdrop-blur-md p-5 shadow-sm dark:shadow-lg dark:shadow-black/30 hover:border-slate-300 dark:hover:border-white/[0.14] transition-all flex flex-col justify-between h-full">
              <div>
                {/* Cabeçalho */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                      Saldo Previsto
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold border ${
                        isPositivo
                          ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-100 dark:border-emerald-500/20"
                          : "bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-100 dark:border-rose-500/20"
                      }`}
                    >
                      {isPositivo ? "Superávit Previsto" : "Déficit Previsto"}
                    </span>
                  </div>
                  <div
                    className={`flex h-8 w-8 items-center justify-center rounded-xl border ${
                      isPositivo
                        ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-100 dark:border-emerald-500/20"
                        : "bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-100 dark:border-rose-500/20"
                    }`}
                  >
                    {isPositivo ? (
                      <TrendingUp className="w-4 h-4" strokeWidth={1.75} />
                    ) : (
                      <TrendingDown className="w-4 h-4" strokeWidth={1.75} />
                    )}
                  </div>
                </div>

                {/* Valor Grande da Previsão */}
                <div
                  className={`mt-3 text-3xl font-extrabold tracking-tight font-tnum tabular-nums ${
                    isPositivo
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  <CurrencyValue value={saldoPrevistoFinal} />
                </div>

                {/* Detalhamento do cálculo */}
                <div className="mt-3 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between text-slate-500 dark:text-zinc-400">
                    <span>Saldo Geral Consolidado:</span>
                    <span className="font-semibold text-slate-800 dark:text-zinc-200 font-tnum tabular-nums">
                      <CurrencyValue value={saldoAtual} />
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-500 dark:text-zinc-400">
                    <span>Receitas Previstas (+):</span>
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400 font-tnum tabular-nums">
                      <CurrencyValue value={receitasPrevistas} />
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-500 dark:text-zinc-400">
                    <span>Total a Pagar (-):</span>
                    <span className="font-semibold text-rose-600 dark:text-rose-400 font-tnum tabular-nums">
                      <CurrencyValue value={totalAPagar} />
                    </span>
                  </div>
                </div>
              </div>

              {/* Rodapé explicativo */}
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-white/[0.06] flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400">
                <span>Saldo + Receitas - Total a Pagar</span>
                <span className="font-medium text-slate-600 dark:text-zinc-300 capitalize">Mês de {nomeMesAtual}</span>
              </div>
            </div>
          </div>

          {/* ── BAIXA RÁPIDA: PRÓXIMAS CONTAS A PAGAR DO MÊS ──────────────── */}
          {contasPendentesMes.length > 0 && (
            <div className="rounded-2xl border border-slate-200/70 dark:border-white/[0.08] bg-white dark:bg-zinc-900/70 backdrop-blur-md shadow-sm dark:shadow-lg dark:shadow-black/20 overflow-hidden mb-2">
              <div className="px-5 py-3.5 border-b border-slate-100 dark:border-white/[0.06] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200/60 dark:border-amber-500/20 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
                    <Clock className="w-3.5 h-3.5" strokeWidth={2} />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-zinc-200">
                      Contas Pendentes ({contasPendentesMes.length})
                    </h3>
                    <p className="text-[11px] text-slate-400 dark:text-zinc-500 capitalize">
                      Baixa rápida · {nomeMesAtual} / {targetYear}
                    </p>
                  </div>
                </div>
                <Link
                  href="/contas"
                  className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 flex items-center gap-1 transition-colors"
                >
                  <span>Gerenciar todas</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {contasPendentesMes.slice(0, 5).map((item) => (
                  <div
                    key={item.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-zinc-800/40 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-900 dark:text-zinc-100 truncate">
                        {item.descricao}
                      </p>
                      <p className="text-[11px] text-slate-400 dark:text-zinc-500 truncate">
                        {item.categoria}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-sm font-bold text-slate-900 dark:text-zinc-100 font-tnum tabular-nums">
                        <CurrencyValue value={item.valor} />
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setQuickPayWalletId(contasBancarias[0]?.id || "");
                          setQuickPayBill(item);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 border border-dashed border-slate-300 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300 dark:bg-zinc-800/80 dark:text-zinc-200 dark:border-zinc-600 dark:hover:bg-emerald-500/15 dark:hover:text-emerald-400 dark:hover:border-emerald-500/40 transition-all cursor-pointer"
                      >
                        <Check className="w-3 h-3" strokeWidth={2.5} />
                        <span>Pagar</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {contasPendentesMes.length > 5 && (
                <div className="px-5 py-2.5 bg-slate-50/60 dark:bg-zinc-950/40 border-t border-slate-100 dark:border-white/[0.06] text-center">
                  <Link
                    href="/contas"
                    className="text-xs font-semibold text-slate-500 hover:text-indigo-600 dark:text-zinc-400 dark:hover:text-indigo-400 transition-colors"
                  >
                    + Ver mais {contasPendentesMes.length - 5}{" "}
                    {contasPendentesMes.length - 5 === 1 ? "conta pendente" : "contas pendentes"} em Contas
                  </Link>
                </div>
              )}
            </div>
          )}
          </>
        );
      })()}

      {/* ── 2. MEUS CARTÕES & CONTAS ────────────────────────────────────────── */}
      <section className="flex flex-col gap-3">
        <div className="flex justify-between items-center px-0.5">
          <h2 className="text-lg font-bold text-slate-900 dark:text-zinc-100 tracking-tight">
            Cartões & Contas Ativas
          </h2>
          <Link href="/contas" className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 flex items-center gap-1 transition-colors">
            Ver todas <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.75} />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {(data?.cards || []).map((card: any) => {
            const isCredit = card.walletType === "CREDIT_CARD";
            const isTicket = card.walletType === "TICKET";
            const isBank = !isCredit && !isTicket;
            const rawSaldo = Number(card.balance ?? card.currentRealBalance ?? card.saldoAtual ?? card.finalBalance ?? card.limitTotal ?? 0);
            const saldoDisp = isCredit
              ? card.limitTotal - card.limitUsed
              : rawSaldo;
            const cardHref = isCredit ? `/cartoes/${card.id}` : isTicket ? `/cartoes/${card.id}` : `/contas/${card.id}`;
            const Icon = walletIcon(card.walletType);
            const accountSpentInPeriod = card.totalSpentInPeriod ?? card.accountExpenses ?? 0;
            const entradasNoMes = card.accountIncomes ?? card.monthIncome ?? card.recargaMes ?? 0;
            const saidasNoMes = card.accountExpenses ?? card.monthExpense ?? card.gastoMes ?? 0;

            return (
              <Link
                key={card.id}
                href={cardHref}
                className="bg-white dark:bg-zinc-900/60 backdrop-blur-md border border-slate-200/60 dark:border-white/[0.08] text-slate-900 dark:text-zinc-100 rounded-2xl p-5 shadow-sm shadow-slate-200/50 dark:shadow-lg dark:shadow-black/20 hover:border-slate-300 dark:hover:border-white/[0.16] hover:shadow-md transition-all flex flex-col justify-between h-full min-h-[165px] group"
              >
                <div className="flex justify-between items-start">
                  <div>
                    <p className="text-xs font-semibold tracking-tight text-slate-900 dark:text-zinc-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors truncate max-w-[140px]">
                      {card.title}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400 font-normal mt-0.5">
                      {isCredit ? "Cartão de Crédito" : isTicket ? "VA / VR Benefícios" : "Conta Corrente"}
                    </p>
                  </div>
                  <div className="w-8 h-8 rounded-xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200/60 dark:border-white/[0.08] flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                    <Icon className="w-4 h-4" strokeWidth={1.75} />
                  </div>
                </div>

                <div className="mt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-zinc-400 block">
                      {isCredit ? "Limite Disponível" : "Saldo Atual (Hoje)"}
                    </span>
                    {!isCredit && (
                      <span className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200/60 dark:border-emerald-500/20 px-1.5 py-0.5 rounded-md">
                        Tempo Real
                      </span>
                    )}
                  </div>
                  <p className="text-xl font-semibold tracking-tight text-slate-900 dark:text-zinc-100 font-tnum tabular-nums mt-0.5">
                    <CurrencyValue value={saldoDisp} />
                  </p>
                  {/* Badge de Pendente: Apenas para Cartões de Benefício */}
                  {isTicket && Number(card.totalPendenteProximoMes || 0) > 0 && (
                    <div className="mt-1.5">
                      <span className="bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-200/60 dark:border-amber-500/20 text-[10px] font-medium px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                        Pendente ({(() => {
                          const curM = new Date().getMonth() + 1;
                          const curY = selectedDashboardYear || new Date().getFullYear();
                          const nextDate = new Date(curY, curM, 1);
                          return nextDate.toLocaleDateString("pt-BR", { month: "short", year: "numeric" });
                        })()}): <CurrencyValue value={card.totalPendenteProximoMes} />
                      </span>
                    </div>
                  )}
                </div>

                <div className="mt-3 pt-1 flex items-center justify-between text-xs font-semibold">
                  {isCredit ? (
                    <>
                      <span className="text-slate-500 dark:text-zinc-400 text-[10px] uppercase tracking-wider font-medium">
                        Fatura:
                      </span>
                      <span className="text-xs font-semibold font-tnum tabular-nums text-rose-700 dark:text-rose-400">
                        <CurrencyValue value={card.faturaAtual} />
                      </span>
                    </>
                  ) : isTicket ? (
                    <>
                      <span className="text-slate-500 dark:text-zinc-400 text-[10px] uppercase tracking-wider font-medium">
                        Gasto no Ano:
                      </span>
                      <span className="text-xs font-semibold font-tnum tabular-nums text-slate-800 dark:text-zinc-200">
                        <CurrencyValue value={accountSpentInPeriod} />
                      </span>
                    </>
                  ) : (
                    /* Conta Corrente: Apenas o que de fato transitou por ela no ano */
                    <>
                      <span className="text-slate-500 dark:text-zinc-400 text-[10px] font-medium">
                        Entradas (Ano): <b className="text-emerald-700 dark:text-emerald-400 font-semibold font-tnum tabular-nums">+<CurrencyValue value={entradasNoMes} /></b>
                      </span>
                      <span className="text-slate-500 dark:text-zinc-400 text-[10px] font-medium">
                        Saídas (Ano): <b className="text-rose-700 dark:text-rose-400 font-semibold font-tnum tabular-nums">-<CurrencyValue value={saidasNoMes} /></b>
                      </span>
                    </>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* ── 4. GRÁFICOS & RESUMO EXECUTIVO ────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* COLUNA ESQUERDA (Gráficos Analíticos) */}
        <div className="flex flex-col gap-6">
          
          {/* BLOCO 1: Linha de Tendência (Evolução Financeira) */}
          <div className="bg-white dark:bg-zinc-900/60 backdrop-blur-md rounded-2xl border border-slate-200/60 dark:border-white/[0.08] p-6 shadow-sm shadow-slate-200/50 dark:shadow-lg dark:shadow-black/20 flex flex-col gap-4">
            <div className="flex justify-between items-center border-b border-slate-100 dark:border-white/[0.06] pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-zinc-100 tracking-tight">Evolução Financeira</h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 font-normal">
                  Comparativo anual de receitas vs. gastos consolidados em {selectedDashboardYear}
                </p>
              </div>
            </div>

            <div className="w-full h-[320px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data?.monthlyHistory || []} margin={{ top: 15, right: 25, left: 15, bottom: 15 }}>
                  <defs>
                    <linearGradient id="colorReceitas" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10b981" stopOpacity={0.12}/>
                      <stop offset="100%" stopColor="#10b981" stopOpacity={0.0}/>
                    </linearGradient>
                    <linearGradient id="colorGastos" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#6366f1" stopOpacity={0.12}/>
                      <stop offset="100%" stopColor="#6366f1" stopOpacity={0.0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" strokeOpacity={0.6} vertical={false} />
                  <XAxis
                    dataKey="month"
                    tick={{ fontSize: 11, fill: "#64748b", fontWeight: 500 }}
                    axisLine={false}
                    tickLine={false}
                    dy={6}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: "#64748b", fontWeight: 500 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => v >= 1000 ? `R$ ${(v / 1000).toFixed(1)}k` : `R$ ${v}`}
                    dx={-4}
                  />
                  <Tooltip content={<CustomTooltip />} />
                  <Legend
                    wrapperStyle={{ fontSize: 12, paddingTop: 15, fontWeight: 500 }}
                    iconType="circle"
                  />

                  <Area
                    type="monotone"
                    dataKey="receitas"
                    stroke="#10b981"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#colorReceitas)"
                    name="Receitas"
                  />
                  <Area
                    type="monotone"
                    dataKey="gastos"
                    stroke="#6366f1"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#colorGastos)"
                    name="Gastos"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* BLOCO 2: DNA de Gastos por Categoria */}
          <div className="bg-white dark:bg-zinc-900/60 backdrop-blur-md rounded-2xl border border-slate-200/60 dark:border-white/[0.08] p-6 shadow-sm shadow-slate-200/50 dark:shadow-lg dark:shadow-black/20 flex flex-col gap-4">
            <div className="flex justify-between items-center border-b border-slate-100 dark:border-white/[0.06] pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900 dark:text-zinc-100 tracking-tight">Gastos por Categoria</h3>
                  <span className="text-[10px] font-black uppercase tracking-wider bg-indigo-50 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 px-2.5 py-0.5 rounded-full border border-indigo-200 dark:border-indigo-500/30">
                    Cartão de Crédito
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-zinc-400 font-normal mt-0.5">
                  Divisão das compras no cartão consolidadas do ano de {selectedDashboardYear}
                </p>
              </div>
            </div>

            {(() => {
              const activeCategories = (data.categoryBreakdown || []).filter((c: any) => Number(c.total || c.value || 0) > 0);
              const totalCatSum = activeCategories.reduce((acc: number, curr: any) => acc + Number(curr.total || curr.value || 0), 0);
              const pieData = activeCategories.length > 0 ? activeCategories : [{ name: "Sem gastos", total: 1, color: "#94a3b8" }];

              return (
                <>
                  <div className="w-full h-[220px] relative">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={pieData}
                          dataKey="total"
                          nameKey="name"
                          innerRadius={60}
                          outerRadius={82}
                          paddingAngle={activeCategories.length > 1 ? 4 : 0}
                          cornerRadius={5}
                        >
                          {pieData.map((entry: any, i: number) => (
                            <Cell key={i} fill={entry.color || "#6366F1"} />
                          ))}
                        </Pie>
                        {activeCategories.length > 0 && <Tooltip content={<CustomTooltip />} />}
                      </PieChart>
                    </ResponsiveContainer>

                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                      <span className="text-base font-semibold text-slate-900 dark:text-zinc-100 leading-none font-tnum tabular-nums">
                        {brl(totalCatSum)}
                      </span>
                      <span className="text-[10px] font-medium text-slate-400 dark:text-zinc-500 uppercase tracking-widest mt-1">
                        Total Anual
                      </span>
                    </div>
                  </div>

                  {/* Legenda distribuída com porcentagens */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
                    {activeCategories.length === 0 ? (
                      <div className="col-span-1 sm:col-span-2 text-center py-4 text-xs font-medium text-slate-400 dark:text-zinc-500 bg-slate-50 dark:bg-zinc-950/40 rounded-xl border border-dashed border-slate-200 dark:border-white/[0.06]">
                        Nenhuma compra de cartão de crédito registrada no período selecionado.
                      </div>
                    ) : (
                      activeCategories.map((c: any) => {
                        const pct = totalCatSum > 0 ? ((Number(c.total) / totalCatSum) * 100).toFixed(1) : "0.0";
                        return (
                          <div
                            key={c.name}
                            className="flex items-center justify-between px-3 py-2.5 rounded-xl border bg-slate-50/80 border-slate-200 text-slate-700 dark:bg-slate-800/50 dark:border-slate-800 dark:text-slate-200 text-xs gap-2"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="h-2.5 w-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: c.color || "#10b981" }}
                              />
                              <span className="font-medium text-slate-700 dark:text-slate-300 truncate">{c.name}</span>
                            </div>
                            <span className="font-bold text-slate-900 dark:text-white shrink-0 font-tnum tabular-nums">
                              {brl(Number(c.total))}{" "}
                              <span className="text-slate-400 font-normal">({pct}%)</span>
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              );
            })()}
          </div>

        </div>

        {/* COLUNA DIREITA (Compromissos & Metas) */}
        <div className="flex flex-col gap-6">
          
          {/* BLOCO 1: Próximos Vencimentos */}
          <div className="bg-white dark:bg-zinc-900/60 backdrop-blur-md rounded-2xl border border-slate-200/60 dark:border-white/[0.08] p-6 shadow-sm shadow-slate-200/50 dark:shadow-lg dark:shadow-black/20 flex flex-col gap-4">
            <div className="flex justify-between items-center border-b border-slate-100 dark:border-white/[0.06] pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-zinc-100 tracking-tight flex items-center gap-2">
                  Faturas a Vencer
                  {upcomingBills.length > 0 && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200/60 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20">
                      {upcomingBills.length}
                    </span>
                  )}
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 font-normal">Compromissos pendentes nos próximos dias</p>
              </div>
              <Link
                href="/contas"
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors flex items-center gap-1"
              >
                Ver todas <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.75} />
              </Link>
            </div>

            {upcomingBills.length === 0 ? (
              <div className="py-8 flex flex-col items-center justify-center gap-2 text-center">
                <CheckCircle2 className="w-8 h-8 text-emerald-600 dark:text-emerald-400/80" strokeWidth={1.75} />
                <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Nenhuma fatura pendente para os próximos dias.</p>
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                {upcomingBills.map((bill: any) => {
                  const isOverdue = !!bill.isPast || bill.statusBadgeVariant === "overdue";
                  const isUrgent = bill.statusBadgeVariant === "urgent" || (!isOverdue && bill.daysDiff !== undefined && bill.daysDiff <= 7);

                  return (
                    <div
                      key={bill.id}
                      className="flex items-center justify-between p-3.5 rounded-xl border transition-colors bg-white border-slate-100 text-slate-800 dark:bg-slate-800/40 dark:border-slate-800 dark:text-slate-200"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="text-slate-400 shrink-0 text-base">
                          {isOverdue ? "⚠️" : "⏱"}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {bill.title}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            Vencimento: {bill.vencimento}
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <p className="text-sm font-bold text-slate-900 dark:text-slate-100 font-tnum tabular-nums">
                          <CurrencyValue value={bill.valor} />
                        </p>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-md inline-block mt-0.5 ${
                            isOverdue
                              ? "text-rose-700 bg-rose-50 border border-rose-200 dark:text-rose-400 dark:bg-rose-400/10 dark:border-rose-400/30"
                              : "text-amber-700 bg-amber-50 border border-amber-200 dark:text-amber-400 dark:bg-amber-400/10 dark:border-amber-400/30"
                          }`}
                        >
                          {bill.statusLabel || (isOverdue ? "VENCIDA" : "PENDENTE")}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* BLOCO 2: Resumo de Metas */}
          <div className="bg-white dark:bg-zinc-900/60 backdrop-blur-md rounded-2xl border border-slate-200/60 dark:border-white/[0.08] p-6 shadow-sm shadow-slate-200/50 dark:shadow-lg dark:shadow-black/20 flex flex-col gap-4">
            <div className="flex justify-between items-center border-b border-slate-100 dark:border-white/[0.06] pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-zinc-100 tracking-tight">Reservas & Metas</h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 font-normal">Acompanhamento das reservas e metas financeiras</p>
              </div>
              <Link href="/metas" className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300">
                Ver todas
              </Link>
            </div>

            {(data?.goals || []).length === 0 ? (
              <p className="py-6 text-xs font-normal text-slate-500 dark:text-zinc-400 text-center">Nenhuma meta cadastrada.</p>
            ) : (
              <div className="flex flex-col gap-3">
                {(data?.goals || []).slice(0, 3).map((goal: any) => (
                  <div key={goal.id} className="p-4 rounded-xl border bg-white border-slate-100 shadow-sm dark:bg-slate-800/40 dark:border-slate-800 dark:shadow-none">
                    <div className="flex items-center justify-between text-sm font-semibold mb-2 text-slate-900 dark:text-white">
                      <span className="truncate">{goal.title}</span>
                      <span className="font-bold text-indigo-600 dark:text-indigo-400 font-tnum tabular-nums shrink-0">{goal.pct}%</span>
                    </div>

                    {/* Trilha da barra */}
                    <div className="w-full bg-slate-100 dark:bg-slate-700/40 rounded-full h-2 mb-3 overflow-hidden">
                      <div
                        className="bg-indigo-600 h-2 rounded-full transition-all duration-500"
                        style={{ width: `${Math.min(100, goal.pct)}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500 dark:text-slate-400 font-tnum tabular-nums">{brl(goal.acumulado)} acumulados</span>
                      <button
                        onClick={() => { setSelectedGoalId(goal.id); setAporteModalOpen(true); }}
                        className="font-semibold text-emerald-600 hover:text-emerald-700 bg-emerald-50 border border-emerald-100 dark:bg-transparent dark:border-none dark:text-emerald-400 dark:hover:text-emerald-300 px-2 py-0.5 rounded cursor-pointer transition-colors"
                      >
                        + Aporte
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

        </div>

      </div>

      {/* ── MODAIS DE AÇÃO RÁPIDA ───────────────────────────────────────────── */}

      {/* Modal 1: Nova Despesa */}
      <NewPurchaseModal
        isOpen={purchaseModalOpen}
        onClose={() => setPurchaseModalOpen(false)}
        onSuccess={loadDashboardData}
      />

      {/* Modal 2: Nova Receita */}
      {revenueModalOpen && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-md flex items-center justify-center z-50 p-3 sm:p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-6 w-[95%] sm:w-full max-w-md max-h-[90vh] overflow-y-auto flex flex-col gap-5 shadow-2xl border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white animate-in zoom-in-95">
            <div className="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-black text-slate-900 dark:text-white">Lançar Nova Receita</h3>
              <button onClick={() => setRevenueModalOpen(false)} className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleRevenueSubmit} className="flex flex-col gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Descrição *</label>
                  <input
                    required
                    type="text"
                    value={revDesc}
                    onChange={e => handleRevDescChange(e.target.value)}
                    placeholder="Ex: Salário Empresa, Rendimentos..."
                    className="w-full rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-4 py-2.5 text-xs font-bold text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-600 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Categoria</label>
                  <select
                    value={revCategory}
                    onChange={e => handleRevCategoryChange(e.target.value)}
                    className="w-full rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-4 py-2.5 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 cursor-pointer"
                  >
                    {["Salário", "Investimentos", "Freelance", "Bônus / PLR", "Benefícios / VR", "Reembolso", "Outros"].map(c => (
                      <option key={c} value={c} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Valor (R$) *</label>
                  <input
                    required
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={revAmount}
                    onChange={e => setRevAmount(e.target.value === "" ? "" : Number(e.target.value))}
                    placeholder="0.00"
                    className="w-full rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-4 py-2.5 text-xs font-bold text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-600 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Data de Recebimento *</label>
                  <input
                    required
                    type="date"
                    value={revDate}
                    onChange={e => handleRevDateChange(e.target.value)}
                    className="w-full rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-4 py-2.5 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              {/* Seletor de Competência */}
              <div className="flex flex-col gap-2 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center justify-between">
                  <span>Mês de Competência / Referência</span>
                  <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-semibold normal-case">(Regime de Competência)</span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={revCompetenceMonth}
                    onChange={(e) => {
                      setRevCompetenceMonth(Number(e.target.value));
                      setRevCompetenceSuggested(false);
                    }}
                    className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white cursor-pointer"
                  >
                    {[
                      "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
                      "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
                    ].map((m, idx) => (
                      <option key={idx + 1} value={idx + 1} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">{m}</option>
                    ))}
                  </select>
                  <select
                    value={revCompetenceYear}
                    onChange={(e) => {
                      setRevCompetenceYear(Number(e.target.value));
                      setRevCompetenceSuggested(false);
                    }}
                    className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white cursor-pointer"
                  >
                    {[2024, 2025, 2026, 2027, 2028, 2029, 2030].map(y => (
                      <option key={y} value={y} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">{y}</option>
                    ))}
                  </select>
                </div>
                {revCompetenceSuggested && (
                  <div className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/80 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold animate-in fade-in">
                    <span>💡 Salário do 5º dia útil / início do mês: competência sugerida para o mês trabalhado anterior.</span>
                  </div>
                )}
                <p className="text-[10px] text-slate-500 dark:text-slate-400 font-medium leading-tight">
                  Mês/ano a que a receita pertence no balanço (ex: Salário trabalhado em Agosto e recebido em Setembro confronta com as despesas de Agosto).
                </p>
              </div>

              {/* Conta de Destino */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                  Conta de Destino *
                </label>
                <select
                  required
                  value={revWalletId}
                  onChange={(e) => setRevWalletId(e.target.value)}
                  className="w-full rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-4 py-2.5 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 cursor-pointer"
                >
                  <option value="" disabled className="bg-white dark:bg-slate-900 text-slate-500">
                    Selecione a conta de destino...
                  </option>
                    <optgroup label="Contas Bancárias" className="bg-white dark:bg-slate-900 font-bold text-slate-700 dark:text-slate-300">
                      {dashboardWallets
                        .filter((w) => w.walletType !== "CREDIT_CARD" && (w as any).tipo !== "CREDITO" && w.walletType !== "TICKET" && w.walletType !== "BENEFICIO")
                        .map((conta) => (
                          <option key={conta.id} value={conta.id} className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 font-normal">
                            {conta.bankName || conta.title} - Saldo: {brl(conta.saldoCalculado ?? conta.currentTotal ?? conta.currentBalance ?? 0)}
                          </option>
                        ))}
                    </optgroup>
                    {dashboardWallets.some((w) => w.walletType === "TICKET" || w.walletType === "BENEFICIO") && (
                      <optgroup label="Tickets / Benefícios" className="bg-white dark:bg-slate-900 font-bold text-slate-700 dark:text-slate-300">
                        {dashboardWallets
                          .filter((w) => w.walletType === "TICKET" || w.walletType === "BENEFICIO")
                          .map((ticket) => (
                            <option key={ticket.id} value={ticket.id} className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 font-normal">
                              {ticket.bankName || ticket.title} - Saldo: {brl(ticket.saldoCalculado ?? ticket.currentTotal ?? ticket.currentBalance ?? 0)}
                            </option>
                          ))}
                      </optgroup>
                    )}
                </select>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button type="button" onClick={() => setRevenueModalOpen(false)} className="px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl cursor-pointer">Cancelar</button>
                <button type="submit" disabled={savingRev} className="px-5 py-2 text-xs font-extrabold text-white bg-emerald-600 hover:bg-emerald-500 rounded-xl shadow-lg shadow-emerald-600/30 cursor-pointer">Salvar Receita</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 3: Fazer Aporte em Meta */}
      {aporteModalOpen && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-md flex items-center justify-center z-50 p-3 sm:p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-6 w-[95%] sm:w-full max-w-md max-h-[90vh] overflow-y-auto flex flex-col gap-5 shadow-2xl border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white animate-in zoom-in-95">
            <div className="flex justify-between items-center border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-black text-slate-900 dark:text-white">Efetuar Aporte em Meta</h3>
              <button onClick={() => setAporteModalOpen(false)} className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAporteSubmit} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Valor do Aporte (R$)</label>
                <input
                  required
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={aporteAmount}
                  onChange={e => setAporteAmount(e.target.value === "" ? "" : Number(e.target.value))}
                  placeholder="Ex: 500.00"
                  className="w-full rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-4 py-2.5 text-xs font-bold text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-600 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button type="button" onClick={() => setAporteModalOpen(false)} className="px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl cursor-pointer">Cancelar</button>
                <button type="submit" disabled={savingAporte} className="px-5 py-2 text-xs font-extrabold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl shadow-lg shadow-indigo-600/30 cursor-pointer">Confirmar Aporte</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 4: Histórico Geral Consolidado */}
      {historyModalOpen && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 z-50 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-[95%] sm:w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] text-slate-900 dark:text-white">
            {/* Header Modal */}
            <div className="flex items-center justify-between p-5 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
                  <History className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-black text-slate-900 dark:text-white">
                    Histórico Geral Consolidado
                  </h2>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Desempenho financeiro mês a mês de todas as transações cadastradas.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setHistoryModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-white transition-colors p-1 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body Modal — Tabela de Meses */}
            <div className="overflow-y-auto p-5 flex-1 space-y-4">
              {data.consolidatedHistory && data.consolidatedHistory.length > 0 ? (
                <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="bg-slate-100/80 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 text-[10px] font-black text-slate-600 dark:text-slate-400 uppercase tracking-widest">
                        <th className="py-3 px-4">Mês / Ano</th>
                        <th className="py-3 px-4 text-right">Receitas</th>
                        <th className="py-3 px-4 text-right">Despesas</th>
                        <th className="py-3 px-4 text-right">Balanço do Mês</th>
                        <th className="py-3 px-4 text-center">Ação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium text-slate-800 dark:text-slate-200">
                      {data.consolidatedHistory.map((item: any) => {
                        const isPositive = item.balanco >= 0;
                        const isCurrent = item.month === selectedMonth && item.year === selectedYear;

                        return (
                          <tr
                            key={`${item.year}-${item.month}`}
                            className={`hover:bg-slate-800/40 transition-colors ${
                              isCurrent ? "bg-indigo-500/10" : ""
                            }`}
                          >
                            <td className="py-3.5 px-4 font-black text-white">
                              <div className="flex items-center gap-2">
                                <span>{item.label}</span>
                                {isCurrent && (
                                  <span className="text-[9px] font-black uppercase tracking-wider bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 px-2 py-0.5 rounded-md">
                                    Mês Ativo
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-right font-black text-emerald-400 tabular-nums font-tnum">
                              {brl(item.receitas)}
                            </td>
                            <td className="py-3.5 px-4 text-right font-black text-slate-300 tabular-nums font-tnum">
                              {brl(item.gastos)}
                            </td>
                            <td className="py-3.5 px-4 text-right tabular-nums font-tnum">
                              <span className={`font-black px-2.5 py-1 rounded-full text-[11px] inline-block ${
                                isPositive
                                  ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                                  : "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                              }`}>
                                {isPositive ? `+ ${brl(item.balanco)}` : brl(item.balanco)}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-center">
                              <button
                                onClick={() => {
                                  setPeriod(item.month, item.year);
                                  setHistoryModalOpen(false);
                                }}
                                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-indigo-600 text-slate-300 hover:text-white font-black text-[11px] transition-all cursor-pointer inline-flex items-center gap-1"
                              >
                                <span>Ver Mês</span>
                                <ChevronRight className="w-3 h-3" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="py-12 text-center text-slate-400 font-medium">
                  Nenhuma transação encontrada no histórico.
                </div>
              )}
            </div>

            {/* Footer Modal */}
            <div className="p-4 bg-slate-950/60 border-t border-slate-800 flex items-center justify-between text-xs font-bold text-slate-400">
              <span>Total de {data.consolidatedHistory?.length || 0} mês(es) com registros</span>
              <button
                onClick={() => setHistoryModalOpen(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl transition-colors cursor-pointer font-extrabold"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Resumo / Fechamento do Mês (PDF e CSV) */}
      {reportModalOpen && (() => {
        const bankAccounts = (data?.cards || []).filter(
          (c: any) => c.walletType === "CONTA_CORRENTE" || c.walletType === "CONTA" || c.walletType === "DEBITO"
        );
        const creditCards = (data?.cards || []).filter((c: any) => c.walletType === "CREDIT_CARD");
        const contasBancarias = bankAccounts.map((c: any) => ({
          nome: c.bankName || c.title || "Conta",
          saldo: Number(c.balance ?? c.currentRealBalance ?? c.saldoAtual ?? c.finalBalance ?? c.limitTotal ?? 0),
        }));
        const saldoConsolidado = contasBancarias.reduce((s: number, c: any) => s + c.saldo, 0);

        const hoje = new Date();
        const targetYear = selectedDashboardYear || selectedYear || hoje.getFullYear();
        const isCurrentYear = targetYear === hoje.getFullYear();
        const currentMonthReal = hoje.getMonth() + 1;
        const targetMonth = isCurrentYear
          ? currentMonthReal
          : (selectedMonth && selectedMonth >= 1 && selectedMonth <= 12 ? selectedMonth : currentMonthReal);
        const monthLabel = new Intl.DateTimeFormat("pt-BR", { month: "long" }).format(
          new Date(targetYear, targetMonth - 1, 1)
        );

        const despesasPendentes: any[] = data?.despesasPendentes || data?.pendingCommitments || [];
        const consolidated = getConsolidatedMonthBills(targetMonth, targetYear, despesasPendentes);
        const cardInvoices = creditCards
          .filter((c: any) => Number(c.faturaAtual || 0) > 0 && !c.isPaid)
          .reduce((s: number, c: any) => s + Number(c.faturaAtual || 0), 0);
        const totalFaturasCartao = cardInvoices > 0 ? cardInvoices : consolidated.totalFaturasCartao;
        const totalContasFixasPendentes = consolidated.totalContasFixasPendentes;
        const totalAPagar = Math.round((totalFaturasCartao + totalContasFixasPendentes) * 100) / 100;
        const receitasPrevistas = Number(
          data?.receitasPendentesMes ?? data?.receitasPrevistasMes ?? monthlyRollForward?.receitasPendentes ?? 0
        );
        const saldoPrevistoFinal = saldoConsolidado + receitasPrevistas - totalAPagar;

        const reportPayload: MonthlyReportData = {
          monthLabel,
          monthNumber: targetMonth,
          year: targetYear,
          saldoConsolidado,
          receitasPrevistas,
          totalFaturasCartao,
          totalContasFixasPendentes,
          totalAPagar,
          saldoPrevistoFinal,
          contasBancarias,
          cartoesCredito: creditCards.map((c: any) => ({
            nome: c.title || c.bankName || "Cartão",
            faturaAtual: Number(c.faturaAtual || 0),
            limiteTotal: Number(c.limitTotal || 0),
            limiteDisponivel: Math.max(0, Number(c.limitTotal || 0) - Number(c.limitUsed || 0)),
          })),
          contasPendentes: consolidated.contasFixasPendentes.map((b) => ({
            descricao: b.descricao,
            categoria: b.categoria,
            valor: b.valor,
          })),
        };

        return (
          <MonthlyReportModal
            isOpen={reportModalOpen}
            onClose={() => setReportModalOpen(false)}
            report={reportPayload}
          />
        );
      })()}

      {/* Modal de Conciliação Bancária OFX */}
      <OFXReconciliationModal
        isOpen={ofxModalOpen}
        onClose={() => setOfxModalOpen(false)}
        onSuccess={() => {
          loadDashboardData();
        }}
      />

      {/* Modal de Detalhamento do Cálculo / Auditoria dos Indicadores */}
      <MetricInfoModal
        isOpen={!!activeMetricModal}
        metricKey={activeMetricModal}
        onClose={() => setActiveMetricModal(null)}
        dashboardData={data}
        projectionData={null}
        projectionDays={30}
      />

      {/* Modal Global: Adicionar Saldo / Retirar Saldo com Extrato Automático */}
      {injectModalOpen && (
        <InjectBalanceModal
          isOpen={injectModalOpen}
          onClose={() => setInjectModalOpen(false)}
          onSuccess={async () => {
            await loadDashboardData();
          }}
          tipoOperacao={injectTipoOperacao}
          contasBancarias={
            (data?.cards || [])
              .filter((c: any) => c.walletType === "CONTA_CORRENTE" || c.walletType === "CONTA" || c.walletType === "DEBITO")
              .map((c: any) => ({
                id: c.id,
                banco: c.bankName || c.title,
                saldo: Number(c.currentRealBalance ?? c.saldoAtual ?? c.finalBalance ?? c.limitTotal ?? 0),
              }))
          }
          walletId={
            data?.cards?.find((c: any) => c.walletType === "CONTA_CORRENTE" || c.walletType === "CONTA" || c.walletType === "DEBITO")?.id ||
            data?.cards?.[0]?.id || ""
          }
        />
      )}


      {/* Modal de Baixa Rápida de Conta Fixa direto do Dashboard */}
      {quickPayBill && (() => {
        const bankList = (data?.cards || []).filter(
          (c: any) => c.walletType === "CONTA_CORRENTE" || c.walletType === "CONTA" || c.walletType === "DEBITO"
        );
        return (
          <div
            onClick={() => !quickPaying && setQuickPayBill(null)}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-zinc-950 border border-slate-200/80 dark:border-white/[0.1] p-6 rounded-2xl max-w-md w-full shadow-2xl animate-in zoom-in-95 duration-150"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.06] mb-4">
                <div className="flex items-center gap-2.5 min-w-0 pr-2">
                  <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center border border-emerald-200/60 dark:border-emerald-500/25 shrink-0">
                    <Check className="w-4 h-4 stroke-[3]" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100 truncate">
                      Pagar – {quickPayBill.descricao}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                      Baixa rápida direto do Dashboard
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={quickPaying}
                  onClick={() => setQuickPayBill(null)}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 p-1 rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="bg-slate-50 dark:bg-zinc-900/80 border border-slate-200/80 dark:border-white/[0.08] rounded-xl p-4 text-center mb-4">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-500 block mb-1">
                  Valor da Conta
                </span>
                <span className="text-2xl font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
                  <CurrencyValue value={quickPayBill.valor} />
                </span>
              </div>

              <div className="mb-5">
                <label className="text-[11px] font-bold uppercase text-slate-600 dark:text-zinc-400 block mb-1.5">
                  De qual conta saiu o pagamento?
                </label>
                <select
                  value={quickPayWalletId || bankList[0]?.id || ""}
                  onChange={(e) => setQuickPayWalletId(e.target.value)}
                  className="w-full border border-slate-200 dark:border-white/[0.1] dark:bg-zinc-900 dark:text-zinc-100 p-3 rounded-xl text-sm font-medium focus:outline-none focus:border-emerald-500 cursor-pointer"
                >
                  {bankList.map((conta: any) => {
                    const bankName = conta.bankName || conta.title || "Conta";
                    const bal = Number(conta.balance ?? conta.currentRealBalance ?? conta.saldoAtual ?? 0);
                    return (
                      <option key={conta.id} value={conta.id}>
                        {bankName} — {brl(bal)}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="flex gap-2.5">
                <button
                  type="button"
                  disabled={quickPaying}
                  onClick={() => setQuickPayBill(null)}
                  className="w-1/2 py-2.5 border border-slate-200 dark:border-white/[0.1] rounded-xl text-slate-700 dark:text-zinc-300 font-semibold hover:bg-slate-50 dark:hover:bg-zinc-900 transition-colors cursor-pointer text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={quickPaying || bankList.length === 0}
                  onClick={handleConfirmQuickPay}
                  className="w-1/2 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl transition-colors cursor-pointer disabled:opacity-50 shadow-sm text-xs flex items-center justify-center gap-1.5"
                >
                  <Check className="w-4 h-4" strokeWidth={2.5} />
                  <span>{quickPaying ? "Pagando..." : "Confirmar Pagamento"}</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

    </div>
  );
}

