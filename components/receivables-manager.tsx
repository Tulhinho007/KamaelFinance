"use client";

import React, { useState, useEffect } from "react";
import {
  HandCoins,
  Plus,
  Calendar,
  CheckCircle2,
  Clock,
  ChevronDown,
  ChevronUp,
  Trash2,
  Wallet,
  ArrowDownRight,
  TrendingUp,
  Search,
  X,
  Loader2,
  AlertCircle
} from "lucide-react";
import {
  getReceivablesAction,
  createReceivableAction,
  receiveReceivableInstallmentAction,
  deleteReceivableInstallmentAction,
  deleteReceivableAction,
  getWalletsAction
} from "@/lib/actions";
import { useModal } from "@/components/ui/custom-dialog-provider";
import { CurrencyValue } from "@/components/currency-value";
import { usePrivacyMode } from "@/components/privacy-context";
import { parseCurrencyInput } from "@/lib/constants";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const formatDateDisplay = (dateStr?: string | null) => {
  if (!dateStr) return "";
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  const [year, month, day] = parts;
  return `${day}/${month}/${year}`;
};

export type ReceivableItem = {
  id: string;
  title: string;
  startDate: string;
  dueDate: string | null;
  totalAmount: number;
  receivedAmount: number;
  remainingAmount: number;
  pct: number;
  status: string; // "ACTIVE" | "COMPLETED"
  completedAt: string | null;
  history: {
    id: string;
    date: string;
    amount: number;
    walletId: string | null;
    walletTitle: string;
    transactionId: string | null;
  }[];
};

interface ReceivablesManagerProps {
  initialWallets?: any[];
  onBalanceUpdate?: () => void;
}

export function ReceivablesManager({ initialWallets, onBalanceUpdate }: ReceivablesManagerProps = {}) {
  const { showAlert, showConfirm } = useModal();
  const { isPrivate } = usePrivacyMode();
  const brl = (v: number) =>
    isPrivate ? "R$ •••••" : (v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const [receivables, setReceivables] = useState<ReceivableItem[]>([]);
  const [wallets, setWallets] = useState<any[]>(() => {
    if (initialWallets && initialWallets.length > 0) {
      return initialWallets.filter((w: any) => w.walletType !== "CREDIT_CARD" && w.walletType !== "credit_card");
    }
    return [];
  });
  const [loading, setLoading] = useState(true);
  const [filterTab, setFilterTab] = useState<"ativos" | "quitados" | "todos">("ativos");
  const [searchTerm, setSearchTerm] = useState("");

  // Expansão de histórico individual de cada card
  const [expandedIds, setExpandedIds] = useState<string[]>([]);

  // Modal Novo Valor a Receber
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [newDesc, setNewDesc] = useState("");
  const [newDebtor, setNewDebtor] = useState("");
  const [newTotal, setNewTotal] = useState<string>("");
  const [newStartDate, setNewStartDate] = useState(new Date().toISOString().split("T")[0]);
  const [newDueDate, setNewDueDate] = useState("");
  const [isSubmittingNew, setIsSubmittingNew] = useState(false);

  // Modal Abater / Receber Parcela
  const [selectedReceivable, setSelectedReceivable] = useState<ReceivableItem | null>(null);
  const [paymentAmount, setPaymentAmount] = useState<string>("");
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().split("T")[0]);
  const [paymentWalletId, setPaymentWalletId] = useState("");
  const [paymentNotes, setPaymentNotes] = useState("");
  const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);

  // Sincroniza carteiras se passadas ou atualizadas externamente via props
  useEffect(() => {
    if (initialWallets && initialWallets.length > 0) {
      const nonCredit = initialWallets.filter((w: any) => w.walletType !== "CREDIT_CARD" && w.walletType !== "credit_card");
      setWallets(nonCredit);
    }
  }, [initialWallets]);

  const loadData = async () => {
    try {
      setLoading(true);
      const [recs, wls] = await Promise.all([
        getReceivablesAction(),
        getWalletsAction()
      ]);
      setReceivables(recs);
      const nonCredit = (wls || []).filter((w: any) => w.walletType !== "CREDIT_CARD" && w.walletType !== "credit_card");
      setWallets(nonCredit);
    } catch (err) {
      console.error("Erro ao carregar valores a receber:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const toggleExpand = (id: string) => {
    setExpandedIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  // Criação de Nova Cobrança
  const handleCreateReceivable = async (e: React.FormEvent) => {
    e.preventDefault();
    const totalNum = parseCurrencyInput(newTotal);
    if (!newDesc.trim() || totalNum <= 0) {
      showAlert("Por favor, preencha a descrição e o valor acordado.", { variant: "warning" });
      return;
    }

    try {
      setIsSubmittingNew(true);
      await createReceivableAction({
        description: newDesc.trim(),
        debtor: newDebtor.trim() || undefined,
        totalAmount: totalNum,
        startDate: newStartDate,
        dueDate: newDueDate || undefined,
      });

      setNewDesc("");
      setNewDebtor("");
      setNewTotal("");
      setNewDueDate("");
      setIsCreateModalOpen(false);
      showAlert("Valor a receber cadastrado com sucesso!", { variant: "success" });
      await loadData();
    } catch (err) {
      console.error(err);
      showAlert("Erro ao cadastrar valor a receber.", { variant: "error" });
    } finally {
      setIsSubmittingNew(false);
    }
  };

  // Abrir Modal de Pagamento
  const openPaymentModal = async (item: ReceivableItem) => {
    setSelectedReceivable(item);
    setPaymentAmount(
      item.remainingAmount > 0
        ? item.remainingAmount.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        : ""
    );
    setPaymentDate(new Date().toISOString().split("T")[0]);
    setPaymentNotes("");
    setPaymentWalletId("");

    // Carrega contas bancárias frescas do banco em tempo real
    try {
      const freshWallets = await getWalletsAction();
      const nonCredit = (freshWallets || []).filter((w: any) => w.walletType !== "CREDIT_CARD" && w.walletType !== "credit_card");
      setWallets(nonCredit);
    } catch (e) {
      console.error("Erro ao carregar contas bancárias:", e);
    }
  };

  // Confirmar Recebimento de Parcela
  const handleConfirmPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReceivable) return;

    const val = parseCurrencyInput(paymentAmount);
    if (!val || val <= 0) {
      showAlert("Informe um valor válido para a parcela recebida.", { variant: "warning" });
      return;
    }
    if (!paymentWalletId) {
      showAlert("Selecione a conta bancária de destino do valor.", { variant: "warning" });
      return;
    }

    try {
      setIsSubmittingPayment(true);
      await receiveReceivableInstallmentAction({
        receivableId: selectedReceivable.id,
        amount: val,
        date: paymentDate,
        walletId: paymentWalletId,
        notes: paymentNotes.trim() || undefined,
      });

      const selectedWallet = wallets.find(w => w.id === paymentWalletId);
      const accName = selectedWallet?.bankName || selectedWallet?.title || "Conta";
      
      setSelectedReceivable(null);
      setPaymentWalletId("");
      
      showAlert(`Parcela de ${brl(val)} registrada com sucesso e creditada em "${accName}".`, {
        variant: "success"
      });

      await loadData();
      if (onBalanceUpdate) {
        onBalanceUpdate();
      }
    } catch (err) {
      console.error(err);
      showAlert("Erro ao registrar parcela recebida.", { variant: "error" });
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  // Excluir Parcela
  const handleDeleteInstallment = async (installmentId: string, amount: number) => {
    const confirmed = await showConfirm(
      `Deseja estornar esta parcela de ${brl(amount)}? O saldo da conta bancária de destino será estornado automaticamente.`,
      {
        title: "Estornar Parcela",
        variant: "danger",
        confirmText: "Estornar",
      }
    );
    if (!confirmed) return;

    try {
      await deleteReceivableInstallmentAction(installmentId);
      showAlert("Parcela estornada com sucesso.", { variant: "success" });
      await loadData();
    } catch (err) {
      console.error(err);
      showAlert("Erro ao estornar parcela.", { variant: "error" });
    }
  };

  // Excluir Cobrança Inteira
  const handleDeleteReceivable = async (item: ReceivableItem) => {
    const confirmed = await showConfirm(
      `Deseja remover o registro "${item.title}"?`,
      {
        title: "Excluir Valor a Receber",
        variant: "danger",
        confirmText: "Excluir",
      }
    );
    if (!confirmed) return;

    try {
      await deleteReceivableAction(item.id);
      showAlert("Registro excluído com sucesso.", { variant: "success" });
      await loadData();
    } catch (err) {
      console.error(err);
      showAlert("Erro ao excluir registro.", { variant: "error" });
    }
  };

  // Cálculos Consolidados
  const totalGeralAcordado = receivables.reduce((acc, r) => acc + r.totalAmount, 0);
  const totalGeralRecebido = receivables.reduce((acc, r) => acc + r.receivedAmount, 0);
  const totalGeralRestante = receivables.reduce((acc, r) => acc + r.remainingAmount, 0);
  const percentualGeral = totalGeralAcordado > 0
    ? Math.min(100, Math.round((totalGeralRecebido / totalGeralAcordado) * 100))
    : 0;

  // Filtragem dos Cards
  const filteredReceivables = receivables.filter(item => {
    const matchesFilter =
      filterTab === "todos"
        ? true
        : filterTab === "ativos"
        ? item.status !== "COMPLETED" && item.remainingAmount > 0
        : item.status === "COMPLETED" || item.remainingAmount <= 0;

    const matchesSearch =
      !searchTerm ||
      item.title.toLowerCase().includes(searchTerm.toLowerCase());

    return matchesFilter && matchesSearch;
  });

  return (
    <div className="space-y-6">
      
      {/* ── 1. HEADER COM RESUMO & BOTÃO NOVO VALOR A RECEBER ─────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-zinc-50 tracking-tight">
            Valores a receber e cobranças
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
            Acompanhe vendas parceladas, empréstimos a terceiros e abata parcelas com crédito automático em conta.
          </p>
        </div>

        <button
          onClick={() => setIsCreateModalOpen(true)}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-medium transition-colors cursor-pointer shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Novo valor a receber</span>
        </button>
      </div>

      {/* ── 2. CARDS RESUMO DO MÓDULO (3 CARDS ALINHADOS PELA MESMA BASE) ───── */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        
        {/* Card 1: Total Acordado */}
        <div className="p-5 bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg flex flex-col">
          <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
            Total acordado
          </span>
          <p className="text-2xl font-semibold text-slate-900 dark:text-zinc-50 tracking-tight mt-2">
            <CurrencyValue value={totalGeralAcordado} />
          </p>
          <div className="mt-auto pt-3">
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              {receivables.length} {receivables.length === 1 ? "cobrança registrada" : "cobranças registradas"}
            </p>
          </div>
        </div>

        {/* Card 2: Já Recebido com Barra Embutida */}
        <div className="p-5 bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg flex flex-col">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
              Total já recebido
            </span>
            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 tabular-nums">
              {percentualGeral}% quitado
            </span>
          </div>
          <p className="text-2xl font-semibold text-emerald-600 dark:text-emerald-400 tracking-tight mt-2">
            <CurrencyValue value={totalGeralRecebido} />
          </p>
          <div className="mt-auto pt-3 space-y-1.5">
            <div className="w-full bg-slate-100 dark:bg-zinc-800 rounded-full h-1.5 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500 bg-emerald-500"
                style={{ width: `${percentualGeral}%` }}
              />
            </div>
            <p className="text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
              {receivables.filter(r => r.status === "COMPLETED" || r.remainingAmount <= 0).length} de {receivables.length} {receivables.length === 1 ? "quitada" : "quitadas"}
            </p>
          </div>
        </div>

        {/* Card 3: Saldo Restante Pendente */}
        <div className="p-5 bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg flex flex-col">
          <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
            Saldo restante a receber
          </span>
          <p className="text-2xl font-semibold text-amber-600 dark:text-amber-400 tracking-tight mt-2">
            <CurrencyValue value={totalGeralRestante} />
          </p>
          <div className="mt-auto pt-3">
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              {receivables.filter(r => r.remainingAmount > 0).length} {receivables.filter(r => r.remainingAmount > 0).length === 1 ? "cobrança com saldo em aberto" : "cobranças com saldo em aberto"}
            </p>
          </div>
        </div>

      </div>

      {/* ── 3. FILTROS & BUSCA ──────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-zinc-900 rounded-md border border-slate-200 dark:border-white/[0.08] self-start">
          <button
            type="button"
            onClick={() => setFilterTab("ativos")}
            className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer ${
              filterTab === "ativos"
                ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-50 border border-slate-200/80 dark:border-white/[0.08]"
                : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100"
            }`}
          >
            Em aberto ({receivables.filter(r => r.remainingAmount > 0).length})
          </button>
          <button
            type="button"
            onClick={() => setFilterTab("quitados")}
            className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer ${
              filterTab === "quitados"
                ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-50 border border-slate-200/80 dark:border-white/[0.08]"
                : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100"
            }`}
          >
            Quitados ({receivables.filter(r => r.status === "COMPLETED" || r.remainingAmount <= 0).length})
          </button>
          <button
            type="button"
            onClick={() => setFilterTab("todos")}
            className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer ${
              filterTab === "todos"
                ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-50 border border-slate-200/80 dark:border-white/[0.08]"
                : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100"
            }`}
          >
            Todos ({receivables.length})
          </button>
        </div>

        {/* Campo de Busca */}
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500 absolute left-3 top-2.5 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder="Buscar por descrição ou pessoa..."
            className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 transition-colors"
          />
        </div>
      </div>

      {/* ── 4. LISTA DE CARDS DE ACOMPANHAMENTO ───────────────────────────────── */}
      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-6 h-6 text-slate-400 dark:text-zinc-500 animate-spin" />
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Carregando cobranças...</p>
        </div>
      ) : filteredReceivables.length === 0 ? (
        <div className="p-10 text-center flex flex-col items-center justify-center gap-3 bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08]">
          <HandCoins className="w-7 h-7 text-slate-400 dark:text-zinc-500" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Nenhum registro encontrado</h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400 max-w-sm mt-1">
              {searchTerm
                ? "Nenhum valor a receber corresponde à sua pesquisa."
                : filterTab === "quitados"
                ? "Você ainda não possui valores totalmente quitados."
                : "Cadastre parcelamentos de vendas ou cobranças para controlar pagamentos parciais."}
            </p>
          </div>
          <button
            onClick={() => setIsCreateModalOpen(true)}
            className="inline-flex items-center gap-1.5 py-2 px-3.5 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-medium mt-1 cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Novo valor a receber</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredReceivables.map(item => {
            const isCompleted = item.status === "COMPLETED" || item.remainingAmount <= 0;
            const isExpanded = expandedIds.includes(item.id);

            return (
              <div
                key={item.id}
                className={`p-5 bg-white dark:bg-zinc-900/70 rounded-lg border transition-colors space-y-4 ${
                  isCompleted
                    ? "border-emerald-500/30 dark:border-emerald-500/20"
                    : "border-slate-200 dark:border-white/[0.08]"
                }`}
              >
                {/* Header do Card */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-50 tracking-tight truncate">
                      {item.title}
                    </h3>
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-zinc-400 mt-1 flex-wrap">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-slate-400 dark:text-zinc-500" />
                        Início: {formatDateDisplay(item.startDate)}
                      </span>
                      {item.dueDate && (
                        <span>• Limite: {formatDateDisplay(item.dueDate)}</span>
                      )}
                    </div>
                  </div>

                  {/* Status & Ações */}
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-zinc-300">
                      <span className={`w-1.5 h-1.5 rounded-full ${isCompleted ? "bg-emerald-500" : "bg-amber-500"}`} />
                      {isCompleted ? "Quitado" : "Em aberto"}
                    </span>

                    <button
                      onClick={() => handleDeleteReceivable(item)}
                      className="p-1.5 text-slate-400 dark:text-zinc-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-md transition-colors cursor-pointer"
                      title="Excluir registro"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Barra de Progresso Visual */}
                <div className="space-y-1.5">
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-slate-500 dark:text-zinc-400">
                      Progresso de quitação
                    </span>
                    <span className="text-emerald-600 dark:text-emerald-400 font-medium tabular-nums">
                      {item.pct}%
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 dark:bg-zinc-800 rounded-full h-1.5 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500 bg-emerald-500"
                      style={{ width: `${item.pct}%` }}
                    />
                  </div>
                </div>

                {/* 3 Valores em Destaque no Card */}
                <div className="grid grid-cols-3 gap-2 p-3 bg-slate-50 dark:bg-zinc-950/60 rounded-md border border-slate-200/80 dark:border-white/[0.06] text-center">
                  <div>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
                      Total
                    </span>
                    <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">
                      {brl(item.totalAmount)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
                      Recebido
                    </span>
                    <span className="text-xs sm:text-sm font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {brl(item.receivedAmount)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
                      Restante
                    </span>
                    <span className="text-xs sm:text-sm font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
                      {brl(item.remainingAmount)}
                    </span>
                  </div>
                </div>

                {/* Botão de Ação: Abater / Receber Parcela */}
                {!isCompleted && (
                  <button
                    onClick={() => openPaymentModal(item)}
                    className="w-full py-2 px-3.5 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 font-medium text-xs transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <ArrowDownRight className="w-3.5 h-3.5" />
                    <span>Abater / receber parcela</span>
                  </button>
                )}

                {/* Mini-histórico Expansível */}
                <div className="border-t border-slate-200/80 dark:border-white/[0.08] pt-2.5">
                  <button
                    type="button"
                    onClick={() => toggleExpand(item.id)}
                    className="w-full flex items-center justify-between text-xs font-medium text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 py-1 cursor-pointer transition-colors"
                  >
                    <span>
                      Histórico de pagamentos ({item.history.length} {item.history.length === 1 ? "parcela" : "parcelas"})
                    </span>
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4 text-slate-400 dark:text-zinc-500" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400 dark:text-zinc-500" />
                    )}
                  </button>

                  {isExpanded && (
                    <div className="mt-2 space-y-1.5">
                      {item.history.length === 0 ? (
                        <p className="text-xs text-slate-400 dark:text-zinc-500 text-center py-2">
                          Nenhuma parcela recebida ainda.
                        </p>
                      ) : (
                        item.history.map((h, idx) => (
                          <div
                            key={h.id}
                            className="flex items-center justify-between p-2.5 rounded-md bg-slate-50 dark:bg-zinc-950/60 border border-slate-200/80 dark:border-white/[0.06] text-xs"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="w-5 h-5 rounded-full bg-slate-200/80 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 text-[10px] font-semibold flex items-center justify-center shrink-0 tabular-nums">
                                {item.history.length - idx}
                              </span>
                              <div className="min-w-0">
                                <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                  +{brl(h.amount)}
                                </span>
                                <span className="text-[11px] text-slate-500 dark:text-zinc-400 block truncate">
                                  {formatDateDisplay(h.date)} • Creditado em {h.walletTitle}
                                </span>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleDeleteInstallment(h.id, h.amount)}
                              className="p-1 text-slate-400 dark:text-zinc-500 hover:text-rose-600 dark:hover:text-rose-400 rounded-md transition-colors cursor-pointer shrink-0"
                              title="Estornar parcela"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>

              </div>
            );
          })}
        </div>
      )}

      {/* ── MODAL: NOVO VALOR A RECEBER ───────────────────────────────────── */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-zinc-900 rounded-t-2xl sm:rounded-xl border border-slate-200 dark:border-white/[0.1] w-full max-w-md p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 space-y-5 text-slate-900 dark:text-zinc-100 max-h-[92vh] overflow-y-auto">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mt-1 sm:hidden" />
            <div className="flex justify-between items-center pb-3 border-b border-slate-200 dark:border-white/[0.08]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-50">Novo valor a receber</h3>
              <button
                onClick={() => setIsCreateModalOpen(false)}
                className="text-slate-400 dark:text-zinc-500 hover:text-slate-700 dark:hover:text-zinc-200 p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateReceivable} className="space-y-4">
              {/* Descrição */}
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                  Descrição da venda / cobrança
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={newDesc}
                  onChange={e => setNewDesc(e.target.value)}
                  placeholder="Ex: Venda PC, Empréstimo, Freela Design..."
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 transition-colors"
                />
              </div>

              {/* Devedor / Pessoa */}
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                  Devedor / pessoa (opcional)
                </label>
                <input
                  type="text"
                  value={newDebtor}
                  onChange={e => setNewDebtor(e.target.value)}
                  placeholder="Ex: Primo, João Silva, Cliente X..."
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 transition-colors"
                />
              </div>

              {/* Valor Total Acordado */}
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                  Valor total acordado (R$)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={newTotal}
                  onChange={e => setNewTotal(e.target.value.replace(/[^0-9.,]/g, ""))}
                  placeholder="Ex: 1700,00"
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 transition-colors"
                />
              </div>

              {/* Datas */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                    Data de início
                  </label>
                  <input
                    type="date"
                    required
                    value={newStartDate}
                    onChange={e => setNewStartDate(e.target.value)}
                    className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 [color-scheme:light] dark:[color-scheme:dark]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                    Previsão / limite
                  </label>
                  <input
                    type="date"
                    value={newDueDate}
                    onChange={e => setNewDueDate(e.target.value)}
                    className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 [color-scheme:light] dark:[color-scheme:dark]"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="flex-1 py-2.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 text-xs font-medium transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingNew}
                  className="flex-1 py-2.5 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-medium disabled:opacity-60 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  {isSubmittingNew ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5" />
                      <span>Cadastrar cobrança</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL: ABATER / RECEBER PARCELA ─────────────────────────────────── */}
      {selectedReceivable && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-zinc-900 rounded-t-2xl sm:rounded-xl border border-slate-200 dark:border-white/[0.1] w-full max-w-md p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 space-y-5 text-slate-900 dark:text-zinc-100 max-h-[92vh] overflow-y-auto">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mt-1 sm:hidden" />
            <div className="flex justify-between items-center pb-3 border-b border-slate-200 dark:border-white/[0.08]">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-50">Receber parcela</h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 truncate max-w-xs mt-0.5">{selectedReceivable.title}</p>
              </div>
              <button
                onClick={() => setSelectedReceivable(null)}
                className="text-slate-400 dark:text-zinc-500 hover:text-slate-700 dark:hover:text-zinc-200 p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Banner de Saldo Restante */}
            <div className="p-3 bg-slate-50 dark:bg-zinc-950/60 border border-slate-200 dark:border-white/[0.08] rounded-md flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                Saldo restante
              </span>
              <span className="text-sm font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                {brl(selectedReceivable.remainingAmount)}
              </span>
            </div>

            <form onSubmit={handleConfirmPayment} className="space-y-4">
              {/* Valor Pago */}
              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300">
                    Valor recebido (R$)
                  </label>
                  {selectedReceivable.remainingAmount > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setPaymentAmount(
                          selectedReceivable.remainingAmount.toLocaleString("pt-BR", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })
                        )
                      }
                      className="text-xs font-medium text-slate-700 dark:text-zinc-300 underline underline-offset-2 hover:text-slate-900 dark:hover:text-zinc-100 cursor-pointer tabular-nums"
                    >
                      Quitar tudo ({brl(selectedReceivable.remainingAmount)})
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  autoFocus
                  value={paymentAmount}
                  onChange={e => setPaymentAmount(e.target.value.replace(/[^0-9.,]/g, ""))}
                  placeholder="0,00"
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-semibold tabular-nums text-emerald-600 dark:text-emerald-400 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 transition-colors"
                />
              </div>

              {/* Conta Bancária de Destino */}
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                  Conta de destino
                </label>
                <select
                  required
                  value={paymentWalletId}
                  onChange={e => setPaymentWalletId(e.target.value)}
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 cursor-pointer"
                >
                  <option value="">Selecione a conta bancária...</option>
                  {wallets.map((account: any) => {
                    const accountName = account.bankName || account.title || "Conta";
                    const accountBalance = Number(account.currentTotal ?? account.currentBalance ?? 0);
                    return (
                      <option key={account.id} value={account.id}>
                        {accountName} (R$ {accountBalance.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })})
                      </option>
                    );
                  })}
                </select>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1">
                  O valor será lançado automaticamente como entrada no extrato desta conta.
                </p>
              </div>

              {/* Data do Pagamento */}
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                  Data do pagamento
                </label>
                <input
                  type="date"
                  required
                  value={paymentDate}
                  onChange={e => setPaymentDate(e.target.value)}
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 [color-scheme:light] dark:[color-scheme:dark]"
                />
              </div>

              {/* Anotações */}
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                  Observações (opcional)
                </label>
                <input
                  type="text"
                  value={paymentNotes}
                  onChange={e => setPaymentNotes(e.target.value)}
                  placeholder="Ex: Parcela 2 via Pix, pagamento parcial..."
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 transition-colors"
                />
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedReceivable(null)}
                  className="flex-1 py-2.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 text-xs font-medium transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingPayment}
                  className="flex-1 py-2.5 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-medium disabled:opacity-60 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  {isSubmittingPayment ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Confirmar recebimento</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
