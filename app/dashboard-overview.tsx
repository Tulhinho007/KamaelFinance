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
import { usePrivacyMode } from "@/components/privacy-context";
import { parseCurrencyInput } from "@/lib/constants";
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
const CustomTooltip = ({ active, payload, label, isPrivate = false }: any) => {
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
            <span className="font-semibold text-slate-900 dark:text-white tracking-tight">
              {isPrivate ? "R$ •••••" : brl(Number(p.value))}
            </span>
          </div>
        ))}
      </div>
    );
  }
  return null;
};

export function DashboardOverview() {
  const { selectedMonth, selectedYear, setPeriod, goToCurrentMonth } = usePeriod();
  const { isPrivate } = usePrivacyMode();
  const { showAlert } = useModal();
  const [showAllCategories, setShowAllCategories] = useState(false);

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
  const [revAmount, setRevAmount]     = useState<string>("");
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

  const [aporteAmount, setAporteAmount] = useState<string>("");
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
    const val = parseCurrencyInput(revAmount);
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
    const val = parseCurrencyInput(aporteAmount);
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
          className="mt-2 px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-zinc-200 dark:text-zinc-950 font-medium text-xs rounded-md transition-colors cursor-pointer"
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

      {/* ── 1. CABEÇALHO LIMPO DIRETO NO CANVAS (PADRÃO MERCURY / LINEAR) ── */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 dark:text-zinc-100 tracking-[-0.025em]">
            Dashboard financeiro
          </h1>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
            Visão consolidada das movimentações de {selectedDashboardYear}
          </p>
        </div>

        {/* Barra de Filtros Exclusiva por Ano */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full lg:w-auto">
          <div className="flex items-center justify-between sm:justify-start gap-2 w-full sm:w-auto">
            {/* Navegador de Ano: < [Dropdown] > */}
            <div className="flex items-center justify-between flex-1 sm:flex-initial bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-md p-0.5">
              <button
                type="button"
                onClick={() => handleYearChange(selectedDashboardYear - 1)}
                className="p-1.5 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 transition-colors cursor-pointer"
                title="Ano anterior"
              >
                <ChevronLeft className="w-4 h-4" strokeWidth={1.75} />
              </button>

              <select
                value={selectedDashboardYear}
                onChange={(e) => handleYearChange(Number(e.target.value))}
                className="bg-transparent text-slate-800 dark:text-zinc-100 text-xs font-medium px-2 py-1 focus:outline-none cursor-pointer min-w-[88px] text-center"
              >
                {[2022, 2023, 2024, 2025, 2026, 2027, 2028].map(y => (
                  <option key={y} value={y} className="bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100">{y}</option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => handleYearChange(selectedDashboardYear + 1)}
                className="p-1.5 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 transition-colors cursor-pointer"
                title="Próximo ano"
              >
                <ChevronRight className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            {/* Botão Ano Atual: Secundário Neutro */}
            <button
              type="button"
              onClick={handleGoToCurrentYear}
              className={`px-3 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap border shrink-0 ${
                selectedDashboardYear === new Date().getFullYear()
                  ? "bg-slate-100 text-slate-900 border-slate-200 dark:bg-zinc-800 dark:border-white/[0.12] dark:text-zinc-100"
                  : "bg-white hover:bg-slate-50 text-slate-700 border-slate-200 dark:bg-zinc-900 dark:hover:bg-zinc-800 dark:text-zinc-300 dark:border-white/[0.1]"
              }`}
              title="Ir para o Ano Atual"
            >
              Ano atual
            </button>
          </div>

          {/* Botões de Ação Rápida (Grid 2 colunas no mobile + CTA full width; flex inline no desktop) */}
          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full lg:w-auto relative" ref={newEntryMenuRef}>
            {/* Botão Secundário Neutro: Resumo do Mês (PDF / CSV) */}
            <button
              type="button"
              onClick={() => setReportModalOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 px-3 py-2 rounded-md font-medium text-xs cursor-pointer transition-colors dark:bg-zinc-900 dark:hover:bg-zinc-800 dark:text-zinc-300 dark:border-white/[0.1]"
              title="Visualizar e exportar fechamento mensal em PDF ou CSV"
            >
              <FileBarChart2 className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-400" strokeWidth={1.75} />
              Resumo
            </button>

            {/* Botão Secundário Neutro: Conciliação */}
            <button
              onClick={() => setOfxModalOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 px-3 py-2 rounded-md font-medium text-xs cursor-pointer transition-colors dark:bg-zinc-900 dark:hover:bg-zinc-800 dark:text-zinc-300 dark:border-white/[0.1]"
            >
              <FileText className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-400" strokeWidth={1.75} />
              Conciliação
            </button>

            {/* Botão Primário Unificado: Carvão no Light / Branco no Dark */}
            <div className="relative col-span-2 sm:col-span-1">
              <button
                type="button"
                onClick={() => setNewEntryMenuOpen((prev) => !prev)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 px-3.5 py-2 rounded-md font-medium text-xs cursor-pointer transition-colors"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={2} />
                <span>Novo lançamento</span>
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
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 my-2">
            {/* CARD 1: SALDO CONSOLIDADO */}
            <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/70 p-5 flex flex-col h-full">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                  Saldo consolidado
                </p>
                <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-zinc-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  <span>{contasBancarias.length} {contasBancarias.length === 1 ? "conta" : "contas"}</span>
                </span>
              </div>

              <div className="mt-2 text-2xl sm:text-[28px] font-semibold tracking-[-0.025em] text-slate-900 dark:text-zinc-100 font-tnum tabular-nums leading-none">
                <CurrencyValue value={saldoAtual} />
              </div>

              <div className="mt-auto pt-4">
                <div className="pt-3 border-t border-slate-100 dark:border-white/[0.06] flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
                  <span>Disponível nas contas ativas</span>
                  <Link href="/contas" className="font-medium text-slate-700 dark:text-zinc-300 hover:text-slate-950 dark:hover:text-white transition-colors">
                    Ver contas
                  </Link>
                </div>
              </div>
            </div>

            {/* CARD 2: TOTAL A PAGAR */}
            <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/70 p-5 flex flex-col h-full">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                  Total a pagar
                </p>
                <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-zinc-400">
                  <span className={`w-1.5 h-1.5 rounded-full ${totalItensALiquidar > 0 ? "bg-rose-500" : "bg-emerald-500"}`} />
                  <span>{totalItensALiquidar} {totalItensALiquidar === 1 ? "item" : "itens"}</span>
                </span>
              </div>

              <div className="mt-2 text-2xl sm:text-[28px] font-semibold tracking-[-0.025em] text-slate-900 dark:text-zinc-100 font-tnum tabular-nums leading-none">
                <CurrencyValue value={totalAPagar} />
              </div>

              <div className="mt-auto pt-4">
                <div className="pt-3 border-t border-slate-100 dark:border-white/[0.06] space-y-1 text-xs">
                  <div className="flex items-center justify-between text-slate-500 dark:text-zinc-400">
                    <span>Fatura de cartão</span>
                    <span className="font-medium text-slate-800 dark:text-zinc-200 font-tnum tabular-nums">
                      <CurrencyValue value={totalGeralCartoesMes} />
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-500 dark:text-zinc-400">
                    <span>Contas fixas pendentes</span>
                    <span className="font-medium text-slate-800 dark:text-zinc-200 font-tnum tabular-nums">
                      <CurrencyValue value={totalContasFixasPendentes} />
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* CARD 3: SALDO PREVISTO */}
            <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/70 p-5 flex flex-col h-full">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                  Saldo previsto
                </p>
                <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-zinc-400">
                  <span className={`w-1.5 h-1.5 rounded-full ${isPositivo ? "bg-emerald-500" : "bg-rose-500"}`} />
                  <span>{isPositivo ? "Superávit" : "Déficit"}</span>
                </span>
              </div>

              <div
                className={`mt-2 text-2xl sm:text-[28px] font-semibold tracking-[-0.025em] font-tnum tabular-nums leading-none ${
                  isPositivo
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                }`}
              >
                <CurrencyValue value={saldoPrevistoFinal} />
              </div>

              <div className="mt-auto pt-4">
                <div className="pt-3 border-t border-slate-100 dark:border-white/[0.06] space-y-1 text-xs">
                  <div className="flex items-center justify-between text-slate-500 dark:text-zinc-400">
                    <span>Receitas previstas</span>
                    <span className="font-medium text-emerald-600 dark:text-emerald-400 font-tnum tabular-nums">
                      <CurrencyValue value={receitasPrevistas} />
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-500 dark:text-zinc-400">
                    <span className="capitalize">Previsão de {nomeMesAtual}</span>
                    <span className="font-medium text-slate-700 dark:text-zinc-300 font-tnum tabular-nums">
                      Saldo + Receitas − Pagar
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* ── BAIXA RÁPIDA: CONTAS PENDENTES DO MÊS ─────────────────────── */}
          {contasPendentesMes.length > 0 && (
            <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/70 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 dark:border-white/[0.06] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                    Contas pendentes ({contasPendentesMes.length})
                  </h3>
                </div>
                <Link
                  href="/contas"
                  className="text-xs font-medium text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-zinc-100 flex items-center gap-1 transition-colors"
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
                      <p className="text-sm font-medium text-slate-900 dark:text-zinc-100 truncate">
                        {item.descricao}
                      </p>
                      <p className="text-xs text-slate-400 dark:text-zinc-500 truncate">
                        {item.categoria}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100 font-tnum tabular-nums">
                        <CurrencyValue value={item.valor} />
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setQuickPayWalletId(contasBancarias[0]?.id || "");
                          setQuickPayBill(item);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 hover:text-slate-950 dark:bg-zinc-900 dark:text-zinc-200 dark:border-white/[0.1] dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                      >
                        <Check className="w-3 h-3" strokeWidth={2.25} />
                        <span>Pagar</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {contasPendentesMes.length > 5 && (
                <div className="px-5 py-2.5 bg-slate-50/50 dark:bg-zinc-950/40 border-t border-slate-100 dark:border-white/[0.06] text-center">
                  <Link
                    href="/contas"
                    className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors"
                  >
                    Ver mais {contasPendentesMes.length - 5}{" "}
                    {contasPendentesMes.length - 5 === 1 ? "conta pendente" : "contas pendentes"}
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
        <div className="flex justify-between items-center">
          <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-[-0.015em]">
            Cartões e contas ativas
          </h2>
          <Link href="/contas" className="text-xs font-medium text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-zinc-100 flex items-center gap-1 transition-colors">
            Ver todas <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.75} />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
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
                className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] text-slate-900 dark:text-zinc-100 rounded-lg p-5 hover:border-slate-300 dark:hover:border-white/[0.16] transition-colors flex flex-col justify-between h-full min-h-[148px] group"
              >
                <div className="flex justify-between items-start gap-2">
                  <div>
                    <p className="text-sm font-semibold tracking-tight text-slate-900 dark:text-zinc-100 truncate max-w-[180px]">
                      {card.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                      {isCredit ? "Cartão de crédito" : isTicket ? "Benefícios" : "Conta corrente"}
                    </p>
                  </div>
                  <Icon className="w-4 h-4 text-slate-400 dark:text-zinc-500 shrink-0 mt-0.5" strokeWidth={1.75} />
                </div>

                <div className="mt-4">
                  <span className="text-xs text-slate-500 dark:text-zinc-400 block">
                    {isCredit ? "Limite disponível" : "Saldo atual"}
                  </span>
                  <p className="text-xl font-semibold tracking-[-0.025em] text-slate-900 dark:text-zinc-100 font-tnum tabular-nums mt-0.5">
                    <CurrencyValue value={saldoDisp} />
                  </p>
                  {/* Indicador discreto de Pendente: Apenas para Cartões de Benefício */}
                  {isTicket && Number(card.totalPendenteProximoMes || 0) > 0 && (
                    <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-zinc-400">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                      <span>
                        Pendente: <CurrencyValue value={card.totalPendenteProximoMes} />
                      </span>
                    </div>
                  )}
                </div>

                <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-white/[0.06] flex items-center justify-between text-xs">
                  {isCredit ? (
                    <>
                      <span className="text-slate-500 dark:text-zinc-400">
                        Fatura atual
                      </span>
                      <span className="font-semibold font-tnum tabular-nums text-rose-600 dark:text-rose-400">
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
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        
        {/* COLUNA ESQUERDA (Gráficos Analíticos) */}
        <div className="flex flex-col gap-4">
          
          {/* BLOCO 1: Linha de Tendência (Evolução Financeira) */}
          {(() => {
            const historyArr: any[] = data?.monthlyHistory || [];
            const totalAnoReceitas = historyArr.reduce((s, m) => s + Number(m.receitas || 0), 0);
            const totalAnoGastos = historyArr.reduce((s, m) => s + Number(m.gastos || 0), 0);
            return (
              <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 flex flex-col gap-4">
                <div className="flex flex-wrap justify-between items-start gap-3 border-b border-slate-100 dark:border-white/[0.06] pb-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 tracking-[-0.015em]">
                      Evolução financeira
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                      Receitas vs. gastos consolidados em {selectedDashboardYear}
                    </p>
                  </div>
                  {(totalAnoReceitas > 0 || totalAnoGastos > 0) && (
                    <div className="flex items-center gap-3 text-[11px] tabular-nums">
                      <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-zinc-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        <strong className="font-semibold text-emerald-600 dark:text-emerald-400">
                          <CurrencyValue value={totalAnoReceitas} subtleCents={false} />
                        </strong>
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-zinc-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                        <strong className="font-semibold text-rose-600 dark:text-rose-400">
                          <CurrencyValue value={totalAnoGastos} subtleCents={false} />
                        </strong>
                      </span>
                    </div>
                  )}
                </div>

                <div className="w-full h-[270px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={historyArr} margin={{ top: 10, right: 16, left: 6, bottom: 6 }}>
                      <defs>
                        <linearGradient id="colorReceitas" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#10b981" stopOpacity={0.12}/>
                          <stop offset="100%" stopColor="#10b981" stopOpacity={0.0}/>
                        </linearGradient>
                        <linearGradient id="colorGastos" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#71717a" stopOpacity={0.14}/>
                          <stop offset="100%" stopColor="#71717a" stopOpacity={0.0}/>
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" strokeOpacity={0.45} vertical={false} />
                      <XAxis
                        dataKey="month"
                        tick={{ fontSize: 11, fill: "#71717a", fontWeight: 500 }}
                        axisLine={false}
                        tickLine={false}
                        dy={6}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: "#71717a", fontWeight: 500 }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(v) => isPrivate ? "•••" : (v >= 1000 ? `R$ ${(v / 1000).toFixed(1)}k` : `R$ ${v}`)}
                        dx={-4}
                      />
                      <Tooltip content={<CustomTooltip isPrivate={isPrivate} />} />
                      <Legend
                        wrapperStyle={{ fontSize: 12, paddingTop: 10, fontWeight: 500 }}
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
                        stroke="#f43f5e"
                        strokeWidth={2}
                        fillOpacity={1}
                        fill="url(#colorGastos)"
                        name="Gastos"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            );
          })()}

          {/* BLOCO 2: Gastos por Categoria (Compacto: Rosca à esquerda + Top 5 à direita) */}
          {(() => {
            const activeCategories = (data.categoryBreakdown || [])
              .filter((c: any) => Number(c.total || c.value || 0) > 0)
              .sort((a: any, b: any) => Number(b.total || b.value || 0) - Number(a.total || a.value || 0));
            const totalCatSum = activeCategories.reduce((acc: number, curr: any) => acc + Number(curr.total || curr.value || 0), 0);

            const hasOverflow = activeCategories.length > 5;
            const visibleList = showAllCategories || !hasOverflow
              ? activeCategories
              : [
                  ...activeCategories.slice(0, 5),
                  {
                    name: `Outras (${activeCategories.length - 5})`,
                    total: activeCategories.slice(5).reduce((s: number, c: any) => s + Number(c.total || c.value || 0), 0),
                    color: "#94a3b8",
                    isOthers: true,
                  },
                ];
            const pieData = visibleList.length > 0 ? visibleList : [{ name: "Sem gastos", total: 1, color: "#94a3b8" }];

            return (
              <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 flex flex-col gap-4">
                <div className="flex justify-between items-center border-b border-slate-100 dark:border-white/[0.06] pb-3 gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 tracking-[-0.015em]">
                      Gastos por categoria
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                      Compras no cartão de crédito em {selectedDashboardYear}
                    </p>
                  </div>
                  {hasOverflow && (
                    <button
                      type="button"
                      onClick={() => setShowAllCategories(prev => !prev)}
                      className="text-xs font-medium text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-zinc-100 transition-colors cursor-pointer shrink-0"
                    >
                      {showAllCategories ? "Mostrar Top 5" : `Ver todas (${activeCategories.length})`}
                    </button>
                  )}
                </div>

                {activeCategories.length === 0 ? (
                  <div className="text-center py-6 text-xs text-slate-400 dark:text-zinc-50 bg-slate-50/70 dark:bg-zinc-950/40 rounded-md border border-dashed border-slate-200 dark:border-white/[0.08]">
                    Nenhuma compra de cartão registrada em {selectedDashboardYear}.
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row items-center gap-5">
                    {/* Donut compacto à esquerda */}
                    <div className="w-[156px] h-[156px] relative shrink-0">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={pieData}
                            dataKey="total"
                            nameKey="name"
                            innerRadius={48}
                            outerRadius={68}
                            paddingAngle={visibleList.length > 1 ? 2.5 : 0}
                            cornerRadius={3}
                          >
                            {pieData.map((entry: any, i: number) => (
                              <Cell key={i} fill={entry.color || "#71717a"} />
                            ))}
                          </Pie>
                          <Tooltip content={<CustomTooltip isPrivate={isPrivate} />} />
                        </PieChart>
                      </ResponsiveContainer>

                      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-2 text-center">
                        <span className="text-sm font-semibold tracking-tight text-slate-900 dark:text-zinc-100 leading-none font-tnum tabular-nums">
                          <CurrencyValue value={totalCatSum} subtleCents={false} />
                        </span>
                        <span className="text-[10px] font-medium text-slate-400 dark:text-zinc-500 mt-1">
                          Total anual
                        </span>
                      </div>
                    </div>

                    {/* Lista limpa à direita sem cortar nomes */}
                    <div className="flex-1 w-full divide-y divide-slate-100 dark:divide-white/[0.06]">
                      {visibleList.map((c: any) => {
                        const val = Number(c.total || c.value || 0);
                        const pct = totalCatSum > 0 ? ((val / totalCatSum) * 100).toFixed(1) : "0.0";
                        return (
                          <div
                            key={c.name}
                            className="flex items-center justify-between py-2 first:pt-0 last:pb-0 text-xs gap-3"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="h-2 w-2 rounded-full shrink-0"
                                style={{ backgroundColor: c.color || "#71717a" }}
                              />
                              <span
                                className={`truncate ${
                                  c.isOthers
                                    ? "text-slate-500 dark:text-zinc-400"
                                    : "font-medium text-slate-700 dark:text-zinc-200"
                                }`}
                              >
                                {c.name}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0 font-tnum tabular-nums">
                              <span className="font-semibold text-slate-900 dark:text-zinc-100">
                                <CurrencyValue value={val} subtleCents={false} />
                              </span>
                              <span className="text-[11px] text-slate-400 dark:text-zinc-500 w-10 text-right">
                                {pct}%
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

        </div>

        {/* COLUNA DIREITA (Compromissos & Metas) */}
        <div className="flex flex-col gap-4">
          
          {/* BLOCO 1: Próximos Vencimentos (Apenas atual + 2 próximas) */}
          {(() => {
            const visibleBills = upcomingBills.slice(0, 3);
            const hiddenBillsCount = Math.max(0, upcomingBills.length - visibleBills.length);

            return (
              <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 flex flex-col gap-4">
                <div className="flex justify-between items-center border-b border-slate-100 dark:border-white/[0.06] pb-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 tracking-[-0.015em] flex items-center gap-2">
                      <span>Faturas a vencer</span>
                      {upcomingBills.length > 0 && (
                        <span className="text-xs font-medium text-slate-400 dark:text-zinc-500 tabular-nums">
                          ({upcomingBills.length})
                        </span>
                      )}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                      Próximos vencimentos de cartão
                    </p>
                  </div>
                  <Link
                    href="/cartoes"
                    className="text-xs font-medium text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-zinc-100 transition-colors flex items-center gap-1"
                  >
                    Ver todas <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </Link>
                </div>

                {visibleBills.length === 0 ? (
                  <div className="py-8 flex flex-col items-center justify-center gap-2 text-center">
                    <CheckCircle2 className="w-7 h-7 text-emerald-600 dark:text-emerald-400/80" strokeWidth={1.75} />
                    <p className="text-xs text-slate-500 dark:text-zinc-400">Nenhuma fatura pendente para os próximos dias.</p>
                  </div>
                ) : (
                  <div className="border border-slate-200/80 dark:border-white/[0.06] rounded-lg overflow-hidden">
                    <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                      {visibleBills.map((bill: any) => {
                        const isOverdue = !!bill.isPast || bill.statusBadgeVariant === "overdue";

                        return (
                          <div
                            key={bill.id}
                            className="flex items-center justify-between px-3.5 py-3 transition-colors bg-white dark:bg-zinc-950/40 hover:bg-slate-50/70 dark:hover:bg-zinc-800/40"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                  isOverdue ? "bg-rose-500" : "bg-amber-500"
                                }`}
                              />
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-slate-900 dark:text-zinc-100 truncate">
                                  {bill.title}
                                </p>
                                <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">
                                  Vencimento: {bill.vencimento}
                                </p>
                              </div>
                            </div>

                            <div className="text-right shrink-0 ml-3">
                              <p className="text-sm font-semibold text-slate-900 dark:text-zinc-100 font-tnum tabular-nums">
                                <CurrencyValue value={bill.valor} />
                              </p>
                              <span
                                className={`text-[11px] font-medium inline-block mt-0.5 ${
                                  isOverdue
                                    ? "text-rose-600 dark:text-rose-400"
                                    : "text-amber-600 dark:text-amber-400"
                                }`}
                              >
                                {bill.statusLabel || (isOverdue ? "Vencida" : "Pendente")}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {hiddenBillsCount > 0 && (
                      <Link
                        href="/cartoes"
                        className="flex items-center justify-center gap-1 px-3.5 py-2 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 bg-slate-50/70 dark:bg-zinc-950/60 border-t border-slate-100 dark:border-white/[0.06] transition-colors"
                      >
                        <span>
                          +{hiddenBillsCount} {hiddenBillsCount === 1 ? "fatura futura" : "faturas futuras"}
                        </span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </Link>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {/* BLOCO 2: Resumo de Metas (Somente metas em andamento < 100%) */}
          {(() => {
            const allGoals: any[] = data?.goals || [];
            const activeGoals = allGoals
              .filter((g: any) => g.status !== "COMPLETED" && Number(g.pct || 0) < 100)
              .sort((a: any, b: any) => Number(b.pct || 0) - Number(a.pct || 0));
            const completedGoalsCount = allGoals.length - activeGoals.length;

            return (
              <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 flex flex-col gap-4">
                <div className="flex justify-between items-center border-b border-slate-100 dark:border-white/[0.06] pb-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 tracking-[-0.015em] flex items-center gap-2">
                      <span>Reservas e metas</span>
                      {activeGoals.length > 0 && (
                        <span className="text-xs font-medium text-slate-400 dark:text-zinc-500 tabular-nums">
                          ({activeGoals.length})
                        </span>
                      )}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                      Metas em andamento que ainda faltam concluir
                    </p>
                  </div>
                  <Link
                    href="/metas"
                    className="text-xs font-medium text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-zinc-100 transition-colors flex items-center gap-1"
                  >
                    Ver todas <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </Link>
                </div>

                {activeGoals.length === 0 ? (
                  <div className="py-6 flex flex-col items-center justify-center gap-1.5 text-center">
                    <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400/80" strokeWidth={1.75} />
                    <p className="text-xs text-slate-600 dark:text-zinc-300 font-medium">
                      {completedGoalsCount > 0
                        ? `Todas as suas ${completedGoalsCount} ${completedGoalsCount === 1 ? "meta está concluída" : "metas estão concluídas"}!`
                        : "Nenhuma meta em andamento."}
                    </p>
                    <Link
                      href="/metas"
                      className="text-xs text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 underline underline-offset-2 mt-0.5"
                    >
                      Criar nova meta
                    </Link>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {activeGoals.slice(0, 3).map((goal: any) => (
                      <div
                        key={goal.id}
                        className="p-3.5 rounded-lg border bg-slate-50/50 border-slate-200/80 dark:bg-zinc-950/50 dark:border-white/[0.06]"
                      >
                        <div className="flex items-center justify-between text-sm font-medium mb-2 text-slate-900 dark:text-zinc-100">
                          <span className="truncate">{goal.title}</span>
                          <span className="font-semibold text-slate-900 dark:text-zinc-100 font-tnum tabular-nums shrink-0 ml-2">
                            {goal.pct}%
                          </span>
                        </div>

                        {/* Trilha da barra */}
                        <div className="w-full bg-slate-200/80 dark:bg-zinc-800 rounded-full h-1.5 mb-2.5 overflow-hidden">
                          <div
                            className="h-1.5 rounded-full transition-all duration-500 bg-zinc-900 dark:bg-zinc-100"
                            style={{ width: `${Math.min(100, goal.pct)}%` }}
                          />
                        </div>

                        <div className="flex items-center justify-between text-xs gap-2">
                          <span className="text-slate-500 dark:text-zinc-400 font-tnum tabular-nums truncate">
                            <CurrencyValue value={goal.acumulado} subtleCents={false} />
                            {Number(goal.objetivo || 0) > 0 && (
                              <>
                                {" "}de <CurrencyValue value={goal.objetivo} subtleCents={false} />
                              </>
                            )}
                          </span>
                          <button
                            onClick={() => { setSelectedGoalId(goal.id); setAporteModalOpen(true); }}
                            className="shrink-0 font-medium text-slate-700 hover:text-slate-950 bg-white border border-slate-200 hover:bg-slate-50 dark:bg-zinc-900 dark:border-white/[0.1] dark:text-zinc-200 dark:hover:bg-zinc-800 px-2.5 py-1 rounded-md cursor-pointer transition-colors"
                          >
                            + Aporte
                          </button>
                        </div>
                      </div>
                    ))}

                    {completedGoalsCount > 0 && (
                      <div className="pt-1 flex items-center justify-between text-[11px] text-slate-400 dark:text-zinc-500">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          {completedGoalsCount} {completedGoalsCount === 1 ? "meta já concluída" : "metas já concluídas"}
                        </span>
                        <Link
                          href="/metas"
                          className="hover:text-slate-700 dark:hover:text-zinc-300 transition-colors"
                        >
                          Ver conquistas
                        </Link>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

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
        <div
          onClick={() => !savingRev && setRevenueModalOpen(false)}
          className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-zinc-900 rounded-t-2xl sm:rounded-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 w-full max-w-md max-h-[90vh] overflow-y-auto flex flex-col gap-5 shadow-xl border border-slate-200 dark:border-white/[0.1] text-slate-900 dark:text-zinc-100 animate-in slide-in-from-bottom sm:zoom-in-95 duration-150"
          >
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mb-2 sm:hidden shrink-0" />
            <div className="flex justify-between items-center border-b border-slate-100 dark:border-white/[0.06] pb-3.5">
              <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
                Lançar nova receita
              </h3>
              <button
                onClick={() => setRevenueModalOpen(false)}
                className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleRevenueSubmit} className="flex flex-col gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Descrição</label>
                  <input
                    required
                    type="text"
                    value={revDesc}
                    onChange={e => handleRevDescChange(e.target.value)}
                    placeholder="Ex: Salário, Rendimentos..."
                    className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Categoria</label>
                  <select
                    value={revCategory}
                    onChange={e => handleRevCategoryChange(e.target.value)}
                    className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors cursor-pointer"
                  >
                    {["Salário", "Investimentos", "Freelance", "Bônus / PLR", "Benefícios / VR", "Reembolso", "Outros"].map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Valor (R$)</label>
                  <input
                    required
                    type="text"
                    inputMode="decimal"
                    value={revAmount}
                    onChange={e => setRevAmount(e.target.value.replace(/[^0-9.,]/g, ""))}
                    placeholder="0,00"
                    className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Data de recebimento</label>
                  <input
                    required
                    type="date"
                    value={revDate}
                    onChange={e => handleRevDateChange(e.target.value)}
                    className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                  />
                </div>
              </div>

              {/* Seletor de Competência */}
              <div className="flex flex-col gap-2 p-3.5 rounded-lg bg-slate-50 dark:bg-zinc-950/70 border border-slate-200/80 dark:border-white/[0.08]">
                <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 flex items-center justify-between">
                  <span>Mês de competência</span>
                  <span className="text-[11px] text-slate-400 dark:text-zinc-500">Referência</span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={revCompetenceMonth}
                    onChange={(e) => {
                      setRevCompetenceMonth(Number(e.target.value));
                      setRevCompetenceSuggested(false);
                    }}
                    className="w-full rounded-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-medium text-slate-900 dark:text-zinc-100 cursor-pointer"
                  >
                    {[
                      "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
                      "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
                    ].map((m, idx) => (
                      <option key={idx + 1} value={idx + 1}>{m}</option>
                    ))}
                  </select>
                  <select
                    value={revCompetenceYear}
                    onChange={(e) => {
                      setRevCompetenceYear(Number(e.target.value));
                      setRevCompetenceSuggested(false);
                    }}
                    className="w-full rounded-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-medium tabular-nums text-slate-900 dark:text-zinc-100 cursor-pointer"
                  >
                    {[2024, 2025, 2026, 2027, 2028, 2029, 2030].map(y => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>
                </div>
                {revCompetenceSuggested && (
                  <div className="flex items-center gap-1.5 px-2.5 py-2 rounded-md bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/50 text-emerald-700 dark:text-emerald-300 text-[11px] font-medium">
                    <span>Salário no início do mês: competência sugerida para o mês trabalhado anterior.</span>
                  </div>
                )}
                <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
                  Mês/ano a que a receita pertence no balanço (ex: salário de agosto recebido em setembro).
                </p>
              </div>

              {/* Conta de Destino */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                  Conta de destino
                </label>
                <select
                  required
                  value={revWalletId}
                  onChange={(e) => setRevWalletId(e.target.value)}
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors cursor-pointer"
                >
                  <option value="" disabled>
                    Selecione a conta de destino...
                  </option>
                  <optgroup label="Contas Bancárias">
                    {dashboardWallets
                      .filter((w) => w.walletType !== "CREDIT_CARD" && (w as any).tipo !== "CREDITO" && w.walletType !== "TICKET" && w.walletType !== "BENEFICIO")
                      .map((conta) => (
                        <option key={conta.id} value={conta.id}>
                          {conta.bankName || conta.title} - Saldo: {brl(conta.saldoCalculado ?? conta.currentTotal ?? conta.currentBalance ?? 0)}
                        </option>
                      ))}
                  </optgroup>
                  {dashboardWallets.some((w) => w.walletType === "TICKET" || w.walletType === "BENEFICIO") && (
                    <optgroup label="Tickets / Benefícios">
                      {dashboardWallets
                        .filter((w) => w.walletType === "TICKET" || w.walletType === "BENEFICIO")
                        .map((ticket) => (
                          <option key={ticket.id} value={ticket.id}>
                            {ticket.bankName || ticket.title} - Saldo: {brl(ticket.saldoCalculado ?? ticket.currentTotal ?? ticket.currentBalance ?? 0)}
                          </option>
                        ))}
                    </optgroup>
                  )}
                </select>
              </div>

              <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setRevenueModalOpen(false)}
                  className="flex-1 py-2.5 text-xs font-medium text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingRev}
                  className="flex-1 py-2.5 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {savingRev ? "Salvando..." : "Salvar receita"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 3: Fazer Aporte em Meta */}
      {aporteModalOpen && (
        <div
          onClick={() => !savingAporte && setAporteModalOpen(false)}
          className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-zinc-900 rounded-t-2xl sm:rounded-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 w-full max-w-md max-h-[90vh] overflow-y-auto flex flex-col gap-5 shadow-xl border border-slate-200 dark:border-white/[0.1] text-slate-900 dark:text-zinc-100 animate-in slide-in-from-bottom sm:zoom-in-95 duration-150"
          >
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mb-2 sm:hidden shrink-0" />
            <div className="flex justify-between items-center border-b border-slate-100 dark:border-white/[0.06] pb-3.5">
              <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
                Efetuar aporte em meta
              </h3>
              <button
                onClick={() => setAporteModalOpen(false)}
                className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAporteSubmit} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Valor do aporte (R$)</label>
                <input
                  required
                  type="text"
                  inputMode="decimal"
                  value={aporteAmount}
                  onChange={e => setAporteAmount(e.target.value.replace(/[^0-9.,]/g, ""))}
                  placeholder="Ex: 500,00"
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                />
              </div>
              <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setAporteModalOpen(false)}
                  className="flex-1 py-2.5 text-xs font-medium text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingAporte}
                  className="flex-1 py-2.5 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {savingAporte ? "Salvando..." : "Confirmar aporte"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 4: Histórico Geral Consolidado */}
      {historyModalOpen && (
        <div
          onClick={() => setHistoryModalOpen(false)}
          className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4 z-50 animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl w-full max-w-2xl shadow-xl overflow-hidden flex flex-col max-h-[90vh] text-slate-900 dark:text-zinc-100 animate-in slide-in-from-bottom sm:zoom-in-95 duration-150"
          >
            {/* Header Modal */}
            <div className="flex items-start justify-between p-5 border-b border-slate-100 dark:border-white/[0.06]">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
                  Histórico geral consolidado
                </h2>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  Desempenho financeiro mês a mês de todas as transações cadastradas.
                </p>
              </div>
              <button
                onClick={() => setHistoryModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 transition-colors p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body Modal — Tabela de Meses */}
            <div className="overflow-y-auto p-5 flex-1 space-y-4">
              {data.consolidatedHistory && data.consolidatedHistory.length > 0 ? (
                <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="bg-slate-50/80 dark:bg-zinc-950/60 border-b border-slate-200/80 dark:border-white/[0.06] text-[11px] font-medium text-slate-400 dark:text-zinc-500 uppercase tracking-wider">
                        <th className="py-3 px-4">Mês / Ano</th>
                        <th className="py-3 px-4 text-right">Receitas</th>
                        <th className="py-3 px-4 text-right">Despesas</th>
                        <th className="py-3 px-4 text-right">Balanço</th>
                        <th className="py-3 px-4 text-center">Ação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06] text-slate-700 dark:text-zinc-300">
                      {data.consolidatedHistory.map((item: any) => {
                        const isPositive = item.balanco >= 0;
                        const isCurrent = item.month === selectedMonth && item.year === selectedYear;

                        return (
                          <tr
                            key={`${item.year}-${item.month}`}
                            className={`hover:bg-slate-50 dark:hover:bg-zinc-800/40 transition-colors ${
                              isCurrent ? "bg-slate-50/80 dark:bg-zinc-800/60" : ""
                            }`}
                          >
                            <td className="py-3 px-4 font-medium text-slate-900 dark:text-zinc-100">
                              <div className="flex items-center gap-2">
                                <span>{item.label}</span>
                                {isCurrent && (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                                    <span className="w-1.5 h-1.5 rounded-full bg-zinc-900 dark:bg-zinc-100" />
                                    Ativo
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-right font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums font-tnum">
                              {brl(item.receitas)}
                            </td>
                            <td className="py-3 px-4 text-right font-medium text-slate-700 dark:text-zinc-300 tabular-nums font-tnum">
                              {brl(item.gastos)}
                            </td>
                            <td className="py-3 px-4 text-right tabular-nums font-tnum">
                              <span
                                className={`font-semibold ${
                                  isPositive
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : "text-rose-600 dark:text-rose-400"
                                }`}
                              >
                                {isPositive ? `+${brl(item.balanco)}` : brl(item.balanco)}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-center">
                              <button
                                onClick={() => {
                                  setPeriod(item.month, item.year);
                                  setHistoryModalOpen(false);
                                }}
                                className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 font-medium text-[11px] transition-colors cursor-pointer inline-flex items-center gap-1"
                              >
                                <span>Ver mês</span>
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
                <div className="py-12 text-center text-xs text-slate-400 dark:text-zinc-500">
                  Nenhuma transação encontrada no histórico.
                </div>
              )}
            </div>

            {/* Footer Modal */}
            <div className="px-5 py-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] sm:pb-3.5 bg-slate-50/70 dark:bg-zinc-950/60 border-t border-slate-100 dark:border-white/[0.06] flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
              <span>Total de {data.consolidatedHistory?.length || 0} mês(es) com registros</span>
              <button
                onClick={() => setHistoryModalOpen(false)}
                className="px-4 py-2 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 rounded-md transition-colors cursor-pointer font-medium"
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
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-[2px] animate-in fade-in duration-150"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 rounded-t-2xl sm:rounded-xl max-w-md w-full shadow-xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-150"
            >
              <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto mb-4 sm:hidden" />
              <div className="flex items-start justify-between pb-3.5 border-b border-slate-100 dark:border-white/[0.06] mb-4">
                <div className="min-w-0 pr-2">
                  <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight truncate">
                    Pagar – {quickPayBill.descricao}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                    Baixa rápida direto do Dashboard
                  </p>
                </div>
                <button
                  type="button"
                  disabled={quickPaying}
                  onClick={() => setQuickPayBill(null)}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-slate-50 dark:bg-zinc-950/70 border border-slate-200/80 dark:border-white/[0.08] rounded-lg p-4 text-center mb-4">
                <span className="text-xs font-medium text-slate-500 dark:text-zinc-400 block mb-1">
                  Valor da conta
                </span>
                <span className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-zinc-100 tabular-nums">
                  <CurrencyValue value={quickPayBill.valor} />
                </span>
              </div>

              <div className="mb-5">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                  De qual conta saiu o pagamento?
                </label>
                <select
                  value={quickPayWalletId || bankList[0]?.id || ""}
                  onChange={(e) => setQuickPayWalletId(e.target.value)}
                  className="w-full border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 px-3 py-2.5 rounded-md text-sm focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors cursor-pointer"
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

              <div className="flex gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
                <button
                  type="button"
                  disabled={quickPaying}
                  onClick={() => setQuickPayBill(null)}
                  className="w-1/2 py-2.5 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 rounded-md text-slate-700 dark:text-zinc-300 font-medium hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={quickPaying || bankList.length === 0}
                  onClick={handleConfirmQuickPay}
                  className="w-1/2 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 font-medium rounded-md transition-colors cursor-pointer disabled:opacity-50 text-xs flex items-center justify-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                  <span>{quickPaying ? "Pagando..." : "Confirmar pagamento"}</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

    </div>
  );
}

