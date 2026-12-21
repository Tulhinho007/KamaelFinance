"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CreditCard,
  Calendar,
  Plus,
  ChevronRight,
  CheckCircle2,
  Clock,
  Zap,
  ArrowLeft,
  ShieldCheck,
  AlertCircle,
  Pencil,
  Trash2,
  X,
  Repeat,
  DollarSign,
  Tag,
  Search,
  Filter,
  BarChart3,
  CalendarDays,
  Sparkles,
  Check,
  ListChecks,
  CopyPlus,
} from "lucide-react";
import { PeriodHeader } from "@/components/period-header";
import { usePeriod } from "@/components/period-context";
import {
  getCreditCardsPageDataAction,
  createNewCard,
  deleteCardPurchase,
  deleteBatchPurchasesAction,
  duplicateExpenseToNextMonthAction,
} from "@/lib/actions";
import { NewPurchaseModal } from "@/components/new-purchase-modal";
import { EditCardTransactionModal } from "@/components/edit-card-transaction-modal";
import { useModal } from "@/components/ui/custom-dialog-provider";
import { MetricKpiCard } from "@/components/metric-kpi-card";
import { CurrencyValue } from "@/components/currency-value";
import { MONTH_NAMES, parseCurrencyInput } from "@/lib/constants";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const formatDateBR = (dateStr?: string | null) => {
  if (!dateStr) return "-";
  const clean = dateStr.split("T")[0];
  const parts = clean.split("-");
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
};

// Cores para as categorias na visualização segmentada
const CATEGORY_COLORS: Record<string, string> = {
  "Lazer": "#8b5cf6",
  "Alimentação": "#f59e0b",
  "Vestuário": "#ec4899",
  "Transporte": "#06b6d4",
  "Saúde": "#10b981",
  "Educação": "#3b82f6",
  "Moradia": "#6366f1",
  "Assinaturas": "#a855f7",
  "Supermercado": "#84cc16",
  "Viagem": "#f97316",
  "Outros": "#64748b",
};

const PALETTE = [
  "#6366f1", "#f59e0b", "#ec4899", "#10b981", "#8b5cf6",
  "#06b6d4", "#f97316", "#84cc16", "#14b8a6", "#64748b"
];

function getCategoryColor(name: string, index: number): string {
  if (CATEGORY_COLORS[name]) return CATEGORY_COLORS[name];
  return PALETTE[index % PALETTE.length];
}

// Helper: Diagnóstico inteligente do ciclo da fatura do cartão
function getInvoiceCycleStatus(card: any, selectedMonth: number, selectedYear: number) {
  const now = new Date();
  now.setHours(12, 0, 0, 0);

  // 1. Fatura Paga
  if (card.isPaid) {
    return {
      status: "PAGA",
      badgeLabel: "Fatura paga",
      badgeSub: card.paidAt ? `Pago em ${formatDateBR(card.paidAt)}` : undefined,
      badgeClass: "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border-emerald-300 dark:border-emerald-800",
      description: "Esta fatura já foi liquidada.",
    };
  }

  // Mês e ano reais de vencimento da fatura (M+1 da competência de compras)
  const billingMonth = card.billingMonth || (selectedMonth === 12 ? 1 : selectedMonth + 1);
  const billingYear = card.billingYear || (selectedMonth === 12 ? selectedYear + 1 : selectedYear);

  const fechamento = card.diaFechamento || 1;
  const vencimento = card.vencimento || 10;

  // Determinar quando ocorre o fechamento desta fatura:
  // Se fechamento <= vencimento (ex: fecha dia 07 e vence dia 10): fecha no mesmo mês do vencimento (ex: 07/11)
  // Se fechamento > vencimento (ex: fecha dia 25 e vence dia 05): fecha no mês anterior ao vencimento (ex: 25/10)
  let closingMonth = billingMonth;
  let closingYear = billingYear;
  if (fechamento > vencimento) {
    closingMonth = billingMonth === 1 ? 12 : billingMonth - 1;
    closingYear = billingMonth === 1 ? billingYear - 1 : billingYear;
  }

  const maxClosingDays = new Date(closingYear, closingMonth, 0).getDate();
  const safeClosingDay = Math.min(fechamento, maxClosingDays);
  const closingDate = new Date(closingYear, closingMonth - 1, safeClosingDay, 23, 59, 59);

  const maxDueDays = new Date(billingYear, billingMonth, 0).getDate();
  const safeDueDay = Math.min(vencimento, maxDueDays);
  const dueDate = new Date(billingYear, billingMonth - 1, safeDueDay, 23, 59, 59);

  // 2. Fatura Vencida (data de vencimento já passou e não foi paga)
  if (now > dueDate) {
    return {
      status: "VENCIDA",
      badgeLabel: "Fatura vencida",
      badgeSub: `Venceu dia ${String(safeDueDay).padStart(2, "0")}/${String(billingMonth).padStart(2, "0")}`,
      badgeClass: "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 border-rose-300 dark:border-rose-800",
      description: `Venceu no dia ${String(safeDueDay).padStart(2, "0")}/${String(billingMonth).padStart(2, "0")}/${billingYear}.`,
    };
  }

  // 3. Fatura Fechada (data de fechamento já passou, mas ainda não venceu)
  if (now >= closingDate && now <= dueDate) {
    const diffMs = dueDate.getTime() - now.getTime();
    const daysToDue = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
    const dueText = daysToDue === 0 ? "Vence hoje!" : `Vence em ${daysToDue} ${daysToDue === 1 ? "dia" : "dias"}`;

    return {
      status: "FECHADA",
      badgeLabel: "Fatura fechada",
      badgeSub: dueText,
      badgeClass: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30",
      description: `Fechou dia ${String(safeClosingDay).padStart(2, "0")}/${String(closingMonth).padStart(2, "0")}. Vence dia ${String(safeDueDay).padStart(2, "0")}/${String(billingMonth).padStart(2, "0")}.`,
    };
  }

  // 4. Fatura Aberta (em compras, data atual antes do fechamento)
  const diffMs = closingDate.getTime() - now.getTime();
  const daysToClosing = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
  const subText = daysToClosing <= 1 ? "Fecha em breve" : `Fecha dia ${String(safeClosingDay).padStart(2, "0")}/${String(closingMonth).padStart(2, "0")}`;

  return {
    status: "ABERTA",
    badgeLabel: "Fatura aberta",
    badgeSub: subText,
    badgeClass: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30",
    description: `Compras entram nesta fatura até dia ${String(safeClosingDay).padStart(2, "0")}/${String(closingMonth).padStart(2, "0")}. Vencimento em ${String(safeDueDay).padStart(2, "0")}/${String(billingMonth).padStart(2, "0")}.`,
  };
}

// Helper: Cronograma completo de parcelas
function getInstallmentSchedule(tx: any, baseMonth: number, baseYear: number) {
  const current = tx.currentInstallment || 1;
  const total = tx.installmentsCount || 1;
  const amount = Number(tx.amount || 0);

  const schedule = [];
  for (let i = 1; i <= total; i++) {
    const monthOffset = i - current;
    let m = baseMonth + monthOffset;
    let y = baseYear;
    while (m < 1) {
      m += 12;
      y -= 1;
    }
    while (m > 12) {
      m -= 12;
      y += 1;
    }

    schedule.push({
      num: i,
      month: m,
      year: y,
      monthName: MONTH_NAMES[m - 1] || `Mês ${m}`,
      label: `${MONTH_NAMES[m - 1] || m}/${y}`,
      amount,
      isPast: i < current,
      isCurrent: i === current,
      isFuture: i > current,
    });
  }

  const remainingCount = Math.max(0, total - current);
  const remainingAmount = remainingCount * amount;
  const lastItem = schedule[schedule.length - 1];

  return {
    total,
    current,
    installmentAmount: amount,
    totalAmount: total * amount,
    remainingCount,
    remainingAmount,
    endsAtLabel: lastItem?.label || "-",
    schedule,
  };
}

export default function CartoesPage() {
  const router = useRouter();
  const { selectedMonth, selectedYear } = usePeriod();
  const { showAlert } = useModal();

  const [cards, setCards] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [totals, setTotals] = useState({
    totalLimit: 0,
    totalAvailable: 0,
    totalInvoices: 0,
  });
  const [loading, setLoading] = useState(true);

  // Modais
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);
  const [purchaseDefaultCardId, setPurchaseDefaultCardId] = useState<string>("");
  const [newCardModalOpen, setNewCardModalOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [txToEdit, setTxToEdit] = useState<any | null>(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [txToDelete, setTxToDelete] = useState<any | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);

  // Seleção em lote sob demanda
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchDeleteModalOpen, setBatchDeleteModalOpen] = useState(false);
  const [isDeletingBatch, setIsDeletingBatch] = useState(false);

  // Formulário Novo Cartão
  const [cardFormBank, setCardFormBank] = useState("");
  const [cardFormHolder, setCardFormHolder] = useState("");
  const [cardFormLimit, setCardFormLimit] = useState<string>("");
  const [cardFormDiaFech, setCardFormDiaFech] = useState(1);
  const [cardFormDiaVenc, setCardFormDiaVenc] = useState(10);
  const [cardFormSaving, setCardFormSaving] = useState(false);

  // Estados de Filtro, Busca e Ordenação da Tabela
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [cardFilter, setCardFilter] = useState("ALL");
  const [sortBy, setSortBy] = useState<"date_desc" | "amount_desc" | "amount_asc" | "name_asc">("date_desc");

  // Estado do Modal de Cronograma de Parcelas
  const [viewingInstallmentTx, setViewingInstallmentTx] = useState<any | null>(null);

  // Categorias disponíveis nas compras carregadas
  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    for (const t of transactions) {
      if (t.category) set.add(t.category);
    }
    return Array.from(set).sort();
  }, [transactions]);

  // Totalizadores e Agrupamento por Categoria para barra segmentada e badges
  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, { total: number; count: number; color?: string }>();
    for (const tx of transactions) {
      const isEst = Boolean(tx.isEstorno || tx.tipo === "ESTORNO" || (tx.tags && tx.tags.toLowerCase().includes("estorno")));
      if (isEst) continue; // Compra estornada é neutra: não acumula nas categorias ativas
      const amt = Number(tx.amount || 0);
      const cat = tx.category || "Outros";
      const current = map.get(cat) || { total: 0, count: 0, color: tx.categoryColor };
      current.total += amt;
      current.count += 1;
      if (tx.categoryColor && !current.color) current.color = tx.categoryColor;
      map.set(cat, current);
    }

    const totalInvoice = transactions.reduce((s, t) => {
      const isEst = Boolean(t.isEstorno || t.tipo === "ESTORNO" || (t.tags && t.tags.toLowerCase().includes("estorno")));
      if (isEst) return s; // Neutro na fatura: compra cancelada não entra no total a pagar
      const amt = Number(t.amount || 0);
      return s + amt;
    }, 0);

    const list = Array.from(map.entries()).map(([name, data]) => ({
      name,
      total: data.total,
      count: data.count,
      color: data.color || "#6366f1",
      percentage: totalInvoice > 0 ? (data.total / totalInvoice) * 100 : 0,
    }));

    return list.sort((a, b) => b.total - a.total);
  }, [transactions]);

  // Transações filtradas e ordenadas por Busca, Categoria, Tipo e Cartão
  const filteredTransactions = useMemo(() => {
    const list = transactions.filter((tx) => {
      // 1. Busca textual
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchDesc = (tx.description || "").toLowerCase().includes(q);
        const matchCat = (tx.category || "").toLowerCase().includes(q);
        const matchCard = (tx.walletName || "").toLowerCase().includes(q);
        if (!matchDesc && !matchCat && !matchCard) return false;
      }

      // 2. Filtro de Categoria
      if (categoryFilter !== "ALL" && tx.category !== categoryFilter) {
        return false;
      }

      // 3. Filtro de Tipo
      const isEst = Boolean(tx.isEstorno || tx.tipo === "ESTORNO" || (tx.tags && tx.tags.toLowerCase().includes("estorno")));
      if (typeFilter === "VISTA") {
        if ((tx.installmentsCount && tx.installmentsCount > 1) || tx.isRecurring || isEst) return false;
      } else if (typeFilter === "PARCELADO") {
        if (!tx.installmentsCount || tx.installmentsCount <= 1 || isEst) return false;
      } else if (typeFilter === "RECORRENTE") {
        if (!tx.isRecurring || isEst) return false;
      } else if (typeFilter === "ESTORNO") {
        if (!isEst) return false;
      }

      // 4. Filtro de Cartão
      if (cardFilter !== "ALL" && tx.walletId !== cardFilter) {
        return false;
      }

      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "amount_desc") return Number(b.amount || 0) - Number(a.amount || 0);
      if (sortBy === "amount_asc") return Number(a.amount || 0) - Number(b.amount || 0);
      if (sortBy === "name_asc") return String(a.description || "").localeCompare(String(b.description || ""), "pt-BR");
      const da = new Date((a.purchaseDate || a.date || "").split("T")[0]).getTime() || 0;
      const db = new Date((b.purchaseDate || b.date || "").split("T")[0]).getTime() || 0;
      return db - da;
    });
  }, [transactions, searchQuery, categoryFilter, typeFilter, cardFilter, sortBy]);

  const filteredTotal = useMemo(() => {
    return filteredTransactions.reduce((sum, tx) => {
      const isEst = Boolean(tx.isEstorno || tx.tipo === "ESTORNO" || (tx.tags && tx.tags.toLowerCase().includes("estorno")));
      return isEst ? sum : sum + Number(tx.amount || 0);
    }, 0);
  }, [filteredTransactions]);

  const selectedTotal = useMemo(() => {
    const idSet = new Set(selectedIds);
    return transactions.reduce((sum, tx) => {
      if (!idSet.has(tx.id)) return sum;
      const isEst = Boolean(tx.isEstorno || tx.tipo === "ESTORNO" || (tx.tags && tx.tags.toLowerCase().includes("estorno")));
      return isEst ? sum : sum + Number(tx.amount || 0);
    }, 0);
  }, [transactions, selectedIds]);

  const loadData = async (active = true) => {
    try {
      setLoading(true);
      const data = await getCreditCardsPageDataAction(selectedMonth, selectedYear);
      if (!active) return;
      setCards(data.cards || []);
      setTransactions(data.transactions || []);
      setTotals(data.totals || { totalLimit: 0, totalAvailable: 0, totalInvoices: 0 });
    } catch (err) {
      console.error("Erro ao carregar módulo de cartões:", err);
    } finally {
      if (active) setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    loadData(active);
    return () => {
      active = false;
    };
  }, [selectedMonth, selectedYear]);

  // Handler: Criar Novo Cartão de Crédito
  const handleCreateNewCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cardFormBank.trim()) {
      showAlert("Por favor, informe o nome ou instituição do cartão.", { variant: "warning" });
      return;
    }
    const limitNum = parseCurrencyInput(cardFormLimit);
    if (cardFormLimit.trim() === "" || isNaN(limitNum) || limitNum < 0) {
      showAlert("Por favor, informe um limite válido.", { variant: "warning" });
      return;
    }
    setCardFormSaving(true);
    try {
      await createNewCard({
        bankName: cardFormBank.trim(),
        walletType: "CREDIT_CARD",
        alias: cardFormBank.trim(),
        holder: cardFormHolder.trim() || undefined,
        limitOrBalance: limitNum,
        diaFechamento: cardFormDiaFech,
        diaVencimento: cardFormDiaVenc,
        originType: "ROLLOVER",
        targetMonth: selectedMonth || new Date().getMonth() + 1,
        targetYear: selectedYear,
      });

      showAlert("Cartão de crédito cadastrado com sucesso!", { variant: "success" });
      setNewCardModalOpen(false);
      setCardFormBank("");
      setCardFormHolder("");
      setCardFormLimit("");
      setCardFormDiaFech(1);
      setCardFormDiaVenc(10);
      await loadData();
    } catch (err: any) {
      console.error("Erro ao cadastrar cartão:", err);
      showAlert(err?.message || "Erro ao cadastrar cartão de crédito.", { variant: "error" });
    } finally {
      setCardFormSaving(false);
    }
  };

  // Handler: Confirmar Exclusão de Compra
  const handleConfirmDelete = async (deleteAllFuture = false) => {
    if (!txToDelete) return;
    setIsDeleting(true);
    try {
      const res = await deleteCardPurchase(txToDelete.id, { cascadeAllInstallments: deleteAllFuture });
      if (res.success) {
        showAlert(
          deleteAllFuture && res.deletedCount && res.deletedCount > 1
            ? `${res.deletedCount} parcelas excluídas com sucesso!`
            : "Lançamento excluído com sucesso!",
          { variant: "success" }
        );
        setDeleteModalOpen(false);
        setTxToDelete(null);
        await loadData();
        router.refresh();
      } else {
        showAlert(res.error || "Erro ao excluir lançamento.", { variant: "error" });
      }
    } catch (err: any) {
      showAlert(err?.message || "Erro ao excluir lançamento.", { variant: "error" });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleConfirmBatchDelete = async () => {
    if (selectedIds.length === 0) return;
    setIsDeletingBatch(true);
    try {
      const count = selectedIds.length;
      const res = await deleteBatchPurchasesAction(selectedIds);
      if (res && res.success === false) {
        throw new Error(res.error || "Erro ao excluir lançamentos selecionados.");
      }
      showAlert(`${count} ${count === 1 ? "lançamento excluído" : "lançamentos excluídos"} com sucesso!`, { variant: "success" });
      setSelectedIds([]);
      setSelectionMode(false);
      setBatchDeleteModalOpen(false);
      await loadData();
      router.refresh();
    } catch (err: any) {
      showAlert(err?.message || "Erro ao excluir lançamentos selecionados.", { variant: "error" });
    } finally {
      setIsDeletingBatch(false);
    }
  };

  const handleDuplicatePurchase = async (tx: any) => {
    setDuplicatingId(tx.id);
    try {
      const res = await duplicateExpenseToNextMonthAction(tx.id);
      await loadData();
      showAlert(`"${tx.description}" duplicado para ${res.newMonthLabel}!`, { variant: "success" });
    } catch (err: any) {
      showAlert(err?.message || "Erro ao duplicar lançamento.", { variant: "error" });
    } finally {
      setDuplicatingId(null);
    }
  };

  return (
    <div className="p-4 sm:p-6 md:p-10 max-w-7xl mx-auto flex flex-col gap-8 select-none relative font-sans text-slate-900 dark:text-zinc-100">
      
      {/* Top Header & Controles */}
      <div className="flex flex-col gap-3">
        <Link
          href="/"
          prefetch={false}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 w-fit transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Voltar para o Dashboard
        </Link>
        <div className="flex flex-col 2xl:flex-row 2xl:items-center justify-between gap-4">
          <div className="flex-1 min-w-0">
            <PeriodHeader
              title="Cartões de Crédito"
              tagline="Gestão dedicada de limites, faturas e compras parceladas no crédito."
            />
          </div>
          <div className="flex items-center gap-2 self-start 2xl:self-center shrink-0">
            <button
              onClick={() => setNewCardModalOpen(true)}
              className="inline-flex items-center gap-1.5 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 px-3 py-2 rounded-md font-medium text-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-400" />
              Novo cartão
            </button>
            <button
              onClick={() => {
                setPurchaseDefaultCardId("");
                setPurchaseModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 px-3.5 py-2 rounded-md font-medium text-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Nova compra
            </button>
          </div>
        </div>
      </div>

      {/* KPI Cards Superiores Exclusivos de Cartões de Crédito */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
        <MetricKpiCard
          label="Limite total contratado"
          value={brl(totals.totalLimit)}
          variant="neutral"
          icon={ShieldCheck}
          subtext={`${cards.length} ${cards.length === 1 ? "cartão ativo" : "cartões ativos"}`}
        />

        <MetricKpiCard
          label="Limite disponível real"
          value={brl(totals.totalAvailable)}
          variant={totals.totalAvailable < 0 ? "danger" : "success"}
          icon={CheckCircle2}
          subtext="Capacidade de crédito disponível no momento"
        />

        <MetricKpiCard
          label="Total de faturas abertas"
          value={brl(totals.totalInvoices)}
          variant="danger"
          icon={Clock}
          subtext="Valor consolidado das faturas no período"
        />
      </section>

      {/* Grid de Cartões de Crédito */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
            Meus cartões ({cards.length})
          </h2>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="h-52 bg-slate-100 dark:bg-zinc-900/60 rounded-lg animate-pulse" />
            <div className="h-52 bg-slate-100 dark:bg-zinc-900/60 rounded-lg animate-pulse" />
          </div>
        ) : cards.length === 0 ? (
          <div className="py-14 text-center border border-slate-200 dark:border-white/[0.08] rounded-lg bg-white dark:bg-zinc-900/70 flex flex-col items-center justify-center gap-3">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Nenhum cartão de crédito cadastrado</p>
              <p className="text-xs text-slate-400 dark:text-zinc-500">Cadastre seu primeiro cartão para gerenciar limites e faturas.</p>
            </div>
            <button
              onClick={() => setNewCardModalOpen(true)}
              className="mt-1 px-3.5 py-2 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 font-medium text-xs rounded-md transition-colors cursor-pointer"
            >
              + Cadastrar novo cartão
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {cards.map((card) => {
              const available = card.limitTotal - card.limitUsed;
              const usagePct = card.limitTotal > 0 ? Math.min(100, Math.round((card.limitUsed / card.limitTotal) * 100)) : 0;
              const fechamento = card.diaFechamento || 1;
              const melhorDia = card.melhorDiaCompra || (fechamento % 31) + 1;
              const cycle = getInvoiceCycleStatus(card, selectedMonth || new Date().getMonth() + 1, selectedYear);

              const dotColor =
                cycle.status === "ABERTA"
                  ? "bg-blue-500"
                  : cycle.status === "FECHADA"
                  ? "bg-amber-500"
                  : cycle.status === "PAGA"
                  ? "bg-emerald-500"
                  : "bg-rose-500";

              return (
                <div
                  key={card.id}
                  className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 flex flex-col justify-between gap-4 hover:border-slate-300 dark:hover:border-white/[0.16] transition-colors"
                >
                  {/* Cabeçalho limpo do Card */}
                  <div className="flex justify-between items-start gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 truncate">
                          {card.title}
                        </h3>
                        {card.bankName && card.bankName !== card.title && (
                          <span className="text-[11px] font-medium text-slate-400 dark:text-zinc-500">
                            · {card.bankName}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 mt-1" title={cycle.description}>
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotColor}`} />
                        <span className="text-xs text-slate-600 dark:text-zinc-400 truncate">
                          {cycle.badgeLabel}
                          {cycle.badgeSub ? ` · ${cycle.badgeSub}` : ""}
                        </span>
                      </div>
                      {card.holder && (
                        <p className="text-[11px] text-slate-400 dark:text-zinc-500 mt-0.5 truncate">
                          Titular: {card.holder}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setPurchaseDefaultCardId(card.id);
                          setPurchaseModalOpen(true);
                        }}
                        className="text-xs font-medium text-slate-700 dark:text-zinc-200 hover:text-slate-950 dark:hover:text-white border border-slate-200 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-zinc-800 px-2 py-1 rounded-md transition-colors inline-flex items-center gap-1 cursor-pointer"
                        title={`Lançar nova compra em ${card.title}`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Compra</span>
                      </button>
                      <Link
                        href={`/cartoes/${card.id}`}
                        prefetch={false}
                        className="text-xs font-medium text-slate-600 dark:text-zinc-300 hover:text-slate-950 dark:hover:text-white border border-slate-200 dark:border-white/[0.08] hover:bg-slate-50 dark:hover:bg-zinc-800 px-2.5 py-1 rounded-md transition-colors flex items-center gap-1 cursor-pointer"
                      >
                        <span>Ver fatura</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>

                  {/* Métricas de Limite & Fatura (diretas no card, sem caixa cinza interna) */}
                  <div className="grid grid-cols-3 gap-3 border-t border-slate-100 dark:border-white/[0.06] pt-3.5 text-xs">
                    <div>
                      <span className="text-[11px] font-medium text-slate-400 dark:text-zinc-500 block">
                        Limite total
                      </span>
                      <p className="font-semibold text-slate-900 dark:text-zinc-100 tabular-nums tracking-[-0.02em] mt-0.5 text-sm">
                        <CurrencyValue value={card.limitTotal} />
                      </p>
                    </div>

                    <div>
                      <span className="text-[11px] font-medium text-slate-400 dark:text-zinc-500 block">
                        Disponível
                      </span>
                      <p className={`font-semibold tabular-nums tracking-[-0.02em] mt-0.5 text-sm ${available < 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                        <CurrencyValue value={available} />
                      </p>
                    </div>

                    <div>
                      <span className="text-[11px] font-medium text-slate-400 dark:text-zinc-500 block">
                        Fatura atual
                      </span>
                      <p className={`font-semibold tabular-nums tracking-[-0.02em] mt-0.5 text-sm ${card.faturaAtual <= 0 ? "text-slate-900 dark:text-zinc-100" : card.isPaid ? "text-emerald-600 dark:text-emerald-400" : card.isPast ? "text-rose-600 dark:text-rose-400" : "text-slate-900 dark:text-zinc-100"}`}>
                        <CurrencyValue value={card.faturaAtual} />
                      </p>
                    </div>
                  </div>

                  {/* Datas do Cartão (linha compacta) */}
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-zinc-400 border-t border-slate-100 dark:border-white/[0.06] pt-3">
                    <span>
                      Fecha <strong className="font-medium text-slate-700 dark:text-zinc-200 tabular-nums">dia {String(fechamento).padStart(2, "0")}</strong>
                    </span>
                    <span>
                      Melhor compra <strong className="font-medium text-emerald-600 dark:text-emerald-400 tabular-nums">dia {String(melhorDia).padStart(2, "0")}</strong>
                    </span>
                    <span>
                      Vence <strong className="font-medium text-slate-700 dark:text-zinc-200 tabular-nums">dia {String(card.vencimento || 10).padStart(2, "0")}</strong>
                    </span>
                  </div>

                  {/* Barra de progresso fina */}
                  <div className="flex flex-col gap-1.5">
                    <div className="w-full bg-slate-100 dark:bg-zinc-800 h-1.5 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-500 rounded-full ${
                          usagePct >= 90 ? "bg-rose-500" : usagePct >= 70 ? "bg-amber-500" : "bg-zinc-900 dark:bg-zinc-200"
                        }`}
                        style={{ width: `${usagePct}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px] text-slate-400 dark:text-zinc-500 tabular-nums">
                      <span>Uso do limite: {usagePct}%</span>
                      <span>Restante: {100 - usagePct}%</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Seção "Faturas a Vencer / Extrato do Cartão" */}
      <section className="flex flex-col gap-4">
        {/* Item 3: Totalizadores e Agrupamento por Categoria */}
        {categoryBreakdown.length > 0 && (
          <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                  Distribuição de gastos por categoria
                </span>
                <span className="text-xs text-slate-400 dark:text-zinc-500">
                  ({categoryBreakdown.length} {categoryBreakdown.length === 1 ? "categoria" : "categorias"})
                </span>
              </div>
              {categoryFilter !== "ALL" && (
                <button
                  type="button"
                  onClick={() => setCategoryFilter("ALL")}
                  className="text-xs font-medium text-slate-600 dark:text-zinc-300 hover:text-slate-950 dark:hover:text-white underline cursor-pointer"
                >
                  Limpar filtro
                </button>
              )}
            </div>

            {/* Barra Horizontal Segmentada Proporcional */}
            <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 flex overflow-hidden gap-0.5">
              {categoryBreakdown.map((item, idx) => (
                <div
                  key={item.name}
                  className="h-full transition-all duration-300 hover:opacity-80 cursor-pointer"
                  style={{
                    width: `${Math.max(item.percentage, 2)}%`,
                    backgroundColor: getCategoryColor(item.name, idx),
                  }}
                  title={`${item.name}: ${brl(item.total)} (${item.percentage.toFixed(1)}%) • Clique para filtrar`}
                  onClick={() => setCategoryFilter(categoryFilter === item.name ? "ALL" : item.name)}
                />
              ))}
            </div>

            {/* Chips de Resumo com Valor e Percentual */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 pt-0.5 no-scrollbar flex-wrap">
              {categoryBreakdown.map((item, idx) => {
                const isSelected = categoryFilter === item.name;
                const color = getCategoryColor(item.name, idx);
                return (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() => setCategoryFilter(isSelected ? "ALL" : item.name)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer border ${
                      isSelected
                        ? "bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100"
                        : "bg-slate-50 dark:bg-zinc-950/60 text-slate-600 dark:text-zinc-300 border-slate-200 dark:border-white/[0.08] hover:bg-slate-100 dark:hover:bg-zinc-800"
                    }`}
                    title={`Clique para filtrar compras de ${item.name}`}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: color }}
                    />
                    <span>{item.name}:</span>
                    <span className="font-semibold tabular-nums"><CurrencyValue value={item.total} /></span>
                    <span className={`text-[11px] ${isSelected ? "text-zinc-300 dark:text-zinc-600" : "text-slate-400 dark:text-zinc-500"}`}>
                      ({item.percentage.toFixed(0)}%)
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Item 1: Cabeçalho com Busca Rápida e Filtros */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                Extrato dos cartões ({filteredTransactions.length}
                {filteredTransactions.length !== transactions.length ? ` de ${transactions.length}` : ""})
              </h2>
              {filteredTransactions.length > 0 && (
                <span className="text-xs font-medium text-slate-500 dark:text-zinc-400 tabular-nums">
                  · Total: <strong className="text-slate-900 dark:text-zinc-100 font-semibold">{brl(filteredTotal)}</strong>
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              Compras e parcelas ativas no período selecionado.
            </p>
          </div>

          {/* Controles de Busca e Filtros */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Campo de Pesquisa Rápida */}
            <div className="relative min-w-[190px] sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Buscar compra..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-md focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 text-slate-800 dark:text-zinc-200 placeholder:text-slate-400 transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 p-0.5 rounded cursor-pointer"
                  title="Limpar busca"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {/* Filtro por Categoria */}
            <div className="relative">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="py-1.5 pl-2.5 pr-7 text-xs bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-md text-slate-700 dark:text-zinc-200 focus:outline-none focus:border-slate-400 cursor-pointer transition-colors"
              >
                <option value="ALL">Todas as categorias</option>
                {availableCategories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            {/* Filtro por Tipo */}
            <div className="relative">
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="py-1.5 pl-2.5 pr-7 text-xs bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-md text-slate-700 dark:text-zinc-200 focus:outline-none focus:border-slate-400 cursor-pointer transition-colors"
              >
                <option value="ALL">Todos os tipos</option>
                <option value="VISTA">À vista</option>
                <option value="PARCELADO">Parcelado</option>
                <option value="RECORRENTE">Recorrente</option>
                <option value="ESTORNO">Estornos / Créditos</option>
              </select>
            </div>

            {/* Filtro por Cartão (quando mais de 1) */}
            {cards.length > 1 && (
              <div className="relative">
                <select
                  value={cardFilter}
                  onChange={(e) => setCardFilter(e.target.value)}
                  className="py-1.5 pl-2.5 pr-7 text-xs bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-md text-slate-700 dark:text-zinc-200 focus:outline-none focus:border-slate-400 cursor-pointer transition-colors"
                >
                  <option value="ALL">Todos os cartões</option>
                  {cards.map((c) => (
                    <option key={c.id} value={c.id}>{c.bankName || c.alias}</option>
                  ))}
                </select>
              </div>
            )}

            {/* Ordenação */}
            <div className="relative">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="py-1.5 pl-2.5 pr-7 text-xs bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-md text-slate-700 dark:text-zinc-200 focus:outline-none focus:border-slate-400 cursor-pointer transition-colors"
              >
                <option value="date_desc">Mais recentes</option>
                <option value="amount_desc">Maior valor</option>
                <option value="amount_asc">Menor valor</option>
                <option value="name_asc">Descrição (A–Z)</option>
              </select>
            </div>

            {/* Botão Seleção em Lote Sob Demanda */}
            {filteredTransactions.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSelectionMode((prev) => {
                    if (prev) setSelectedIds([]);
                    return !prev;
                  });
                }}
                className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-md border transition-colors cursor-pointer ${
                  selectionMode
                    ? "bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100"
                    : "bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 border-slate-200 dark:border-white/[0.1] hover:bg-slate-50 dark:hover:bg-zinc-800"
                }`}
              >
                <ListChecks className="w-3.5 h-3.5" />
                <span>{selectionMode ? "Sair da seleção" : "Selecionar várias"}</span>
              </button>
            )}

            {/* Botão Limpar Filtros quando algum estiver ativo */}
            {(searchQuery || categoryFilter !== "ALL" || typeFilter !== "ALL" || cardFilter !== "ALL" || sortBy !== "date_desc") && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setCategoryFilter("ALL");
                  setTypeFilter("ALL");
                  setCardFilter("ALL");
                  setSortBy("date_desc");
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200 px-2.5 py-1.5 rounded-md bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 transition-colors cursor-pointer"
                title="Limpar todos os filtros"
              >
                <X className="w-3 h-3" />
                Limpar
              </button>
            )}
          </div>
        </div>

        {/* Barra de Ações em Lote quando houver itens marcados */}
        {selectionMode && selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-zinc-900">
            <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-zinc-200">
              <span className="font-semibold">
                {selectedIds.length} {selectedIds.length === 1 ? "compra selecionada" : "compras selecionadas"}
              </span>
              <span className="text-slate-400 dark:text-zinc-500">·</span>
              <span className="font-semibold tabular-nums">{brl(selectedTotal)}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-600 dark:text-zinc-300 hover:bg-slate-200/70 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                Desmarcar
              </button>
              <button
                type="button"
                onClick={() => setBatchDeleteModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-rose-600 hover:bg-rose-700 text-white transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Excluir selecionadas
              </button>
            </div>
          </div>
        )}

        {/* Tabela do Extrato (Desktop) + Cards Empilhados (Mobile) */}
        <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] overflow-hidden">
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-white/[0.06] bg-slate-50/50 dark:bg-zinc-950/50 text-[11px] font-medium uppercase text-slate-400 dark:text-zinc-500 tracking-wider">
                  {selectionMode && (
                    <th className="py-3 px-3 w-10 text-center">
                      <input
                        type="checkbox"
                        checked={filteredTransactions.length > 0 && filteredTransactions.every((t) => selectedIds.includes(t.id))}
                        onChange={() => {
                          const allVisibleIds = filteredTransactions.map((t) => t.id);
                          const allSelected = allVisibleIds.every((id) => selectedIds.includes(id));
                          setSelectedIds(allSelected ? [] : allVisibleIds);
                        }}
                        aria-label="Selecionar todas as compras visíveis"
                        className="w-4 h-4 rounded border-slate-300 dark:border-zinc-700 accent-zinc-900 dark:accent-zinc-100 cursor-pointer"
                      />
                    </th>
                  )}
                  <th className="py-3 px-4">DATA</th>
                  <th className="py-3 px-4">DESCRIÇÃO</th>
                  <th className="py-3 px-4">CARTÃO</th>
                  <th className="py-3 px-4">CATEGORIA</th>
                  <th className="py-3 px-4">PARCELA</th>
                  <th className="py-3 px-4 text-right">VALOR</th>
                  <th className="py-3 px-4 text-center w-28">AÇÃO</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs">
                {filteredTransactions.length === 0 ? (
                  <tr>
                    <td colSpan={selectionMode ? 8 : 7} className="py-12 text-center text-slate-400 dark:text-zinc-500 font-medium">
                      {transactions.length === 0 ? (
                        "Nenhuma compra no cartão registrada para o período selecionado."
                      ) : (
                        <div className="flex flex-col items-center justify-center gap-2">
                          <span>Nenhuma compra encontrada com os filtros aplicados.</span>
                          <button
                            type="button"
                            onClick={() => {
                              setSearchQuery("");
                              setCategoryFilter("ALL");
                              setTypeFilter("ALL");
                              setCardFilter("ALL");
                              setSortBy("date_desc");
                            }}
                            className="text-xs font-medium text-slate-700 dark:text-zinc-300 hover:underline cursor-pointer"
                          >
                            Limpar filtros de pesquisa
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredTransactions.map((tx) => {
                    const isEstorno = Boolean(tx.isEstorno || tx.tipo === "ESTORNO" || (tx.tags && tx.tags.toLowerCase().includes("estorno")));
                    const isInstallment = !isEstorno && tx.installmentsCount && tx.installmentsCount > 1;
                    const isLastInstallment = isInstallment && (tx.currentInstallment || 1) === tx.installmentsCount;
                    const isSelected = selectedIds.includes(tx.id);

                    return (
                      <tr
                        key={tx.id}
                        className={`hover:bg-slate-50/80 dark:hover:bg-zinc-800/40 transition-colors group ${
                          isSelected ? "bg-slate-100/70 dark:bg-zinc-800/60" : ""
                        }`}
                      >
                        {selectionMode && (
                          <td className="py-3 px-3 text-center">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() =>
                                setSelectedIds((prev) =>
                                  prev.includes(tx.id) ? prev.filter((id) => id !== tx.id) : [...prev, tx.id]
                                )
                              }
                              aria-label={`Selecionar ${tx.description}`}
                              className="w-4 h-4 rounded border-slate-300 dark:border-zinc-700 accent-zinc-900 dark:accent-zinc-100 cursor-pointer"
                            />
                          </td>
                        )}
                        <td className="py-3 px-4 font-medium text-slate-600 dark:text-zinc-400 whitespace-nowrap tabular-nums">
                          {formatDateBR(tx.purchaseDate || tx.date)}
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-semibold text-slate-900 dark:text-zinc-100 block">
                            {tx.description}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-zinc-300">
                            <CreditCard className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500" />
                            {tx.walletName}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300">
                            {tx.category}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {isEstorno ? (
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              Estorno
                            </span>
                          ) : isInstallment ? (
                            <button
                              type="button"
                              onClick={() => setViewingInstallmentTx(tx)}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer border ${
                                isLastInstallment
                                  ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/40"
                                  : "bg-slate-50 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 border-slate-200 dark:border-white/[0.1] hover:bg-slate-100 dark:hover:bg-zinc-700"
                              }`}
                              title="Clique para ver o cronograma completo das parcelas"
                            >
                              {isLastInstallment ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                  <span>{tx.currentInstallment || 1}/{tx.installmentsCount} · Última</span>
                                </>
                              ) : (
                                <>
                                  <CalendarDays className="w-3 h-3 text-slate-400 dark:text-zinc-400" />
                                  <span>{tx.currentInstallment || 1}/{tx.installmentsCount}</span>
                                </>
                              )}
                            </button>
                          ) : tx.isRecurring ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-purple-600 dark:text-purple-400">
                              <Repeat className="w-3 h-3" /> Recorrente
                            </span>
                          ) : (
                            <span className="text-slate-400 dark:text-zinc-500 text-[11px]">À vista</span>
                          )}
                        </td>
                        <td className={`py-3 px-4 text-right font-semibold tabular-nums whitespace-nowrap ${
                          isEstorno ? "text-emerald-600 dark:text-emerald-400" : "text-slate-900 dark:text-zinc-100"
                        }`}>
                          {isEstorno ? <CurrencyValue value={tx.amount} prefix="- " /> : <CurrencyValue value={tx.amount} />}
                        </td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              disabled={duplicatingId === tx.id}
                              onClick={() => handleDuplicatePurchase(tx)}
                              className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-40"
                              title="Duplicar para o próximo mês"
                            >
                              <CopyPlus className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setTxToEdit(tx);
                                setEditModalOpen(true);
                              }}
                              className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                              title="Editar lançamento"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setTxToDelete(tx);
                                setDeleteModalOpen(true);
                              }}
                              className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                              title="Excluir lançamento"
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

          {/* Visão Mobile Nativa: Cards de Compras no Cartão */}
          <div className="md:hidden divide-y divide-slate-100 dark:divide-white/[0.06]">
            {filteredTransactions.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-slate-400 font-medium">
                {transactions.length === 0 ? (
                  "Nenhuma compra no cartão registrada para o período selecionado."
                ) : (
                  <div className="flex flex-col items-center justify-center gap-2">
                    <span>Nenhuma compra encontrada com os filtros aplicados.</span>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        setCategoryFilter("ALL");
                        setTypeFilter("ALL");
                        setCardFilter("ALL");
                      }}
                      className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                    >
                      Limpar filtros
                    </button>
                  </div>
                )}
              </div>
            ) : (
              filteredTransactions.map((tx) => {
                const isEstorno = Boolean(
                  tx.isEstorno ||
                  tx.tipo === "ESTORNO" ||
                  (tx.tags && tx.tags.toLowerCase().includes("estorno"))
                );
                const isInstallment = !isEstorno && tx.installmentsCount && tx.installmentsCount > 1;
                const isLastInstallment = isInstallment && (tx.currentInstallment || 1) === tx.installmentsCount;
                const isSelected = selectedIds.includes(tx.id);

                return (
                  <div
                    key={`mob-tx-${tx.id}`}
                    className={`p-4 space-y-2.5 transition-colors ${isSelected ? "bg-slate-100/70 dark:bg-zinc-800/60" : ""}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        {selectionMode && (
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() =>
                              setSelectedIds((prev) =>
                                prev.includes(tx.id) ? prev.filter((id) => id !== tx.id) : [...prev, tx.id]
                              )
                            }
                            aria-label={`Selecionar ${tx.description}`}
                            className="w-4 h-4 mt-1 rounded border-slate-300 dark:border-zinc-700 accent-zinc-900 dark:accent-zinc-100 cursor-pointer shrink-0"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-slate-900 dark:text-zinc-100 leading-snug break-words">
                            {tx.description}
                          </p>
                          <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-slate-400 dark:text-zinc-500 mt-1">
                            <span>{formatDateBR(tx.purchaseDate || tx.date)}</span>
                            <span>•</span>
                            <span className="font-medium text-slate-600 dark:text-zinc-300">{tx.walletName}</span>
                            <span>•</span>
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 text-[10px] font-medium">
                              {tx.category}
                            </span>
                          </div>
                        </div>
                      </div>

                      <span
                        className={`text-base font-semibold font-tnum tabular-nums shrink-0 ${
                          isEstorno
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-slate-900 dark:text-zinc-100"
                        }`}
                      >
                        {isEstorno ? <CurrencyValue value={tx.amount} prefix="- " /> : <CurrencyValue value={tx.amount} />}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <div>
                        {isEstorno ? (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            Estorno
                          </span>
                        ) : isInstallment ? (
                          <button
                            type="button"
                            onClick={() => setViewingInstallmentTx(tx)}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium border cursor-pointer ${
                              isLastInstallment
                                ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-200/80 dark:border-emerald-500/25"
                                : "bg-slate-50 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 border-slate-200 dark:border-white/[0.1]"
                            }`}
                          >
                            <CalendarDays className="w-3 h-3" />
                            <span>
                              Parcela {tx.currentInstallment || 1}/{tx.installmentsCount}
                            </span>
                          </button>
                        ) : tx.isRecurring ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-purple-600 dark:text-purple-400">
                            <Repeat className="w-3 h-3" /> Recorrente
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400 dark:text-zinc-500">À vista</span>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={duplicatingId === tx.id}
                          onClick={() => handleDuplicatePurchase(tx)}
                          className="p-2 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-40"
                          title="Duplicar para o próximo mês"
                        >
                          <CopyPlus className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setTxToEdit(tx);
                            setEditModalOpen(true);
                          }}
                          className="p-2 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                          title="Editar lançamento"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setTxToDelete(tx);
                            setDeleteModalOpen(true);
                          }}
                          className="p-2 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                          title="Excluir lançamento"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </section>

      {/* Modal: Novo Cartão de Crédito */}
      {newCardModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-zinc-900 rounded-t-2xl sm:rounded-xl border border-slate-200 dark:border-white/[0.1] shadow-xl w-full max-w-md p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto mb-4 sm:hidden" />
            <div className="flex justify-between items-start pb-4 border-b border-slate-100 dark:border-white/[0.06]">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
                  Novo cartão de crédito
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  Cadastre limites e datas de faturamento
                </p>
              </div>
              <button
                onClick={() => setNewCardModalOpen(false)}
                className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateNewCard} className="flex flex-col gap-4 mt-4">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                  Nome do cartão / instituição
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: HyperCard, Nubank Mastercard, XP Visa"
                  value={cardFormBank}
                  onChange={(e) => setCardFormBank(e.target.value)}
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                  Titular (opcional)
                </label>
                <input
                  type="text"
                  placeholder="Ex: Nome impresso no cartão"
                  value={cardFormHolder}
                  onChange={(e) => setCardFormHolder(e.target.value)}
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                  Limite total do cartão (R$)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  placeholder="Ex: 5.000,00"
                  value={cardFormLimit}
                  onChange={(e) => setCardFormLimit(e.target.value)}
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                    Dia de fechamento
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    required
                    value={cardFormDiaFech}
                    onChange={(e) => setCardFormDiaFech(Number(e.target.value))}
                    className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                    Dia de vencimento
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    required
                    value={cardFormDiaVenc}
                    onChange={(e) => setCardFormDiaVenc(Number(e.target.value))}
                    className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setNewCardModalOpen(false)}
                  className="flex-1 py-2.5 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 font-medium text-xs rounded-md transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={cardFormSaving}
                  className="flex-1 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 font-medium text-xs rounded-md transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {cardFormSaving ? "Cadastrando..." : "Cadastrar cartão"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Exclusão com Suporte a Cascata para Parceladas */}
      {deleteModalOpen && txToDelete && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-zinc-900 rounded-t-2xl sm:rounded-xl border border-slate-200 dark:border-white/[0.1] shadow-xl w-full max-w-sm p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 animate-in slide-in-from-bottom sm:zoom-in-95 duration-150 flex flex-col gap-4">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto sm:hidden" />
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                  <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
                    Excluir lançamento
                  </h3>
                </div>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1.5 leading-relaxed">
                  Deseja excluir a compra <strong className="text-slate-800 dark:text-zinc-200 font-medium">"{txToDelete.description}"</strong> de{" "}
                  <span className="tabular-nums font-medium text-slate-800 dark:text-zinc-200">{brl(txToDelete.amount)}</span>?
                </p>
              </div>
              <button
                type="button"
                onClick={() => { setDeleteModalOpen(false); setTxToDelete(null); }}
                className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {txToDelete.installmentGroupId || (txToDelete.installmentsCount && txToDelete.installmentsCount > 1) ? (
              <div className="flex flex-col gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => handleConfirmDelete(true)}
                  className="w-full py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-md text-xs font-medium transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {isDeleting ? "Excluindo..." : "Excluir esta e todas as próximas parcelas"}
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => handleConfirmDelete(false)}
                  className="w-full py-2.5 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 rounded-md text-xs font-medium transition-colors cursor-pointer"
                >
                  Excluir apenas esta parcela
                </button>
                <button
                  type="button"
                  onClick={() => { setDeleteModalOpen(false); setTxToDelete(null); }}
                  className="w-full py-2 text-xs text-slate-500 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-zinc-200 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => { setDeleteModalOpen(false); setTxToDelete(null); }}
                  className="flex-1 py-2.5 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 rounded-md text-xs font-medium transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => handleConfirmDelete(false)}
                  className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-md text-xs font-medium transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {isDeleting ? "Excluindo..." : "Excluir"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Confirmação de Exclusão em Lote */}
      {batchDeleteModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-zinc-900 rounded-t-2xl sm:rounded-xl border border-slate-200 dark:border-white/[0.1] shadow-xl w-full max-w-sm p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 animate-in slide-in-from-bottom sm:zoom-in-95 duration-150 flex flex-col gap-4">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto sm:hidden" />
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                  <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
                    Excluir {selectedIds.length} {selectedIds.length === 1 ? "compra" : "compras"}
                  </h3>
                </div>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1.5 leading-relaxed">
                  Deseja excluir os <strong className="text-slate-800 dark:text-zinc-200 font-medium">{selectedIds.length} lançamentos selecionados</strong> no valor de{" "}
                  <span className="tabular-nums font-medium text-slate-800 dark:text-zinc-200">{brl(selectedTotal)}</span>?
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBatchDeleteModalOpen(false)}
                className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
              <button
                type="button"
                onClick={() => setBatchDeleteModalOpen(false)}
                disabled={isDeletingBatch}
                className="flex-1 py-2.5 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 rounded-md text-xs font-medium transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isDeletingBatch}
                onClick={handleConfirmBatchDelete}
                className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-md text-xs font-medium transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isDeletingBatch ? "Excluindo..." : "Confirmar exclusão"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Lançar Compra no Cartão */}
      <NewPurchaseModal
        isOpen={purchaseModalOpen}
        onClose={() => {
          setPurchaseModalOpen(false);
          setPurchaseDefaultCardId("");
        }}
        defaultWalletId={purchaseDefaultCardId}
        onlyCreditCards={true}
        onSuccess={loadData}
      />

      {/* Modal: Editar Lançamento do Cartão */}
      <EditCardTransactionModal
        isOpen={editModalOpen}
        onClose={() => {
          setEditModalOpen(false);
          setTxToEdit(null);
        }}
        transaction={txToEdit}
        cards={cards}
        onSuccess={async () => {
          await loadData();
          router.refresh();
        }}
      />

      {/* Modal: Cronograma Completo de Parcelas */}
      {viewingInstallmentTx && (() => {
        const scheduleData = getInstallmentSchedule(viewingInstallmentTx, selectedMonth, selectedYear);
        const progressPct = Math.round((scheduleData.current / scheduleData.total) * 100);

        return (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
            <div className="bg-white dark:bg-zinc-900 rounded-t-2xl sm:rounded-xl border border-slate-200 dark:border-white/[0.1] shadow-xl w-full max-w-lg p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 flex flex-col gap-5 animate-in slide-in-from-bottom sm:zoom-in-95 duration-150 max-h-[90vh] overflow-hidden">
              <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mb-2 sm:hidden shrink-0" />
              {/* Header do Modal */}
              <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-slate-100 dark:border-white/[0.06]">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight truncate">
                      {viewingInstallmentTx.description}
                    </h3>
                    {scheduleData.current === scheduleData.total && (
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        Última parcela
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                    <span>{viewingInstallmentTx.walletName}</span>
                    <span>•</span>
                    <span>{viewingInstallmentTx.category}</span>
                    {viewingInstallmentTx.purchaseDate && (
                      <>
                        <span>•</span>
                        <span>Comprado em {formatDateBR(viewingInstallmentTx.purchaseDate)}</span>
                      </>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingInstallmentTx(null)}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Mini Cards de Resumo */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="bg-slate-50 dark:bg-zinc-950/60 p-3 rounded-lg border border-slate-200/80 dark:border-white/[0.06]">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
                    Valor da parcela
                  </span>
                  <span className="text-sm font-semibold tabular-nums text-slate-900 dark:text-zinc-100 mt-0.5 block">
                    {brl(scheduleData.installmentAmount)}
                  </span>
                  <span className="text-[11px] text-slate-400 dark:text-zinc-500 tabular-nums">
                    Total: {brl(scheduleData.totalAmount)}
                  </span>
                </div>
                <div className="bg-slate-50 dark:bg-zinc-950/60 p-3 rounded-lg border border-slate-200/80 dark:border-white/[0.06]">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
                    Restante a pagar
                  </span>
                  <span className="text-sm font-semibold tabular-nums text-slate-900 dark:text-zinc-100 mt-0.5 block">
                    {brl(scheduleData.remainingAmount)}
                  </span>
                  <span className="text-[11px] text-slate-400 dark:text-zinc-500">
                    {scheduleData.remainingCount} {scheduleData.remainingCount === 1 ? "parcela" : "parcelas"}
                  </span>
                </div>
                <div className="bg-slate-50 dark:bg-zinc-950/60 p-3 rounded-lg border border-slate-200/80 dark:border-white/[0.06]">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
                    Término previsto
                  </span>
                  <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100 mt-0.5 block">
                    {scheduleData.endsAtLabel}
                  </span>
                  <span className="text-[11px] text-slate-400 dark:text-zinc-500 tabular-nums">
                    {progressPct}% concluído
                  </span>
                </div>
              </div>

              {/* Barra de Progresso do Parcelamento */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-zinc-400">
                  <span>Progresso do parcelamento</span>
                  <span className="tabular-nums">
                    Parcela {scheduleData.current} de {scheduleData.total} ({progressPct}%)
                  </span>
                </div>
                <div className="w-full bg-slate-100 dark:bg-zinc-800 h-1.5 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-500 ${
                      progressPct === 100 ? "bg-emerald-500" : "bg-zinc-900 dark:bg-zinc-100"
                    }`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              {/* Lista Cronológica das Parcelas */}
              <div className="flex flex-col gap-2 flex-1 overflow-hidden">
                <span className="text-[11px] font-medium text-slate-400 dark:text-zinc-500 uppercase tracking-wider">
                  Cronograma mês a mês
                </span>
                <div className="overflow-y-auto max-h-56 divide-y divide-slate-100 dark:divide-white/[0.06] border border-slate-200/80 dark:border-white/[0.08] rounded-lg">
                  {scheduleData.schedule.map((item) => (
                    <div
                      key={item.num}
                      className={`flex items-center justify-between px-3 py-2.5 text-xs transition-colors ${
                        item.isCurrent
                          ? "bg-slate-100/80 dark:bg-zinc-800/70 font-medium"
                          : item.isPast
                          ? "bg-slate-50/40 dark:bg-zinc-950/30 opacity-75"
                          : "hover:bg-slate-50 dark:hover:bg-zinc-800/40"
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-semibold ${
                            item.isCurrent
                              ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                              : item.isPast
                              ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200/70 dark:border-emerald-800/50"
                              : "bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-400"
                          }`}
                        >
                          {item.isPast ? <Check className="w-3.5 h-3.5" /> : item.num}
                        </span>
                        <div>
                          <span className="text-slate-800 dark:text-zinc-200 block font-medium">
                            Parcela {item.num} de {scheduleData.total}
                          </span>
                          <span className="text-[11px] text-slate-400 dark:text-zinc-500">
                            {item.monthName} / {item.year}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="font-semibold tabular-nums text-slate-900 dark:text-zinc-100">
                          {brl(item.amount)}
                        </span>
                        {item.isCurrent && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-900 dark:text-zinc-100">
                            <span className="w-1.5 h-1.5 rounded-full bg-zinc-900 dark:bg-zinc-100" />
                            Atual
                          </span>
                        )}
                        {item.isPast && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            Faturada
                          </span>
                        )}
                        {item.isFuture && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 dark:text-zinc-500">
                            <span className="w-1.5 h-1.5 rounded-full bg-slate-300 dark:bg-zinc-600" />
                            Futura
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Footer do Modal */}
              <div className="pt-3 border-t border-slate-100 dark:border-white/[0.06] flex justify-end">
                <button
                  type="button"
                  onClick={() => setViewingInstallmentTx(null)}
                  className="px-4 py-2 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 rounded-md text-xs font-medium transition-colors cursor-pointer"
                >
                  Fechar
                </button>
              </div>
            </div>
          </div>
        );
      })()}

    </div>
  );
}
