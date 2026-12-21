"use client";

import React, { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  getCardDataById, saveCardLimit, saveCardDates, updateCardPurchase, deleteCardPurchase,
  deleteBatchPurchasesAction, deleteCascadePurchaseAction, markBatchTransactionsPaidAction, unmarkBatchTransactionsPaidAction,
  duplicateExpenseToNextMonthAction, duplicateBatchExpensesToNextMonthAction,
  addTicketCarga, saveTicketCarga, removeTicketCarga, toggleTransactionStatusAction,
  createRevenueAction, payCardInvoiceAction, undoCardInvoicePaymentAction, getAllCardsOverview,
  createBankAccountMovementAction, updateBankAccountMovementAction, duplicateBankMovementToNextMonthAction
} from "@/lib/actions";
import {
  Trash2, X, Edit2, DollarSign, Clock, TrendingDown, TrendingUp, Settings, Plus, Sparkles,
  ArrowLeft, CreditCard, Building2, Zap, AlertCircle, AlertTriangle, CheckCircle2, Minus, Calendar, RotateCcw, CopyPlus, ChevronDown, ChevronUp, FolderTree, List, ChevronRight, Check, Repeat, Search, ListChecks
} from "lucide-react";
import { usePeriod } from "@/components/period-context";
import { PeriodHeader } from "@/components/period-header";
import { NewPurchaseModal } from "@/components/new-purchase-modal";
import { EditCardTransactionModal } from "@/components/edit-card-transaction-modal";
import { InjectBalanceModal } from "@/components/inject-balance-modal";
import { CreditCardInvoiceTable } from "@/components/credit-card-invoice-table";
import { CreditCardLimitBreakdown } from "@/components/credit-card-limit-breakdown";
import { CurrencyValue } from "@/components/currency-value";
import { CATEGORIES, getMonthName, MONTH_NAMES, parseCurrencyInput } from "@/lib/constants";
import { useModal } from "@/components/ui/custom-dialog-provider";
import { getInvoiceStatusInfo, getTransactionCompetence } from "@/lib/invoice-utils";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const formatDateBR = (dateStr: string) => {
  if (!dateStr) return "";
  const parts = dateStr.split("T")[0].split("-");
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
};

const formatReference = (refDateStr?: string) => {
  if (!refDateStr) return "";
  const clean = refDateStr.split("T")[0];
  const parts = clean.split("-");
  if (parts.length >= 2) {
    const monthShorts = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
    const monthIndex = Number(parts[1]) - 1;
    return `${monthShorts[monthIndex] || parts[1]}/${parts[0]}`;
  }
  return refDateStr;
};

const isDifferentCompetence = (dateStr?: string, compDateStr?: string) => {
  if (!dateStr || !compDateStr) return false;
  const dClean = dateStr.split("T")[0].split("-");
  const cClean = compDateStr.split("T")[0].split("-");
  if (dClean.length < 2 || cClean.length < 2) return false;
  return dClean[0] !== cClean[0] || dClean[1] !== cClean[1];
};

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

type Purchase = {
  id: string;
  type: "vista" | "parcelado";
  description: string;
  category: string;
  amount: number;
  installmentsCount?: number;
  currentInstallment?: number;
  installmentGroupId?: string | null;
  tags?: string;
  isRecurring?: boolean;
  recurringDay?: number;
  date: string;
  competenceDate?: string;
  purchaseDate?: string;
  dueDate?: string | null;
  status?: string;
};

type TransactionItem = {
  id: string;
  type: "INCOME" | "EXPENSE";
  description: string;
  category: string;
  amount: number;
  status?: string;
  installmentsCount?: number;
  date: string;
  competenceDate?: string;
  source?: string;
  tags?: string | null;
  isRecurring?: boolean;
  purchaseDate?: string;
  paymentDate?: string | null;
  dueDate?: string | null;
  paymentMethod?: string | null;
  competenceMonth?: number | null;
  competenceYear?: number | null;
};

type CardData = {
  walletId: string;
  title: string;
  bankName?: string;
  walletType: string;
  holder?: string;
  agencia?: string;
  conta?: string;
  vencimento?: number;
  diaFechamento?: number;
  melhorDiaCompra?: number;
  initialBalance: number;
  creditLimit: number;
  balanceInfo?: {
    initialBalance: number;
    carryoverBalance: number;
    previousBalance?: number;
    totalAvailable?: number;
    monthIncome: number;
    monthExpense: number;
    finalBalance: number;
    currentRealBalance?: number;
  } | null;
  purchases: Purchase[];
  allTransactions?: TransactionItem[];
};

export default function CartaoDetailPage() {
  const params = useParams();
  const router = useRouter();
  const cardId = params?.id as string;

  const { selectedMonth, selectedYear } = usePeriod();
  const { showAlert, showConfirm } = useModal();

  const [cardData, setCardData] = useState<CardData | null>(null);
  const [loading, setLoading]   = useState(true);

  // Múltipla Seleção (Exclusão / Ações em Lote sob demanda)
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchDeleteModalOpen, setBatchDeleteModalOpen] = useState(false);
  const [batchActionsModalOpen, setBatchActionsModalOpen] = useState(false);
  const [deletingBatch, setDeletingBatch] = useState(false);
  const [duplicatingBatch, setDuplicatingBatch] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Modais de edição/exclusão/carga/datas
  const [modalType, setModalType]               = useState<"limit" | "edit" | "delete" | "carga" | "cargaRemove" | "cargaSet" | "dates" | null>(null);
  const [selectedPurchase, setSelectedPurchase] = useState<Purchase | null>(null);
  const [creditEditModalOpen, setCreditEditModalOpen] = useState(false);
  const [creditTxToEdit, setCreditTxToEdit] = useState<any | null>(null);
  const [viewingInstallmentTx, setViewingInstallmentTx] = useState<any | null>(null);
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);
  const [actionDropdownOpen, setActionDropdownOpen] = useState(false);

  // Modal Pagar Fatura
  const [payInvoiceModalOpen, setPayInvoiceModalOpen] = useState(false);
  const [isPayingInvoice, setIsPayingInvoice] = useState(false);
  const [selectedPaymentWalletId, setSelectedPaymentWalletId] = useState<string>("NONE");
  const [paymentDate, setPaymentDate] = useState<string>(() => new Date().toISOString().split("T")[0]);
  const [checkingWallets, setCheckingWallets] = useState<Array<{ id: string; title: string; bankName?: string; saldoAtual?: number }>>([]);
  const [creditCardsList, setCreditCardsList] = useState<Array<{ id: string; title?: string; bankName?: string; diaFechamento?: number; diaVencimento?: number }>>([]);

  // Filtros do extrato da fatura
  const [flowFilter, setFlowFilter] = useState<"all" | "income" | "expense">("all");
  const [bankFlowFilter, setBankFlowFilter] = useState<"all" | "income" | "expense">("all");
  const [showAllBankMovements, setShowAllBankMovements] = useState(false);
  const [invoiceSearch, setInvoiceSearch] = useState("");
  const [invoiceCategoryFilter, setInvoiceCategoryFilter] = useState("ALL");
  const [invoiceSortBy, setInvoiceSortBy] = useState<"date_desc" | "amount_desc" | "amount_asc" | "name_asc">("date_desc");

  const handleBankFlowFilterChange = (filter: "all" | "income" | "expense") => {
    setBankFlowFilter(filter);
    setShowAllBankMovements(false);
  };
  // Filtro de recorrência (Todas | Compras Avulsas | Recorrentes / Fixas)
  const [recurrenceFilter, setRecurrenceFilter] = useState<"all" | "single" | "recurring">("all");
  const [bankRecurrenceFilter, setBankRecurrenceFilter] = useState<"all" | "single" | "recurring">("all");
  // Form Fields
  const [formLimit, setFormLimit] = useState<string>("");
  const [formDiaFechamento, setFormDiaFechamento] = useState<number>(1);
  const [formVencimento, setFormVencimento]       = useState<number>(10);
  const [formCarga, setFormCarga] = useState<number | "">("");
  const [formCargaOrigin, setFormCargaOrigin] = useState<"SALARIO" | "RECARGA" | "FREELANCE" | "INVESTIMENTO" | "APORTE" | "ROLLOVER">("SALARIO");
  const [formCargaMonth, setFormCargaMonth] = useState<number>(selectedMonth);
  const [formCargaYear, setFormCargaYear] = useState<number>(selectedYear);
  const [formType, setFormType] = useState<"vista" | "parcelado">("vista");
  const [formDescription, setFormDescription] = useState("");
  const [formCategory, setFormCategory] = useState("Alimentação");
  const [formAmount, setFormAmount] = useState(0);
  const [formInstallmentAmount, setFormInstallmentAmount] = useState(0);
  const [formInstallmentsCount, setFormInstallmentsCount] = useState(2);
  const [formDate, setFormDate] = useState("");

  // Modal de Movimentação Simplificada para Conta Corrente (Extrato Puro)
  const [bankMovModalOpen, setBankMovModalOpen] = useState(false);
  const [bankMovTipo, setBankMovTipo] = useState<"ENTRADA" | "SAIDA">("ENTRADA");
  const [bankMovDesc, setBankMovDesc] = useState("");
  const [bankMovValor, setBankMovValor] = useState<number | "">("");
  const [bankMovData, setBankMovData] = useState(new Date().toISOString().split("T")[0]);
  const [bankMovTipoLancamento, setBankMovTipoLancamento] = useState<string>("SALARIO");
  const [bankMovEditingId, setBankMovEditingId] = useState<string | null>(null);
  const [bankMovSaving, setBankMovSaving] = useState(false);
  const [duplicatingMovementId, setDuplicatingMovementId] = useState<string | null>(null);
  const [isDeletingPurchase, setIsDeletingPurchase] = useState(false);

  // Cálculo da soma total das despesas selecionadas (Hook posicionado no topo, ANTES de retornos condicionais)
  const selectedTotalAmount = React.useMemo(() => {
    if (!cardData || selectedIds.length === 0) return 0;
    let sum = 0;
    const isEst = (item: any) => Boolean((item as any).isEstorno || (item as any).tipo === "ESTORNO" || (item.tags && String(item.tags).toLowerCase().includes("estorno")));
    const purchaseMap = new Map((cardData.purchases || []).map(p => [p.id, isEst(p) ? -p.amount : p.amount]));
    const txMap = new Map((cardData.allTransactions || []).map(t => [t.id, isEst(t) ? -t.amount : (t.type === "INCOME" ? t.amount : -t.amount)]));

    for (const id of selectedIds) {
      if (txMap.has(id)) {
        sum += txMap.get(id)!;
      } else if (purchaseMap.has(id)) {
        sum += purchaseMap.get(id)!;
      }
    }
    return sum;
  }, [cardData, selectedIds]);

  const loadData = async () => {
    if (!cardId) return;
    setLoading(true);
    try {
      const [data, overview] = await Promise.all([
        getCardDataById(cardId, selectedMonth, selectedYear),
        getAllCardsOverview(selectedMonth, selectedYear).catch(() => []),
      ]);
      if (data && data.walletType !== "CREDIT_CARD" && data.walletType !== "TICKET") {
        router.replace(`/contas/${data.walletId}`);
        return;
      }
      setCardData(data || null);
      if (overview && Array.isArray(overview)) {
        const checking = overview
          .filter((c: any) => c.walletType === "CONTA_CORRENTE")
          .map((c: any) => ({
            id: c.id,
            title: c.title,
            bankName: c.bankName,
            saldoAtual: Number(c.saldoAtual ?? c.currentRealBalance ?? c.finalBalance ?? 0),
          }));
        setCheckingWallets(checking);
        const credits = overview
          .filter((c: any) => c.walletType === "CREDIT_CARD")
          .map((c: any) => ({
            id: c.id,
            title: c.title,
            bankName: c.bankName,
            diaFechamento: c.diaFechamento,
            diaVencimento: c.vencimento,
          }));
        setCreditCardsList(credits);
      }
    } catch (err) {
      console.error("Erro ao carregar dados do cartão:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    setFormCargaMonth(selectedMonth);
    setFormCargaYear(selectedYear);
    setShowAllBankMovements(false);
  }, [cardId, selectedMonth, selectedYear]);

  if (loading) {
    return (
      <div className="p-4 sm:p-6 md:p-10 max-w-6xl mx-auto flex flex-col gap-6 animate-pulse select-none">
        <div className="h-8 bg-slate-200 dark:bg-zinc-800 rounded-lg w-48" />
        <div className="h-44 bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08]" />
        <div className="h-64 bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08]" />
      </div>
    );
  }

  if (!cardData) {
    return (
      <div className="p-6 md:p-10 max-w-6xl mx-auto flex flex-col items-center justify-center gap-4 text-center py-20">
        <div className="w-16 h-16 rounded-2xl bg-amber-500/10 flex items-center justify-center border border-amber-500/20">
          <AlertCircle className="w-8 h-8 text-amber-500" />
        </div>
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Conta ou Cartão não encontrado</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
            Este item pode ter sido excluído ou você não possui permissão para acessá-lo com este usuário.
          </p>
        </div>
        <div className="flex items-center gap-3 mt-2">
          <button
            onClick={() => router.push("/despesas")}
            className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-sm shadow-indigo-500/20"
          >
            Voltar para Despesas & Contas
          </button>
          <button
            onClick={() => router.push("/dashboard")}
            className="px-4 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-bold transition-all border border-slate-200 dark:border-slate-700"
          >
            Ir para o Dashboard
          </button>
        </div>
      </div>
    );
  }

  const isCredit = cardData.walletType === "CREDIT_CARD";
  const isTicket = cardData.walletType === "TICKET";
  const isBank = !isCredit && !isTicket;

  const openBankMovementModal = (tipo: "ENTRADA" | "SAIDA" = "ENTRADA") => {
    setBankMovEditingId(null);
    setBankMovTipo(tipo);
    setBankMovDesc("");
    setBankMovValor("");
    const now = new Date();
    const curYear = selectedYear;
    const curMonth = curYear === now.getFullYear() 
      ? String(now.getMonth() + 1).padStart(2, "0")
      : "01";
    const curDay = curYear === now.getFullYear() 
      ? String(Math.min(now.getDate(), 28)).padStart(2, "0")
      : "01";
    setBankMovData(`${curYear}-${curMonth}-${curDay}`);
    setBankMovTipoLancamento(tipo === "ENTRADA" ? "SALARIO" : "BOLETO");
    setBankMovModalOpen(true);
  };

  const openBankMovementEdit = (tx: any) => {
    setBankMovEditingId(tx.id);
    const tipo: "ENTRADA" | "SAIDA" = tx.type === "INCOME" ? "ENTRADA" : "SAIDA";
    setBankMovTipo(tipo);
    setBankMovDesc(tx.description || "");
    setBankMovValor(tx.amount || "");
    const d = ((tx.purchaseDate || tx.date || "").split("T")[0]) || new Date().toISOString().split("T")[0];
    setBankMovData(d);
    
    const pm = ((tx.tags || (tx as any).paymentMethod) || "").toUpperCase();
    if (tipo === "ENTRADA") {
      if (pm.includes("SALARIO")) {
        setBankMovTipoLancamento("SALARIO");
      } else if (pm.includes("INJECAO")) {
        setBankMovTipoLancamento("INJECAO");
      } else {
        setBankMovTipoLancamento("PIX_RECEBIDO");
      }
    } else {
      if (pm.includes("DEBITO_AUTOMATICO")) {
        setBankMovTipoLancamento("DEBITO_AUTOMATICO");
      } else if (pm.includes("PIX")) {
        setBankMovTipoLancamento("PIX_ENVIADO");
      } else if (pm.includes("FATURA_CARTAO")) {
        setBankMovTipoLancamento("FATURA_CARTAO");
      } else if (pm.includes("SAQUE")) {
        setBankMovTipoLancamento("SAQUE");
      } else {
        setBankMovTipoLancamento("BOLETO");
      }
    }
    setBankMovModalOpen(true);
  };

  const handleSalvarMovimentacao = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cardData || bankMovValor === "" || Number(bankMovValor) <= 0 || !bankMovDesc.trim() || !bankMovData) {
      showAlert("Por favor, preencha todos os campos corretamente.", { variant: "warning" });
      return;
    }
    setBankMovSaving(true);
    try {
      if (bankMovEditingId) {
        const updated = await updateBankAccountMovementAction({
          transactionId: bankMovEditingId,
          type: bankMovTipo,
          description: bankMovDesc.trim(),
          amount: Number(bankMovValor),
          dateStr: bankMovData,
          movementType: bankMovTipoLancamento
        });
        if (updated) {
          setCardData(prev => {
            if (!prev) return prev;
            const updatedAll = (prev.allTransactions || []).map(t => {
              if (t.id === updated.id) {
                return {
                  ...t,
                  description: updated.description,
                  amount: updated.amount,
                  type: updated.type,
                  date: updated.date,
                  purchaseDate: updated.purchaseDate,
                  paymentDate: updated.paymentDate,
                  dueDate: updated.dueDate,
                  competenceDate: updated.competenceDate,
                  competenceMonth: updated.competenceMonth,
                  competenceYear: updated.competenceYear,
                  paymentMethod: updated.paymentMethod,
                  tags: updated.tags,
                };
              }
              return t;
            });
            return { ...prev, allTransactions: updatedAll };
          });
        }
        showAlert("Lançamento atualizado com sucesso!", { variant: "success" });
      } else {
        await createBankAccountMovementAction({
          walletId: cardData.walletId,
          type: bankMovTipo,
          description: bankMovDesc.trim(),
          amount: Number(bankMovValor),
          dateStr: bankMovData,
          movementType: bankMovTipoLancamento
        });
        showAlert("Lançamento registrado com sucesso!", { variant: "success" });
      }
      setBankMovModalOpen(false);
      router.refresh();
      await loadData();
    } catch (err) {
      console.error("Erro ao salvar movimentação:", err);
      showAlert("Erro ao salvar movimentação na conta.", { variant: "error" });
    } finally {
      setBankMovSaving(false);
    }
  };

  const handleDuplicateBankMovement = async (tx: any) => {
    setDuplicatingMovementId(tx.id);
    try {
      const res = await duplicateBankMovementToNextMonthAction(tx.id);
      await loadData();
      if (res.alreadyExists) {
        showAlert(`Esta despesa já havia sido duplicada para ${res.newMonthLabel}.`, { variant: "info" });
      } else {
        showAlert(`Despesa "${tx.description}" duplicada para ${res.newMonthLabel}!`, { variant: "success" });
      }
    } catch (err: any) {
      console.error("Erro ao duplicar lançamento:", err);
      showAlert(err?.message || "Erro ao duplicar despesa para o próximo mês.", { variant: "error" });
    } finally {
      setDuplicatingMovementId(null);
    }
  };

  const getMovementTypeBadge = (t: any) => {
    const pm = ((t.tags || (t as any).paymentMethod) || "").toUpperCase();
    const isIncome = t.type === "INCOME";

    if (isIncome) {
      if (pm.includes("SALARIO")) {
        return { label: "Salário", color: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20" };
      }
      if (pm.includes("INJECAO")) {
        return { label: "Injeção / Saldo", color: "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20" };
      }
      if (pm.includes("PIX")) {
        return { label: "Pix Recebido", color: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20" };
      }
      const desc = (t.description || "").toLowerCase();
      if (desc.includes("salário") || desc.includes("salario")) {
        return { label: "Salário", color: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20" };
      }
      if (desc.includes("injeção") || desc.includes("injecao") || desc.includes("aporte") || desc.includes("saldo")) {
        return { label: "Injeção / Saldo", color: "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20" };
      }
      return { label: "Pix Recebido", color: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20" };
    } else {
      if (pm.includes("DEBITO_AUTOMATICO") || pm.includes("FORMA:DEBITO_AUTOMATICO")) {
        return { label: "Débito Automático", color: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border-cyan-500/20" };
      }
      if (pm.includes("PIX") || pm.includes("FORMA:PIX")) {
        return { label: "Pix Enviado", color: "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20" };
      }
      if (pm.includes("FATURA_CARTAO")) {
        return { label: "Fatura de Cartão", color: "bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20" };
      }
      if (pm.includes("SAQUE")) {
        return { label: "Saque", color: "bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20" };
      }
      if (pm.includes("BOLETO")) {
        return { label: "Boleto", color: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20" };
      }
      const desc = (t.description || "").toLowerCase();
      if (desc.includes("débito automático") || desc.includes("debito automatico")) {
        return { label: "Débito Automático", color: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border-cyan-500/20" };
      }
      if (desc.includes("pix") || desc.includes("transferência") || desc.includes("transferencia")) {
        return { label: "Pix Enviado", color: "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20" };
      }
      if (desc.includes("fatura") || desc.includes("cartão") || desc.includes("cartao")) {
        return { label: "Fatura de Cartão", color: "bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20" };
      }
      if (desc.includes("saque") || desc.includes("retirada")) {
        return { label: "Saque", color: "bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20" };
      }
      if (desc.includes("boleto") || desc.includes("luz") || desc.includes("água") || desc.includes("agua") || desc.includes("internet")) {
        return { label: "Boleto", color: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20" };
      }
      return { label: "Pix Enviado", color: "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20" };
    }
  };

  // Cálculos do Ticket
  const purchasesList = (cardData.purchases || []).filter(p => (p as any).source !== "RECURRING_PROJECTION");
  const totalUtilizadoTicket = purchasesList.reduce((acc, p) => acc + (p?.amount || 0), 0);
  const saldoDisponivelTicket = cardData.initialBalance || 0;
  const saldoAtualTicket      = saldoDisponivelTicket - totalUtilizadoTicket;

  const usagePctTicket = saldoDisponivelTicket > 0 ? Math.min(100, Math.round((totalUtilizadoTicket / saldoDisponivelTicket) * 100)) : 0;
  const remainingPctTicket = 100 - usagePctTicket;

  // Handlers
  const handleLimitSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cardData || formLimit.trim() === "") return;
    const val = parseCurrencyInput(formLimit);
    if (isNaN(val) || val < 0) {
      showAlert("Informe um limite válido.", { variant: "warning" });
      return;
    }
    try {
      await saveCardLimit(cardData.walletId, val);
      setCardData(prev => prev ? { ...prev, creditLimit: val } : null);
      setModalType(null);
      setFormLimit("");
      showAlert("Limite do cartão atualizado com sucesso!", { variant: "success" });
    } catch (err) {
      console.error(err);
      showAlert("Erro ao salvar limite do cartão.", { variant: "error" });
    }
  };

  const handleAddCarga = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formCarga === "" || isNaN(Number(formCarga)) || !cardData) return;
    const val = Number(formCarga);
    if (val <= 0) return;
    try {
      const targetYear = formCargaYear || selectedYear;
      const targetMonth = formCargaMonth || selectedMonth;
      const dateToUse = `${targetYear}-${String(targetMonth).padStart(2, "0")}-01`;
      const originLabels: Record<string, string> = {
        SALARIO: "Injeção de Capital / Salário",
        RECARGA: "Recarga de Saldo",
        FREELANCE: "Renda Extra / Freelance",
        INVESTIMENTO: "Resgate de Investimento",
        APORTE: "Outra Fonte / Aporte Direto",
        ROLLOVER: "Saldo do Mês Anterior"
      };
      const labelText = originLabels[formCargaOrigin] || "Aporte / Injeção de Saldo";
      const originLabel = labelText;
      const catName = labelText;

      await createRevenueAction(
        originLabel,
        val,
        dateToUse,
        cardData.walletId,
        "COMPLETED",
        dateToUse,
        catName
      );
      await loadData();
      setModalType(null);
      setFormCarga("");
      showAlert("Saldo/Entrada adicionado com sucesso!", { variant: "success" });
    } catch (err) {
      console.error(err);
      showAlert("Erro ao adicionar saldo/entrada.", { variant: "error" });
    }
  };

  const handleRemoveCarga = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formCarga === "" || isNaN(Number(formCarga)) || !cardData) return;
    const val = Number(formCarga);
    if (val <= 0) return;
    try {
      await removeTicketCarga(cardData.walletId, val);
      await loadData();
      setModalType(null);
      setFormCarga("");
    } catch (err) {
      console.error(err);
      showAlert("Erro ao remover carga.", { variant: "error" });
    }
  };

  const handleSetCarga = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formCarga === "" || isNaN(Number(formCarga)) || !cardData) return;
    const val = Number(formCarga);
    if (val < 0) return;
    try {
      await saveTicketCarga(cardData.walletId, val);
      await loadData();
      setModalType(null);
      setFormCarga("");
    } catch (err) {
      console.error(err);
      showAlert("Erro ao redefinir saldo total.", { variant: "error" });
    }
  };

  const openDatesModal = () => {
    if (!cardData) return;
    setFormDiaFechamento(cardData.diaFechamento || 1);
    setFormVencimento(cardData.vencimento || 10);
    setModalType("dates");
  };

  const handleDatesSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cardData) return;
    const fech = Number(formDiaFechamento);
    const venc = Number(formVencimento);
    if (fech < 1 || fech > 31 || venc < 1 || venc > 31) {
      showAlert("Por favor insira dias válidos entre 1 e 31.", { variant: "warning" });
      return;
    }
    try {
      await saveCardDates(cardData.walletId, fech, venc);
      await loadData();
      setModalType(null);
    } catch (err) {
      console.error(err);
      showAlert("Erro ao salvar datas do cartão.", { variant: "error" });
    }
  };

  const togglePaymentStatus = async (id: string) => {
    setTogglingId(id);
    // Atualização otimista imediata no estado local
    setCardData(prev => {
      if (!prev) return prev;
      const updateList = (items: any[]) =>
        items.map(item => {
          if (item.id === id) {
            const curStatus = (item.status || "PENDING").toUpperCase();
            const nextStatus = curStatus === "PENDING" ? "COMPLETED" : "PENDING";
            return { ...item, status: nextStatus, isPaid: nextStatus === "COMPLETED" };
          }
          return item;
        });
      return {
        ...prev,
        purchases: updateList(prev.purchases || []),
        allTransactions: updateList(prev.allTransactions || []),
      };
    });

    try {
      await toggleTransactionStatusAction(id);
      await loadData();
    } catch (err) {
      console.error("Erro ao alternar status do pagamento:", err);
      showAlert("Erro ao alternar status do pagamento.", { variant: "error" });
      await loadData();
    } finally {
      setTogglingId(null);
    }
  };
  
  // Helper para obter Ano e Mês de AAAA-MM-DD
  const getYearMonth = (dateStr: string) => {
    if (!dateStr) return { year: 0, month: 0 };
    const clean = dateStr.split("T")[0];
    const parts = clean.split("-");
    return { year: Number(parts[0]) || 0, month: Number(parts[1]) || 0 };
  };

  const getTransactionDisplayYearMonth = (item: any) => {
    if (!item) return { year: 0, month: 0 };
    if (isCredit) {
      return getTransactionCompetence(item, cardData?.diaFechamento ?? 1, cardData?.vencimento ?? 10);
    }
    const ref = item.purchaseDate || item.date || item.competenceDate;
    return getYearMonth(ref);
  };

  const getCompetenceYearMonth = (item: any) => {
    if (!item) return { year: 0, month: 0 };
    if (isCredit) {
      return getTransactionCompetence(item, cardData?.diaFechamento ?? 1, cardData?.vencimento ?? 10);
    }
    const ref = item.purchaseDate || item.date || item.competenceDate;
    return getYearMonth(ref);
  };

  // 1. Assinaturas & Recorrências (Mês Atual por Competência)
  const subscriptionPurchases = purchasesList.filter((p) => {
    if (!p) return false;
    const { year, month } = getCompetenceYearMonth(p);
    const isSub = !!(p.isRecurring || (p.tags && p.tags.toLowerCase().includes("assinatura")));
    return year === selectedYear && month === selectedMonth && isSub;
  });

  // 2. Compras À Vista (Mês Atual por Competência - Exclui parceladas e assinaturas)
  const vistaPurchases = purchasesList.filter((p) => {
    if (!p || p.type !== "vista") return false;
    const { year, month } = getCompetenceYearMonth(p);
    const isSub = !!(p.isRecurring || (p.tags && p.tags.toLowerCase().includes("assinatura")));
    return year === selectedYear && month === selectedMonth && !isSub;
  });

  // 3. Lançamentos Parcelados (filtrados estritamente pelo mês/ano de competência)
  const selectedAbsolute = selectedYear * 12 + (selectedMonth - 1);

  const parceladoPurchasesProcessed = purchasesList
    .filter((p) => {
      if (!p || p.type !== "parcelado") return false;
      const { year, month } = getCompetenceYearMonth(p);
      return year === selectedYear && month === selectedMonth;
    })
    .map((p) => {
      let currInst = p.currentInstallment;
      const totalInst = p.installmentsCount || 1;

      if (!currInst || isNaN(currInst)) {
        const match = p.description.match(/\((\d+)\/(\d+)\)/);
        if (match) {
          currInst = Number(match[1]);
        } else {
          currInst = 1;
        }
      }

      const remainingCount = Math.max(1, totalInst - currInst + 1);
      const remainingDebt = remainingCount * (p.amount || 0);

      return {
        ...p,
        currentInstallment: currInst,
        installmentsCount: totalInst,
        remainingDebt,
      };
    });

  // Cálculos financeiros (Item estornado/cancelado é neutro: não adiciona ao total a pagar)
  const isEstornoTx = (p: any) => Boolean((p as any).isEstorno || (p as any).tipo === "ESTORNO" || (p.tags && String(p.tags).toLowerCase().includes("estorno")));
  const saldoAssinaturas = subscriptionPurchases.reduce((sum, p) => isEstornoTx(p) ? sum : sum + (p.amount || 0), 0);
  const saldoVista = vistaPurchases.reduce((sum, p) => isEstornoTx(p) ? sum : sum + (p.amount || 0), 0);
  const totalParceladoMes = parceladoPurchasesProcessed.reduce((sum, p) => isEstornoTx(p) ? sum : sum + (p.amount || 0), 0);
  const dividaParcelada = parceladoPurchasesProcessed.reduce((sum, p) => isEstornoTx(p) ? sum : sum + (p.remainingDebt || 0), 0);

  // Para Cartão de Crédito - Fatura do Mês (Assinaturas + À vista + Parcelas do mês)
  const impactoMes = saldoAssinaturas + saldoVista + totalParceladoMes;
  
  // Recomposição de Limite Disponível (Global e Cumulativo):
  const paidInvoiceKeys = new Set<string>();
  if (cardData && (cardData as any).allPaidInvoices) {
    ((cardData as any).allPaidInvoices as Array<{ month: number; year: number }>).forEach(p => {
      paidInvoiceKeys.add(`${p.month}-${p.year}`);
    });
  }
  if ((cardData as any)?.isPaid) {
    paidInvoiceKeys.add(`${selectedMonth}-${selectedYear}`);
  }

  // ── GESTÃO DE LIMITE COMPROMETIDO REAL (CARTÕES DE CRÉDITO) ──
  // 1. Limite Total contratado
  const creditLimit = cardData.creditLimit || 0;
  // 2. Fatura Corrente (Gastos do ciclo aberto do mês atual)
  const isInvoicePaid = !!(cardData as any).isPaid;
  const faturaCorrente = isInvoicePaid ? 0 : impactoMes;
  // 3. Faturas Futuras (Parcelas a Vencer nos meses seguintes D+30, D+60...)
  const faturasFuturas = purchasesList
    .filter((p) => {
      if (!p || !p.amount) return false;
      const { year: pYear, month: pMonth } = getCompetenceYearMonth(p);
      const isFuture = (pYear * 12 + pMonth) > (selectedYear * 12 + selectedMonth);
      const isPaid = paidInvoiceKeys.has(`${pMonth}-${pYear}`);
      return isFuture && !isPaid;
    })
    .reduce((sum, p) => isEstornoTx(p) ? sum : sum + (p.amount || 0), 0);
  // 4. Limite Real Disponível = Limite Total - (Fatura Corrente + Faturas Futuras)
  const totalComprometidoReal = faturaCorrente + faturasFuturas;
  const limitAvailable = Math.min(creditLimit, Math.max(0, creditLimit - totalComprometidoReal));
  const usagePct = creditLimit > 0 ? Math.min(100, Math.round((totalComprometidoReal / creditLimit) * 100)) : 0;

  // Para Ticket Alimentação / Benefício / Conta Corrente com Rollover
  const filteredMonthExpenses = purchasesList.filter(p => {
    if (!p) return false;
    const { year, month } = getCompetenceYearMonth(p);
    return year === selectedYear && month === selectedMonth;
  });

  // carryoverBalance = apenas transações de meses anteriores (0 no primeiro mês de uso)
  const carryoverBalance = cardData.balanceInfo != null ? cardData.balanceInfo.carryoverBalance : 0;
  const openingBalance   = cardData.balanceInfo?.initialBalance ?? (cardData.initialBalance || 0);
  const previousBalance  = cardData.balanceInfo?.previousBalance ?? (openingBalance + carryoverBalance);
  const monthIncome      = cardData.balanceInfo?.monthIncome ?? 0;
  const isIncomeReceived = (t: any) => {
    if (!t) return false;
    const st = String(t.status || "").trim().toUpperCase();
    if (st === "PENDING" || st === "PENDENTE") return false;
    return st === "RECEBIDO" || st === "COMPLETED" || st === "PAID" || st === "PAGO" || Boolean(t.isReceived || t.isPaid);
  };

  const totalEntradasRecebidas = (cardData.allTransactions || [])
    .filter(t => t && t.type === "INCOME" && (t as any).source !== "RECURRING_PROJECTION")
    .filter(t => {
      if (!t) return false;
      const { year, month } = getTransactionDisplayYearMonth(t);
      return year === selectedYear && month === selectedMonth && isIncomeReceived(t);
    })
    .reduce((s, t) => s + (t.amount || 0), 0);

  const totalEntradasMes = totalEntradasRecebidas;

  // Cálculo de Total Pago e Total Não Pago (despesas do mês)
  const monthExpenseTransactions = (cardData.allTransactions || [])
    .filter(t => t && t.type === "EXPENSE" && (t as any).source !== "RECURRING_PROJECTION")
    .filter(t => {
      if (!t) return false;
      const { year, month } = getTransactionDisplayYearMonth(t);
      return year === selectedYear && month === selectedMonth;
    });
  const totalPago    = monthExpenseTransactions.filter(t => t.status !== "PENDING").reduce((s, t) => s + (t.amount || 0), 0);
  const totalNaoPago = monthExpenseTransactions.filter(t => t.status === "PENDING").reduce((s, t) => s + (t.amount || 0), 0);
  const totalDespesasExtrato = isBank ? totalPago : (totalPago + totalNaoPago);

  // Competência do Mês Seguinte (+1)
  const nextDate = new Date(selectedYear, selectedMonth, 1); // mês seguinte
  const nextCompMonth = nextDate.getMonth() + 1;
  const nextCompYear = nextDate.getFullYear();
  const nextMonthLabel = nextDate.toLocaleDateString("pt-BR", { month: "short", year: "numeric" }); // ex: "out/2026"

  const nextMonthPendingExpenses = (cardData.allTransactions || [])
    .filter(t => t && t.type === "EXPENSE" && (t as any).source !== "RECURRING_PROJECTION")
    .filter(t => {
      if (!t || t.status !== "PENDING") return false;
      const { year, month } = getTransactionDisplayYearMonth(t);
      return year === nextCompYear && month === nextCompMonth;
    });
  const totalPendenteProximoMes = nextMonthPendingExpenses.reduce((s, t) => s + (t.amount || 0), 0);

  const totalGastosMes = totalDespesasExtrato > 0
    ? totalDespesasExtrato
    : (cardData.balanceInfo?.monthExpense ?? filteredMonthExpenses.reduce((sum, p) => sum + (p.amount || 0), 0));

  // Total disponível = Saldo acumulado anterior + Receitas do mês atual
  const totalAvailable   = cardData.balanceInfo?.totalAvailable ?? (previousBalance + monthIncome);
  // Saldo final = Total disponível - Despesas do mês
  const saldoAtualCalculado = isBank
    ? (cardData.balanceInfo?.currentRealBalance ?? cardData.balanceInfo?.finalBalance ?? (totalAvailable - totalGastosMes))
    : (cardData.balanceInfo?.finalBalance ?? (totalAvailable - totalGastosMes));

  // Cálculos do Resumo Anual para Conta Bancária (01/01 a 31/12)
  const bankYearTransactions = (cardData.allTransactions || []).filter((t) => {
    if ((t as any).source === "RECURRING_PROJECTION") return false;
    if (isBank && t.status === "PENDING") return false;
    const { year } = getTransactionDisplayYearMonth(t);
    return year === selectedYear;
  });

  const totalEntradasAno = bankYearTransactions
    .filter((t) => t.type === "INCOME")
    .reduce((s, t) => s + (t.amount || 0), 0);

  const totalSaidasAno = bankYearTransactions
    .filter((t) => t.type === "EXPENSE")
    .reduce((s, t) => s + (t.amount || 0), 0);

  const balancoAno = totalEntradasAno - totalSaidasAno;
  const entradasCountAno = bankYearTransactions.filter((t) => t.type === "INCOME").length;
  const saidasCountAno = bankYearTransactions.filter((t) => t.type === "EXPENSE").length;

  const ticketUsagePct = totalAvailable > 0 ? Math.min(100, Math.round((totalGastosMes / totalAvailable) * 100)) : 0;
  const ticketRemainingPct = 100 - ticketUsagePct;

  // Lógica de exibição do card Saldo Inicial:
  // Se o mês for anterior a Julho (ou não houver saldo de abertura nem histórico acumulado de meses anteriores), o card fica oculto.
  const isPriorToJuly = selectedYear < 2026 || (selectedYear === 2026 && selectedMonth < 7);
  const hasInitialBalance = openingBalance > 0 || carryoverBalance > 0;
  const showSaldoInicial = !isPriorToJuly && hasInitialBalance;

  const openEditModal = (p: any) => {
    const original = purchasesList.find(item => item.id === p.id) || (cardData?.allTransactions || []).find(item => item.id === p.id);
    if (!original) return;
    if (isCredit) {
      setCreditTxToEdit({
        id: original.id,
        description: original.description,
        amount: original.amount,
        category: original.category,
        purchaseDate: (original as any).purchaseDate || original.date,
        date: original.date,
        walletId: cardData.walletId,
        walletName: cardData.title,
        installmentsCount: (original as any).installmentsCount,
        currentInstallment: (original as any).currentInstallment,
        installmentGroupId: (original as any).installmentGroupId || undefined,
        isEstorno: (original as any).isEstorno,
        tags: original.tags || undefined,
        tipo: (original as any).tipo,
      });
      setCreditEditModalOpen(true);
      return;
    }
    setSelectedPurchase(original as any);
    setModalType("edit");
  };

  const handleDelete = async (cascadeAll = false) => {
    if (!selectedPurchase) return;
    setIsDeletingPurchase(true);
    try {
      const shouldCascade = cascadeAll;

      const res = await deleteCardPurchase(selectedPurchase.id, { cascadeAllInstallments: shouldCascade });
      if (res && res.success === false) {
        throw new Error(res.error || "Erro ao excluir lançamento.");
      }
      await loadData();
      setModalType(null);
      if (shouldCascade && (res as any).deletedCount && (res as any).deletedCount > 1) {
        showAlert(
          `Todas as ${(res as any).deletedCount} parcelas foram excluídas com sucesso de todas as faturas e o limite foi recalculado!`,
          { variant: "success" }
        );
      } else {
        showAlert("Lançamento excluído com sucesso!", { variant: "success" });
      }
    } catch (err: any) {
      console.error(err);
      showAlert(err?.message || "Erro ao excluir lançamento.", { variant: "error" });
    } finally {
      setIsDeletingPurchase(false);
    }
  };

  const handleBatchDelete = async () => {
    if (selectedIds.length === 0) return;
    setDeletingBatch(true);
    try {
      const count = selectedIds.length;
      const res = await deleteBatchPurchasesAction(selectedIds);
      if (res && res.success === false) {
        throw new Error(res.error || "Erro ao excluir despesas selecionadas.");
      }
      await loadData();
      setSelectedIds([]);
      setSelectionMode(false);
      setBatchDeleteModalOpen(false);
      showAlert(`${count} ${count === 1 ? "despesa excluída" : "despesas excluídas"} com sucesso!`, { variant: "success" });
    } catch (err: any) {
      console.error(err);
      showAlert(err?.message || "Erro ao excluir despesas selecionadas.", { variant: "error" });
    } finally {
      setDeletingBatch(false);
    }
  };

  const nextMonthNum = selectedMonth === 12 ? 1 : selectedMonth + 1;
  const nextYearNum = selectedMonth === 12 ? selectedYear + 1 : selectedYear;
  const nextMonthName = getMonthName(nextMonthNum);

  const handleDuplicateBatchToNextMonth = async () => {
    if (selectedIds.length === 0 || duplicatingBatch) return;
    setDuplicatingBatch(true);
    try {
      const res = await duplicateBatchExpensesToNextMonthAction(selectedIds, selectedMonth, selectedYear);
      setSelectedIds([]);
      setBatchActionsModalOpen(false);
      await loadData();
      showAlert(
        `${res.count} ${res.count === 1 ? "despesa replicada" : "despesas replicadas"} para ${res.newMonthLabel || `${nextMonthName}/${nextYearNum}`}`,
        { variant: "success" }
      );
    } catch (err) {
      console.error("Erro ao replicar despesas:", err);
      showAlert("Erro ao replicar despesas para o próximo mês.", { variant: "error" });
    } finally {
      setDuplicatingBatch(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 md:p-10 max-w-6xl mx-auto flex flex-col gap-6 md:gap-8 select-none relative">
      
      {/* ── Voltar & Header ─────────────────────────────────────────────────── */}
      <div className="flex flex-col gap-2">
        <Link
          href={isBank ? "/contas" : "/cartoes"}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 w-fit transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> {isBank ? "Voltar para Contas" : "Voltar para Cartões de Crédito"}
        </Link>
        <PeriodHeader
          mode={isBank ? "annual" : "monthly"}
          title={isBank ? (cardData.title.toLowerCase().includes("conta") ? cardData.title : `${cardData.bankName || cardData.title} — Conta Corrente`) : cardData.title}
          tagline={isBank ? undefined : `Gerencie as movimentações e extrato de ${cardData.title}`}
        />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-1 text-xs text-slate-500 dark:text-zinc-400">
          {isCredit && (() => {
            const statusInfo = getInvoiceStatusInfo(
              impactoMes,
              !!(cardData as any).isPaid,
              !!(cardData as any).isPast,
              (cardData as any).vencimentoStr
            );

            const dotClass =
              statusInfo.status === "paga"
                ? "bg-emerald-500"
                : statusInfo.status === "vencida"
                ? "bg-rose-500"
                : statusInfo.status === "zerada"
                ? "bg-slate-400"
                : "bg-amber-500";

            const label =
              statusInfo.status === "zerada"
                ? "Sem fatura pendente"
                : statusInfo.status === "paga"
                ? "Fatura paga"
                : statusInfo.status === "vencida"
                ? "Fatura vencida"
                : "Aguardando pagamento";

            return (
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-zinc-200">
                <span className={`w-1.5 h-1.5 rounded-full ${dotClass}`} />
                {label}
              </span>
            );
          })()}
          {isCredit && (
            <>
              <span>
                Fecha <strong className="font-medium text-slate-700 dark:text-zinc-200 tabular-nums">dia {String(cardData.diaFechamento || 1).padStart(2, "0")}</strong>
              </span>
              <span>
                Melhor compra <strong className="font-medium text-emerald-600 dark:text-emerald-400 tabular-nums">dia {String(cardData.melhorDiaCompra || (((cardData.diaFechamento || 1) % 31) + 1)).padStart(2, "0")}</strong>
              </span>
              <span>
                Vence <strong className="font-medium text-slate-700 dark:text-zinc-200 tabular-nums">dia {String(cardData.vencimento || 10).padStart(2, "0")}</strong>
              </span>
            </>
          )}
          {!isBank && cardData.holder && (
            <span>
              Titular: <strong className="font-medium text-slate-700 dark:text-zinc-200">{cardData.holder}</strong>
            </span>
          )}
          {!isBank && cardData.agencia && (
            <span>
              Agência: <strong className="font-medium text-slate-700 dark:text-zinc-200 tabular-nums">{cardData.agencia}</strong>
            </span>
          )}
          {!isBank && cardData.conta && (
            <span>
              Conta: <strong className="font-medium text-slate-700 dark:text-zinc-200 tabular-nums">{cardData.conta}</strong>
            </span>
          )}
        </div>
      </div>

      {/* ── Ações no Topo (Hierarquia limpa: 1 CTA principal + ações secundárias discretas) ── */}
      <div className="flex flex-col sm:flex-row flex-wrap justify-end gap-2 -mt-2 w-full sm:w-auto">
        {isCredit ? (
          <>
            <button
              onClick={() => {
                setFormLimit(cardData.creditLimit ? cardData.creditLimit.toFixed(2).replace(".", ",") : "");
                setModalType("limit");
              }}
              className="w-full sm:w-auto px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 dark:bg-zinc-900 dark:hover:bg-zinc-800 dark:text-zinc-200 dark:border-white/[0.1] text-xs font-medium rounded-md transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-400" />
              Ajustar limite
            </button>

            <button
              onClick={openDatesModal}
              className="w-full sm:w-auto px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 dark:bg-zinc-900 dark:hover:bg-zinc-800 dark:text-zinc-200 dark:border-white/[0.1] text-xs font-medium rounded-md transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-400" />
              Ajustar datas
            </button>

            {isInvoicePaid ? (
              <button
                onClick={async () => {
                  if (!cardData) return;
                  const confirmed = await showConfirm(
                    `Deseja desfazer o pagamento da fatura de ${getMonthName(selectedMonth)}/${selectedYear} (${brl(impactoMes)})? O débito bancário vinculado (se houver) também será revertido.`,
                    {
                      title: "Desfazer pagamento da fatura",
                      variant: "warning",
                      confirmText: "Sim, desfazer",
                      cancelText: "Manter paga",
                    }
                  );
                  if (!confirmed) return;
                  try {
                    await undoCardInvoicePaymentAction(cardData.walletId, selectedMonth, selectedYear);
                    await loadData();
                    router.refresh();
                    showAlert("Pagamento de fatura desfeito com sucesso.", { variant: "info" });
                  } catch (err) {
                    console.error(err);
                    showAlert("Erro ao desfazer pagamento.", { variant: "error" });
                  }
                }}
                className="w-full sm:w-auto px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-emerald-700 dark:bg-zinc-900 dark:border-white/[0.1] dark:text-emerald-400 dark:hover:bg-zinc-800 text-xs font-medium rounded-md transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                title="Clique para desfazer pagamento da fatura"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                Fatura paga
              </button>
            ) : (
              <button
                disabled={impactoMes <= 0}
                onClick={() => {
                  setPaymentDate(new Date().toISOString().split("T")[0]);
                  setPayInvoiceModalOpen(true);
                }}
                className="w-full sm:w-auto px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 dark:bg-zinc-900 dark:border-white/[0.1] dark:text-zinc-200 dark:hover:bg-zinc-800 disabled:opacity-45 disabled:cursor-not-allowed text-xs font-medium rounded-md transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                Pagar fatura
              </button>
            )}

            <button
              onClick={() => setPurchaseModalOpen(true)}
              className="w-full sm:w-auto px-3.5 py-2 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-medium rounded-md transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Nova compra
            </button>
          </>
        ) : isBank ? null : (
          <div className="flex items-center gap-2">
            <div className="relative">
              <button 
                onClick={() => setActionDropdownOpen(!actionDropdownOpen)}
                className="w-full sm:w-auto px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-medium rounded-md transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Nova transação
                <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${actionDropdownOpen ? "rotate-180" : ""}`} />
              </button>

              {actionDropdownOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-zinc-900/70 backdrop-blur-md border border-slate-200/70 dark:border-white/[0.08] rounded-2xl shadow-2xl p-2 z-50 flex flex-col gap-1 animate-in fade-in zoom-in-95 duration-150">
                  <button
                    onClick={() => { setActionDropdownOpen(false); setPurchaseModalOpen(true); }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 text-xs font-bold text-slate-800 dark:text-slate-200 transition-colors text-left cursor-pointer"
                  >
                    <div className="w-7 h-7 rounded-lg bg-rose-500/10 text-rose-500 flex items-center justify-center shrink-0">
                      <Minus className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="block font-bold text-slate-900 dark:text-white">Lançar Despesa / Gasto</span>
                      <span className="block text-[10px] font-normal text-slate-400">Registrar saída</span>
                    </div>
                  </button>

                  <button
                    onClick={() => { setActionDropdownOpen(false); setFormCarga(""); setModalType("carga"); }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 text-xs font-bold text-slate-800 dark:text-slate-200 transition-colors text-left cursor-pointer"
                  >
                    <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
                      <Plus className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="block font-bold text-slate-900 dark:text-white">Adicionar Carga</span>
                      <span className="block text-[10px] font-normal text-slate-400">Injeção de benefício</span>
                    </div>
                  </button>

                  <button
                    onClick={() => { setActionDropdownOpen(false); setFormCarga(""); setModalType("cargaRemove"); }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 text-xs font-bold text-slate-800 dark:text-slate-200 transition-colors text-left cursor-pointer"
                  >
                    <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-500 flex items-center justify-center shrink-0">
                      <Settings className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="block font-bold text-slate-900 dark:text-white">Remover Carga</span>
                      <span className="block text-[10px] font-normal text-slate-400">Ajuste de saldo manual</span>
                    </div>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ── Visualização por Tipo de Cartão / Conta ─────────────────────────── */}

      {isCredit ? (
        // ── VISÃO PARA CARTÃO DE CRÉDITO (DARK THEME) ─────────────────────────────────────
        <div className="flex flex-col gap-6">
          
          {/* Componente de Gestão de Limite Comprometido Real com Barra Tri-color */}
          <CreditCardLimitBreakdown
            limiteTotal={creditLimit}
            faturaCorrente={faturaCorrente}
            faturasFuturas={faturasFuturas}
            isInvoicePaid={isInvoicePaid}
            cardTitle={cardData.title}
          />

          {/* EXTRATO CRONOLÓGICO — CARTÃO DE CRÉDITO */}
          {(() => {
            // Unifica todas as compras do mês em um único array
            type CreditEntry = {
              id: string;
              description: string;
              category: string;
              amount: number;
              tags?: string;
              isRecurring?: boolean;
              date: string;
              purchaseDate?: string;
              competenceDate?: string;
              status?: string;
              subtype: "vista" | "parcelado" | "assinatura";
              installmentLabel?: string;
              installmentsCount?: number;
              currentInstallment?: number;
              installmentGroupId?: string | null;
            };

            const allCreditEntries: CreditEntry[] = [
              ...vistaPurchases.map(p => ({
                ...p,
                status: p.status || "PENDING",
                subtype: "vista" as const,
                purchaseDate: (p as any).purchaseDate,
                competenceDate: (p as any).competenceDate
              })),
              ...subscriptionPurchases.map(p => ({
                ...p,
                status: p.status || "PENDING",
                subtype: "assinatura" as const,
                purchaseDate: (p as any).purchaseDate,
                competenceDate: (p as any).competenceDate
              })),
              ...parceladoPurchasesProcessed.map(p => ({
                ...p,
                status: p.status || "PENDING",
                subtype: "parcelado" as const,
                purchaseDate: (p as any).purchaseDate,
                competenceDate: (p as any).competenceDate,
                installmentLabel: `${p.currentInstallment}/${p.installmentsCount}`,
                installmentsCount: p.installmentsCount,
                currentInstallment: p.currentInstallment,
                installmentGroupId: p.installmentGroupId || (p as any).installmentGroupId || null,
              })),
            ];

            const isRecurringEntry = (e: CreditEntry) => Boolean(
              e.isRecurring ||
              e.subtype === "assinatura" ||
              (e.tags && (e.tags.toLowerCase().includes("assinatura") || e.tags.toLowerCase().includes("recorrente")))
            );

            const avulsasCount = allCreditEntries.filter(e => !isRecurringEntry(e)).length;
            const recorrentesCount = allCreditEntries.filter(e => isRecurringEntry(e)).length;
            const invoiceCategories = Array.from(new Set(allCreditEntries.map(e => e.category).filter(Boolean))).sort();

            const filtered = allCreditEntries
              .filter(entry => {
                if (recurrenceFilter === "single" && isRecurringEntry(entry)) return false;
                if (recurrenceFilter === "recurring" && !isRecurringEntry(entry)) return false;
                if (invoiceCategoryFilter !== "ALL" && entry.category !== invoiceCategoryFilter) return false;
                if (invoiceSearch.trim()) {
                  const q = invoiceSearch.toLowerCase().trim();
                  const matchDesc = (entry.description || "").toLowerCase().includes(q);
                  const matchCat = (entry.category || "").toLowerCase().includes(q);
                  if (!matchDesc && !matchCat) return false;
                }
                return true;
              })
              .sort((a, b) => {
                if (invoiceSortBy === "amount_desc") return b.amount - a.amount;
                if (invoiceSortBy === "amount_asc") return a.amount - b.amount;
                if (invoiceSortBy === "name_asc") return a.description.localeCompare(b.description, "pt-BR");
                const da = new Date((a.purchaseDate || a.competenceDate || a.date).split("T")[0]).getTime();
                const db = new Date((b.purchaseDate || b.competenceDate || b.date).split("T")[0]).getTime();
                return db - da;
              });

            const totalSaidasAtivas = allCreditEntries.reduce((s, e) => isEstornoTx(e) ? s : s + e.amount, 0);
            const totalFiltradoAtivo = filtered.reduce((s, e) => isEstornoTx(e) ? s : s + e.amount, 0);
            const hasInvoiceFilters = Boolean(
              invoiceSearch.trim() ||
              invoiceCategoryFilter !== "ALL" ||
              recurrenceFilter !== "all" ||
              invoiceSortBy !== "date_desc"
            );

            return (
              <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg overflow-hidden">
                {/* Header */}
                <div className="px-4 sm:px-5 py-4 flex flex-col gap-3 border-b border-slate-100 dark:border-white/[0.06]">
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                        Extrato da fatura ({filtered.length}{filtered.length !== allCreditEntries.length ? ` de ${allCreditEntries.length}` : ""})
                      </h3>
                      {filtered.length > 0 && (
                        <span className="text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                          · Total: <strong className="font-semibold text-slate-900 dark:text-zinc-100">{brl(totalFiltradoAtivo)}</strong>
                        </span>
                      )}
                    </div>

                    {/* Filtro de Recorrência */}
                    <div className="flex items-center gap-1 bg-slate-100 dark:bg-zinc-950 p-1 rounded-md border border-slate-200/80 dark:border-white/[0.08]">
                      <button type="button" onClick={() => setRecurrenceFilter("all")}
                        className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${ recurrenceFilter === "all" ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-100 shadow-2xs" : "text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200" }`}>
                        Todas <span className="text-[11px] opacity-65 ml-0.5 tabular-nums">{allCreditEntries.length}</span>
                      </button>
                      <button type="button" onClick={() => setRecurrenceFilter("single")}
                        className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${ recurrenceFilter === "single" ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-100 shadow-2xs" : "text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200" }`}>
                        Avulsas <span className="text-[11px] opacity-65 ml-0.5 tabular-nums">{avulsasCount}</span>
                      </button>
                      <button type="button" onClick={() => setRecurrenceFilter("recurring")}
                        className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${ recurrenceFilter === "recurring" ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-100 shadow-2xs" : "text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200" }`}>
                        Recorrentes <span className="text-[11px] opacity-65 ml-0.5 tabular-nums">{recorrentesCount}</span>
                      </button>
                    </div>
                  </div>

                  {/* Controles de Busca, Categoria, Ordenação e Seleção em Lote */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 min-w-[180px] sm:max-w-xs">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        placeholder="Buscar na fatura..."
                        value={invoiceSearch}
                        onChange={(e) => setInvoiceSearch(e.target.value)}
                        className="w-full pl-8 pr-7 py-1.5 text-xs bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] rounded-md text-slate-800 dark:text-zinc-200 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                      />
                      {invoiceSearch && (
                        <button
                          type="button"
                          onClick={() => setInvoiceSearch("")}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    <select
                      value={invoiceCategoryFilter}
                      onChange={(e) => setInvoiceCategoryFilter(e.target.value)}
                      className="py-1.5 pl-2.5 pr-7 text-xs bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] rounded-md text-slate-700 dark:text-zinc-200 focus:outline-none focus:border-slate-400 cursor-pointer transition-colors"
                    >
                      <option value="ALL">Todas as categorias</option>
                      {invoiceCategories.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>

                    <select
                      value={invoiceSortBy}
                      onChange={(e) => setInvoiceSortBy(e.target.value as any)}
                      className="py-1.5 pl-2.5 pr-7 text-xs bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] rounded-md text-slate-700 dark:text-zinc-200 focus:outline-none focus:border-slate-400 cursor-pointer transition-colors"
                    >
                      <option value="date_desc">Mais recentes</option>
                      <option value="amount_desc">Maior valor</option>
                      <option value="amount_asc">Menor valor</option>
                      <option value="name_asc">Descrição (A–Z)</option>
                    </select>

                    {filtered.length > 0 && (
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
                            : "bg-white dark:bg-zinc-950 text-slate-700 dark:text-zinc-200 border-slate-200 dark:border-white/[0.1] hover:bg-slate-50 dark:hover:bg-zinc-800"
                        }`}
                      >
                        <ListChecks className="w-3.5 h-3.5" />
                        <span>{selectionMode ? "Sair da seleção" : "Selecionar várias"}</span>
                      </button>
                    )}

                    {hasInvoiceFilters && (
                      <button
                        type="button"
                        onClick={() => {
                          setInvoiceSearch("");
                          setInvoiceCategoryFilter("ALL");
                          setRecurrenceFilter("all");
                          setInvoiceSortBy("date_desc");
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200 px-2.5 py-1.5 rounded-md bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 transition-colors cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                        Limpar
                      </button>
                    )}
                  </div>
                </div>

                {/* Tabela Estruturada de Fatura */}
                <CreditCardInvoiceTable
                  transactions={filtered.map(entry => ({
                    id: entry.id,
                    description: entry.description,
                    category: entry.category,
                    amount: entry.amount,
                    date: entry.date,
                    purchaseDate: entry.purchaseDate,
                    competenceDate: entry.competenceDate,
                    status: entry.status || "PENDING",
                    installmentLabel: entry.installmentLabel,
                    currentInstallment: entry.currentInstallment,
                    installmentsCount: entry.installmentsCount,
                    installmentGroupId: entry.installmentGroupId || null,
                    isRecurring: entry.isRecurring,
                    tags: entry.tags,
                    subtype: entry.subtype,
                    paymentMethod: (entry as any).paymentMethod,
                  }))}
                  selectedIds={selectionMode ? selectedIds : []}
                  onToggleSelect={selectionMode ? (id) => setSelectedIds(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]) : undefined}
                  onToggleSelectAll={selectionMode ? () => setSelectedIds(prev => prev.length === filtered.length ? [] : filtered.map(e => e.id)) : undefined}
                  onToggleStatus={togglePaymentStatus}
                  togglingId={togglingId}
                  onViewInstallments={(tx) => setViewingInstallmentTx(tx)}
                  onEdit={(tx) => openEditModal(tx as any)}
                  onDelete={(tx) => { setSelectedPurchase(tx as any); setModalType("delete"); }}
                  onDuplicate={async (tx) => {
                    try {
                      const res = await duplicateExpenseToNextMonthAction(tx.id);
                      await loadData();
                      showAlert(`"${tx.description}" duplicado para ${res.newMonthLabel}!`, { variant: "success" });
                    } catch (e) {
                      showAlert("Erro ao duplicar.", { variant: "error" });
                    }
                  }}
                  emptyMessage={hasInvoiceFilters ? "Nenhum lançamento encontrado com os filtros aplicados." : "Nenhum lançamento neste mês."}
                  className="w-full overflow-x-auto"
                />

                {/* Rodapé de resumo */}
                {filtered.length > 0 && (
                  <div className="px-4 sm:px-5 py-3 border-t border-slate-100 dark:border-white/[0.06] bg-slate-50/70 dark:bg-zinc-950/50 flex flex-wrap items-center gap-x-5 gap-y-1">
                    <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 uppercase tracking-wider">Resumo</span>
                    {filtered.length !== allCreditEntries.length && (
                      <span className="text-xs font-medium text-slate-600 dark:text-zinc-300 tabular-nums">
                        Filtrado: {brl(totalFiltradoAtivo)}
                      </span>
                    )}
                    <span className="text-xs font-medium text-slate-600 dark:text-zinc-300 tabular-nums">
                      Compras ativas: {brl(totalSaidasAtivas)}
                    </span>
                    <span className="ml-auto text-xs font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">
                      Fatura do mês: {brl(impactoMes)}
                    </span>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      ) : (
        // ── VISÃO EXECUTIVA DE EXTRATO BANCÁRIO PURO (FLUXO DE CAIXA: ENTRADAS & SAÍDAS) ──
        <div className="flex flex-col gap-6">
          
          {/* Topo (Resumo & Ação Única) — Card Único: Saldo em Conta + Linha Discreta + Botão */}
          <div className="bg-white dark:bg-[#111625] p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                Saldo em Conta
              </span>
              <div className="flex items-baseline gap-3">
                <span className={`text-3xl sm:text-4xl font-black tabular-nums tracking-tight ${
                  saldoAtualCalculado < 0 ? "text-rose-600 dark:text-rose-400" : "text-slate-900 dark:text-white"
                }`}>
                  <CurrencyValue value={saldoAtualCalculado} />
                </span>
              </div>
              
              {/* Linha discreta de fluxo do ano */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400 mt-1 pt-2.5 border-t border-slate-100 dark:border-slate-800/80">
                <span className="flex items-center gap-1.5">
                  <span className="text-slate-400 dark:text-slate-500">Entradas:</span>
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    + {brl(totalEntradasAno)}
                  </span>
                </span>
                <span className="text-slate-300 dark:text-slate-700">•</span>
                <span className="flex items-center gap-1.5">
                  <span className="text-slate-400 dark:text-slate-500">Saídas:</span>
                  <span className="font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
                    - {brl(totalSaidasAno)}
                  </span>
                </span>
                <span className="text-slate-300 dark:text-slate-700">•</span>
                <span className="flex items-center gap-1.5">
                  <span className="text-slate-400 dark:text-slate-500">Balanço do Ano:</span>
                  <span className={`font-semibold tabular-nums ${
                    balancoAno >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                  }`}>
                    {balancoAno >= 0 ? `+ ${brl(balancoAno)}` : `- ${brl(Math.abs(balancoAno))}`}
                  </span>
                </span>
              </div>
            </div>

            <div className="sm:self-center shrink-0">
              <button
                type="button"
                onClick={() => openBankMovementModal("ENTRADA")}
                className="w-full sm:w-auto px-5 py-3 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                + Registrar Movimentação
              </button>
            </div>
          </div>

          {/* EXTRATO CRONOLÓGICO — CONTA BANCÁRIA */}
          <div className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-sm dark:shadow-xl overflow-hidden">
            {(() => {
              const yearTransactions = bankYearTransactions;

              // Auditoria de Saldo Inicial vs Lançamentos anteriores ao ano selecionado
              const hasOpeningTxInList = (cardData.allTransactions || []).some(
                (t) => t.type === "INCOME" && (t.description?.includes("Saldo Inicial") || t.description?.includes("Abertura"))
              );

              const transactionsBeforeYear = (cardData.allTransactions || []).filter((t) => {
                if ((t as any).source === "RECURRING_PROJECTION") return false;
                if (t.status === "PENDING") return false;
                const { year } = getTransactionDisplayYearMonth(t);
                return year > 0 && year < selectedYear;
              });

              const incomeBefore = transactionsBeforeYear
                .filter((t) => t.type === "INCOME")
                .reduce((s, t) => s + (t.amount || 0), 0);

              const expenseBefore = transactionsBeforeYear
                .filter((t) => t.type === "EXPENSE")
                .reduce((s, t) => s + (t.amount || 0), 0);

              const baseInitial = hasOpeningTxInList ? 0 : (cardData.initialBalance || 0);
              const startingBalance = baseInitial + incomeBefore - expenseBefore;

              // Ordenação cronológica crescente para cálculo de saldo acumulado
              const sortedAsc = [...yearTransactions].sort((a, b) => {
                const da = new Date(((a as any).purchaseDate || a.date).split("T")[0]).getTime();
                const db = new Date(((b as any).purchaseDate || b.date).split("T")[0]).getTime();
                if (da !== db) return da - db;
                return a.id.localeCompare(b.id);
              });

              let running = startingBalance;
              const withBalanceMap = new Map<string, number>();
              for (const tx of sortedAsc) {
                if (tx.type === "INCOME") {
                  running += (tx.amount || 0);
                } else {
                  running -= (tx.amount || 0);
                }
                withBalanceMap.set(tx.id, running);
              }

              // Ordenação decrescente (mais recentes primeiro) para exibição clássica de extrato bancário
              const sortedDesc = [...yearTransactions].sort((a, b) => {
                const da = new Date(((a as any).purchaseDate || a.date).split("T")[0]).getTime();
                const db = new Date(((b as any).purchaseDate || b.date).split("T")[0]).getTime();
                if (da !== db) return db - da;
                return b.id.localeCompare(a.id);
              });

              const totalEntradasExtrato = totalEntradasAno;
              const totalSaidasExtrato = totalSaidasAno;
              const balancoLiquidoExtrato = balancoAno;
              const entradasCount = entradasCountAno;
              const saidasCount = saidasCountAno;

              const filtered = sortedDesc.filter(t => {
                if (bankFlowFilter === "income" && t.type !== "INCOME") return false;
                if (bankFlowFilter === "expense" && t.type !== "EXPENSE") return false;
                return true;
              });

              const displayedMovements = showAllBankMovements ? filtered : filtered.slice(0, 10);
              const remainingCount = filtered.length - 10;

              return (
                <>
                  {/* Header */}
                  <div className="px-5 pt-5 pb-4 flex flex-col xl:flex-row justify-between items-start xl:items-center gap-3 border-b border-slate-100 dark:border-white/[0.06]">
                    <div className="flex flex-wrap items-center gap-3">
                      <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                        Extrato da Conta — {selectedYear}
                      </h2>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {/* Abas simples de texto discretas */}
                      <div className="flex items-center gap-4 text-xs font-medium">
                        <button
                          type="button"
                          onClick={() => handleBankFlowFilterChange("all")}
                          className={`transition-colors cursor-pointer pb-0.5 ${
                            bankFlowFilter === "all"
                              ? "text-indigo-600 dark:text-indigo-400 font-bold border-b-2 border-indigo-600 dark:border-indigo-400"
                              : "text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                          }`}
                        >
                          Todas ({yearTransactions.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => handleBankFlowFilterChange("income")}
                          className={`transition-colors cursor-pointer pb-0.5 ${
                            bankFlowFilter === "income"
                              ? "text-emerald-600 dark:text-emerald-400 font-bold border-b-2 border-emerald-600 dark:border-emerald-400"
                              : "text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                          }`}
                        >
                          Entradas ({entradasCount})
                        </button>
                        <button
                          type="button"
                          onClick={() => handleBankFlowFilterChange("expense")}
                          className={`transition-colors cursor-pointer pb-0.5 ${
                            bankFlowFilter === "expense"
                              ? "text-rose-600 dark:text-rose-400 font-bold border-b-2 border-rose-600 dark:border-rose-400"
                              : "text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                          }`}
                        >
                          Saídas ({saidasCount})
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Tabela Estruturada de Extrato Bancário Minimalista */}
                  <div className="w-full overflow-x-auto">
                    <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300">
                      <thead className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-100 dark:border-white/[0.06] text-[11px] font-bold uppercase text-slate-400 dark:text-slate-500 tracking-wider">
                        <tr>
                          <th className="py-3 px-4">DATA</th>
                          <th className="py-3 px-4">DESCRIÇÃO</th>
                          <th className="py-3 px-4">MEIO</th>
                          <th className="py-3 px-4 text-right">VALOR</th>
                          <th className="py-3 px-4 text-right">SALDO PÓS-TRANSAÇÃO</th>
                          <th className="py-3 px-4 text-center w-24">AÇÕES</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]/60">
                        {filtered.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-12 text-center text-slate-400 font-medium">
                              Nenhuma movimentação registrada para este filtro em {selectedYear}.
                            </td>
                          </tr>
                        ) : (
                          displayedMovements.map(t => {
                            const isIncome = t.type === "INCOME";
                            const badge = getMovementTypeBadge(t);
                            const runningBalance = withBalanceMap.get(t.id) ?? 0;
                            const rawDate = (t as any).purchaseDate || t.date || "";
                            const dateBR = formatDateBR(rawDate);

                            return (
                              <tr
                                key={t.id}
                                className="group hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                              >
                                <td className="py-3 px-4 font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap text-xs">
                                  {dateBR}
                                </td>
                                <td className="py-3 px-4">
                                  <span className="font-semibold text-slate-900 dark:text-white">
                                    {t.description}
                                  </span>
                                </td>
                                <td className="py-3 px-4 whitespace-nowrap">
                                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${badge.color}`}>
                                    {badge.label}
                                  </span>
                                </td>
                                <td className="py-3 px-4 text-right whitespace-nowrap font-bold text-sm tabular-nums">
                                  {isIncome ? (
                                    <span className="text-emerald-600 dark:text-emerald-400">+ {brl(t.amount)}</span>
                                  ) : (
                                    <span className="text-rose-600 dark:text-rose-400">- {brl(t.amount)}</span>
                                  )}
                                </td>
                                <td className={`py-3 px-4 text-right whitespace-nowrap font-semibold text-xs tabular-nums ${runningBalance < 0 ? "text-rose-600 dark:text-rose-400" : "text-slate-700 dark:text-slate-300"}`}>
                                  {brl(runningBalance)}
                                </td>
                                <td className="py-3 px-4 text-center whitespace-nowrap">
                                  <div className="opacity-0 group-hover:opacity-100 transition-opacity duration-150 flex items-center justify-center gap-1">
                                    {t.type === "EXPENSE" && (
                                      <button
                                        type="button"
                                        title="Duplicar despesa para o próximo mês"
                                        disabled={duplicatingMovementId === t.id}
                                        onClick={() => handleDuplicateBankMovement(t)}
                                        className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
                                      >
                                        <CopyPlus className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      title="Editar lançamento"
                                      onClick={() => openBankMovementEdit(t)}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      title="Excluir lançamento"
                                      onClick={() => { setSelectedPurchase(t as any); setModalType("delete"); }}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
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

                  {/* Botão de Expansão / Colapso (+X restantes) */}
                  {filtered.length > 10 && (
                    <div className="p-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 flex justify-center items-center">
                      <button
                        type="button"
                        onClick={() => setShowAllBankMovements(prev => !prev)}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 border border-indigo-200/60 dark:border-indigo-800/60 transition-all cursor-pointer shadow-xs active:scale-95"
                      >
                        {showAllBankMovements ? (
                          <>
                            <span>Ver menos</span>
                            <ChevronUp className="w-4 h-4" />
                          </>
                        ) : (
                          <>
                            <span>Ver todas as movimentações (+{remainingCount} restantes)</span>
                            <ChevronDown className="w-4 h-4" />
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {/* Rodapé fixo */}
                  {yearTransactions.length > 0 && (
                    <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 flex flex-wrap items-center gap-x-5 gap-y-1">
                      <span className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">Resumo</span>
                      <span className="text-xs font-black text-emerald-600 dark:text-emerald-400 tabular-nums">Entradas: + {brl(totalEntradasExtrato)}</span>
                      <span className="text-xs font-black text-rose-600 dark:text-rose-400 tabular-nums">Saídas: - {brl(totalSaidasExtrato)}</span>
                      <span className={`ml-auto text-xs font-black tabular-nums ${ balancoLiquidoExtrato >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400" }`}>
                        Balanço do Ano: {balancoLiquidoExtrato >= 0 ? `+ ${brl(balancoLiquidoExtrato)}` : `- ${brl(Math.abs(balancoLiquidoExtrato))}`}
                      </span>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* ── MODAIS ─────────────────────────────────────────────────────────────── */}

      {/* Modal Adicionar Saldo / Injeção de Capital / Saque Flexível (Clean) */}
      <InjectBalanceModal
        isOpen={modalType === "carga" || modalType === "cargaRemove"}
        onClose={() => setModalType(null)}
        onSuccess={async () => {
          await loadData();
        }}
        walletId={cardData.walletId}
        walletTitle={cardData.title}
        tipoOperacao={modalType === "cargaRemove" ? "SAIDA" : "ENTRADA"}
        contasBancarias={
          checkingWallets && checkingWallets.length > 0
            ? checkingWallets.map((w: any) => ({
                id: w.id,
                banco: w.bankName || w.title,
                saldo: Number(w.saldoAtual ?? w.finalBalance ?? 0),
              }))
            : [{ id: cardData.walletId, banco: cardData.title, saldo: Number(cardData.balanceInfo?.finalBalance ?? cardData.initialBalance ?? 0) }]
        }
      />

      {/* Modal Ajustar Limite do Cartão */}
      {modalType === "limit" && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-zinc-900 rounded-t-2xl sm:rounded-xl border border-slate-200 dark:border-white/[0.1] shadow-xl w-full max-w-sm p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 flex flex-col gap-4 animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mb-1 sm:hidden" />
            <div className="flex justify-between items-start pb-3.5 border-b border-slate-100 dark:border-white/[0.06]">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">Ajustar limite do cartão</h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  Limite atual: <strong className="font-medium text-slate-700 dark:text-zinc-200 tabular-nums">{brl(cardData.creditLimit)}</strong>
                </p>
              </div>
              <button type="button" onClick={() => setModalType(null)} className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleLimitSave} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Novo limite total (R$)</label>
                <input
                  required
                  type="text"
                  inputMode="decimal"
                  value={formLimit}
                  onChange={e => setFormLimit(e.target.value)}
                  placeholder="Ex: 5.000,00"
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                />
              </div>
              <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                <button type="button" onClick={() => setModalType(null)} className="flex-1 py-2.5 text-xs font-medium text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer">
                  Cancelar
                </button>
                <button type="submit" className="flex-1 py-2.5 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md transition-colors cursor-pointer">
                  Salvar limite
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Ajustar Datas do Cartão */}
      {modalType === "dates" && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-zinc-900 rounded-t-2xl sm:rounded-xl border border-slate-200 dark:border-white/[0.1] shadow-xl w-full max-w-md p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 flex flex-col gap-4 animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mb-1 sm:hidden" />
            <div className="flex justify-between items-start border-b border-slate-100 dark:border-white/[0.06] pb-3.5">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">Ajustar datas do cartão</h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">Defina o dia de fechamento e o dia de vencimento da fatura.</p>
              </div>
              <button type="button" onClick={() => setModalType(null)} className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleDatesSave} className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-3.5">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                    Dia de fechamento
                  </label>
                  <input
                    required
                    type="number"
                    min="1"
                    max="31"
                    value={formDiaFechamento}
                    onChange={e => setFormDiaFechamento(Number(e.target.value))}
                    placeholder="1"
                    className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                  />
                  <span className="text-[11px] text-slate-400 dark:text-zinc-500">Dia em que a fatura fecha</span>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                    Dia de vencimento
                  </label>
                  <input
                    required
                    type="number"
                    min="1"
                    max="31"
                    value={formVencimento}
                    onChange={e => setFormVencimento(Number(e.target.value))}
                    placeholder="10"
                    className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                  />
                  <span className="text-[11px] text-slate-400 dark:text-zinc-500">Dia limite do pagamento</span>
                </div>
              </div>

              {/* Preview do Melhor Dia de Compra */}
              <div className="bg-slate-50 dark:bg-zinc-950/60 border border-slate-200/80 dark:border-white/[0.08] rounded-lg p-3.5 flex items-center justify-between text-xs">
                <div>
                  <span className="text-xs font-medium text-slate-800 dark:text-zinc-200 block">Melhor dia para compra</span>
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400">Dia seguinte ao fechamento</span>
                </div>
                <span className="text-sm font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  Dia {String((Number(formDiaFechamento) % 31) + 1).padStart(2, "0")}
                </span>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                <button type="button" onClick={() => setModalType(null)} className="flex-1 py-2.5 text-xs font-medium text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-md cursor-pointer transition-colors">
                  Cancelar
                </button>
                <button type="submit" className="flex-1 py-2.5 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md cursor-pointer transition-colors">
                  Salvar alterações
                </button>
              </div>
            </form>
          </div>
        </div>
      )}



      {/* Modal Excluir Lançamento Individual / Compra Parcelada */}
      {modalType === "delete" && selectedPurchase && (() => {
        const isParcelado = Boolean(
          (selectedPurchase as any).subtype === "parcelado" ||
          selectedPurchase.type === "parcelado" ||
          Boolean(selectedPurchase.installmentsCount && selectedPurchase.installmentsCount > 1) ||
          Boolean((selectedPurchase as any).installmentGroupId) ||
          Boolean((selectedPurchase as any).installmentLabel) ||
          /\((\d+)\/(\d+)\)/.test(selectedPurchase.description) ||
          /Parcela\s*\d+\/\d+/i.test(selectedPurchase.description)
        );

        let parcelLabel = (selectedPurchase as any).installmentLabel || "";
        if (!parcelLabel) {
          if (selectedPurchase.currentInstallment && selectedPurchase.installmentsCount) {
            parcelLabel = `${selectedPurchase.currentInstallment}/${selectedPurchase.installmentsCount}`;
          } else {
            const match = selectedPurchase.description.match(/\((\d+)\/(\d+)\)/) || selectedPurchase.description.match(/Parcela\s*(\d+)\/(\d+)/i);
            if (match) {
              parcelLabel = `${match[1]}/${match[2]}`;
            } else if (selectedPurchase.installmentsCount) {
              parcelLabel = `1/${selectedPurchase.installmentsCount}`;
            }
          }
        }

        return (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
            <div className="bg-white dark:bg-zinc-900 rounded-t-2xl sm:rounded-xl border border-slate-200 dark:border-white/[0.1] shadow-xl w-full max-w-sm p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 flex flex-col gap-4 animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
              <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mb-1 sm:hidden" />
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                    <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
                      {isParcelado ? "Excluir compra parcelada" : "Excluir lançamento"}
                    </h3>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1.5 leading-relaxed">
                    {isParcelado
                      ? `Deseja excluir "${selectedPurchase.description}"${parcelLabel ? ` (parcela ${parcelLabel})` : ""}?`
                      : `Tem certeza que deseja excluir "${selectedPurchase.description}" de ${brl(selectedPurchase.amount)}?`}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isDeletingPurchase}
                  onClick={() => setModalType(null)}
                  className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isParcelado && (
                <p className="text-[11px] text-slate-500 dark:text-zinc-400 bg-slate-50 dark:bg-zinc-950/60 border border-slate-200/80 dark:border-white/[0.06] rounded-lg p-3 leading-relaxed">
                  Você pode remover todas as parcelas vinculadas desta compra (liberando o limite total) ou excluir apenas a parcela desta fatura.
                </p>
              )}

              <div className="flex flex-col gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                {isParcelado ? (
                  <>
                    <button
                      type="button"
                      disabled={isDeletingPurchase}
                      onClick={() => handleDelete(true)}
                      className="w-full py-2.5 px-4 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-md cursor-pointer transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      {isDeletingPurchase ? "Excluindo..." : `Excluir todas as parcelas (${parcelLabel || "todas"})`}
                    </button>

                    <button
                      type="button"
                      disabled={isDeletingPurchase}
                      onClick={() => handleDelete(false)}
                      className="w-full py-2.5 px-3 text-xs font-medium text-slate-700 dark:text-zinc-200 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-md cursor-pointer transition-colors disabled:opacity-50"
                    >
                      Excluir apenas esta parcela
                    </button>

                    <button
                      type="button"
                      disabled={isDeletingPurchase}
                      onClick={() => setModalType(null)}
                      className="w-full py-2 text-xs text-slate-500 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-zinc-200 cursor-pointer transition-colors"
                    >
                      Cancelar
                    </button>
                  </>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isDeletingPurchase}
                      onClick={() => setModalType(null)}
                      className="flex-1 py-2.5 text-xs font-medium text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-md cursor-pointer transition-colors"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={isDeletingPurchase}
                      onClick={() => handleDelete(false)}
                      className="flex-1 py-2.5 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-md cursor-pointer transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      {isDeletingPurchase ? "Excluindo..." : "Excluir"}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── BARRA FLUTUANTE MÍNIMA DE SELEÇÃO EM LOTE ───────────────────── */}
      {!isBank && selectionMode && selectedIds.length > 0 && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 bg-zinc-900 dark:bg-zinc-100 border border-zinc-800 dark:border-zinc-200 rounded-lg shadow-xl px-4 py-2.5 flex flex-wrap items-center justify-center gap-3 animate-in slide-in-from-bottom-4 duration-150 text-white dark:text-zinc-950 max-w-[94vw]">
          <div className="text-xs font-medium whitespace-nowrap">
            <span>
              {selectedIds.length} {selectedIds.length === 1 ? "item selecionado" : "itens selecionados"}
            </span>
            <span className="mx-1.5 opacity-40">·</span>
            <span className="font-semibold tabular-nums">{brl(selectedTotalAmount)}</span>
          </div>

          <div className="h-4 w-px bg-white/15 dark:bg-black/15 hidden sm:block" />

          <div className="flex items-center gap-1.5 flex-wrap justify-center">
            <button
              onClick={handleDuplicateBatchToNextMonth}
              disabled={duplicatingBatch}
              className="px-2.5 py-1.5 bg-white/10 hover:bg-white/20 dark:bg-black/10 dark:hover:bg-black/15 disabled:opacity-50 text-xs font-medium rounded-md transition-colors cursor-pointer flex items-center gap-1.5"
            >
              <CopyPlus className="w-3.5 h-3.5" />
              {duplicatingBatch ? "Replicando..." : `Duplicar p/ ${nextMonthName}`}
            </button>

            <button
              onClick={() => setBatchActionsModalOpen(true)}
              className="px-2.5 py-1.5 bg-white/10 hover:bg-white/20 dark:bg-black/10 dark:hover:bg-black/15 text-xs font-medium rounded-md transition-colors cursor-pointer"
            >
              Mais ações
            </button>

            <button
              onClick={() => setBatchDeleteModalOpen(true)}
              className="px-2.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium rounded-md transition-colors cursor-pointer flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Excluir
            </button>

            <button
              onClick={() => setSelectedIds([])}
              className="text-xs opacity-70 hover:opacity-100 transition-opacity px-1.5 py-1 cursor-pointer"
            >
              Limpar
            </button>
          </div>
        </div>
      )}

      {/* ── MODAL DE AÇÕES EM LOTE ─────────────────────────────────────── */}
      {!isBank && batchActionsModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-zinc-900 rounded-t-2xl sm:rounded-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 w-full max-w-md max-h-[90vh] overflow-y-auto flex flex-col gap-4 shadow-xl border border-slate-200 dark:border-white/[0.1] text-slate-900 dark:text-zinc-100 animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mb-1 sm:hidden" />
            <div className="flex justify-between items-start border-b border-slate-100 dark:border-white/[0.06] pb-3.5">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
                  Ações em lote
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                  {selectedIds.length} {selectedIds.length === 1 ? "item selecionado" : "itens selecionados"} · {brl(selectedTotalAmount)}
                </p>
              </div>
              <button
                onClick={() => setBatchActionsModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2">
              <button
                onClick={handleDuplicateBatchToNextMonth}
                disabled={duplicatingBatch}
                className="w-full px-3.5 py-2.5 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 hover:bg-slate-50 dark:hover:bg-zinc-800 disabled:opacity-50 text-slate-800 dark:text-zinc-100 text-xs font-medium rounded-md flex items-center justify-between transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <CopyPlus className="w-4 h-4 text-slate-500 dark:text-zinc-400" />
                  <span>{duplicatingBatch ? "Replicando..." : `Duplicar para ${nextMonthName}/${nextYearNum}`}</span>
                </div>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              </button>

              <button
                onClick={async () => {
                  try {
                    await markBatchTransactionsPaidAction(selectedIds);
                    setSelectedIds([]);
                    setSelectionMode(false);
                    setBatchActionsModalOpen(false);
                    await loadData();
                  } catch (err) {
                    console.error("Erro ao marcar como pago:", err);
                  }
                }}
                className="w-full px-3.5 py-2.5 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-800 dark:text-zinc-100 text-xs font-medium rounded-md flex items-center justify-between transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Marcar como pago</span>
                </div>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              </button>

              <button
                onClick={async () => {
                  try {
                    await unmarkBatchTransactionsPaidAction(selectedIds);
                    setSelectedIds([]);
                    setSelectionMode(false);
                    setBatchActionsModalOpen(false);
                    await loadData();
                  } catch (err) {
                    console.error("Erro ao marcar como pendente:", err);
                  }
                }}
                className="w-full px-3.5 py-2.5 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-800 dark:text-zinc-100 text-xs font-medium rounded-md flex items-center justify-between transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <RotateCcw className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span>Marcar como pendente</span>
                </div>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              </button>

              <button
                onClick={() => {
                  setBatchActionsModalOpen(false);
                  setBatchDeleteModalOpen(true);
                }}
                className="w-full px-3.5 py-2.5 border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 dark:text-rose-400 text-xs font-medium rounded-md transition-colors cursor-pointer flex items-center justify-between mt-1"
              >
                <div className="flex items-center gap-2">
                  <Trash2 className="w-4 h-4" />
                  <span>Excluir selecionados</span>
                </div>
                <ChevronRight className="w-3.5 h-3.5 opacity-60" />
              </button>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-white/[0.06] flex justify-end">
              <button
                type="button"
                onClick={() => setBatchActionsModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-zinc-300 border border-slate-200 dark:border-white/[0.1] hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL CUSTOMIZADO DE CONFIRMAÇÃO DE EXCLUSÃO EM LOTE ────────────── */}
      {!isBank && batchDeleteModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-zinc-900 rounded-t-2xl sm:rounded-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 w-full max-w-sm flex flex-col gap-4 shadow-xl border border-slate-200 dark:border-white/[0.1] animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mb-1 sm:hidden" />
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                  <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
                    Excluir {selectedIds.length} {selectedIds.length === 1 ? "lançamento" : "lançamentos"}
                  </h3>
                </div>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1.5 leading-relaxed">
                  Deseja excluir <strong className="text-slate-800 dark:text-zinc-200 font-medium">{selectedIds.length} {selectedIds.length === 1 ? "item" : "itens"}</strong> no valor total de{" "}
                  <span className="font-medium text-slate-800 dark:text-zinc-200 tabular-nums">{brl(selectedTotalAmount)}</span>?
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBatchDeleteModalOpen(false)}
                className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
              <button
                onClick={() => setBatchDeleteModalOpen(false)}
                disabled={deletingBatch}
                className="flex-1 py-2.5 text-xs font-medium text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-md cursor-pointer transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={handleBatchDelete}
                disabled={deletingBatch}
                className="flex-1 py-2.5 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-md cursor-pointer transition-colors disabled:opacity-50"
              >
                {deletingBatch ? "Excluindo..." : "Confirmar exclusão"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Global Unificado de Lançar / Editar Despesa */}
      <NewPurchaseModal
        isOpen={purchaseModalOpen || modalType === "edit"}
        onlyCreditCards={isCredit && !modalType}
        initialData={modalType === "edit" && selectedPurchase ? {
          id: selectedPurchase.id,
          walletId: cardData.walletId,
          description: selectedPurchase.description,
          category: selectedPurchase.category,
          amount: selectedPurchase.amount,
          type: selectedPurchase.type,
          installmentsCount: selectedPurchase.installmentsCount,
          date: selectedPurchase.date,
          purchaseDate: (selectedPurchase as any).purchaseDate || selectedPurchase.date,
          paymentDate: (selectedPurchase as any).paymentDate || selectedPurchase.date,
          competenceDate: (selectedPurchase as any).competenceDate || selectedPurchase.date,
          referenceMonth: (selectedPurchase as any).referenceMonth || ((selectedPurchase as any).competenceDate ? (selectedPurchase as any).competenceDate.split("T")[0].substring(0, 7) : undefined),
          repeatNextMonth: false,
          tags: selectedPurchase.tags,
          isRecurring: (selectedPurchase as any).isRecurring,
          recurringDay: (selectedPurchase as any).recurringDay,
          paymentMethod: (selectedPurchase as any).paymentMethod
        } : null}
        defaultWalletId={cardData.walletId}
        onClose={() => {
          setPurchaseModalOpen(false);
          setModalType(null);
          setSelectedPurchase(null);
        }}
        onSuccess={() => {
          loadData();
        }}
      />

      {/* Modal Dedicado de Edição de Compra no Cartão (com suporte a aplicar a todas as parcelas) */}
      <EditCardTransactionModal
        isOpen={creditEditModalOpen}
        onClose={() => {
          setCreditEditModalOpen(false);
          setCreditTxToEdit(null);
        }}
        transaction={creditTxToEdit}
        cards={
          creditCardsList.length > 0
            ? creditCardsList
            : [{ id: cardData.walletId, title: cardData.title, bankName: cardData.bankName, diaFechamento: cardData.diaFechamento, diaVencimento: cardData.vencimento }]
        }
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
                    <span>{cardData.title}</span>
                    {viewingInstallmentTx.category && (
                      <>
                        <span>•</span>
                        <span>{typeof viewingInstallmentTx.category === "string" ? viewingInstallmentTx.category : viewingInstallmentTx.category?.name}</span>
                      </>
                    )}
                    {viewingInstallmentTx.purchaseDate && (
                      <>
                        <span>•</span>
                        <span>Comprado em {formatDateBR(String(viewingInstallmentTx.purchaseDate))}</span>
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

              <div className="grid grid-cols-3 gap-2.5">
                <div className="bg-slate-50 dark:bg-zinc-950/60 p-3 rounded-lg border border-slate-200/80 dark:border-white/[0.06]">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">Valor da parcela</span>
                  <span className="text-sm font-semibold tabular-nums text-slate-900 dark:text-zinc-100 mt-0.5 block">{brl(scheduleData.installmentAmount)}</span>
                  <span className="text-[11px] text-slate-400 dark:text-zinc-500 tabular-nums">Total: {brl(scheduleData.totalAmount)}</span>
                </div>
                <div className="bg-slate-50 dark:bg-zinc-950/60 p-3 rounded-lg border border-slate-200/80 dark:border-white/[0.06]">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">Restante a pagar</span>
                  <span className="text-sm font-semibold tabular-nums text-slate-900 dark:text-zinc-100 mt-0.5 block">{brl(scheduleData.remainingAmount)}</span>
                  <span className="text-[11px] text-slate-400 dark:text-zinc-500">
                    {scheduleData.remainingCount} {scheduleData.remainingCount === 1 ? "parcela" : "parcelas"}
                  </span>
                </div>
                <div className="bg-slate-50 dark:bg-zinc-950/60 p-3 rounded-lg border border-slate-200/80 dark:border-white/[0.06]">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">Término previsto</span>
                  <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100 mt-0.5 block">{scheduleData.endsAtLabel}</span>
                  <span className="text-[11px] text-slate-400 dark:text-zinc-500 tabular-nums">{progressPct}% concluído</span>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-zinc-400">
                  <span>Progresso do parcelamento</span>
                  <span className="tabular-nums">Parcela {scheduleData.current} de {scheduleData.total} ({progressPct}%)</span>
                </div>
                <div className="w-full bg-slate-100 dark:bg-zinc-800 h-1.5 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-500 ${progressPct === 100 ? "bg-emerald-500" : "bg-zinc-900 dark:bg-zinc-100"}`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-2 flex-1 overflow-hidden">
                <span className="text-[11px] font-medium text-slate-400 dark:text-zinc-500 uppercase tracking-wider">Cronograma mês a mês</span>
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
                          <span className="text-slate-800 dark:text-zinc-200 block font-medium">Parcela {item.num} de {scheduleData.total}</span>
                          <span className="text-[11px] text-slate-400 dark:text-zinc-500">{item.monthName} / {item.year}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-semibold tabular-nums text-slate-900 dark:text-zinc-100">{brl(item.amount)}</span>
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

      {/* Modal Pagar Fatura */}
      {payInvoiceModalOpen && (() => {
        const selectedBank = checkingWallets.find(w => w.id === selectedPaymentWalletId);
        const currentBankBalance = Number(selectedBank?.saldoAtual ?? 0);
        const projectedBalance = currentBankBalance - impactoMes;

        return (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-[2px] z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150">
            <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl w-full max-w-md max-h-[90vh] overflow-y-auto p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 shadow-xl flex flex-col gap-4 animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
              <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mb-1 sm:hidden" />
              <div className="flex items-start justify-between border-b border-slate-100 dark:border-white/[0.06] pb-3.5">
                <div>
                  <h3 className="font-semibold text-base text-slate-900 dark:text-zinc-100 tracking-tight">Pagar fatura</h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                    {cardData.title} · {getMonthName(selectedMonth)}/{selectedYear}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPayInvoiceModalOpen(false)}
                  className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-slate-50 dark:bg-zinc-950/60 border border-slate-200/80 dark:border-white/[0.06] rounded-lg p-3.5 flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">Valor total da fatura</span>
                <span className="text-lg font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">
                  {brl(impactoMes)}
                </span>
              </div>

              {/* Data do pagamento */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                  Data do pagamento
                </label>
                <input
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 [color-scheme:light] dark:[color-scheme:dark] transition-colors"
                />
              </div>

              {/* Checkbox de Não Descontar Saldo Bancário */}
              <div className="rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-zinc-950/50 p-3">
                <label className="flex cursor-pointer items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={selectedPaymentWalletId === "NONE"}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedPaymentWalletId("NONE");
                      } else {
                        setSelectedPaymentWalletId(checkingWallets[0]?.id || "NONE");
                      }
                    }}
                    className="h-4 w-4 rounded border-slate-300 dark:border-zinc-700 accent-zinc-900 dark:accent-zinc-100 cursor-pointer"
                  />
                  <span className="text-xs font-medium text-slate-800 dark:text-zinc-200">
                    Apenas baixar fatura (não debitar de conta bancária)
                  </span>
                </label>
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500 dark:text-zinc-400">
                  {selectedPaymentWalletId !== "NONE"
                    ? "Ao confirmar, o limite do cartão é liberado e o valor é debitado da conta selecionada abaixo."
                    : "Ao confirmar, apenas o limite do cartão é liberado sem alterar o saldo de nenhuma conta bancária."}
                </p>
              </div>

              {selectedPaymentWalletId !== "NONE" && (
                <div className="flex flex-col gap-2.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                      Debitar de qual conta bancária?
                    </label>
                    <select
                      value={selectedPaymentWalletId}
                      onChange={e => setSelectedPaymentWalletId(e.target.value)}
                      className="w-full bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] rounded-md px-3 py-2 text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 cursor-pointer"
                    >
                      {checkingWallets.map(w => (
                        <option key={w.id} value={w.id}>
                          {w.bankName || w.title} ({brl(Number(w.saldoAtual ?? 0))})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Prévia do saldo pós-pagamento */}
                  {selectedBank && (
                    <div className="rounded-lg border border-slate-200/80 dark:border-white/[0.06] bg-slate-50/70 dark:bg-zinc-950/60 p-3 flex items-center justify-between text-xs">
                      <div>
                        <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">Saldo atual ({selectedBank.bankName || selectedBank.title})</span>
                        <span className="font-semibold text-slate-800 dark:text-zinc-200 tabular-nums">{brl(currentBankBalance)}</span>
                      </div>
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <div className="text-right">
                        <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">Após o pagamento</span>
                        <span className={`font-semibold tabular-nums ${projectedBalance < 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                          {brl(projectedBalance)}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setPayInvoiceModalOpen(false)}
                  className="flex-1 py-2.5 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 rounded-md font-medium text-xs transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isPayingInvoice}
                  onClick={async () => {
                    if (!cardData) return;
                    setIsPayingInvoice(true);
                    try {
                      await payCardInvoiceAction(
                        cardData.walletId,
                        selectedMonth,
                        selectedYear,
                        impactoMes,
                        selectedPaymentWalletId,
                        paymentDate || undefined,
                        selectedPaymentWalletId !== "NONE"
                      );
                      await loadData();
                      router.refresh();
                      setPayInvoiceModalOpen(false);
                      showAlert("Fatura marcada como paga com sucesso!", { variant: "success" });
                    } catch (err) {
                      console.error(err);
                      showAlert("Erro ao registrar pagamento da fatura.", { variant: "error" });
                    } finally {
                      setIsPayingInvoice(false);
                    }
                  }}
                  className="flex-1 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md font-medium text-xs transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
                >
                  {isPayingInvoice ? "Registrando..." : "Confirmar pagamento"}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal Simplificado para Conta Corrente (Único para Entradas e Saídas) */}
      {bankMovModalOpen && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-md flex items-center justify-center z-50 p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-7 w-full max-w-md flex flex-col gap-5 shadow-2xl border border-slate-200 dark:border-slate-800 animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-white/[0.06] pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  {bankMovEditingId ? "Editar Lançamento" : "Novo Lançamento em Conta"}
                </h3>
                <p className="text-xs text-slate-400 font-medium mt-0.5">
                  {cardData.title} • Extrato Financeiro
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBankMovModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-xl transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSalvarMovimentacao} className="space-y-4">
              {/* Tipo de Operação */}
              <div className="flex gap-4 p-2 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800">
                <label className="flex-1 flex items-center justify-center gap-2 p-2 rounded-lg cursor-pointer transition-all hover:bg-emerald-50 dark:hover:bg-emerald-950/30">
                  <input 
                    type="radio" 
                    name="tipo" 
                    value="ENTRADA" 
                    checked={bankMovTipo === 'ENTRADA'} 
                    onChange={() => {
                      setBankMovTipo('ENTRADA');
                      setBankMovTipoLancamento('SALARIO');
                    }} 
                    className="accent-emerald-600 cursor-pointer"
                  />
                  <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">+ Entrada (Salário / Injeção)</span>
                </label>
                
                <label className="flex-1 flex items-center justify-center gap-2 p-2 rounded-lg cursor-pointer transition-all hover:bg-rose-50 dark:hover:bg-rose-950/30">
                  <input 
                    type="radio" 
                    name="tipo" 
                    value="SAIDA" 
                    checked={bankMovTipo === 'SAIDA'} 
                    onChange={() => {
                      setBankMovTipo('SAIDA');
                      setBankMovTipoLancamento('BOLETO');
                    }} 
                    className="accent-rose-600 cursor-pointer"
                  />
                  <span className="text-xs font-bold text-rose-600 dark:text-rose-400">- Saída (Boleto / Pagamento)</span>
                </label>
              </div>

              {/* Descrição simples */}
              <div>
                <label className="text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Descrição</label>
                <input 
                  type="text" 
                  value={bankMovDesc}
                  onChange={e => setBankMovDesc(e.target.value)}
                  placeholder="Ex: Salário Empresa, Pagamento Boleto Luz, Pix Fulano" 
                  className="w-full mt-1 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 rounded-lg p-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  required 
                />
              </div>

              {/* Valor e Data */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Valor (R$)</label>
                  <input 
                    type="number" 
                    step="0.01" 
                    min="0.01"
                    value={bankMovValor}
                    onChange={e => setBankMovValor(e.target.value === "" ? "" : Number(e.target.value))}
                    placeholder="0,00" 
                    className="w-full mt-1 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 rounded-lg p-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    required 
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Data</label>
                  <input 
                    type="date" 
                    value={bankMovData}
                    onChange={e => setBankMovData(e.target.value)}
                    className="w-full mt-1 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 rounded-lg p-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    required 
                  />
                </div>
              </div>

              {/* Tipo de Movimento / Origem (Sem categorias de gastos miúdos) */}
              <div>
                <label className="text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">Tipo de Lançamento</label>
                <select 
                  value={bankMovTipoLancamento}
                  onChange={e => setBankMovTipoLancamento(e.target.value)}
                  className="w-full mt-1 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 rounded-lg p-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {bankMovTipo === 'ENTRADA' ? (
                    <>
                      <option value="SALARIO">Salário</option>
                      <option value="PIX_RECEBIDO">Pix / Transferência Recebida</option>
                      <option value="INJECAO">Ajuste de Saldo / Injeção</option>
                    </>
                  ) : (
                    <>
                      <option value="BOLETO">Pagamento de Boleto</option>
                      <option value="DEBITO_AUTOMATICO">Débito Automático</option>
                      <option value="FATURA_CARTAO">Pagamento de Fatura</option>
                      <option value="PIX_ENVIADO">Pix / Transferência Enviada</option>
                      <option value="SAQUE">Saque / Ajuste Negativo</option>
                    </>
                  )}
                </select>
              </div>

              <button 
                type="submit" 
                disabled={bankMovSaving}
                className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-medium rounded-lg disabled:opacity-50 transition-all cursor-pointer shadow-md shadow-indigo-600/30"
              >
                {bankMovSaving ? "Salvando..." : (bankMovEditingId ? "Salvar Alterações" : "Confirmar Lançamento")}
              </button>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
