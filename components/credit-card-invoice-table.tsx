"use client";

import React, { useMemo, useState, useEffect } from "react";
import {
  CheckCircle2,
  Clock,
  AlertCircle,
  Repeat,
  Pencil,
  Trash2,
  CopyPlus,
  CreditCard,
  Inbox,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { isTransactionEstorno } from "@/lib/invoice-utils";
import { CurrencyValue } from "@/components/currency-value";

export interface CreditCardTransaction {
  id: string;
  description: string;
  category?: string | { name: string; color?: string | null } | null;
  amount: number;
  date: string | Date;
  purchaseDate?: string | Date | null;
  competenceDate?: string | Date | null;
  type?: "INCOME" | "EXPENSE" | string;
  status?: "PAID" | "PENDING" | "COMPLETED" | "pago" | "pendente" | "aberta" | string;
  isPaid?: boolean;
  installmentLabel?: string;
  currentInstallment?: number;
  installmentsCount?: number;
  installmentGroupId?: string | null;
  isRecurring?: boolean;
  repeatNextMonth?: boolean;
  tags?: string | null;
  subtype?: "vista" | "parcelado" | "assinatura" | string;
  paymentMethod?: string;
  isEstorno?: boolean;
  tipo?: string;
  source?: string;
}

export interface CreditCardInvoiceTableProps {
  transactions: CreditCardTransaction[];
  selectedIds?: string[];
  onToggleSelect?: (id: string) => void;
  onToggleSelectAll?: () => void;
  onEdit?: (transaction: CreditCardTransaction) => void;
  onDelete?: (transaction: CreditCardTransaction) => void;
  onDuplicate?: (transaction: CreditCardTransaction) => void;
  onToggleStatus?: (id: string) => void;
  onViewInstallments?: (transaction: CreditCardTransaction) => void;
  togglingId?: string | null;
  dateColumnHeader?: string;
  isLoading?: boolean;
  emptyMessage?: string;
  className?: string;
}

/** Extrai chave YYYY-MM-DD para agrupamento */
const getDateKey = (dateVal?: string | Date | null): string => {
  if (!dateVal) return "SEM_DATA";
  try {
    if (typeof dateVal === "string") {
      return dateVal.split("T")[0];
    }
    if (dateVal instanceof Date && !isNaN(dateVal.getTime())) {
      const y = dateVal.getFullYear();
      const m = String(dateVal.getMonth() + 1).padStart(2, "0");
      const d = String(dateVal.getDate()).padStart(2, "0");
      return `${y}-${m}-${d}`;
    }
  } catch {
    // fallback
  }
  return String(dateVal);
};

/** Formata rótulo do dia para cabeçalho do grupo (ex: 08 DE SET ou HOJE) */
const formatDayHeaderLabel = (dateKey: string): string => {
  if (!dateKey || dateKey === "SEM_DATA") return "Sem Data";

  const now = new Date();
  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, "0")}-${String(yesterday.getDate()).padStart(2, "0")}`;

  if (dateKey === todayKey) return "HOJE";
  if (dateKey === yesterdayKey) return "ONTEM";

  const parts = dateKey.split("-");
  if (parts.length === 3) {
    const day = parts[2];
    const monthIndex = parseInt(parts[1], 10) - 1;
    const monthShorts = [
      "JAN", "FEV", "MAR", "ABR", "MAI", "JUN",
      "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"
    ];
    const monthStr = monthShorts[monthIndex] || parts[1];
    return `${day} DE ${monthStr}`;
  }

  return dateKey.toUpperCase();
};

/** Formata data para dd/mm/aaaa */
const formatDate = (dateVal?: string | Date | null): string => {
  if (!dateVal) return "-";
  try {
    const raw = typeof dateVal === "string" ? dateVal.split("T")[0] : dateVal.toISOString().split("T")[0];
    const parts = raw.split("-");
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
  } catch {
    // fallback
  }
  return String(dateVal);
};

/** Formata competência / referência (ex: Ref. Set/2026) */
const formatReference = (compVal?: string | Date | null): string | null => {
  if (!compVal) return null;
  try {
    const raw = typeof compVal === "string" ? compVal.split("T")[0] : compVal.toISOString().split("T")[0];
    const parts = raw.split("-");
    if (parts.length >= 2) {
      const monthShorts = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
      const mIdx = Number(parts[1]) - 1;
      return `${monthShorts[mIdx] || parts[1]}/${parts[0]}`;
    }
  } catch {
    // fallback
  }
  return null;
};

/** Verifica se a competência difere do mês da compra */
const isDifferentCompetence = (
  dateVal?: string | Date | null,
  compVal?: string | Date | null
): boolean => {
  if (!dateVal || !compVal) return false;
  try {
    const d = typeof dateVal === "string" ? dateVal.split("T")[0] : dateVal.toISOString().split("T")[0];
    const c = typeof compVal === "string" ? compVal.split("T")[0] : compVal.toISOString().split("T")[0];
    const dParts = d.split("-");
    const cParts = c.split("-");
    if (dParts.length < 2 || cParts.length < 2) return false;
    return dParts[0] !== cParts[0] || dParts[1] !== cParts[1];
  } catch {
    return false;
  }
};

/** Formata moeda brasileira */
const formatBRL = (val: number): string => {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(val);
};

/** Renderiza badge estilizada da forma de pagamento */
const renderPaymentMethodBadge = (pm?: string) => {
  const norm = (pm || "").toUpperCase();
  switch (norm) {
    case "PIX":
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium tracking-wide bg-teal-50 text-teal-700 border border-teal-200/60 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800/60 whitespace-nowrap">
          PIX
        </span>
      );
    case "BOLETO":
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium tracking-wide bg-amber-50 text-amber-700 border border-amber-200/60 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60 whitespace-nowrap">
          Boleto
        </span>
      );
    case "DEBITO":
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium tracking-wide bg-blue-50 text-blue-700 border border-blue-200/60 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60 whitespace-nowrap">
          Débito
        </span>
      );
    case "CREDITO":
    case "CARTAO_CREDITO":
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium tracking-wide bg-purple-50 text-purple-700 border border-purple-200/60 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800/60 whitespace-nowrap">
          Crédito
        </span>
      );
    case "DINHEIRO":
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium tracking-wide bg-emerald-50 text-emerald-700 border border-emerald-200/60 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60 whitespace-nowrap">
          Dinheiro
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium tracking-wide bg-blue-50 text-blue-700 border border-blue-200/60 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60 whitespace-nowrap">
          {pm || "Débito"}
        </span>
      );
  }
};

export function CreditCardInvoiceTable({
  transactions = [],
  selectedIds = [],
  onToggleSelect,
  onToggleSelectAll,
  onEdit,
  onDelete,
  onDuplicate,
  onToggleStatus,
  onViewInstallments,
  togglingId,
  dateColumnHeader = "Data Compra",
  isLoading = false,
  emptyMessage = "Nenhum lançamento encontrado para esta fatura.",
  className,
}: CreditCardInvoiceTableProps) {
  const hasSelection = Boolean(onToggleSelect);
  const isAllSelected =
    transactions.length > 0 && selectedIds.length === transactions.length;
  const isPartiallySelected =
    selectedIds.length > 0 && selectedIds.length < transactions.length;

  // Agrupamento de transações por dia e cálculo do consolidado diário
  const groupedTransactions = useMemo(() => {
    const groupsMap = new Map<
      string,
      {
        dateKey: string;
        dateLabel: string;
        transactions: CreditCardTransaction[];
        totalExpense: number;
        totalIncome: number;
      }
    >();

    for (const tx of transactions) {
      const txDate = tx.purchaseDate || tx.date;
      const dateKey = getDateKey(txDate);

      if (!groupsMap.has(dateKey)) {
        groupsMap.set(dateKey, {
          dateKey,
          dateLabel: formatDayHeaderLabel(dateKey),
          transactions: [],
          totalExpense: 0,
          totalIncome: 0,
        });
      }

      const group = groupsMap.get(dateKey)!;
      group.transactions.push(tx);

      const isEstorno = isTransactionEstorno(tx);
      const amount = typeof tx.amount === "number" ? tx.amount : Number(tx.amount) || 0;
      if (isEstorno) {
        // Item estornado é neutro: cancelado, não entra nas despesas ativas da fatura
      } else if (tx.type === "INCOME") {
        group.totalIncome += amount;
      } else {
        group.totalExpense += amount;
      }
    }

    // Ordena os grupos por data decrescente (mais recente primeiro)
    return Array.from(groupsMap.values()).sort((a, b) => {
      if (a.dateKey === "SEM_DATA") return 1;
      if (b.dateKey === "SEM_DATA") return -1;
      return b.dateKey.localeCompare(a.dateKey);
    });
  }, [transactions]);

  // ── Accordion por Data: Estado local de dias expandidos ─────────────────────
  const [expandedDays, setExpandedDays] = useState<Record<string, boolean>>({});

  // Inicialização: Deixa apenas os 2 dias mais recentes (índices 0 e 1) abertos por padrão
  useEffect(() => {
    if (groupedTransactions.length === 0) return;
    setExpandedDays((prev) => {
      const next: Record<string, boolean> = { ...prev };
      groupedTransactions.forEach((group, index) => {
        if (next[group.dateKey] === undefined) {
          next[group.dateKey] = index < 2; // HOJE e ONTEM (os dois primeiros mais recentes)
        }
      });
      return next;
    });
  }, [groupedTransactions]);

  const isDayExpanded = (dateKey: string, index: number): boolean => {
    return expandedDays[dateKey] !== undefined ? expandedDays[dateKey] : index < 2;
  };

  const toggleDay = (dateKey: string, index: number) => {
    const current = isDayExpanded(dateKey, index);
    setExpandedDays((prev) => ({
      ...prev,
      [dateKey]: !current,
    }));
  };

  const allExpanded =
    groupedTransactions.length > 0 &&
    groupedTransactions.every((g, idx) => isDayExpanded(g.dateKey, idx));

  const toggleExpandAll = () => {
    const nextState = !allExpanded;
    const next: Record<string, boolean> = {};
    groupedTransactions.forEach((g) => {
      next[g.dateKey] = nextState;
    });
    setExpandedDays(next);
  };

  const containerClasses = [
    "max-h-[580px] overflow-y-auto overflow-x-auto scrollbar-thin scrollbar-thumb-slate-200 dark:scrollbar-thumb-zinc-700",
    className !== undefined
      ? className
      : "bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] w-full"
  ].join(" ");

  return (
    <div className={containerClasses}>
      {/* Barra de Ações Rápidas: Expandir / Recolher Todos */}
      {groupedTransactions.length > 0 && (
        <div className="flex items-center justify-between px-4 py-2 bg-slate-50/70 dark:bg-zinc-950/50 border-b border-slate-100 dark:border-white/[0.06] text-xs select-none">
          <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
            Extrato diário ({groupedTransactions.length} {groupedTransactions.length === 1 ? "dia" : "dias"})
          </span>
          <button
            type="button"
            onClick={toggleExpandAll}
            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 dark:text-zinc-300 hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] px-2.5 py-1 rounded-md hover:bg-slate-50 dark:hover:bg-zinc-800"
          >
            {allExpanded ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Recolher todos</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Expandir todos</span>
              </>
            )}
          </button>
        </div>
      )}
      {/* VISÃO DESKTOP: Tabela tradicional */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full table-fixed border-collapse text-left">
        {/* Cabeçalho */}
        <thead className="sticky top-0 z-10 bg-slate-50/90 dark:bg-zinc-950/90 border-b border-slate-100 dark:border-white/[0.06]">
          <tr>
            {hasSelection && (
              <th className="w-9 px-2 py-2.5 text-center">
                <input
                  type="checkbox"
                  checked={isAllSelected}
                  ref={(el) => {
                    if (el) el.indeterminate = isPartiallySelected;
                  }}
                  onChange={onToggleSelectAll}
                  aria-label="Selecionar todos os lançamentos"
                  className="w-4 h-4 rounded border-slate-300 dark:border-zinc-700 accent-zinc-900 dark:accent-zinc-100 cursor-pointer"
                />
              </th>
            )}
            <th className="w-28 text-slate-400 dark:text-zinc-500 text-[11px] font-medium uppercase tracking-wider py-2.5 px-3 text-left whitespace-nowrap">
              {dateColumnHeader}
            </th>
            <th className="w-[38%] max-w-0 truncate text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-zinc-500 py-2.5 px-3 text-left">
              Descrição
            </th>
            <th className="w-32 truncate text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-zinc-500 py-2.5 px-3 text-left">
              Categoria
            </th>
            <th className="w-28 text-left text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-zinc-500 py-2.5 px-3 whitespace-nowrap">
              Método
            </th>
            <th className="w-32 text-right font-medium whitespace-nowrap text-[11px] uppercase tracking-wider text-slate-400 dark:text-zinc-500 py-2.5 px-3">
              Valor
            </th>
            <th className="w-24 text-right whitespace-nowrap text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-zinc-500 py-2.5 px-3">
              Ações
            </th>
          </tr>
        </thead>

        {/* Corpo da Tabela */}
        <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
          {isLoading ? (
            <tr>
              <td
                colSpan={hasSelection ? 7 : 6}
                className="py-12 px-4 text-center text-sm text-slate-400 dark:text-slate-500"
              >
                <div className="flex flex-col items-center justify-center gap-2">
                  <div className="w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
                  <p className="text-xs font-medium">Carregando lançamentos...</p>
                </div>
              </td>
            </tr>
          ) : transactions.length === 0 ? (
            <tr>
              <td
                colSpan={hasSelection ? 7 : 6}
                className="py-14 px-4 text-center text-sm text-slate-400 dark:text-slate-500"
              >
                <div className="flex flex-col items-center justify-center gap-2.5 max-w-sm mx-auto">
                  <div className="w-12 h-12 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 flex items-center justify-center text-slate-400 dark:text-slate-500 shadow-inner">
                    <Inbox className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                    Nenhuma despesa listada
                  </p>
                  <p className="text-xs text-slate-400 dark:text-slate-500">
                    {emptyMessage}
                  </p>
                </div>
              </td>
            </tr>
          ) : (
            groupedTransactions.map((group, groupIndex) => {
              const isExpanded = isDayExpanded(group.dateKey, groupIndex);
              const txCount = group.transactions.length;
              const countText = `${txCount} ${txCount === 1 ? "compra" : "compras"}`;

              return (
                <React.Fragment key={group.dateKey}>
                  {/* Linha Divisória de Data (Cabeçalho do Dia com Toggle Accordion) */}
                  <tr
                    onClick={() => toggleDay(group.dateKey, groupIndex)}
                    className="bg-slate-50/80 dark:bg-zinc-950/60 border-y border-slate-100 dark:border-white/[0.06] cursor-pointer hover:bg-slate-100/80 dark:hover:bg-zinc-800/60 transition-colors select-none group"
                    title={`Clique para ${isExpanded ? "recolher" : "expandir"} os lançamentos deste dia`}
                  >
                    <td colSpan={hasSelection ? 7 : 6} className="px-3 py-2">
                      <div className="flex items-center justify-between">
                        {/* Lado Esquerdo: Ícone Chevron + Data Formatada + Contador */}
                        <div className="flex items-center gap-2">
                          <span className="p-0.5 rounded text-slate-400 group-hover:text-slate-700 dark:group-hover:text-zinc-200 transition-colors">
                            <ChevronDown
                              className={`w-3.5 h-3.5 transition-transform duration-200 ${
                                !isExpanded ? "-rotate-90 text-slate-400 dark:text-zinc-500" : "rotate-0 text-slate-700 dark:text-zinc-200"
                              }`}
                            />
                          </span>
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-300">
                            {group.dateLabel}
                          </span>
                          <span className="text-[11px] text-slate-400 dark:text-zinc-500">
                            ({countText})
                          </span>
                        </div>

                        {/* Lado Direito: Total Gasto / Recebido no dia */}
                        <div className="flex items-center gap-3">
                          {group.totalIncome > 0 && (
                            <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                              + {formatBRL(group.totalIncome)}
                            </span>
                          )}
                          {(group.totalExpense > 0 || group.totalIncome === 0) && (
                            <span className="text-[11px] font-semibold text-slate-700 dark:text-zinc-300 tabular-nums">
                              {formatBRL(group.totalExpense)}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>

                  {/* Transações do Dia (Renderizadas somente se expandido) */}
                  {isExpanded &&
                    group.transactions.map((tx) => {
                  const isSelected = selectedIds.includes(tx.id);
                  const txDate = tx.purchaseDate || tx.date;
                  const dateFormatted = formatDate(txDate);

                  // Tratamento de parcelas e descrição
                  const match = tx.description.match(/\((\d+)\/(\d+)\)/);
                  const cleanDesc = tx.description.replace(/\s*\(\d+\/\d+\)$/, "").trim();
                  const currInst = tx.currentInstallment || (match ? Number(match[1]) : null);
                  const totalInst = tx.installmentsCount || (match ? Number(match[2]) : null);
                  const displayInstallment =
                    tx.installmentLabel || (currInst && totalInst ? `${currInst}/${totalInst}` : null);

                  // Mês de referência
                  const diffComp = isDifferentCompetence(txDate, tx.competenceDate);
                  const refBadge = diffComp ? formatReference(tx.competenceDate) : null;

                  // Indicador de repetição / recorrência
                  const isRepeating = Boolean(
                    tx.isRecurring ||
                    tx.repeatNextMonth ||
                    tx.subtype === "assinatura" ||
                    (tx.tags && tx.tags.toLowerCase().includes("recorrente"))
                  );

                  // Categoria
                  const categoryName =
                    typeof tx.category === "string"
                      ? tx.category
                      : tx.category?.name || "Geral";

                  // Status
                  const normalizedStatus = (tx.status || (tx.isPaid ? "PAID" : "PENDING")).toUpperCase();
                  const isPaid = normalizedStatus === "PAID" || normalizedStatus === "COMPLETED" || normalizedStatus === "PAGO" || normalizedStatus === "RECEBIDO";
                  const isOpen = normalizedStatus === "OPEN" || normalizedStatus === "ABERTA";

                  const isEstorno = isTransactionEstorno(tx);

                  return (
                    <tr
                      key={tx.id}
                      className={`border-b border-slate-100 dark:border-white/[0.06] hover:bg-slate-50/70 dark:hover:bg-zinc-800/40 transition-colors ${
                        isSelected ? "bg-slate-100/80 dark:bg-zinc-800/60" : ""
                      }`}
                    >
                      {/* Checkbox de Seleção */}
                      {hasSelection && (
                        <td className="w-9 px-2 py-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => onToggleSelect && onToggleSelect(tx.id)}
                            aria-label={`Selecionar ${cleanDesc}`}
                            className="w-4 h-4 rounded border-slate-300 dark:border-zinc-700 accent-zinc-900 dark:accent-zinc-100 cursor-pointer"
                          />
                        </td>
                      )}

                      {/* 1. DATA (exibição discreta) */}
                      <td className="w-28 py-2.5 px-3 text-xs text-slate-500 dark:text-zinc-400 text-left whitespace-nowrap tabular-nums">
                        {dateFormatted}
                      </td>

                      {/* 2. DESCRIÇÃO + BADGES (limitado para não estourar layout) */}
                      <td className="w-[38%] max-w-0 py-2.5 px-3 text-left">
                        <div className="max-w-full min-w-0">
                          <span
                            className="block truncate text-xs font-medium text-slate-900 dark:text-zinc-100"
                            title={cleanDesc}
                          >
                            {cleanDesc}
                          </span>

                          {/* Badges auxiliares */}
                          {(isEstorno || displayInstallment || refBadge || isRepeating) && (
                            <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                              {/* Badge de Estorno */}
                              {isEstorno && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                  Estorno
                                </span>
                              )}

                              {/* Badge de Parcela (clicável para cronograma quando callback disponível) */}
                              {displayInstallment && !isEstorno && (
                                onViewInstallments ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onViewInstallments(tx);
                                    }}
                                    className="text-[10px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/20 hover:bg-amber-100 dark:hover:bg-amber-500/20 px-1.5 py-0.5 rounded-md whitespace-nowrap transition-colors cursor-pointer"
                                    title="Clique para ver o cronograma completo das parcelas"
                                  >
                                    Parcela {displayInstallment}
                                  </button>
                                ) : (
                                  <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/20 px-1.5 py-0.5 rounded-md whitespace-nowrap">
                                    Parcela {displayInstallment}
                                  </span>
                                )
                              )}

                              {/* Badge de Mês de Referência */}
                              {refBadge && (
                                <span
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 border border-slate-200 dark:border-white/[0.08] whitespace-nowrap"
                                  title={`Mês de Referência: ${refBadge}`}
                                >
                                  Ref. {refBadge}
                                </span>
                              )}

                              {/* Badge de Repetição */}
                              {isRepeating && !isEstorno && (
                                <span
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400 border border-purple-200/70 dark:border-purple-800/60 whitespace-nowrap"
                                  title="Repete no próximo mês"
                                >
                                  <Repeat className="w-2.5 h-2.5 text-purple-500" />
                                  <span>Recorrente</span>
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* 3. CATEGORIA */}
                      <td className="w-32 py-2.5 px-3 text-left truncate">
                        <span
                          className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 truncate max-w-full"
                          title={categoryName}
                        >
                          {categoryName}
                        </span>
                      </td>

                      {/* 4. MÉTODO DE PAGAMENTO */}
                      <td className="w-28 py-2.5 px-3 text-left whitespace-nowrap">
                        {renderPaymentMethodBadge(tx.paymentMethod)}
                      </td>

                      {/* 5. VALOR */}
                      <td className="w-32 py-2.5 px-3 text-right font-semibold whitespace-nowrap">
                        <span
                          className={`text-xs font-semibold tabular-nums ${
                            isEstorno
                              ? "text-emerald-600 dark:text-emerald-400"
                              : tx.type === "INCOME"
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-slate-900 dark:text-zinc-100"
                          }`}
                        >
                          {isEstorno
                            ? `- ${formatBRL(tx.amount)}`
                            : tx.type === "INCOME"
                              ? `+ ${formatBRL(tx.amount)}`
                              : formatBRL(tx.amount)}
                        </span>
                      </td>

                      {/* 6. AÇÕES */}
                      <td className="w-24 py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          {onDuplicate && (
                            <button
                              type="button"
                              onClick={() => onDuplicate(tx)}
                              className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                              title="Duplicar para o próximo mês"
                              aria-label="Duplicar lançamento"
                            >
                              <CopyPlus className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {onEdit && (
                            <button
                              type="button"
                              onClick={() => onEdit(tx)}
                              className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                              title="Editar"
                              aria-label="Editar"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {onDelete && (
                            <button
                              type="button"
                              onClick={() => onDelete(tx)}
                              className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                              title="Excluir"
                              aria-label="Excluir"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </React.Fragment>
            );
          })
        )}
        </tbody>
      </table>
    </div>

      {/* VISÃO MOBILE: Cards empilhados e compactos */}
      <div className="md:hidden divide-y divide-slate-100 dark:divide-white/[0.06]">
        {isLoading ? (
          <div className="py-12 px-4 text-center text-sm text-slate-400 dark:text-zinc-500">
            <div className="flex flex-col items-center justify-center gap-2">
              <div className="w-6 h-6 border-2 border-zinc-400 border-t-transparent rounded-full animate-spin" />
              <p className="text-xs font-medium">Carregando lançamentos...</p>
            </div>
          </div>
        ) : transactions.length === 0 ? (
          <div className="py-14 px-4 text-center text-sm text-slate-400 dark:text-zinc-500">
            <div className="flex flex-col items-center justify-center gap-2.5 max-w-sm mx-auto">
              <div className="w-12 h-12 rounded-xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-100 dark:border-white/[0.08] flex items-center justify-center text-slate-400 dark:text-zinc-500">
                <Inbox className="w-6 h-6" />
              </div>
              <p className="text-sm font-semibold text-slate-700 dark:text-zinc-300">
                Nenhuma despesa listada
              </p>
              <p className="text-xs text-slate-400 dark:text-zinc-500">
                {emptyMessage}
              </p>
            </div>
          </div>
        ) : (
          groupedTransactions.map((group) => (
            <div key={group.dateKey} className="flex flex-col">
              {/* Header do dia no mobile */}
              <div className="px-4 py-2 bg-slate-50/80 dark:bg-zinc-950/60 border-b border-slate-100 dark:border-white/[0.06] flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
                <span className="font-semibold text-slate-700 dark:text-zinc-300">{group.dateLabel}</span>
                <span className="font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">
                  {formatBRL(group.totalExpense || group.totalIncome)}
                </span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {group.transactions.map((tx: CreditCardTransaction) => {
                  const isSelected = selectedIds.includes(tx.id);
                  const cleanDesc = (tx.description || "Sem descrição")
                    .replace(/#\w+/g, "")
                    .replace(/\s+/g, " ")
                    .trim();
                  const isEstorno = isTransactionEstorno(tx);
                  const isRepeating = tx.repeatNextMonth || tx.isRecurring;
                  const catName = typeof tx.category === "object" && tx.category !== null ? tx.category.name : (typeof tx.category === "string" ? tx.category : "Outros");

                  return (
                    <div
                      key={tx.id}
                      className={`p-4 flex flex-col gap-2.5 transition-colors ${
                        isSelected ? "bg-slate-100/80 dark:bg-zinc-800/60" : "hover:bg-slate-50/80 dark:hover:bg-zinc-800/30"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          {hasSelection && (
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => onToggleSelect && onToggleSelect(tx.id)}
                              aria-label={`Selecionar ${cleanDesc}`}
                              className="w-4 h-4 mt-0.5 rounded border-slate-300 dark:border-zinc-700 accent-zinc-900 dark:accent-zinc-100 cursor-pointer shrink-0"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-slate-900 dark:text-zinc-100 text-sm leading-snug break-words">
                              {cleanDesc}
                            </p>
                            <div className="flex items-center gap-1.5 flex-wrap mt-1 text-xs">
                              <span className="bg-slate-100 dark:bg-zinc-800 px-2 py-0.5 rounded-md text-[11px] font-medium text-slate-600 dark:text-zinc-300">
                                {catName}
                              </span>
                              {tx.installmentsCount && tx.installmentsCount > 1 && !isEstorno && (
                                onViewInstallments ? (
                                  <button
                                    type="button"
                                    onClick={() => onViewInstallments(tx)}
                                    className="text-[11px] font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/20 px-1.5 py-0.5 rounded-md cursor-pointer"
                                  >
                                    Parcela {tx.currentInstallment || 1}/{tx.installmentsCount}
                                  </button>
                                ) : (
                                  <span className="text-[11px] text-slate-500 dark:text-zinc-400 font-medium">
                                    ({tx.currentInstallment || 1}/{tx.installmentsCount})
                                  </span>
                                )
                              )}
                              {isEstorno && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                  Estorno
                                </span>
                              )}
                              {isRepeating && !isEstorno && (
                                <span className="px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400 border border-purple-200/70 dark:border-purple-800/60">
                                  Recorrente
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span
                            className={`text-sm font-semibold tabular-nums block ${
                              isEstorno
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-slate-900 dark:text-zinc-100"
                            }`}
                          >
                            {isEstorno ? <CurrencyValue value={tx.amount} prefix="- " /> : <CurrencyValue value={tx.amount} />}
                          </span>
                        </div>
                      </div>

                      {/* Ações no Mobile com touch targets de 44px */}
                      <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                        {onDuplicate && (
                          <button
                            type="button"
                            onClick={() => onDuplicate(tx)}
                            className="min-h-[40px] px-3 py-1.5 rounded-md border border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer flex items-center justify-center gap-1.5 text-xs font-medium"
                            title="Duplicar"
                          >
                            <CopyPlus className="w-3.5 h-3.5" />
                            <span>Duplicar</span>
                          </button>
                        )}
                        {onEdit && (
                          <button
                            type="button"
                            onClick={() => onEdit(tx)}
                            className="min-h-[40px] px-3 py-1.5 rounded-md border border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer flex items-center justify-center gap-1.5 text-xs font-medium"
                            title="Editar"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Editar</span>
                          </button>
                        )}
                        {onDelete && (
                          <button
                            type="button"
                            onClick={() => onDelete(tx)}
                            className="min-h-[40px] px-3 py-1.5 rounded-md border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer flex items-center justify-center gap-1.5 text-xs font-medium"
                            title="Excluir"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Excluir</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export default CreditCardInvoiceTable;
