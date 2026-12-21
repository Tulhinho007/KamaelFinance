"use client";

import React, { useState, useEffect } from "react";
import {
  Search, Plus, X, Edit2, Trash2, Coins, CheckCircle2, Clock,
  TrendingUp, TrendingDown, FileSpreadsheet, PieChart, Filter,
  Check, ArrowUpDown, ChevronLeft, ChevronRight, Building2, Wallet, CopyPlus
} from "lucide-react";
import { usePeriod } from "@/components/period-context";
import { PeriodHeader } from "@/components/period-header";
import { useModal } from "@/components/ui/custom-dialog-provider";
import { MetricKpiCard } from "@/components/metric-kpi-card";
import { CurrencyValue } from "@/components/currency-value";
import {
  getRevenues, getReceitasBundleAction, createRevenueAction, updateRevenueAction, deleteRevenueAction, toggleTransactionStatusAction, getWalletsAction,
  duplicateRevenueToNextMonthAction, markBatchRevenuesAsReceivedAction
} from "@/lib/actions";
import { parseCurrencyInput } from "@/lib/constants";

const brl = (v: number) => (v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function formatWalletDropdownLabel(w: any) {
  const name = w.bankName || w.title;
  let typeStr = "";
  if (w.walletType === "CREDIT_CARD") {
    typeStr = "Cartão de Crédito";
  } else if (w.walletType === "CONTA_CORRENTE") {
    typeStr = "Conta Corrente/Débito";
  } else if (w.walletType === "TICKET") {
    typeStr = "VA / VR / Benefício";
  } else {
    typeStr = w.walletType || "Conta";
  }

  const balanceText = w.currentTotal !== undefined ? ` (Saldo: ${brl(w.currentTotal)})` : "";
  return `${name} - ${typeStr}${balanceText}`;
}

type Revenue = {
  id: string;
  description: string;
  amount: number;
  status?: string;
  date: string; // YYYY-MM-DD (Data de Recebimento)
  competenceDate?: string; // YYYY-MM-DD (Mês de Competência)
  category?: string;
  account?: string;
  walletId?: string;
  walletType?: string;
  isBeneficio?: boolean;
};

const isBenefitWallet = (walletType?: string): boolean => {
  if (!walletType) return false;
  const t = walletType.toUpperCase();
  return t === "TICKET" || t === "BENEFICIO" || t === "BENEFÍCIO";
};

// Categorias padrão para receitas
const CATEGORIES_LIST = [
  "Salário",
  "Investimentos",
  "Freelance",
  "Bônus / PLR",
  "Benefícios / VR",
  "Reembolso",
  "Outros",
];

const DESCRIPTIONS_LIST = [
  "Salário",
  "Benefício em Conta (Auxílio)",
  "Vale Transporte",
  "Bônus / PLR",
  "Férias",
  "Horas Extras",
  "13º Salário",
  "Rendimento de Investimentos / Dividendos",
  "Freelance / Bico",
  "Venda de Item Usado",
  "Reembolso",
  "Cashback",
  "Comissão",
  "Restituição do IR",
  "Presente / Pix Recebido",
  "Outros"
];

const getCategoryName = (desc: string, customCat?: string): string => {
  if (customCat && customCat !== "Outros") return customCat;
  const d = desc.toLowerCase();
  if (d.includes("salário") || d.includes("extras") || d.includes("férias") || d.includes("13º")) return "Salário";
  if (d.includes("rendimento") || d.includes("investimento") || d.includes("dividendo") || d.includes("provento")) return "Investimentos";
  if (d.includes("freelance") || d.includes("bico") || d.includes("comissão")) return "Freelance";
  if (d.includes("bônus") || d.includes("plr")) return "Bônus / PLR";
  if (d.includes("refeição") || d.includes("ticket") || d.includes("alimentação") || d.includes("transporte")) return "Benefícios / VR";
  if (d.includes("reembolso") || d.includes("cashback") || d.includes("ir")) return "Reembolso";
  return "Outros";
};

const getCategoryDotColor = (cat: string) => {
  switch (cat) {
    case "Salário":
      return "bg-emerald-500";
    case "Investimentos":
      return "bg-indigo-500";
    case "Freelance":
      return "bg-blue-500";
    case "Bônus / PLR":
      return "bg-violet-500";
    case "Benefícios / VR":
      return "bg-amber-500";
    case "Reembolso":
      return "bg-teal-500";
    default:
      return "bg-slate-400 dark:bg-zinc-500";
  }
};

function exportRevenuesCSV(list: Revenue[], month: number, year: number) {
  const headers = ["Data", "Descrição", "Categoria", "Valor (R$)", "Status"];
  const rows = list.map(r => [
    `"${r.date.split("-").reverse().join("/")}"`,
    `"${r.description}"`,
    `"${getCategoryName(r.description, r.category)}"`,
    r.amount.toFixed(2),
    `"${r.status === "PENDING" ? "A Receber" : "Recebido"}"`
  ]);

  const csvString = [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
  const blob = new Blob(["\uFEFF" + csvString], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", `Relatorio_Receitas_${String(month).padStart(2, "0")}_${year}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function RevenueAnalytics({ list }: { list: Revenue[] }) {
  const total = list.reduce((s, r) => s + r.amount, 0);
  const totalReceived = list.filter((r) => r.status !== "PENDING").reduce((s, r) => s + r.amount, 0);
  const totalPending = list.filter((r) => r.status === "PENDING").reduce((s, r) => s + r.amount, 0);
  const pctReceived = total > 0 ? Math.round((totalReceived / total) * 100) : 0;
  const pctPending = total > 0 ? 100 - pctReceived : 0;

  const categoryTotals: Record<string, number> = {};
  list.forEach((r) => {
    const cat = getCategoryName(r.description, r.category);
    categoryTotals[cat] = (categoryTotals[cat] || 0) + r.amount;
  });

  const categoriesData = Object.entries(categoryTotals)
    .map(([name, value]) => ({
      name,
      value,
    }))
    .sort((a, b) => b.value - a.value);

  if (categoriesData.length === 0 || total === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-8 text-center bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg">
        <PieChart className="w-7 h-7 text-slate-400 dark:text-zinc-500 mb-2" />
        <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">
          Nenhuma receita registrada neste mês para exibir no gráfico.
        </p>
      </div>
    );
  }

  const PALETTE = ["#10b981", "#6366f1", "#3b82f6", "#8b5cf6", "#f59e0b", "#14b8a6", "#64748b"];
  let cumulativeAngle = 0;

  const slices = categoriesData.map((item, i) => {
    const percentage = item.value / total;
    const angle = percentage * 360;
    const startAngle = cumulativeAngle;
    cumulativeAngle += angle;
    return {
      ...item,
      color: PALETTE[i % PALETTE.length],
      percentage: Math.round(percentage * 100),
      startAngle,
      angle,
    };
  });

  const hasMultipleCategories = categoriesData.length >= 2;

  return (
    <div className="p-5 bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg space-y-4">
      {/* 1. Barra Comparativa Linear Horizontal (Recebido vs Pendente) */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-slate-100 dark:border-white/[0.06] pb-2.5">
          <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
            Comparativo de realização
          </span>
          <span className="text-xs text-slate-500 dark:text-zinc-400">
            Total previsto: <strong className="text-slate-900 dark:text-zinc-100 font-semibold tabular-nums"><CurrencyValue value={total} /></strong>
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Barra Recebido */}
          <div className="p-3 rounded-lg bg-slate-50/70 dark:bg-zinc-950/50 border border-slate-200/80 dark:border-white/[0.06] space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                <span className="font-medium text-slate-600 dark:text-zinc-300">Recebido:</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums"><CurrencyValue value={totalReceived} /></span>
              </div>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums text-xs">{pctReceived}%</span>
            </div>
            <div className="w-full bg-slate-200/80 dark:bg-zinc-800 h-1.5 rounded-full overflow-hidden">
              <div className="h-full bg-emerald-500 rounded-full transition-all duration-500" style={{ width: `${pctReceived}%` }} />
            </div>
          </div>

          {/* Barra Pendente */}
          <div className="p-3 rounded-lg bg-slate-50/70 dark:bg-zinc-950/50 border border-slate-200/80 dark:border-white/[0.06] space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                <span className="font-medium text-slate-600 dark:text-zinc-300">Pendente:</span>
                <span className="font-semibold text-amber-600 dark:text-amber-400 tabular-nums"><CurrencyValue value={totalPending} /></span>
              </div>
              <span className="font-semibold text-amber-600 dark:text-amber-400 tabular-nums text-xs">{pctPending}%</span>
            </div>
            <div className="w-full bg-slate-200/80 dark:bg-zinc-800 h-1.5 rounded-full overflow-hidden">
              <div className="h-full bg-amber-500 rounded-full transition-all duration-500" style={{ width: `${pctPending}%` }} />
            </div>
          </div>
        </div>
      </div>

      {/* 2. Gráfico Donut de Categorias (Exibido apenas quando houver 2 ou mais categorias) */}
      {hasMultipleCategories ? (
        <div className="pt-3 border-t border-slate-100 dark:border-white/[0.06] flex flex-col md:flex-row items-center gap-6">
          <div className="relative w-36 h-36 shrink-0">
            <svg viewBox="0 0 100 100" className="w-full h-full transform -rotate-90">
              {slices.map((slice, i) => {
                const dashArray = `${(slice.angle / 360) * 283} 283`;
                const dashOffset = -((slice.startAngle / 360) * 283);
                return (
                  <circle
                    key={i}
                    cx="50"
                    cy="50"
                    r="45"
                    fill="transparent"
                    stroke={slice.color}
                    strokeWidth="10"
                    strokeDasharray={dashArray}
                    strokeDashoffset={dashOffset}
                    className="transition-all duration-300 hover:opacity-80 cursor-pointer"
                  />
                );
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
              <span className="text-[10px] font-medium text-slate-500 dark:text-zinc-400">Fontes</span>
              <span className="text-xs font-semibold text-slate-900 dark:text-zinc-100 mt-0.5 tabular-nums">{categoriesData.length} cat.</span>
            </div>
          </div>

          <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 w-full">
            {slices.map((slice, i) => (
              <div key={i} className="flex items-center justify-between p-2.5 rounded-md bg-slate-50 dark:bg-zinc-950/60 border border-slate-200/80 dark:border-white/[0.08] text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: slice.color }} />
                  <span className="font-medium text-slate-800 dark:text-zinc-200 truncate">{slice.name}</span>
                </div>
                <div className="text-right shrink-0 ml-2">
                  <span className="font-semibold text-slate-900 dark:text-zinc-100 tabular-nums block"><CurrencyValue value={slice.value} /></span>
                  <span className="text-[10px] font-medium text-slate-500 dark:text-zinc-400 tabular-nums">{slice.percentage}%</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="pt-2 border-t border-slate-100 dark:border-white/[0.06] flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
          <span className="flex items-center gap-1.5 font-medium">
            <span className={`w-2 h-2 rounded-full ${getCategoryDotColor(categoriesData[0].name)}`} />
            Fonte principal: <strong className="text-slate-900 dark:text-zinc-100 font-semibold">{categoriesData[0].name}</strong>
          </span>
          <span className="font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">
            <CurrencyValue value={categoriesData[0].value} /> (100%)
          </span>
        </div>
      )}
    </div>
  );
}

export default function ReceitasPage() {
  const { selectedMonth, selectedYear } = usePeriod();
  const { showAlert, showConfirm } = useModal();
  const [revenues, setRevenues] = useState<Revenue[]>([]);
  const [wallets, setWallets]   = useState<any[]>([]);
  const [loading, setLoading]   = useState(true);

  const [searchQuery, setSearchQuery]       = useState("");
  const [statusFilter, setStatusFilter]     = useState<"ALL" | "RECEIVED" | "PENDING">("ALL");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [walletFilter, setWalletFilter]     = useState<string>("ALL");

  const [selectionMode, setSelectionMode]   = useState(false);
  const [selectedIds, setSelectedIds]       = useState<string[]>([]);
  const [currentPage, setCurrentPage]       = useState(1);
  const itemsPerPage = 10;

  const [selectedRevenue, setSelectedRevenue] = useState<Revenue | null>(null);
  const [modalType, setModalType]             = useState<"create" | "edit" | "delete" | null>(null);

  const [formDescription, setFormDescription]     = useState("");
  const [formCategory, setFormCategory]           = useState("Salário");
  const [formAmount, setFormAmount]               = useState<string | number>("");
  const [formDate, setFormDate]                   = useState("");
  const [formStatus, setFormStatus]               = useState<"COMPLETED" | "PENDING">("COMPLETED");
  const [formCompetenceMonth, setFormCompetenceMonth] = useState<number>(selectedMonth);
  const [formCompetenceYear, setFormCompetenceYear]   = useState<number>(selectedYear);
  const [competenceSuggested, setCompetenceSuggested] = useState(false);
  const [formWalletId, setFormWalletId]           = useState("");
  const [formSkipDeduction, setFormSkipDeduction] = useState(false);

  const checkAndSuggestSalaryCompetence = (dateStr: string, desc: string, cat?: string) => {
    // Mantém a competência sempre sincronizada com o mês que o usuário está visualizando para evitar que a receita suma
    setCompetenceSuggested(false);
  };

  const handleDateChange = (val: string) => {
    setFormDate(val);
    checkAndSuggestSalaryCompetence(val, formDescription, formCategory);
  };

  const handleDescriptionChange = (val: string) => {
    setFormDescription(val);
    const inferred = getCategoryName(val, formCategory);
    if (inferred && inferred !== "Outros") {
      setFormCategory(inferred);
    }
    checkAndSuggestSalaryCompetence(formDate, val, inferred || formCategory);
  };

  const handleCategoryChange = (val: string) => {
    setFormCategory(val);
    checkAndSuggestSalaryCompetence(formDate, formDescription, val);
  };

  const loadData = async (active = true, cacheKey?: string) => {
    try {
      const { revenues: data, wallets: walletList } = await getReceitasBundleAction(
        selectedMonth,
        selectedYear
      );
      if (!active) return;
      setRevenues(data);
      setWallets(walletList || []);
      if (cacheKey) {
        try {
          sessionStorage.setItem(cacheKey, JSON.stringify({ revenues: data, wallets: walletList }));
        } catch (e) {}
      }
    } catch (err) {
      console.error("Erro ao obter receitas do banco:", err);
    } finally {
      if (active) setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    const cacheKey = `kamael_receitas_${selectedMonth || "ALL"}_${selectedYear}`;

    try {
      const cachedStr = sessionStorage.getItem(cacheKey);
      if (cachedStr) {
        const cached = JSON.parse(cachedStr);
        if (cached?.revenues) {
          setRevenues(cached.revenues);
          if (cached.wallets) setWallets(cached.wallets);
          setLoading(false);
        }
      }
    } catch (e) {}

    loadData(active, cacheKey);
    setSelectedIds([]);
    setSelectionMode(false);
    setCurrentPage(1);

    return () => {
      active = false;
    };
  }, [selectedMonth, selectedYear]);

  // Isolamento estrito de cartões de benefício/ticket da visualização global de receitas e exclusão de ajustes de saldo
  const activeRevenues = revenues.filter((rev) => {
    if (isBenefitWallet(rev.walletType) || rev.isBeneficio) return false;
    const desc = (rev.description || "").toLowerCase();
    const tags = ((rev as any).tags || "").toLowerCase();
    if (
      tags.includes("ajuste_saldo") ||
      desc.includes("ajuste para saldo real") ||
      desc.includes("saldo inicial") ||
      desc.includes("abertura")
    ) {
      return false;
    }
    return true;
  });

  const bankWallets = wallets.filter(
    (w) => w.walletType !== "CREDIT_CARD" && (w as any).tipo !== "CREDITO" && !isBenefitWallet(w.walletType)
  );

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    statusFilter !== "ALL" ||
    categoryFilter !== "ALL" ||
    walletFilter !== "ALL";

  const clearAllFilters = () => {
    setSearchQuery("");
    setStatusFilter("ALL");
    setCategoryFilter("ALL");
    setWalletFilter("ALL");
    setCurrentPage(1);
  };

  // Filtragem por Conta de Destino
  const walletFilteredRevenues = activeRevenues.filter((rev) => {
    return walletFilter === "ALL" ? true : rev.walletId === walletFilter;
  });

  const filteredRevenues = walletFilteredRevenues
    .filter((rev) => {
      const matchesSearch = rev.description.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesStatus =
        statusFilter === "ALL" ? true :
        statusFilter === "RECEIVED" ? rev.status !== "PENDING" :
        rev.status === "PENDING";
      
      const catName = getCategoryName(rev.description, rev.category);
      const matchesCategory = categoryFilter === "ALL" ? true : catName === categoryFilter;

      return matchesSearch && matchesStatus && matchesCategory;
    })
    .sort((a, b) => {
      const aPending = a.status === "PENDING" ? 0 : 1;
      const bPending = b.status === "PENDING" ? 0 : 1;
      if (aPending !== bPending) return aPending - bPending;
      return b.date.localeCompare(a.date);
    });

  const totalPages = Math.ceil(filteredRevenues.length / itemsPerPage) || 1;
  const paginatedRevenues = filteredRevenues.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  const totalPrevisto = walletFilteredRevenues.reduce((s, r) => s + r.amount, 0);
  const totalReceived = walletFilteredRevenues
    .filter(r => r.status !== "PENDING")
    .reduce((s, r) => s + r.amount, 0);
  const totalPending  = walletFilteredRevenues
    .filter(r => r.status === "PENDING")
    .reduce((s, r) => s + r.amount, 0);

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(filteredRevenues.map(r => r.id));
    } else {
      setSelectedIds([]);
    }
  };

  const handleSelectOne = (id: string) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const handleBulkMarkAsReceived = async () => {
    if (selectedIds.length === 0) return;
    const selectedRevs = revenues.filter(r => selectedIds.includes(r.id) && r.status === "PENDING");
    
    // Atualização otimista das receitas
    setRevenues(prev =>
      prev.map(r => (selectedIds.includes(r.id) ? { ...r, status: "COMPLETED" } : r))
    );

    // Atualização otimista do saldo das contas
    setWallets(prev =>
      prev.map(w => {
        const addedAmount = selectedRevs
          .filter(r => r.walletId === w.id)
          .reduce((sum, r) => sum + r.amount, 0);
        if (addedAmount === 0) return w;
        const newTotal = (w.saldoCalculado !== undefined ? Number(w.saldoCalculado) : (w.currentTotal !== undefined ? Number(w.currentTotal) : Number(w.initialBalance || 0))) + addedAmount;
        return {
          ...w,
          currentTotal: newTotal,
          currentBalance: Number(w.currentBalance || 0) + addedAmount,
          saldoCalculado: newTotal,
          saldoAtual: newTotal,
        };
      })
    );

    try {
      await markBatchRevenuesAsReceivedAction(selectedIds);
      await loadData();
      showAlert(`${selectedIds.length} receita(s) confirmada(s) e creditada(s) no saldo da conta!`, { variant: "success" });
      setSelectedIds([]);
      setSelectionMode(false);
    } catch (err) {
      console.error(err);
      await loadData();
      showAlert("Erro ao atualizar status em lote.", { variant: "error" });
    }
  };

  const handleBulkDelete = async () => {
    const confirmed = await showConfirm(`Deseja realmente excluir ${selectedIds.length} receita(s) selecionada(s)?`, {
      title: "Excluir Receitas",
      variant: "danger",
      confirmText: "Excluir",
    });
    if (!confirmed) return;
    try {
      await Promise.all(selectedIds.map(id => deleteRevenueAction(id)));
      await loadData();
      showAlert(`${selectedIds.length} receita(s) excluída(s) com sucesso.`, { variant: "success" });
      setSelectedIds([]);
      setSelectionMode(false);
    } catch (err) {
      console.error(err);
      showAlert("Erro ao excluir receitas em lote.", { variant: "error" });
    }
  };

  const handleToggleStatus = async (revId: string) => {
    const targetRev = revenues.find(r => r.id === revId);
    if (!targetRev) return;

    const isCurrentlyPending = targetRev.status === "PENDING";
    const nextStatus = isCurrentlyPending ? "COMPLETED" : "PENDING";
    const factor = isCurrentlyPending ? 1 : -1;

    // 1. Atualização Otimista das Receitas (reflete instantaneamente na linha da tabela e nos cards de resumo)
    setRevenues(prev =>
      prev.map(r => (r.id === revId ? { ...r, status: nextStatus } : r))
    );

    // 2. Atualização Otimista das Contas Bancárias (reflete instantaneamente no saldo da conta)
    if (targetRev.walletId) {
      setWallets(prev =>
        prev.map(w => {
          if (w.id !== targetRev.walletId) return w;
          const currentTotal = w.saldoCalculado !== undefined
            ? Number(w.saldoCalculado) + factor * targetRev.amount
            : (w.currentTotal !== undefined
              ? Number(w.currentTotal) + factor * targetRev.amount
              : Number(w.initialBalance || 0) + factor * targetRev.amount);
          const currentBalance = Number(w.currentBalance || 0) + factor * targetRev.amount;
          return {
            ...w,
            currentTotal,
            currentBalance,
            saldoCalculado: currentTotal,
            saldoAtual: currentTotal,
          };
        })
      );
    }

    try {
      const res = await toggleTransactionStatusAction(revId);
      await loadData();
      if (res.status === "COMPLETED") {
        showAlert("Receita confirmada com sucesso! Saldo creditado na conta bancária.", { variant: "success" });
      } else {
        showAlert("Receita reaberta como pendente. Saldo estornado com sucesso.", { variant: "info" });
      }
    } catch (err) {
      console.error(err);
      await loadData();
      showAlert("Erro ao alterar status da receita.", { variant: "error" });
    }
  };

  const openCreateModal = () => {
    setFormDescription("");
    setFormCategory("Salário");
    setFormAmount("");
    setFormStatus("COMPLETED");
    const defaultDate = `${selectedYear}-${String(selectedMonth).padStart(2, "0")}-05`;
    setFormDate(defaultDate);
    
    // Mantém a competência no mês selecionado atual
    setFormCompetenceMonth(selectedMonth);
    setFormCompetenceYear(selectedYear);
    setCompetenceSuggested(false);

    const validWallets = wallets.filter(w => w.walletType !== "CREDIT_CARD" && (w as any).tipo !== "CREDITO" && !isBenefitWallet(w.walletType));
    const benefitWallets = wallets.filter(w => isBenefitWallet(w.walletType));
    setFormWalletId(validWallets.length > 0 ? validWallets[0].id : (benefitWallets.length > 0 ? benefitWallets[0].id : ""));
    setFormSkipDeduction(false);
    setModalType("create");
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmount = parseCurrencyInput(formAmount);
    const amountNum = Number.isFinite(parsedAmount) && parsedAmount >= 0 ? parsedAmount : 0;
    const finalDescription = formDescription.trim() || formCategory || "Receita";
    const finalDate =
      formDate || `${formCompetenceYear}-${String(formCompetenceMonth).padStart(2, "0")}-05`;

    try {
      const compDateStr = `${formCompetenceYear}-${String(formCompetenceMonth).padStart(2, "0")}-01`;
      await createRevenueAction(
        finalDescription,
        amountNum,
        finalDate,
        formWalletId || undefined,
        formStatus,
        compDateStr,
        formCategory,
        formCompetenceMonth,
        formCompetenceYear,
        formStatus === "COMPLETED" ? formSkipDeduction : true
      );
      await loadData();
      setModalType(null);
    } catch (err) {
      console.error(err);
      showAlert("Erro ao cadastrar receita no banco de dados.", { variant: "error" });
    }
  };

  const openEditModal = (rev: Revenue) => {
    setSelectedRevenue(rev);
    setFormDescription(rev.description);
    setFormCategory(getCategoryName(rev.description, rev.category));
    setFormAmount(rev.amount);
    setFormDate(rev.date);
    setFormStatus(rev.status === "PENDING" ? "PENDING" : "COMPLETED");
    if ((rev as any).competenceMonth && (rev as any).competenceYear) {
      setFormCompetenceYear(Number((rev as any).competenceYear));
      setFormCompetenceMonth(Number((rev as any).competenceMonth));
    } else if (rev.competenceDate) {
      const parts = rev.competenceDate.split("-");
      setFormCompetenceYear(Number(parts[0]));
      setFormCompetenceMonth(Number(parts[1]));
    } else {
      const parts = rev.date.split("-");
      setFormCompetenceYear(Number(parts[0]));
      setFormCompetenceMonth(Number(parts[1]));
    }
    setCompetenceSuggested(false);
    const validWallets = wallets.filter(w => w.walletType !== "CREDIT_CARD" && (w as any).tipo !== "CREDITO" && !isBenefitWallet(w.walletType));
    const benefitWallets = wallets.filter(w => isBenefitWallet(w.walletType));
    setFormWalletId(rev.walletId || (validWallets.length > 0 ? validWallets[0].id : (benefitWallets.length > 0 ? benefitWallets[0].id : "")));
    setFormSkipDeduction(false);
    setModalType("edit");
  };

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRevenue) return;
    const parsedAmount = parseCurrencyInput(formAmount);
    const amountNum = Number.isFinite(parsedAmount) && parsedAmount >= 0 ? parsedAmount : 0;
    const finalDescription = formDescription.trim() || formCategory || "Receita";
    const finalDate =
      formDate || selectedRevenue.date || `${formCompetenceYear}-${String(formCompetenceMonth).padStart(2, "0")}-05`;

    try {
      const compDateStr = `${formCompetenceYear}-${String(formCompetenceMonth).padStart(2, "0")}-01`;
      await updateRevenueAction(
        selectedRevenue.id,
        finalDescription,
        amountNum,
        finalDate,
        formWalletId || undefined,
        compDateStr,
        formCompetenceMonth,
        formCompetenceYear,
        formCategory,
        formSkipDeduction,
        formStatus
      );
      await loadData();
      setModalType(null);
    } catch (err) {
      console.error(err);
      showAlert("Erro ao editar receita no banco de dados.", { variant: "error" });
    }
  };

  const openDeleteModal = (rev: Revenue) => {
    setSelectedRevenue(rev);
    setModalType("delete");
  };

  const handleDelete = async () => {
    if (!selectedRevenue) return;
    try {
      await deleteRevenueAction(selectedRevenue.id);
      await loadData();
      setModalType(null);
    } catch (err) {
      console.error(err);
      showAlert("Erro ao excluir receita do banco de dados.", { variant: "error" });
    }
  };

  return (
    <div className="p-4 sm:p-6 md:p-10 max-w-6xl mx-auto flex flex-col gap-6 md:gap-8 relative select-none">

      {/* ── 1. HEADER GLOBAL ─────────────────────────────────────────────────── */}
      <PeriodHeader 
        title="Entradas e receitas" 
        tagline="Controle as fontes de liquidez e recebimentos do período." 
      />

      {/* ── 2. CARDS KPI NO TOPO (RESUMO FINANCEIRO) ───────────────────────── */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
        <MetricKpiCard
          label="Receita total prevista"
          value={brl(totalPrevisto)}
          subtext="Entradas consolidadas no período"
          variant="neutral"
          icon={Coins}
        />

        <MetricKpiCard
          label="Total recebido"
          value={brl(totalReceived)}
          subtext="Valor já liquidado em conta"
          variant="success"
          icon={CheckCircle2}
        />

        <MetricKpiCard
          label="A receber"
          value={brl(totalPending)}
          subtext="Entradas pendentes de liquidação"
          variant="warning"
          icon={Clock}
        />
      </section>

      {/* ── 3. SEÇÃO ANALYTICS & FONTES DE RENDA ─────────────────────────────── */}
      <RevenueAnalytics list={walletFilteredRevenues} />

      {/* ── 4. BARRA DE BUSCA, FILTROS E AÇÕES ──────────────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        
        {/* Busca + Dropdowns */}
        <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2 w-full md:w-auto">
          <div className="relative flex items-center w-full sm:w-auto">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
              placeholder="Buscar receitas..."
              className="pl-8 pr-3 py-2 text-xs bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-md text-slate-800 dark:text-zinc-100 placeholder-slate-400 w-full sm:w-56 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value as any); setCurrentPage(1); }}
            className="w-full sm:w-auto px-3 py-2 text-xs font-medium bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-md text-slate-700 dark:text-zinc-200 focus:outline-none focus:border-slate-400 cursor-pointer"
          >
            <option value="ALL">Todos os status</option>
            <option value="RECEIVED">Status: Recebido</option>
            <option value="PENDING">Status: A receber</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => { setCategoryFilter(e.target.value); setCurrentPage(1); }}
            className="w-full sm:w-auto px-3 py-2 text-xs font-medium bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-md text-slate-700 dark:text-zinc-200 focus:outline-none focus:border-slate-400 cursor-pointer"
          >
            <option value="ALL">Todas as categorias</option>
            {CATEGORIES_LIST.map(cat => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>

          <select
            value={walletFilter}
            onChange={(e) => { setWalletFilter(e.target.value); setCurrentPage(1); }}
            className="w-full sm:w-auto px-3 py-2 text-xs font-medium bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-md text-slate-700 dark:text-zinc-200 focus:outline-none focus:border-slate-400 cursor-pointer"
          >
            <option value="ALL">Todas as contas</option>
            {bankWallets.map(w => (
              <option key={w.id} value={w.id}>{w.bankName || w.title}</option>
            ))}
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="px-2.5 py-2 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors cursor-pointer text-left sm:text-center"
            >
              Limpar filtros
            </button>
          )}
        </div>

        {/* Botão Exportar CSV & Botão Nova Receita */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full md:w-auto">
          {filteredRevenues.length > 0 && (
            <button
              type="button"
              onClick={() => {
                if (selectionMode) {
                  setSelectionMode(false);
                  setSelectedIds([]);
                } else {
                  setSelectionMode(true);
                }
              }}
              className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-md font-medium text-xs transition-colors cursor-pointer border ${
                selectionMode
                  ? "bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-50 dark:text-zinc-950 dark:border-zinc-50"
                  : "bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-zinc-200"
              }`}
            >
              <span>{selectionMode ? "Cancelar seleção" : "Selecionar várias"}</span>
            </button>
          )}

          <button
            onClick={() => exportRevenuesCSV(filteredRevenues, selectedMonth, selectedYear)}
            className="flex items-center justify-center gap-1.5 bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-zinc-200 px-3 py-2 rounded-md font-medium text-xs transition-colors cursor-pointer"
            title="Exportar receitas em CSV"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-400" />
            <span>Exportar CSV</span>
          </button>

          <button 
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-1.5 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 px-3.5 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nova receita</span>
          </button>
        </div>

      </div>

      {/* ── 5. PAINEL DE AÇÕES EM LOTE (ÚNICA BARRA LIMPA) ──────────────────────── */}
      {selectedIds.length > 0 && (
        <div className="bg-zinc-900 dark:bg-zinc-800 border border-zinc-800 dark:border-white/[0.1] text-white p-3.5 rounded-lg flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 animate-in fade-in slide-in-from-top-2 duration-150">
          <span className="text-xs font-medium flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-400" />
            {selectedIds.length} receita(s) selecionada(s)
          </span>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleBulkMarkAsReceived}
              className="bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Marcar como recebido
            </button>
            <button
              onClick={handleBulkDelete}
              className="bg-rose-600 hover:bg-rose-500 text-white px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Excluir selecionados
            </button>
            <button
              onClick={() => {
                setSelectedIds([]);
                setSelectionMode(false);
              }}
              className="text-zinc-400 hover:text-white p-1 ml-auto sm:ml-2 cursor-pointer"
              title="Cancelar seleção"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ── 6. TABELA DE RECEITAS (DESKTOP) & LISTA DE CARDS (MOBILE) ────────── */}
      <section className="p-4 sm:p-5 flex flex-col gap-4 bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg">
        {/* 1. Visão Desktop/Tablet Médio: Tabela Limpa */}
        <div className="hidden md:block overflow-x-auto w-full max-w-full">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-400 dark:text-zinc-500 font-medium text-[11px] uppercase tracking-wider border-b border-slate-200 dark:border-white/[0.06]">
                {selectionMode && (
                  <th className="px-3 py-3 w-10 text-center">
                    <input
                      type="checkbox"
                      checked={selectedIds.length > 0 && selectedIds.length === filteredRevenues.length}
                      onChange={(e) => handleSelectAll(e.target.checked)}
                      className="rounded border-slate-300 dark:border-zinc-700 accent-zinc-900 dark:accent-zinc-100 cursor-pointer"
                    />
                  </th>
                )}
                <th className="px-3 py-3 w-28 text-center">Status</th>
                <th className="px-3 sm:px-4 py-3">Descrição</th>
                <th className="hidden sm:table-cell px-4 py-3">Categoria</th>
                <th className="hidden md:table-cell px-4 py-3">Conta de destino</th>
                <th className="px-3 sm:px-4 py-3 text-right">Data prevista</th>
                <th className="px-3 sm:px-4 py-3 text-right">Valor</th>
                <th className="px-2 sm:px-4 py-3 text-center whitespace-nowrap">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {loading ? (
                <tr>
                  <td colSpan={selectionMode ? 8 : 7} className="px-4 py-10 text-center text-slate-500 dark:text-zinc-400 font-medium animate-pulse text-xs">
                    Carregando receitas...
                  </td>
                </tr>
              ) : paginatedRevenues.length === 0 ? (
                <tr>
                  <td colSpan={selectionMode ? 8 : 7} className="px-4 py-10 text-center text-slate-500 dark:text-zinc-400 text-xs">
                    Nenhuma receita registrada com os filtros ativos.
                  </td>
                </tr>
              ) : (
                paginatedRevenues.map((rev) => {
                  const isReceived = rev.status !== "PENDING";
                  const isSelected = selectedIds.includes(rev.id);
                  const catName = getCategoryName(rev.description, rev.category);
                  const accountLabel =
                    rev.account ||
                    (wallets.find(w => w.id === rev.walletId)?.bankName || wallets.find(w => w.id === rev.walletId)?.title) ||
                    (bankWallets[0]?.bankName || bankWallets[0]?.title) ||
                    "Conta bancária";

                  return (
                    <tr
                      key={rev.id}
                      className={`transition-colors hover:bg-slate-50/80 dark:hover:bg-zinc-800/40 ${
                        isSelected ? "bg-slate-100/70 dark:bg-zinc-800/50" : ""
                      }`}
                    >
                      {selectionMode && (
                        <td className="px-3 py-3 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleSelectOne(rev.id)}
                            className="rounded border-slate-300 dark:border-zinc-700 accent-zinc-900 dark:accent-zinc-100 cursor-pointer"
                          />
                        </td>
                      )}

                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(rev.id)}
                          className={`inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                            isReceived
                              ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-500/30 hover:opacity-80"
                              : "bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 border border-dashed border-slate-300 dark:border-zinc-700 hover:border-slate-400 dark:hover:border-zinc-500"
                          }`}
                          title={isReceived ? "Recebido — clique para voltar para pendente" : "A receber — clique para confirmar recebimento"}
                        >
                          {isReceived ? (
                            <>
                              <Check className="w-3 h-3" />
                              <span>Recebido</span>
                            </>
                          ) : (
                            <span>Receber</span>
                          )}
                        </button>
                      </td>

                      <td className="px-3 sm:px-4 py-3 font-medium text-slate-900 dark:text-zinc-100">
                        <div>{rev.description}</div>
                      </td>

                      <td className="hidden sm:table-cell px-4 py-3">
                        <span className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-zinc-300">
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${getCategoryDotColor(catName)}`} />
                          <span>{catName}</span>
                        </span>
                      </td>

                      <td className="hidden md:table-cell px-4 py-3 text-slate-600 dark:text-zinc-300">
                        <div className="flex items-center gap-1.5">
                          <Wallet className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500 shrink-0" />
                          <span>{accountLabel}</span>
                        </div>
                      </td>

                      <td className="px-4 py-3 text-right text-slate-600 dark:text-zinc-300 tabular-nums">
                        <div>{rev.date.split("-").reverse().join("/")}</div>
                        {rev.competenceDate && (
                          <span className="block text-[10px] text-slate-400 dark:text-zinc-500">
                            Ref:{" "}
                            {(() => {
                              const parts = rev.competenceDate.split("-");
                              const monthShorts = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
                              return `${monthShorts[Number(parts[1]) - 1]}/${parts[0]}`;
                            })()}
                          </span>
                        )}
                      </td>

                      <td className={`px-4 py-3 text-right font-semibold tabular-nums text-sm ${isReceived ? "text-emerald-600 dark:text-emerald-400" : "text-slate-900 dark:text-zinc-100"}`}>
                        <CurrencyValue value={rev.amount} />
                      </td>

                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={async () => {
                              try {
                                const res = await duplicateRevenueToNextMonthAction(rev.id);
                                await loadData();
                                showAlert(`Receita "${rev.description}" duplicada para ${res.newMonthLabel} com sucesso!`, { variant: "success" });
                              } catch (err) {
                                console.error(err);
                                showAlert("Erro ao duplicar receita.", { variant: "error" });
                              }
                            }}
                            className="p-1.5 rounded-md text-slate-400 dark:text-zinc-500 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                            title="Duplicar para o mês seguinte"
                          >
                            <CopyPlus className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => openEditModal(rev)}
                            className="p-1.5 rounded-md text-slate-400 dark:text-zinc-500 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                            title="Editar"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => openDeleteModal(rev)}
                            className="p-1.5 rounded-md text-slate-400 dark:text-zinc-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                            title="Excluir"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* 2. Visão Mobile (Celulares): Lista de Cards Empilhados */}
        <div className="md:hidden space-y-2.5">
          {loading ? (
            <div className="py-8 text-center text-slate-500 dark:text-zinc-400 font-medium animate-pulse text-xs">
              Carregando receitas...
            </div>
          ) : paginatedRevenues.length === 0 ? (
            <div className="py-8 text-center text-slate-500 dark:text-zinc-400 text-xs">
              Nenhuma receita registrada com os filtros ativos.
            </div>
          ) : (
            paginatedRevenues.map((rev) => {
              const isReceived = rev.status !== "PENDING";
              const isSelected = selectedIds.includes(rev.id);
              const catName = getCategoryName(rev.description, rev.category);
              const accountLabel =
                rev.account ||
                (wallets.find(w => w.id === rev.walletId)?.bankName || wallets.find(w => w.id === rev.walletId)?.title) ||
                "Conta";

              return (
                <div
                  key={rev.id}
                  className={`bg-white dark:bg-zinc-900/70 p-4 rounded-lg border space-y-3 transition-colors ${
                    isSelected
                      ? "border-zinc-900 dark:border-zinc-200"
                      : "border-slate-200 dark:border-white/[0.08]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      {selectionMode && (
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleSelectOne(rev.id)}
                          className="rounded border-slate-300 dark:border-zinc-700 accent-zinc-900 dark:accent-zinc-100 cursor-pointer mt-1"
                        />
                      )}
                      <div className="min-w-0">
                        <h4 className="font-semibold text-slate-900 dark:text-zinc-100 text-sm truncate">
                          {rev.description}
                        </h4>
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5 flex-wrap">
                          <span className="tabular-nums">{rev.date.split("-").reverse().join("/")}</span>
                          <span>•</span>
                          <span>{accountLabel}</span>
                        </div>
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-zinc-300 shrink-0">
                      <span className={`w-1.5 h-1.5 rounded-full ${getCategoryDotColor(catName)}`} />
                      <span>{catName}</span>
                    </span>
                  </div>

                  <div className="flex items-center justify-between pt-2.5 border-t border-slate-100 dark:border-white/[0.06] gap-2">
                    <span className={`text-base font-semibold tabular-nums ${isReceived ? "text-emerald-600 dark:text-emerald-400" : "text-slate-900 dark:text-zinc-100"}`}>
                      <CurrencyValue value={rev.amount} prefix="+ " />
                    </span>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(rev.id)}
                        className={`min-h-[34px] px-3 rounded-full text-xs font-medium transition-colors flex items-center gap-1 cursor-pointer ${
                          isReceived
                            ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-500/30"
                            : "bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 border border-dashed border-slate-300 dark:border-zinc-700"
                        }`}
                      >
                        {isReceived ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Recebido</span>
                          </>
                        ) : (
                          <span>Receber</span>
                        )}
                      </button>

                      <button
                        onClick={async () => {
                          try {
                            const res = await duplicateRevenueToNextMonthAction(rev.id);
                            await loadData();
                            showAlert(`Receita "${rev.description}" duplicada para ${res.newMonthLabel} com sucesso!`, { variant: "success" });
                          } catch (err) {
                            console.error(err);
                            showAlert("Erro ao duplicar receita.", { variant: "error" });
                          }
                        }}
                        className="min-w-[34px] min-h-[34px] flex items-center justify-center p-1.5 text-slate-400 dark:text-zinc-500 hover:text-slate-700 dark:hover:text-zinc-200 rounded-md transition-colors cursor-pointer"
                        title="Duplicar para o mês seguinte"
                      >
                        <CopyPlus className="w-3.5 h-3.5" />
                      </button>

                      <button
                        onClick={() => openEditModal(rev)}
                        className="min-w-[34px] min-h-[34px] flex items-center justify-center p-1.5 text-slate-400 dark:text-zinc-500 hover:text-slate-700 dark:hover:text-zinc-200 rounded-md transition-colors cursor-pointer"
                        title="Editar"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        onClick={() => openDeleteModal(rev)}
                        className="min-w-[34px] min-h-[34px] flex items-center justify-center p-1.5 text-slate-400 dark:text-zinc-500 hover:text-rose-600 dark:hover:text-rose-400 rounded-md transition-colors cursor-pointer"
                        title="Excluir"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* CONTROLES DE PAGINAÇÃO */}
        {filteredRevenues.length > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-white/[0.08] text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
            <div>
              Mostrando <span className="font-semibold text-slate-900 dark:text-zinc-100">{((currentPage - 1) * itemsPerPage) + 1}</span> até{" "}
              <span className="font-semibold text-slate-900 dark:text-zinc-100">{Math.min(currentPage * itemsPerPage, filteredRevenues.length)}</span> de{" "}
              <span className="font-semibold text-slate-900 dark:text-zinc-100">{filteredRevenues.length}</span> lançamentos
            </div>

            <div className="flex items-center gap-1.5">
              <button
                disabled={currentPage === 1}
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 dark:hover:bg-zinc-800 cursor-pointer font-medium transition-colors"
              >
                Anterior
              </button>
              <span className="px-2 font-medium text-slate-900 dark:text-zinc-100">
                {currentPage} de {Math.max(1, Math.ceil(filteredRevenues.length / itemsPerPage))}
              </span>
              <button
                disabled={currentPage >= Math.ceil(filteredRevenues.length / itemsPerPage)}
                onClick={() => setCurrentPage(p => Math.min(Math.ceil(filteredRevenues.length / itemsPerPage), p + 1))}
                className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 dark:hover:bg-zinc-800 cursor-pointer font-medium transition-colors"
              >
                Próximo
              </button>
            </div>
          </div>
        )}
      </section>

      {/* ── MODAIS ────────────────────────────────────────────────────────────── */}
      {modalType && (
        <div 
          onClick={() => setModalType(null)}
          className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150"
        >
          <div 
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-6 rounded-t-2xl sm:rounded-xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto flex flex-col gap-4 text-slate-900 dark:text-zinc-100 animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-150"
          >
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mt-1 sm:hidden shrink-0" />
            <div className="flex justify-between items-center pb-3 border-b border-slate-100 dark:border-white/[0.06]">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                {modalType === "create" && "Nova receita"}
                {modalType === "edit" && "Editar receita"}
                {modalType === "delete" && "Excluir receita"}
              </h3>
              <button 
                type="button"
                onClick={() => setModalType(null)}
                className="p-1.5 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {(modalType === "create" || modalType === "edit") && (
              <form onSubmit={modalType === "create" ? handleCreate : handleEdit} noValidate className="flex flex-col gap-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Descrição</label>
                    <input
                      type="text"
                      value={formDescription}
                      onChange={(e) => handleDescriptionChange(e.target.value)}
                      placeholder="Ex: Salário, Freelance..."
                      className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-medium focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 text-slate-900 dark:text-zinc-100 placeholder-slate-400"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Categoria</label>
                    <select
                      value={formCategory}
                      onChange={(e) => handleCategoryChange(e.target.value)}
                      className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-medium focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 text-slate-900 dark:text-zinc-100 cursor-pointer"
                    >
                      {CATEGORIES_LIST.map((cat) => (
                        <option key={cat} value={cat} className="bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100">
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Valor (R$)</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={formAmount}
                      onChange={(e) => setFormAmount(e.target.value)}
                      placeholder="Ex: 1500 ou 1500,50"
                      className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-medium tabular-nums focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 text-slate-900 dark:text-zinc-100 placeholder-slate-400"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Data de recebimento</label>
                    <input
                      type="date"
                      value={formDate}
                      onChange={(e) => handleDateChange(e.target.value)}
                      className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-medium focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 text-slate-900 dark:text-zinc-100"
                    />
                  </div>
                </div>

                {/* Mês de Competência / Referência */}
                <div className="flex flex-col gap-2 p-3 rounded-lg bg-slate-50/80 dark:bg-zinc-950/50 border border-slate-200/80 dark:border-white/[0.06]">
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 flex items-center justify-between">
                    <span>Mês de competência</span>
                    <span className="text-[11px] text-slate-400 dark:text-zinc-500">Referência</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={formCompetenceMonth}
                      onChange={(e) => {
                        setFormCompetenceMonth(Number(e.target.value));
                        setCompetenceSuggested(false);
                      }}
                      className="w-full rounded-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-zinc-100 cursor-pointer focus:outline-none focus:border-slate-400"
                    >
                      {[
                        "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
                        "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
                      ].map((m, idx) => (
                        <option key={idx + 1} value={idx + 1} className="bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100">{m}</option>
                      ))}
                    </select>
                    <select
                      value={formCompetenceYear}
                      onChange={(e) => {
                        setFormCompetenceYear(Number(e.target.value));
                        setCompetenceSuggested(false);
                      }}
                      className="w-full rounded-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-zinc-100 cursor-pointer focus:outline-none focus:border-slate-400 tabular-nums"
                    >
                      {[2024, 2025, 2026, 2027, 2028, 2029, 2030].map(y => (
                        <option key={y} value={y} className="bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100">{y}</option>
                      ))}
                    </select>
                  </div>
                  {competenceSuggested && (
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                      Competência sugerida para o mês trabalhado anterior.
                    </p>
                  )}
                  <p className="text-[11px] text-slate-400 dark:text-zinc-500 leading-tight">
                    Mês/ano a que a receita pertence no balanço mensal.
                  </p>
                </div>

                {/* Conta de Destino */}
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                    Conta de destino
                  </label>
                  <select
                    value={formWalletId}
                    onChange={(e) => setFormWalletId(e.target.value)}
                    className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-medium focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 text-slate-900 dark:text-zinc-100 cursor-pointer"
                  >
                    <option value="" className="bg-white dark:bg-zinc-950 text-slate-500">
                      Conta padrão (automática)
                    </option>
                    <optgroup label="Contas Bancárias" className="bg-white dark:bg-zinc-950 font-semibold text-slate-700 dark:text-zinc-300">
                      {wallets
                        .filter((w) => w.walletType !== "CREDIT_CARD" && (w as any).tipo !== "CREDITO" && !isBenefitWallet(w.walletType))
                        .map((conta) => (
                          <option key={conta.id} value={conta.id} className="bg-white dark:bg-zinc-950 text-slate-800 dark:text-zinc-100 font-normal">
                            {conta.bankName || conta.title} - Saldo: {brl(conta.saldoCalculado ?? conta.currentTotal ?? conta.currentBalance ?? 0)}
                          </option>
                        ))}
                    </optgroup>
                    {wallets.some((w) => isBenefitWallet(w.walletType)) && (
                      <optgroup label="Tickets / Benefícios" className="bg-white dark:bg-zinc-950 font-semibold text-slate-700 dark:text-zinc-300">
                        {wallets
                          .filter((w) => isBenefitWallet(w.walletType))
                          .map((ticket) => (
                            <option key={ticket.id} value={ticket.id} className="bg-white dark:bg-zinc-950 text-slate-800 dark:text-zinc-100 font-normal">
                              {ticket.bankName || ticket.title} - Saldo: {brl(ticket.saldoCalculado ?? ticket.currentTotal ?? ticket.currentBalance ?? 0)}
                            </option>
                          ))}
                      </optgroup>
                    )}
                  </select>
                </div>

                {/* Status do Recebimento */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                    Status do recebimento
                  </label>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.08] rounded-md">
                    <button
                      type="button"
                      onClick={() => setFormStatus("COMPLETED")}
                      className={`py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer ${
                        formStatus === "COMPLETED"
                          ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                          : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100"
                      }`}
                    >
                      Já recebido
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormStatus("PENDING")}
                      className={`py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer ${
                        formStatus === "PENDING"
                          ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                          : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100"
                      }`}
                    >
                      A receber (pendente)
                    </button>
                  </div>
                </div>

                {/* Checkbox Opção 'Saldo já considerado' */}
                {formStatus === "COMPLETED" && (
                  <div className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50/80 dark:bg-zinc-950/50 border border-slate-200/80 dark:border-white/[0.06]">
                    <input
                      type="checkbox"
                      id="formSkipDeduction"
                      checked={formSkipDeduction}
                      onChange={(e) => setFormSkipDeduction(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-zinc-700 accent-zinc-900 dark:accent-zinc-100 cursor-pointer"
                    />
                    <label htmlFor="formSkipDeduction" className="text-xs text-slate-700 dark:text-zinc-300 cursor-pointer select-none">
                      <strong className="block text-slate-900 dark:text-zinc-100 font-medium mb-0.5">Saldo já considerado (não alterar saldo)</strong>
                      <span className="text-[11px] text-slate-400 dark:text-zinc-500 leading-snug block">
                        Registra apenas no histórico do mês sem somar novamente ao saldo da conta.
                      </span>
                    </label>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setModalType(null)}
                    className="px-3.5 py-2.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 text-xs font-medium transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-2.5 px-4 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-medium transition-colors cursor-pointer"
                  >
                    {modalType === "create" ? "Adicionar receita" : "Salvar alterações"}
                  </button>
                </div>
              </form>
            )}

            {modalType === "delete" && selectedRevenue && (
              <div className="flex flex-col gap-4">
                <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
                  Tem certeza que deseja excluir a receita <strong className="text-slate-900 dark:text-zinc-100 font-semibold">"{selectedRevenue.description}"</strong>? Isso removerá definitivamente o lançamento da carteira.
                </p>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setModalType(null)}
                    className="px-3.5 py-2 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 font-medium text-xs transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleDelete}
                    className="px-4 py-2 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-medium text-xs transition-colors cursor-pointer"
                  >
                    Excluir
                  </button>
                </div>
              </div>
            )}

          </div>
        </div>
      )}

    </div>
  );
}
