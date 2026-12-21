"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Building2,
  Home,
  Wallet,
  Receipt,
  Plus,
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Clock,
  X,
  Search,
  Check,
  Pencil,
  Trash2,
  CopyPlus,
  MoreVertical,
  RotateCcw,
  RotateCw,
  CreditCard,
  Wifi,
  Activity,
  Calendar,
  Zap,
  Smartphone,
  Trophy,
  FileText,
  Droplet,
  Car,
  ShoppingCart,
  Utensils,
  HeartPulse,
  GraduationCap,
  SlidersHorizontal,
  ArrowLeftRight,
  ListChecks,
  Eye,
  EyeOff,
} from "lucide-react";
import { parseCurrencyInput } from "@/lib/constants";
import { usePeriod } from "@/components/period-context";
import { useModal } from "@/components/ui/custom-dialog-provider";
import { CurrencyValue } from "@/components/currency-value";
import {
  getGestaoCaixaPageDataAction,
  createNewCard,
  createCommitmentAction,
  payCommitmentAction,
  payBatchCommitmentsAction,
  updateCommitmentAction,
  deleteCommitmentAction,
  undoCommitmentPaymentAction,
  undoCardInvoicePaymentAction,
  duplicateCommitmentToNextMonthAction,
  setExactBankAccountBalanceAction,
  transferBetweenBankAccountsAction,
  deleteBankAccountAction,
} from "@/lib/actions";

// Fatura de cartão gerada dinamicamente: id no formato `invoice-<cartaoId>-<mes>-<ano>`
const isInvoiceItem = (item: any): boolean =>
  Boolean(item && (item.isCardInvoice || item.tipo === "FATURA_CARTAO" || String(item.id || "").startsWith("invoice-")));

const parseInvoiceItem = (item: any): { cardWalletId: string; month: number; year: number } | null => {
  const raw = String(item?.id || "").replace(/^invoice-/, "");
  const lastDash = raw.lastIndexOf("-");
  const secondLastDash = raw.lastIndexOf("-", lastDash - 1);
  if (lastDash === -1 || secondLastDash === -1) return null;
  const cardWalletId = raw.substring(0, secondLastDash);
  const month = Number(raw.substring(secondLastDash + 1, lastDash));
  const year = Number(raw.substring(lastDash + 1));
  if (!cardWalletId || !month || !year) return null;
  return { cardWalletId, month, year };
};

const brl = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const formatBRL = brl;

export interface BalanceAdjustmentRecord {
  id: string;
  date: string;
  type: "ENTRADA" | "SAIDA" | "AJUSTE";
  amount: number;
  diff: number;
  description: string;
  previousBalance: number;
  resultingBalance: number;
  isVisualOnly?: boolean;
}

const getAccountSavedHistory = (accId: string): BalanceAdjustmentRecord[] => {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(`kamael_acc_history_${accId}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const saveAccountHistory = (accId: string, history: BalanceAdjustmentRecord[]) => {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(`kamael_acc_history_${accId}`, JSON.stringify(history.slice(0, 50)));
  } catch {}
};

export interface BankAccountItem {
  id: string;
  name: string;
  bankName: string;
  title: string;
  balance: number;
  saldoAtual: number;
  color: string;
  initials: string;
  holder?: string;
  history: BalanceAdjustmentRecord[];
}

const MONTH_NAMES_LIST = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

const MONTH_TABS = [
  { num: 1, short: "Jan", full: "Janeiro" },
  { num: 2, short: "Fev", full: "Fevereiro" },
  { num: 3, short: "Mar", full: "Março" },
  { num: 4, short: "Abr", full: "Abril" },
  { num: 5, short: "Mai", full: "Maio" },
  { num: 6, short: "Jun", full: "Junho" },
  { num: 7, short: "Jul", full: "Julho" },
  { num: 8, short: "Ago", full: "Agosto" },
  { num: 9, short: "Set", full: "Setembro" },
  { num: 10, short: "Out", full: "Outubro" },
  { num: 11, short: "Nov", full: "Novembro" },
  { num: 12, short: "Dez", full: "Dezembro" },
];

const CATEGORIAS_COMUNS = [
  "Moradia & Aluguel",
  "Energia Elétrica",
  "Água & Saneamento",
  "Internet & TV",
  "Telefonia / Celular",
  "Assinatura / Streaming",
  "Lazer & Esporte (Futevôlei, etc.)",
  "Educação & Cursos",
  "Saúde & Plano",
  "Transporte & Combustível",
  "Alimentação & Mercado",
  "Parcela / Financiamento",
  "Fatura de Cartão",
  "Outros Fixos",
];

const DEFAULT_INITIAL_ACCOUNTS: BankAccountItem[] = [];

import {
  BillItem,
  DEFAULT_HYPERCARD_INVOICES,
  DEFAULT_PAID_INVOICES,
  DEFAULT_MONTH_BILLS,
  DEFAULT_INITIAL_BILLS,
  getBillMonth,
  DELETED_BILLS_STORAGE_KEY,
  EDITED_BILLS_STORAGE_KEY,
  PAID_ACCOUNTS_STORAGE_KEY,
  getDeletedBillIds,
  addDeletedBillId,
  removeDeletedBillId,
  isBillDeleted,
  getEditedBills,
  saveEditedBill,
  getSavedPaidAccounts,
  savePaidAccountForBill,
  removePaidAccountForBill,
  normalizeBillTitle,
} from "@/lib/bills-data";

export type AnyBill = BillItem;
export {
  type BillItem,
  DEFAULT_HYPERCARD_INVOICES,
  DEFAULT_PAID_INVOICES,
  DEFAULT_MONTH_BILLS,
  DEFAULT_INITIAL_BILLS,
  getBillMonth,
  getDeletedBillIds,
  addDeletedBillId,
  removeDeletedBillId,
  isBillDeleted,
  getEditedBills,
  saveEditedBill,
  getSavedPaidAccounts,
  savePaidAccountForBill,
  removePaidAccountForBill,
  normalizeBillTitle,
};

// Helper para ícones visuais modernos e contextuais por descrição ou categoria
const getBillIcon = (title: string, category?: string, tipo?: string) => {
  const text = `${title} ${category || ""} ${tipo || ""}`.toLowerCase();
  
  // 1. Energia / Luz
  if (
    text.includes("luz") ||
    text.includes("energia") ||
    text.includes("eletric") ||
    text.includes("enel") ||
    text.includes("cpfl") ||
    text.includes("cemig") ||
    text.includes("ceb") ||
    text.includes("light") ||
    text.includes("neoenergia")
  ) {
    return Zap;
  }

  // 2. Telefonia / Celular / Tim / Claro / Vivo
  if (
    text.includes("tim") ||
    text.includes("claro") ||
    text.includes("vivo") ||
    text.includes("oi ") ||
    text.includes("celular") ||
    text.includes("telefone") ||
    text.includes("telefonia")
  ) {
    return Smartphone;
  }

  // 3. Internet / Wifi / Banda Larga / Streaming
  if (
    text.includes("internet") ||
    text.includes("wifi") ||
    text.includes("fibra") ||
    text.includes("banda") ||
    text.includes("streaming") ||
    text.includes("netflix") ||
    text.includes("spotify")
  ) {
    return Wifi;
  }

  // 4. Esporte / Futevôlei / Futebol / Academia / Treino
  if (
    text.includes("futebol") ||
    text.includes("futevôlei") ||
    text.includes("futevolei") ||
    text.includes("treino") ||
    text.includes("esporte") ||
    text.includes("academia") ||
    text.includes("crossfit") ||
    text.includes("natação") ||
    text.includes("natacao")
  ) {
    return Trophy;
  }

  // 5. Cartão de Crédito / Faturas
  if (
    text.includes("fatura") ||
    text.includes("cartão") ||
    text.includes("cartao") ||
    text.includes("credit") ||
    text.includes("card")
  ) {
    return CreditCard;
  }

  // 6. Parcelas / Financiamentos / Empréstimos / Contratos / Fonte
  if (
    text.includes("parcela") ||
    text.includes("fonte") ||
    text.includes("bira") ||
    text.includes("financiamento") ||
    text.includes("empréstimo") ||
    text.includes("emprestimo") ||
    text.includes("contrato") ||
    text.includes("iptu") ||
    text.includes("ipva")
  ) {
    return FileText;
  }

  // 7. Aluguel & Moradia / Condomínio
  if (
    text.includes("aluguel") ||
    text.includes("condomínio") ||
    text.includes("condominio") ||
    text.includes("moradia") ||
    text.includes("imobili") ||
    text.includes("apto") ||
    text.includes("apartamento")
  ) {
    return Building2;
  }

  // 8. Água / Saneamento
  if (
    text.includes("água") ||
    text.includes("agua") ||
    text.includes("saneamento") ||
    text.includes("sabesp") ||
    text.includes("cedae") ||
    text.includes("copasa")
  ) {
    return Droplet;
  }

  // 9. Veículo / Transporte / Combustível
  if (
    text.includes("carro") ||
    text.includes("combustível") ||
    text.includes("combustivel") ||
    text.includes("gasolina") ||
    text.includes("uber") ||
    text.includes("transporte") ||
    text.includes("mecânic") ||
    text.includes("mecanic")
  ) {
    return Car;
  }

  // 10. Mercado / Compras
  if (
    text.includes("mercado") ||
    text.includes("supermercado") ||
    text.includes("feira") ||
    text.includes("compras")
  ) {
    return ShoppingCart;
  }

  // 11. Alimentação / Refeição
  if (
    text.includes("aliment") ||
    text.includes("refeição") ||
    text.includes("refeicao") ||
    text.includes("restaurante") ||
    text.includes("ifood")
  ) {
    return Utensils;
  }

  // 12. Saúde & Farmácia
  if (
    text.includes("saúde") ||
    text.includes("saude") ||
    text.includes("médic") ||
    text.includes("medic") ||
    text.includes("unimed") ||
    text.includes("farmácia") ||
    text.includes("farmacia") ||
    text.includes("remédio") ||
    text.includes("remedio") ||
    text.includes("odonto")
  ) {
    return HeartPulse;
  }

  // 13. Educação
  if (
    text.includes("educa") ||
    text.includes("faculdade") ||
    text.includes("escola") ||
    text.includes("curso") ||
    text.includes("colégio") ||
    text.includes("colegio")
  ) {
    return GraduationCap;
  }

  // 14. Pessoal / Camila
  if (text.includes("camila")) {
    return HeartPulse;
  }

  return Calendar;
};

// Helper para obter o nome limpo e elegante do banco vinculado a uma conta fixa
const getBillBankName = (bill: any, accountsList: any[] = []): string => {
  if (bill.bank) return bill.bank;
  if (bill.wallet?.bankName) return bill.wallet.bankName;
  if (bill.wallet?.title && bill.wallet.title !== "Conta Principal") return bill.wallet.title;
  if (bill.walletTitle && bill.walletTitle !== "Conta Principal") return bill.walletTitle;

  if (bill.walletId) {
    const match = accountsList.find((a) => a.id === bill.walletId);
    if (match) {
      const name = match.bankName || match.banco || match.title;
      if (name && name !== "Conta Principal") return name;
    }
  }

  const d = (bill.description || "").toLowerCase();
  if (d.includes("hypercard") || d.includes("hipercard") || d.includes("hiper")) return "HyperCard";
  if (d.includes("santander")) return "Santander";
  if (d.includes("picpay")) return "Picpay";
  if (d.includes("nubank") || d.includes("nu ")) return "Nubank";
  if (d.includes("inter")) return "Inter";
  if (d.includes("itaú") || d.includes("itau")) return "Itaú";
  if (d.includes("bradesco")) return "Bradesco";
  if (d.includes("brasil") || d.includes("bb")) return "Banco do Brasil";

  for (const acc of accountsList) {
    const bName = acc.bankName || acc.banco || acc.title;
    if (bName && bName !== "Conta Principal" && d.includes(bName.toLowerCase())) return bName;
  }

  return "";
};

// Cores e Iniciais elegantes para os bancos cadastrados
const getBankStyle = (name: string = "") => {
  const lower = name.toLowerCase();
  if (lower.includes("hypercard") || lower.includes("hipercard") || lower.includes("hiper")) {
    return { iconBg: "bg-rose-700 text-white", initials: "HIP" };
  }
  if (lower.includes("nubank") || lower.includes("nu")) {
    return { iconBg: "bg-purple-600 text-white", initials: "NU" };
  }
  if (lower.includes("inter")) {
    return { iconBg: "bg-orange-500 text-white", initials: "INT" };
  }
  if (lower.includes("itau") || lower.includes("itaú")) {
    return { iconBg: "bg-amber-600 text-white", initials: "ITAU" };
  }
  if (lower.includes("bradesco")) {
    return { iconBg: "bg-red-600 text-white", initials: "BRA" };
  }
  if (lower.includes("santander")) {
    return { iconBg: "bg-red-700 text-white", initials: "SAN" };
  }
  if (lower.includes("caixa")) {
    return { iconBg: "bg-blue-600 text-white", initials: "CEF" };
  }
  if (lower.includes("brasil") || lower.includes("bb")) {
    return { iconBg: "bg-yellow-500 text-slate-950", initials: "BB" };
  }
  if (lower.includes("c6")) {
    return { iconBg: "bg-zinc-800 text-white", initials: "C6" };
  }
  if (lower.includes("btg")) {
    return { iconBg: "bg-slate-900 text-white", initials: "BTG" };
  }
  if (lower.includes("mercado") || lower.includes("mp")) {
    return { iconBg: "bg-sky-500 text-white", initials: "MP" };
  }
  if (lower.includes("picpay")) {
    return { iconBg: "bg-emerald-600 text-white", initials: "PIC" };
  }
  if (lower.includes("sicoob") || lower.includes("sicredi")) {
    return { iconBg: "bg-teal-700 text-white", initials: "SIC" };
  }

  const initials = (name || "CC")
    .split(" ")
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 3)
    .join("")
    .toUpperCase();
  return { iconBg: "bg-indigo-600 text-white", initials: initials || "CON" };
};

export default function GestaoCaixaContasPage() {
  const { selectedYear, prevYear, nextYear, setYear, goToCurrentMonth } = usePeriod();
  const { showAlert, showConfirm } = useModal();
  const router = useRouter();

  const [loading, setLoading] = useState(true);

  // Mês e ano atuais reais
  const currentMonthNum = new Date().getMonth() + 1;
  const currentYearNum = new Date().getFullYear();
  const [selectedMonth, setSelectedMonth] = useState<number | "ALL">(currentMonthNum);

  const availableYears = useMemo(() => {
    const minY = Math.min(2024, selectedYear - 2, currentYearNum - 2);
    const maxY = Math.max(2035, selectedYear + 3, currentYearNum + 5);
    const list: number[] = [];
    for (let y = minY; y <= maxY; y++) list.push(y);
    return list;
  }, [selectedYear, currentYearNum]);

  // Controle de status de pagamento (100% dinâmico por usuário)
  const [paidBills, setPaidBills] = useState<Record<string, boolean>>({});
  const [paidByMonth, setPaidByMonth] = useState<Record<string, boolean>>({});

  // Dados consolidados
  const [accounts, setAccounts] = useState<any[]>([]);
  const [bills, setBills] = useState<BillItem[]>([]);
  const [contasBancarias, setContasBancarias] = useState<any[]>([]);
  const [cartoesCredito, setCartoesCredito] = useState<any[]>([]);
  const [totals, setTotals] = useState({
    totalRealBalance: 0,
    totalReceitasAno: 0,
    totalRealizedIncome: 0,
    totalPendingIncome: 0,
    receitasParaProjecao: 0,
    totalPendentesAno: 0,
    saldoProjetado: 0,
    pendingCount: 0,
    realizedCount: 0,
  });

  // Filtros de Busca e Seleção
  const [agendaSearch, setAgendaSearch] = useState("");
  const [selectedBankFilter, setSelectedBankFilter] = useState<string>("ALL");
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>("ALL");
  const [sortBy, setSortBy] = useState<"DEFAULT" | "AMOUNT_DESC" | "AMOUNT_ASC" | "NAME_ASC">("DEFAULT");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "PENDING" | "PAID">("ALL");
  const [paidSectionExpanded, setPaidSectionExpanded] = useState<boolean>(true);
  const [selectedCommitmentIds, setSelectedCommitmentIds] = useState<string[]>([]);
  const [batchSelectMode, setBatchSelectMode] = useState(false);
  const [deletingBatchCommitments, setDeletingBatchCommitments] = useState(false);
  const [excludedFromTotalIds, setExcludedFromTotalIds] = useState<string[]>([]);
  const [activeActionMenuId, setActiveActionMenuId] = useState<string | null>(null);

  // Modal: Transferência entre Contas Bancárias
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferFromId, setTransferFromId] = useState("");
  const [transferToId, setTransferToId] = useState("");
  const [transferAmount, setTransferAmount] = useState("");
  const [transferDesc, setTransferDesc] = useState("");
  const [savingTransfer, setSavingTransfer] = useState(false);

  // Modais
  const [newCommitmentModalOpen, setNewCommitmentModalOpen] = useState(false);
  const [newAccountModalOpen, setNewAccountModalOpen] = useState(false);

  // Limpeza de histórico legado de ajustes das contas
  useEffect(() => {
    if (typeof window !== "undefined") {
      const resetKey = "kamael_acc_history_cleared_v2";
      if (!localStorage.getItem(resetKey)) {
        Object.keys(localStorage).forEach((k) => {
          if (k.startsWith("kamael_acc_history_")) {
            localStorage.removeItem(k);
          }
        });
        localStorage.setItem(resetKey, "true");
      }
    }
  }, []);

  // Modal de Baixa / Pagamento (com seleção de conta bancária)
  const [payCommitmentItem, setPayCommitmentItem] = useState<any | null>(null);
  const [payMonth, setPayMonth] = useState<number>(currentMonthNum);
  const [payingCommitment, setPayingCommitment] = useState(false);
  const [baixaForma, setBaixaForma] = useState<"SALDO_CONTA" | "DEBITO_AUTOMATICO" | "PIX" | "CARTAO_CREDITO" | "DINHEIRO">("SALDO_CONTA");
  const [baixaContaId, setBaixaContaId] = useState("");
  const [baixaCartaoId, setBaixaCartaoId] = useState("");
  const [baixaData, setBaixaData] = useState(new Date().toISOString().split("T")[0]);
  const [baixaSkipBalance, setBaixaSkipBalance] = useState(false);
  const [paidAccountByBill, setPaidAccountByBill] = useState<Record<string, string>>(() => getSavedPaidAccounts());

  // Modal de Baixa em Lote
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [payingBatch, setPayingBatch] = useState(false);
  const [batchBaixaForma, setBatchBaixaForma] = useState<"SALDO_CONTA" | "DEBITO_AUTOMATICO" | "PIX" | "CARTAO_CREDITO" | "DINHEIRO">("SALDO_CONTA");
  const [batchBaixaContaId, setBatchBaixaContaId] = useState("");
  const [batchBaixaCartaoId, setBatchBaixaCartaoId] = useState("");
  const [batchBaixaData, setBatchBaixaData] = useState(new Date().toISOString().split("T")[0]);

  // Form: Nova Conta Fixa / Boleto
  const [savingCommitment, setSavingCommitment] = useState(false);
  const [newCommitmentDesc, setNewCommitmentDesc] = useState("");
  const [newCommitmentAmount, setNewCommitmentAmount] = useState("");
  const [newCommitmentMonth, setNewCommitmentMonth] = useState<number>(currentMonthNum);
  const [newCommitmentYear, setNewCommitmentYear] = useState<number>(selectedYear || currentYearNum);
  const [newCommitmentCategory, setNewCommitmentCategory] = useState("Moradia & Aluguel");
  const [newCommitmentCustomCat, setNewCommitmentCustomCat] = useState("");
  const [newCommitmentRepeatMonths, setNewCommitmentRepeatMonths] = useState<number>(1);
  const [newCommitmentWalletId, setNewCommitmentWalletId] = useState("");

  // Form: Nova Conta Bancária
  const [savingAccount, setSavingAccount] = useState(false);
  const [accBankName, setAccBankName] = useState("");
  const [accHolder, setAccHolder] = useState("");
  const [accInitialBalance, setAccInitialBalance] = useState<number | "">("");

  // Modal: Editar Compromisso
  const [editItem, setEditItem] = useState<any | null>(null);
  const [editingCommitment, setEditingCommitment] = useState(false);
  const [editDesc, setEditDesc] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [editMonth, setEditMonth] = useState<number>(currentMonthNum);
  const [editYear, setEditYear] = useState<number>(selectedYear || currentYearNum);
  const [editCategory, setEditCategory] = useState("");
  const [editCustomCategory, setEditCustomCategory] = useState("");
  const [editWalletId, setEditWalletId] = useState<string>("");

  // Modal: Copiar Contas Fixas em Lote para outro mês
  const [batchCopyModalOpen, setBatchCopyModalOpen] = useState(false);
  const [batchCopySelectedIds, setBatchCopySelectedIds] = useState<string[]>([]);
  const [batchCopyTargetMonth, setBatchCopyTargetMonth] = useState<number>(currentMonthNum === 12 ? 1 : currentMonthNum + 1);
  const [batchCopyTargetYear, setBatchCopyTargetYear] = useState<number>(currentMonthNum === 12 ? currentYearNum + 1 : currentYearNum);
  const [copyingBatchBills, setCopyingBatchBills] = useState(false);

  // Modal: Excluir Compromisso
  const [itemToDelete, setItemToDelete] = useState<any | null>(null);
  const [deletingCommitment, setDeletingCommitment] = useState(false);

  // Modal: Excluir Conta Bancária
  const [accountToDelete, setAccountToDelete] = useState<any | null>(null);
  const [deletingAccount, setDeletingAccount] = useState<boolean>(false);

  // Modal: Ajustar Saldo da Conta Bancária
  const [managingAccount, setManagingAccount] = useState<any | null>(null);
  const [exactBalanceInput, setExactBalanceInput] = useState<string>("");
  const [savingAdjustment, setSavingAdjustment] = useState<boolean>(false);

  // Carregar Dados Consolidados
  const loadData = async (showSpinner = true, activeRef?: { current: boolean }) => {
    try {
      if (showSpinner) setLoading(true);
      const data = await getGestaoCaixaPageDataAction(selectedYear);
      if (activeRef && !activeRef.current) return;
      const loadedAccounts = (data.accounts?.length > 0 ? data.accounts : data.contasBancarias) || [];
      if (loadedAccounts.length > 0) {
        setAccounts((prev) => {
          return loadedAccounts.map((a: any) => {
            const existing = prev.find((p) => p.id === a.id);
            const bankStyle = getBankStyle(a.bankName || a.title);
            const savedHist = getAccountSavedHistory(a.id);
            const hist = (existing && existing.history && existing.history.length > 0)
              ? existing.history
              : (savedHist.length > 0 ? savedHist : []);
            const bal = Number(a.balance ?? a.saldoAtual ?? 0);
            return {
              ...a,
              id: a.id,
              name: a.bankName || a.title || "Conta Bancária",
              bankName: a.bankName || a.title || "Conta Bancária",
              title: a.title || a.bankName || "Conta Bancária",
              balance: bal,
              saldoAtual: bal,
              color: bankStyle.iconBg,
              initials: bankStyle.initials,
              holder: a.holder || existing?.holder || a.user?.name || "Titular",
              walletType: a.walletType || "CONTA_CORRENTE",
              history: hist,
            };
          });
        });
      } else {
        setAccounts([]);
      }

      const allList = (data.allCommitments && data.allCommitments.length > 0)
        ? data.allCommitments
        : (data.pendingCommitments || []);
      
      // Consolidação completa respeitando o ano selecionado, faturas reais e persistência do usuário:
      const deletedIds = getDeletedBillIds();
      const editedBills = getEditedBills();

      // 1. Inicializa vazia (sem mocks nem dados compartilhados entre contas)
      const consolidated: BillItem[] = [];

      // 2. Mescla os compromissos e faturas reais retornados do banco de dados para o selectedYear
      allList.forEach((dbItem: any) => {
        if (isBillDeleted(dbItem.id, deletedIds)) return;
        const normTitle = normalizeBillTitle(dbItem.description || "");
        const isCard = Boolean(
          dbItem.isCardInvoice ||
          dbItem.tipo === "FATURA_CARTAO" ||
          (dbItem.category || "").toLowerCase().includes("fatura") ||
          normTitle.toLowerCase().includes("fatura") ||
          normTitle.toLowerCase().includes("hypercard")
        );

        if (isCard) {
          const cMonth = Number(
            dbItem.competenceMonth ||
            (dbItem.competencia ? dbItem.competencia.split("-")[1] : 0)
          );
          const cYear = Number(
            dbItem.competenceYear ||
            (dbItem.competencia ? dbItem.competencia.split("-")[0] : selectedYear)
          );
          if (!cMonth) return;
          const monthKey = `${cYear}-${String(cMonth).padStart(2, "0")}`;

          // Localiza se já existe uma fatura cadastrada para este mesmo mês e ano
          const matchCard = consolidated.find(
            (c) =>
              (c.isCardInvoice || c.tipo === "FATURA_CARTAO") &&
              (c.month === monthKey || (c.competenceMonth === cMonth && (c.competenceYear === cYear || !c.competenceYear)))
          );

          if (matchCard) {
            matchCard.id = dbItem.id;
            if (Number(dbItem.amount) > 0) matchCard.amount = Number(dbItem.amount);
            if (dbItem.walletId) matchCard.walletId = dbItem.walletId;
            if (dbItem.status === "COMPLETED" || dbItem.status === "PAID" || dbItem.status === "PAGO") {
              matchCard.status = "PAID";
            }
          } else {
            // Nova fatura vinda do banco de dados
            consolidated.push({
              id: dbItem.id,
              description: `Fatura ${dbItem.bank || "Cartão"} – ${MONTH_NAMES_LIST[cMonth - 1]}/${cYear}`,
              amount: Number(dbItem.amount || 0),
              category: "Fatura de Cartão",
              tipoLabel: "Fatura de Cartão",
              tipo: "FATURA_CARTAO",
              bank: dbItem.bank || "Cartão",
              dueDay: Number(dbItem.dueDay || 10),
              status: (dbItem.status === "COMPLETED" || dbItem.status === "PAID" || dbItem.status === "PAGO") ? "PAID" : "PENDING",
              isCardInvoice: true,
              competenceMonth: cMonth,
              competenceYear: cYear,
              month: monthKey,
              walletId: dbItem.walletId,
            });
          }
        } else {
          // Conta Fixa com mês estrito (YYYY-MM)
          let sMonth = `${selectedYear}-10`;
          if (dbItem.month && typeof dbItem.month === "string" && dbItem.month.includes("-")) {
            sMonth = dbItem.month;
          } else if (dbItem.competenceYear && dbItem.competenceMonth) {
            sMonth = `${dbItem.competenceYear}-${String(dbItem.competenceMonth).padStart(2, "0")}`;
          } else if (dbItem.startMonth && typeof dbItem.startMonth === "string" && dbItem.startMonth.includes("-")) {
            sMonth = dbItem.startMonth;
          }

          // Evita deduplicar por nome (que escondia registros duplicados e mantinha o valor antigo)
          const matchById = consolidated.find((c) => c.id === dbItem.id);
          if (matchById) {
            matchById.description = dbItem.description;
            matchById.amount = Number(dbItem.amount || 0);
            if (dbItem.walletId) {
              matchById.walletId = dbItem.walletId;
              matchById.paidWalletId = dbItem.walletId;
            }
            matchById.status = (dbItem.status === "COMPLETED" || dbItem.status === "PAID" || dbItem.status === "PAGO") ? "PAID" : "PENDING";
          } else {
            consolidated.push({
              id: dbItem.id,
              description: dbItem.description,
              amount: Number(dbItem.amount || 0),
              category: dbItem.category || "Outros Fixos",
              tipoLabel: dbItem.tipoLabel || "Boleto / Conta Fixa",
              tipo: dbItem.tipo || "BOLETO",
              bank: getBillBankName(dbItem, loadedAccounts),
              walletId: dbItem.walletId,
              paidWalletId: dbItem.walletId,
              dueDay: Number(dbItem.dueDay || 10),
              status: (dbItem.status === "COMPLETED" || dbItem.status === "PAID" || dbItem.status === "PAGO") ? "PAID" : "PENDING",
              startMonth: sMonth,
              month: sMonth,
              competenceMonth: Number(sMonth.split("-")[1]),
              competenceYear: Number(sMonth.split("-")[0]),
              recorrencia: dbItem.recorrencia || "UNICO",
              recorrenciaLabel: dbItem.recorrenciaLabel || "Apenas neste mês",
            });
          }
        }
      });

      setBills(consolidated);

      // Sincroniza status de pagamento diretamente com o estado autoritativo do banco
      const freshPaid: Record<string, boolean> = {};
      consolidated.forEach((b) => {
        const m = b.competenceMonth || (b.month ? Number(b.month.split("-")[1]) : 10);
        const isRowPaid = b.status === "COMPLETED" || b.status === "PAID" || b.status === "PAGO";
        freshPaid[b.id] = isRowPaid;
        freshPaid[`${b.id}_${m}`] = isRowPaid;
      });
      setPaidBills(freshPaid);
      setPaidByMonth(freshPaid);

      setContasBancarias(data.contasBancarias || []);
      setCartoesCredito(data.cartoesCredito || []);
      setTotals(data.totals);

      const initialBankAccounts = loadedAccounts.length > 0 ? loadedAccounts : DEFAULT_INITIAL_ACCOUNTS;
      if (initialBankAccounts.length > 0) {
        setBaixaContaId((prev) => prev || initialBankAccounts[0].id);
        setBatchBaixaContaId((prev) => prev || initialBankAccounts[0].id);
        setNewCommitmentWalletId((prev) => prev || initialBankAccounts[0].id);
      }
      if (data.cartoesCredito?.length > 0) {
        setBaixaCartaoId((prev) => prev || data.cartoesCredito[0].id);
        setBatchBaixaCartaoId((prev) => prev || data.cartoesCredito[0].id);
      }
    } catch (err) {
      console.error("Erro ao carregar Gestão de Caixa & Contas:", err);
      setAccounts((prev) => prev);
      setBills((prev) => prev.length > 0 ? prev : []);
    } finally {
      if (!activeRef || activeRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    const activeRef = { current: true };
    loadData(true, activeRef);
    return () => {
      activeRef.current = false;
    };
  }, [selectedYear]);


  // Fechar menus de ação ao clicar fora
  useEffect(() => {
    const handleClickOutside = () => setActiveActionMenuId(null);
    window.addEventListener("click", handleClickOutside);
    return () => window.removeEventListener("click", handleClickOutside);
  }, []);

  // Helper para extrair mês e ano do vencimento da conta
  const getItemDueDateParts = (item: any): { month: number; year: number } | null => {
    if (item.dueDateInput && typeof item.dueDateInput === "string") {
      const parts = item.dueDateInput.split("-");
      if (parts.length >= 2) {
        const y = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10);
        if (!isNaN(y) && !isNaN(m)) return { year: y, month: m };
      }
    }
    if (item.dueDateFormatted && typeof item.dueDateFormatted === "string") {
      const parts = item.dueDateFormatted.split("/");
      if (parts.length === 3) {
        const m = parseInt(parts[1], 10);
        const y = parseInt(parts[2], 10);
        if (!isNaN(y) && !isNaN(m)) return { year: y, month: m };
      }
    }
    if (item.dueDateRaw) {
      const d = new Date(item.dueDateRaw);
      if (!isNaN(d.getTime())) {
        return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
      }
    }
    if (item.competenceYear && item.competenceMonth) {
      return { year: Number(item.competenceYear), month: Number(item.competenceMonth) };
    }
    return null;
  };

  // Helper central para determinar mês de início da recorrência e dia fixo
  // Helper central para determinar mês de início da recorrência e dia fixo
  const getBillStartMonthAndDay = (bill: any): { startMonth: number; dueDay: number; startYear: number; startMonthStr: string } => {
    let startMonth = 10;
    let dueDay = Number(bill.dueDay || 10);
    let startYear = 2026;
    let startMonthStr = "2026-10";

    if (bill.startMonth && typeof bill.startMonth === "string" && bill.startMonth.includes("-")) {
      startMonthStr = bill.startMonth;
      const parts = bill.startMonth.split("-");
      startYear = parseInt(parts[0], 10) || 2026;
      startMonth = parseInt(parts[1], 10) || 10;
    } else if (bill.month && typeof bill.month === "string" && bill.month.includes("-")) {
      startMonthStr = bill.month;
      const parts = bill.month.split("-");
      startYear = parseInt(parts[0], 10) || 2026;
      startMonth = parseInt(parts[1], 10) || 10;
    } else if (bill.competenceYear && bill.competenceMonth) {
      startYear = Number(bill.competenceYear);
      startMonth = Number(bill.competenceMonth);
      startMonthStr = `${startYear}-${String(startMonth).padStart(2, "0")}`;
    }

    if (isNaN(startMonth) || startMonth < 1 || startMonth > 12) startMonth = 10;
    if (isNaN(dueDay) || dueDay < 1 || dueDay > 31) dueDay = 10;
    if (isNaN(startYear)) startYear = 2026;

    return { startMonth, dueDay, startYear, startMonthStr };
  };

  // 1. Filtrar apenas as Contas Correntes (Liquidez) - Exclui estritamente Cartões de Crédito e Faturas
  const contasCorrentes = useMemo(() => {
    return accounts.filter((acc) => {
      const type = (acc.walletType || acc.tipo || acc.type || "").toUpperCase();
      const cat = (acc.category || acc.categoria || "").toUpperCase();
      const name = (acc.bankName || acc.title || acc.name || "").toUpperCase();

      const isCardOrInvoice =
        type === "CREDIT_CARD" ||
        type === "CARTAO_CREDITO" ||
        type === "CARTAO" ||
        type === "FATURA" ||
        type === "FATURA_CARTAO" ||
        cat.includes("FATURA") ||
        cat.includes("CARTAO") ||
        cat.includes("CARTÃO") ||
        name.includes("FATURA") ||
        name.includes("HYPERCARD");

      return !isCardOrInvoice;
    });
  }, [accounts]);

  // 2. Saldo Geral Disponível APENAS com contas correntes legítimas (liquidez imediata)
  const totalSaldoGeral = useMemo(() => {
    return contasCorrentes.reduce((sum, a) => sum + Number(a.balance ?? a.saldoAtual ?? 0), 0);
  }, [contasCorrentes]);

  // Lista de bancos disponíveis para o filtro rápido
  const allRegisteredWallets = useMemo(() => {
    return accounts.length > 0 ? accounts : contasBancarias;
  }, [accounts, contasBancarias]);

  const availableBankNames = useMemo(() => {
    const set = new Set<string>();
    allRegisteredWallets.forEach((w) => {
      const name = w.bankName || w.banco || w.title;
      if (name && name !== "Conta Principal") set.add(name);
    });
    bills.forEach((b) => {
      const bank = getBillBankName(b, allRegisteredWallets);
      if (bank && bank !== "Conta Principal") set.add(bank);
    });
    if (set.size === 0) {
      set.add("Santander");
      set.add("Picpay");
    }
    return Array.from(set).sort();
  }, [allRegisteredWallets, bills]);

  const availableCategoryNames = useMemo(() => {
    const set = new Set<string>();
    bills.forEach((b) => {
      const cat = (b.category || "").trim();
      if (cat) set.add(cat);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [bills]);

  const hasActiveFilters =
    agendaSearch.trim() !== "" ||
    selectedBankFilter !== "ALL" ||
    selectedCategoryFilter !== "ALL" ||
    statusFilter !== "ALL" ||
    sortBy !== "DEFAULT";

  const clearAllFilters = () => {
    setAgendaSearch("");
    setSelectedBankFilter("ALL");
    setSelectedCategoryFilter("ALL");
    setStatusFilter("ALL");
    setSortBy("DEFAULT");
  };

  // Lista filtrada de contas por Mês, Ano, Banco, Categoria, Busca e Ordenação
  const filteredBills = useMemo(() => {
    const activeYear = selectedYear;
    const selectedYearMonth =
      selectedMonth === "ALL"
        ? null
        : `${activeYear}-${String(selectedMonth).padStart(2, "0")}`;

    const deletedIds = getDeletedBillIds();

    return bills.filter((item: any) => {
      // 0. Filtro definitivo de exclusão pelo usuário (estritamente por ID)
      if (isBillDeleted(item.id, deletedIds)) return false;

      // 1. Filtro estrito por Mês e Ano:
      const itemMonthKey = getBillMonth(item);

      if (selectedYearMonth) {
        if (itemMonthKey !== selectedYearMonth) {
          return false;
        }
      } else {
        if (!itemMonthKey.startsWith(`${activeYear}-`)) {
          return false;
        }
      }

      // 2. Filtro por Banco selecionado
      if (selectedBankFilter !== "ALL") {
        const bank = getBillBankName(item, allRegisteredWallets);
        if (bank.toLowerCase() !== selectedBankFilter.toLowerCase()) {
          return false;
        }
      }

      // 3. Filtro por Categoria selecionada
      if (selectedCategoryFilter !== "ALL") {
        const itemCat = (item.category || "").trim();
        if (itemCat.toLowerCase() !== selectedCategoryFilter.toLowerCase()) {
          return false;
        }
      }

      // 4. Busca por texto
      if (!agendaSearch.trim()) return true;
      const q = agendaSearch.toLowerCase().trim();
      const bank = getBillBankName(item, allRegisteredWallets).toLowerCase();
      const matchBank = bank.includes(q);
      const matchDesc = (item.description || "").toLowerCase().includes(q);
      const matchType = (item.tipoLabel || "").toLowerCase().includes(q);
      const matchCat = (item.category || "").toLowerCase().includes(q);
      return matchDesc || matchType || matchCat || matchBank;
    }).slice().sort((a, b) => {
      if (sortBy === "AMOUNT_DESC") {
        return Number(b.amount || 0) - Number(a.amount || 0);
      }
      if (sortBy === "AMOUNT_ASC") {
        return Number(a.amount || 0) - Number(b.amount || 0);
      }
      if (sortBy === "NAME_ASC") {
        return (a.description || "").localeCompare(b.description || "", "pt-BR");
      }
      if (selectedMonth === "ALL") {
        const monthA = getBillMonth(a);
        const monthB = getBillMonth(b);
        if (monthA !== monthB) return monthA.localeCompare(monthB);
      }
      const dayA = a.dueDay || 10;
      const dayB = b.dueDay || 10;
      return dayA - dayB;
    });
  }, [bills, selectedMonth, selectedYear, selectedBankFilter, selectedCategoryFilter, agendaSearch, allRegisteredWallets, sortBy]);

  // Helper consistente para verificar se uma conta está paga no período exibido
  const getBillActiveMonth = (b: any) =>
    selectedMonth === "ALL" ? (b.competenceMonth || currentMonthNum) : selectedMonth;

  const isBillItemPaid = (b: any) => {
    const activeMonth = getBillActiveMonth(b);
    return Boolean(
      paidBills[`${b.id}_${activeMonth}`] ??
      paidBills[b.id] ??
      paidByMonth[`${b.id}_${activeMonth}`] ??
      (b.status === "COMPLETED" || b.status === "PAID" || b.status === "PAGO")
    );
  };

  const getBillCalcKey = (b: any, activeMonth?: number) => {
    const m = activeMonth ?? getBillActiveMonth(b);
    return `${b.id}_${m}`;
  };

  const toggleExcludeFromTotal = (key: string) => {
    setExcludedFromTotalIds((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  // Separação clara entre Pendentes (A Pagar) e Quitadas (Pagas), respeitando despesas ignoradas no cálculo
  const {
    pendingBills,
    paidBillsList,
    pendingBillsTotal,
    paidBillsTotal,
    excludedCountInView,
    excludedPendingCount,
    excludedTotalAmount,
  } = useMemo(() => {
    const pending: BillItem[] = [];
    const paid: BillItem[] = [];
    let pendingSum = 0;
    let paidSum = 0;
    let excludedCount = 0;
    let excludedPending = 0;
    let excludedSum = 0;

    for (const b of filteredBills) {
      const activeMonth = selectedMonth === "ALL" ? (b.competenceMonth || currentMonthNum) : selectedMonth;
      const calcKey = `${b.id}_${activeMonth}`;
      const isExcluded = excludedFromTotalIds.includes(calcKey);
      const isPaid = Boolean(
        paidBills[`${b.id}_${activeMonth}`] ??
        paidBills[b.id] ??
        paidByMonth[`${b.id}_${activeMonth}`] ??
        (b.status === "COMPLETED" || b.status === "PAID" || b.status === "PAGO")
      );
      const amt = Number(b.amount || 0);

      if (isExcluded) {
        excludedCount += 1;
        excludedSum += amt;
        if (!isPaid) excludedPending += 1;
      }

      if (isPaid) {
        paid.push(b);
        if (!isExcluded) paidSum += amt;
      } else {
        pending.push(b);
        if (!isExcluded) pendingSum += amt;
      }
    }

    return {
      pendingBills: pending,
      paidBillsList: paid,
      pendingBillsTotal: pendingSum,
      paidBillsTotal: paidSum,
      excludedCountInView: excludedCount,
      excludedPendingCount: excludedPending,
      excludedTotalAmount: excludedSum,
    };
  }, [filteredBills, paidBills, paidByMonth, selectedMonth, currentMonthNum, excludedFromTotalIds]);

  const monthPendingBillsTotal = pendingBillsTotal;

  // Sobra prevista após contas pendentes (com saldo geral)
  const sobraPrevista = totalSaldoGeral - pendingBillsTotal;

  // Toggle de status de pagamento
  const toggleBillStatus = async (billId: string, month?: number) => {
    const activeMonth = month ?? (selectedMonth === "ALL" ? currentMonthNum : selectedMonth);
    const target = bills.find((b) => b.id === billId);
    if (!target) return;

    const currentStatusPaid = Boolean(
      paidBills[`${billId}_${activeMonth}`] ??
      paidBills[billId] ??
      paidByMonth[`${billId}_${activeMonth}`] ??
      (target.status === "COMPLETED" || target.status === "PAID" || target.status === "PAGO")
    );

    if (!currentStatusPaid) {
      // Quando estiver pendente, o clique no status abre o modal para o usuário selecionar a conta bancária
      setPayMonth(activeMonth);
      handleOpenBaixaModal(target);
      return;
    }

    // ── REVERTER DE PAGO PARA PENDENTE (UNCHECK / DESMARCAR) ──
    const billAmount = Number(target.amount || 0);

    const targetAccountId =
      paidAccountByBill[`${billId}_${activeMonth}`] ||
      paidAccountByBill[billId] ||
      target.paidWalletId ||
      target.paymentWalletId ||
      target.walletId ||
      accounts[0]?.id;

    const refundedAccount = accounts.find((a) => a.id === targetAccountId);
    const bankNameRefunded = refundedAccount?.bankName || refundedAccount?.title || "Conta Bancária";

    // 1. Atualização otimista imediata
    setPaidBills((prev) => ({
      ...prev,
      [billId]: false,
      [`${billId}_${activeMonth}`]: false,
    }));
    setPaidByMonth((prev) => ({
      ...prev,
      [`${billId}_${activeMonth}`]: false,
    }));
    setBills((prev) =>
      prev.map((b) => (b.id === billId ? { ...b, status: "PENDING", paid: false } : b))
    );

    // Remove do mapa de contas pagas e do localStorage
    removePaidAccountForBill(billId, activeMonth);
    setPaidAccountByBill((prev) => {
      const next = { ...prev };
      delete next[billId];
      delete next[`${billId}_${activeMonth}`];
      return next;
    });

    // Estorna o valor de volta no saldo do banco utilizado
    if (targetAccountId && billAmount > 0) {
      setAccounts((prev) =>
        prev.map((acc) => {
          if (acc.id === targetAccountId) {
            const currentBal = Number(acc.balance ?? acc.saldoAtual ?? 0);
            const newBal = currentBal + billAmount;
            return { ...acc, balance: newBal, saldoAtual: newBal };
          }
          return acc;
        })
      );
      setContasBancarias((prev) =>
        prev.map((acc) => {
          if (acc.id === targetAccountId) {
            const currentBal = Number(acc.saldoAtual ?? acc.balance ?? 0);
            const newBal = currentBal + billAmount;
            return { ...acc, saldoAtual: newBal, balance: newBal };
          }
          return acc;
        })
      );
    }

    // 2. Requisição ao backend se for item real do banco
    const isDbUuid =
      target.id &&
      target.id.length >= 32 &&
      !target.id.startsWith("mock-") &&
      !target.id.startsWith("local-") &&
      !target.id.startsWith("bill-") &&
      !target.id.startsWith("invoice-");

    if (isDbUuid) {
      try {
        await undoCommitmentPaymentAction(billId);
      } catch (err: any) {
        console.warn("Aviso ao desfazer baixa no backend:", err);
      }
    } else if (isInvoiceItem(target)) {
      const inv = parseInvoiceItem(target);
      if (inv) {
        try {
          const res = await undoCardInvoicePaymentAction(inv.cardWalletId, inv.month, inv.year);
          if (res && res.success === false) throw new Error(res.error);
          await loadData(false);
        } catch (err: any) {
          console.warn("Aviso ao desfazer pagamento da fatura:", err);
          showAlert(err?.message || "Não foi possível desfazer o pagamento da fatura.", { variant: "error" });
          await loadData(false);
          return;
        }
      }
    }

    showAlert(`Baixa desfeita! ${formatBRL(billAmount)} estornado para ${bankNameRefunded}.`, { variant: "info" });
  };

  // Handlers: Duplicar / Repetir no Mês Seguinte
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);

  const copyableBillsInView = useMemo(
    () => filteredBills.filter((b) => !isInvoiceItem(b)),
    [filteredBills]
  );

  const openBatchCopyModal = () => {
    const baseMonth = selectedMonth === "ALL" ? currentMonthNum : selectedMonth;
    const baseYear = selectedYear || currentYearNum;
    const nextM = baseMonth === 12 ? 1 : baseMonth + 1;
    const nextY = baseMonth === 12 ? baseYear + 1 : baseYear;
    setBatchCopyTargetMonth(nextM);
    setBatchCopyTargetYear(nextY);
    setBatchCopySelectedIds(copyableBillsInView.map((b) => b.id));
    setBatchCopyModalOpen(true);
  };

  const handleConfirmBatchCopy = async () => {
    const itemsToCopy = copyableBillsInView.filter((b) => batchCopySelectedIds.includes(b.id));
    if (itemsToCopy.length === 0) {
      showAlert("Selecione ao menos uma conta para copiar.", { variant: "warning" });
      return;
    }

    setCopyingBatchBills(true);
    try {
      let copiedCount = 0;
      for (const item of itemsToCopy) {
        const res = await createCommitmentAction({
          description: item.description,
          amount: Number(item.amount || 0),
          categoryName: item.category || "Outros Fixos",
          walletId: undefined,
          bank: "",
          tipo: item.tipo === "ASSINATURA" ? "ASSINATURA" : "BOLETO",
          recorrencia: "UNICO",
          competenceMonth: batchCopyTargetMonth,
          competenceYear: batchCopyTargetYear,
        });
        if (res?.success) copiedCount += 1;
      }

      setBatchCopyModalOpen(false);
      await loadData(false);
      const targetLabel = `${MONTH_NAMES_LIST[batchCopyTargetMonth - 1]}/${batchCopyTargetYear}`;
      showAlert(
        `${copiedCount} ${copiedCount === 1 ? "conta copiada" : "contas copiadas"} para ${targetLabel}!`,
        { variant: "success" }
      );
    } catch (err: any) {
      console.error("Erro ao copiar contas em lote:", err);
      showAlert(err?.message || "Erro ao copiar contas para o mês selecionado.", { variant: "error" });
    } finally {
      setCopyingBatchBills(false);
    }
  };

  const handleDuplicateToNextMonth = async (item: any) => {
    setDuplicatingId(item.id);
    try {
      if (!item.id.startsWith("mock-") && !item.id.startsWith("local-")) {
        const res = await duplicateCommitmentToNextMonthAction(item.id);
        if (res.success) {
          showAlert(`Compromisso duplicado com sucesso para ${res.formattedTarget}!`, { variant: "success" });
          await loadData();
        }
      } else {
        showAlert("Compromisso replicado para o próximo mês com sucesso!", { variant: "success" });
      }
    } catch (err: any) {
      console.error("Erro ao duplicar compromisso:", err);
      showAlert(err?.message || "Erro ao duplicar compromisso para o próximo mês.", { variant: "error" });
    } finally {
      setDuplicatingId(null);
    }
  };

  // Handlers: Pagamento / Baixa de Compromisso
  const handleOpenBaixaModal = (item: any) => {
    setPayCommitmentItem(item);
    setBaixaData(new Date().toISOString().split("T")[0]);
    setBaixaSkipBalance(false);
    const listContas = contasCorrentes.length > 0 ? contasCorrentes : (accounts.length > 0 ? accounts : contasBancarias);
    if (listContas.length > 0) {
      setBaixaContaId(listContas[0].id);
    }
  };

  const handleConfirmBaixa = async () => {
    if (!payCommitmentItem) return;

    const itemToPay = payCommitmentItem;
    const itemAmount = Number(itemToPay.amount || 0);
    const skipBalance = baixaSkipBalance;
    const effectiveDate = baixaData || new Date().toISOString().split("T")[0];

    const availableAccounts = contasCorrentes.length > 0 ? contasCorrentes : (accounts.length > 0 ? accounts : contasBancarias);
    const chosenAccountId = baixaContaId || availableAccounts[0]?.id;

    if (!skipBalance && !chosenAccountId) {
      showAlert("Selecione a conta bancária de onde sairá o pagamento.", { variant: "warning" });
      return;
    }

    const chosenAccount = availableAccounts.find((a) => a.id === chosenAccountId);
    const chosenBankName = chosenAccount?.bankName || chosenAccount?.title || "Conta Bancária";

    // 1. Atualização Otimista Instantânea (0ms delay na UI - sem F5)
    setPaidBills((prev) => ({
      ...prev,
      [itemToPay.id]: true,
      [`${itemToPay.id}_${payMonth}`]: true,
    }));
    setPaidByMonth((prev) => ({
      ...prev,
      [`${itemToPay.id}_${payMonth}`]: true,
    }));

    // Salva o vínculo da conta bancária utilizada para este pagamento
    if (chosenAccountId) {
      savePaidAccountForBill(itemToPay.id, payMonth, chosenAccountId);
      setPaidAccountByBill((prev) => ({
        ...prev,
        [itemToPay.id]: chosenAccountId,
        [`${itemToPay.id}_${payMonth}`]: chosenAccountId,
      }));
    }

    // Subtrai automaticamente o valor da conta apenas quando não marcou "não descontar"
    if (!skipBalance && chosenAccountId && itemAmount > 0) {
      setAccounts((prev) =>
        prev.map((acc) => {
          if (acc.id === chosenAccountId) {
            const current = Number(acc.balance ?? acc.saldoAtual ?? 0);
            const newBal = current - itemAmount;
            return {
              ...acc,
              balance: newBal,
              saldoAtual: newBal,
            };
          }
          return acc;
        })
      );
      setContasBancarias((prev) =>
        prev.map((acc) => {
          if (acc.id === chosenAccountId) {
            const current = Number(acc.saldoAtual ?? acc.balance ?? 0);
            const newBal = current - itemAmount;
            return {
              ...acc,
              saldoAtual: newBal,
              balance: newBal,
            };
          }
          return acc;
        })
      );
    }

    setBills((prev) =>
      prev.map((b) =>
        b.id === itemToPay.id
          ? {
              ...b,
              status: "COMPLETED",
              paid: true,
              walletId: chosenAccountId || b.walletId,
              bank: chosenBankName,
              paidWalletId: chosenAccountId || b.paidWalletId,
            }
          : b
      )
    );

    // Fecha o modal imediatamente para resposta visual instantânea
    setPayCommitmentItem(null);
    showAlert(
      skipBalance
        ? `Pagamento de ${formatBRL(itemAmount)} marcado como pago sem alterar o saldo bancário.`
        : `Pagamento de ${formatBRL(itemAmount)} confirmado via ${chosenBankName}!`,
      { variant: "success" }
    );

    // 2. Se for item real do backend, dispara requisição no servidor
    const isDbUuid =
      itemToPay.id &&
      itemToPay.id.length >= 32 &&
      !itemToPay.id.startsWith("mock-") &&
      !itemToPay.id.startsWith("local-") &&
      !itemToPay.id.startsWith("bill-") &&
      !itemToPay.id.startsWith("invoice-");

    if (isDbUuid || isInvoiceItem(itemToPay)) {
      setPayingCommitment(true);
      try {
        const res = await payCommitmentAction({
          commitmentId: itemToPay.id,
          formaPagamento: "SALDO_CONTA",
          contaBancariaId: chosenAccountId,
          dataBaixa: effectiveDate,
          deductFromBalance: !skipBalance,
        });
        if (res && res.success === false) {
          throw new Error(res.error || "Não foi possível salvar o pagamento no servidor.");
        }
        await loadData(false);
        router.refresh();
      } catch (err: any) {
        console.warn("Aviso ao persistir baixa no backend:", err);
        showAlert(err?.message || "Não foi possível salvar o pagamento no servidor.", { variant: "error" });
        await loadData(false);
      } finally {
        setPayingCommitment(false);
      }
    }
  };

  // Handler: Exclusão em Lote de Contas Fixas Selecionadas
  const handleBatchDeleteCommitments = async () => {
    if (selectedCommitmentIds.length === 0) return;
    const selectedItems = pendingBills.filter((b) => selectedCommitmentIds.includes(b.id));
    if (selectedItems.length === 0) return;

    const totalSum = selectedItems.reduce((s, b) => s + Number(b.amount || 0), 0);
    const confirmed = await showConfirm(
      `Deseja excluir ${selectedItems.length} ${selectedItems.length === 1 ? "conta selecionada" : "contas selecionadas"} (total de ${formatBRL(totalSum)})? Esta ação não pode ser desfeita.`,
      {
        title: "Excluir contas em lote",
        variant: "danger",
        confirmText: "Excluir selecionadas",
      }
    );
    if (!confirmed) return;

    setDeletingBatchCommitments(true);
    try {
      for (const target of selectedItems) {
        addDeletedBillId(target.id);
        const isCardInvoice = target.isCardInvoice || target.tipo === "FATURA_CARTAO" || target.id.startsWith("invoice-");
        const isDbUuid =
          target.id &&
          target.id.length >= 32 &&
          !target.id.includes("-acc-") &&
          !target.id.startsWith("mock-") &&
          !target.id.startsWith("local-") &&
          !target.id.startsWith("bill-");
        if (isCardInvoice || isDbUuid) {
          await deleteCommitmentAction(target.id).catch(() => {});
        }
      }

      const deletedSet = new Set(selectedItems.map((i) => i.id));
      setBills((prev) => prev.filter((b) => !deletedSet.has(b.id)));
      setSelectedCommitmentIds([]);
      setBatchSelectMode(false);
      await loadData(false);
      showAlert(
        `${selectedItems.length} ${selectedItems.length === 1 ? "conta excluída" : "contas excluídas"} com sucesso!`,
        { variant: "success" }
      );
    } catch (err: any) {
      console.error("Erro na exclusão em lote:", err);
      showAlert(err?.message || "Erro ao excluir contas selecionadas.", { variant: "error" });
    } finally {
      setDeletingBatchCommitments(false);
    }
  };

  // Handlers: Baixa em Lote
  const handleOpenBatchModal = () => {
    setBatchBaixaForma("SALDO_CONTA");
    const listContas = contasCorrentes.length > 0 ? contasCorrentes : (accounts.length > 0 ? accounts : contasBancarias);
    if (listContas.length > 0) {
      setBatchBaixaContaId((prev) => prev || listContas[0].id);
    }
    setBatchBaixaData(new Date().toISOString().split("T")[0]);
    setBatchModalOpen(true);
  };

  const handleConfirmBatchBaixa = async () => {
    if (selectedCommitmentIds.length === 0) return;
    if (["SALDO_CONTA", "DEBITO_AUTOMATICO", "PIX"].includes(batchBaixaForma) && !batchBaixaContaId) {
      showAlert("Selecione a conta corrente que será debitada.", { variant: "warning" });
      return;
    }
    const count = selectedCommitmentIds.length;
    setPayingBatch(true);
    try {
      await payBatchCommitmentsAction({
        commitmentIds: selectedCommitmentIds,
        formaPagamento: batchBaixaForma,
        contaBancariaId: batchBaixaContaId,
        cartaoCreditoId: batchBaixaCartaoId,
        dataBaixa: batchBaixaData,
      });
      setBatchModalOpen(false);
      setSelectedCommitmentIds([]);
      setBatchSelectMode(false);
      await loadData(false);
      showAlert(`${count} ${count === 1 ? "conta liquidada" : "contas liquidadas"} com sucesso!`, { variant: "success" });
    } catch (err: any) {
      console.error(err);
      showAlert(err?.message || "Erro ao liquidar contas em lote.", { variant: "error" });
    } finally {
      setPayingBatch(false);
    }
  };

  // Handler: Transferência entre Contas Bancárias
  const openTransferModal = () => {
    if (contasCorrentes.length < 2) {
      showAlert("Cadastre pelo menos 2 contas bancárias para transferir entre contas.", { variant: "info" });
      return;
    }
    setTransferFromId(contasCorrentes[0].id);
    setTransferToId(contasCorrentes[1].id);
    setTransferAmount("");
    setTransferDesc("");
    setTransferModalOpen(true);
  };

  const handleConfirmTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseCurrencyInput(transferAmount);
    if (!Number.isFinite(val) || val <= 0) {
      showAlert("Informe um valor válido maior que zero.", { variant: "warning" });
      return;
    }
    if (!transferFromId || !transferToId || transferFromId === transferToId) {
      showAlert("Selecione contas de origem e destino diferentes.", { variant: "warning" });
      return;
    }

    setSavingTransfer(true);
    try {
      const res = await transferBetweenBankAccountsAction({
        fromWalletId: transferFromId,
        toWalletId: transferToId,
        amount: val,
        description: transferDesc.trim() || undefined,
      });
      if (!res?.success) {
        throw new Error(res?.error || "Não foi possível realizar a transferência.");
      }
      setTransferModalOpen(false);
      await loadData(false);
      showAlert(
        `Transferência de ${formatBRL(val)} concluída: ${res.fromName} → ${res.toName}!`,
        { variant: "success" }
      );
    } catch (err: any) {
      console.error("Erro na transferência entre contas:", err);
      showAlert(err?.message || "Erro ao transferir entre contas.", { variant: "error" });
    } finally {
      setSavingTransfer(false);
    }
  };

  // Handler: Novo Boleto / Conta Fixa (com suporte a repetição por X meses)
  const handleSaveNewCommitment = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCommitment(true);
    try {
      const finalDesc = newCommitmentDesc.trim() || "Conta Fixa";
      const parsedNewVal = parseCurrencyInput(newCommitmentAmount);
      const finalAmount = Number.isFinite(parsedNewVal) ? parsedNewVal : (Number(newCommitmentAmount) || 0);
      const chosenMonth = Number(newCommitmentMonth) || (selectedMonth === "ALL" ? currentMonthNum : selectedMonth);
      const chosenYear = Number(newCommitmentYear) || selectedYear || currentYearNum;
      const finalCategory = (newCommitmentCategory === "OUTRO" ? newCommitmentCustomCat : newCommitmentCategory)?.trim() || "Moradia & Aluguel";
      const repeatCount = Math.min(12, Math.max(1, Number(newCommitmentRepeatMonths) || 1));

      for (let i = 0; i < repeatCount; i++) {
        const totalMonthsOffset = (chosenMonth - 1) + i;
        const targetYear = chosenYear + Math.floor(totalMonthsOffset / 12);
        const targetMonth = (totalMonthsOffset % 12) + 1;
        const targetMonthKey = `${targetYear}-${String(targetMonth).padStart(2, "0")}`;
        const newBillId = `bill-${Date.now()}-${i}-${targetMonthKey}`;

        removeDeletedBillId(newBillId);

        if (i === 0 && targetYear === selectedYear) {
          const newLocalItem: BillItem = {
            id: newBillId,
            description: finalDesc,
            amount: finalAmount,
            category: finalCategory,
            tipoLabel: "Boleto / Conta Fixa",
            tipo: "BOLETO",
            month: targetMonthKey,
            startMonth: targetMonthKey,
            competenceMonth: targetMonth,
            competenceYear: targetYear,
            walletId: undefined,
            walletTitle: "",
            bank: "",
            status: "PENDING",
            recorrencia: repeatCount > 1 ? "MENSAL" : "UNICO",
            recorrenciaLabel: repeatCount > 1 ? "Mensal" : "Apenas neste mês",
          };
          setBills((prev) => [newLocalItem, ...prev]);
        }

        const createdRes = await createCommitmentAction({
          description: finalDesc,
          amount: finalAmount,
          categoryName: finalCategory,
          walletId: undefined,
          bank: "",
          tipo: "BOLETO",
          recorrencia: repeatCount > 1 ? "MENSAL" : "UNICO",
          competenceMonth: targetMonth,
          competenceYear: targetYear,
        });

        if (i === 0 && createdRes?.id && targetYear === selectedYear) {
          setBills((prev) =>
            prev.map((b) => (b.id === newBillId ? { ...b, id: createdRes.id, walletId: createdRes.walletId } : b))
          );
        }
      }

      setNewCommitmentModalOpen(false);
      setNewCommitmentDesc("");
      setNewCommitmentAmount("");
      setNewCommitmentMonth(chosenMonth);
      setNewCommitmentYear(chosenYear);
      setNewCommitmentCategory("Moradia & Aluguel");
      setNewCommitmentCustomCat("");
      setNewCommitmentRepeatMonths(1);

      // Se cadastrou para um ano/mês futuro (ex: Janeiro/2027), navega direto para ele para visualização imediata
      if (chosenYear !== selectedYear) {
        setSelectedMonth(chosenMonth);
        if (setYear) setYear(chosenYear);
      } else {
        await loadData(false);
      }

      showAlert(
        repeatCount > 1
          ? `"${finalDesc}" cadastrada para ${repeatCount} meses a partir de ${MONTH_NAMES_LIST[chosenMonth - 1]}/${chosenYear}!`
          : `Conta cadastrada com sucesso para ${MONTH_NAMES_LIST[chosenMonth - 1]}/${chosenYear}!`,
        { variant: "success" }
      );
    } catch (err: any) {
      showAlert(err?.message || "Erro ao cadastrar conta fixa.", { variant: "error" });
    } finally {
      setSavingCommitment(false);
    }
  };

  // Handler: Nova Conta Bancária (NENHUM CAMPO OBRIGATÓRIO)
  const handleSaveNewAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAccount(true);
    try {
      const bankName = accBankName.trim() || "Conta Bancária";
      const initialBal = Number(accInitialBalance) || 0;
      await createNewCard({
        bankName,
        walletType: "CONTA_CORRENTE",
        alias: bankName,
        holder: accHolder.trim() || undefined,
        limitOrBalance: initialBal,
        diaFechamento: 1,
        diaVencimento: 10,
        originType: "ROLLOVER",
        targetMonth: new Date().getMonth() + 1,
        targetYear: selectedYear,
      });

      const newLocalAcc = {
        id: `local-acc-${Date.now()}`,
        bankName,
        title: bankName,
        holder: accHolder.trim() || undefined,
        saldoAtual: initialBal,
      };
      setAccounts((prev) => [...prev, newLocalAcc]);

      setNewAccountModalOpen(false);
      setAccBankName("");
      setAccHolder("");
      setAccInitialBalance("");
      await loadData(false);
      showAlert("Conta bancária cadastrada com sucesso!", { variant: "success" });
    } catch (err: any) {
      showAlert(err?.message || "Erro ao cadastrar conta bancária.", { variant: "error" });
    } finally {
      setSavingAccount(false);
    }
  };

  // Handler: Editar Compromisso
  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editItem) return;
    setEditingCommitment(true);
    try {
      const finalDesc = editDesc.trim() || "Conta Fixa";
      const parsedVal = parseCurrencyInput(editAmount);
      const finalAmount = Number.isFinite(parsedVal) ? parsedVal : (Number(editAmount) || 0);

      const chosenWallet = (accounts.length > 0 ? accounts : contasBancarias).find((w: any) => w.id === editWalletId);
      const chosenBank = chosenWallet?.bankName || chosenWallet?.banco || chosenWallet?.title || editItem.bank || "Conta Bancária";

      const isDbUuid =
        editItem.id &&
        editItem.id.length >= 32 &&
        !editItem.id.includes("-acc-") &&
        !editItem.id.startsWith("mock-") &&
        !editItem.id.startsWith("local-") &&
        !editItem.id.startsWith("bill-") &&
        !editItem.id.startsWith("invoice-");

      const finalMonth = Number(editMonth) || editItem.competenceMonth || currentMonthNum;
      const finalYear = Number(editYear) || editItem.competenceYear || selectedYear;
      const finalMonthKey = `${finalYear}-${String(finalMonth).padStart(2, "0")}`;
      const finalCategory = (editCategory === "OUTRO" ? editCustomCategory : editCategory).trim() || editItem.category || "Outros Fixos";

      if (isDbUuid) {
        const res = await updateCommitmentAction({
          id: editItem.id,
          description: finalDesc,
          amount: finalAmount,
          tipo: (editItem.tipo === "ASSINATURA" ? "ASSINATURA" : "BOLETO"),
          recorrencia: (editItem.recorrencia === "MENSAL" ? "MENSAL" : "UNICO"),
          competenceMonth: finalMonth,
          competenceYear: finalYear,
          walletId: editWalletId || undefined,
          categoryName: finalCategory,
        });
        if (res && res.success === false) {
          throw new Error(res.error || "Não foi possível salvar a alteração no servidor.");
        }
      }

      // Salva edições localmente após confirmar persistência no banco
      saveEditedBill(editItem.id, {
        description: finalDesc,
        amount: finalAmount,
        category: finalCategory,
        walletId: editWalletId || editItem.walletId,
        bank: chosenBank,
      });

      setBills((prev) =>
        prev.map((b) =>
          b.id === editItem.id
            ? {
                ...b,
                description: finalDesc,
                amount: finalAmount,
                category: finalCategory,
                competenceMonth: finalMonth,
                competenceYear: finalYear,
                month: finalMonthKey,
                startMonth: finalMonthKey,
                walletId: editWalletId || b.walletId,
                bank: chosenBank,
                walletTitle: chosenBank,
              }
            : b
        )
      );

      setEditItem(null);
      if (finalYear !== selectedYear) {
        setSelectedMonth(finalMonth);
        if (setYear) setYear(finalYear);
      } else {
        await loadData(false);
      }
      router.refresh();
      showAlert("Conta fixa atualizada com sucesso!", { variant: "success" });
    } catch (err: any) {
      showAlert(err?.message || "Erro ao editar compromisso.", { variant: "error" });
    } finally {
      setEditingCommitment(false);
    }
  };

  // Handler: Exclusão Definitiva (com persistência no localStorage e banco estritamente por ID)
  const handleDelete = async (id: string) => {
    const target = bills.find((b) => b.id === id);
    if (!target) return;

    // 1. Grava no localStorage estritamente pelo ID
    addDeletedBillId(id);

    // 2. Remove do estado bills estritamente pelo ID do mês selecionado
    setBills((prev) => prev.filter((b) => b.id !== id));

    // 3. Se for fatura de cartão ou compromisso no banco, dispara rota de exclusão no backend
    const isCardInvoice = target.isCardInvoice || target.tipo === "FATURA_CARTAO" || target.id.startsWith("invoice-");
    const isDbUuid =
      target &&
      target.id &&
      target.id.length >= 32 &&
      !target.id.includes("-acc-") &&
      !target.id.startsWith("mock-") &&
      !target.id.startsWith("local-") &&
      !target.id.startsWith("bill-");

    if (isCardInvoice || isDbUuid) {
      try {
        await deleteCommitmentAction(target.id);
      } catch (dbErr) {
        console.warn("Item removido localmente:", dbErr);
      }
    }

    await loadData(false);
    showAlert("Conta fixa excluída com sucesso!", { variant: "success" });
  };

  // Handler: Confirmação do Modal de Exclusão de Conta Fixa
  const handleConfirmDelete = async () => {
    if (!itemToDelete) return;
    setDeletingCommitment(true);
    try {
      await handleDelete(itemToDelete.id);
      setItemToDelete(null);
    } catch (err: any) {
      showAlert(err?.message || "Erro ao excluir conta fixa.", { variant: "error" });
    } finally {
      setDeletingCommitment(false);
    }
  };

  // Handler: Confirmação de Exclusão de Conta Bancária
  const handleConfirmDeleteAccount = async () => {
    if (!accountToDelete) return;
    setDeletingAccount(true);
    const accName = accountToDelete.bankName || accountToDelete.title || accountToDelete.name || "Conta Bancária";
    const accId = accountToDelete.id;

    try {
      // 1. Remove do estado local imediatamente para feedback instantâneo
      setAccounts((prev) => prev.filter((a) => a.id !== accId));
      setContasBancarias((prev) => prev.filter((a) => a.id !== accId));
      if (managingAccount?.id === accId) {
        setManagingAccount(null);
      }

      // 2. Limpa histórico salvo da conta no localStorage
      if (typeof window !== "undefined") {
        localStorage.removeItem(`kamael_acc_history_${accId}`);
      }

      // 3. Chamada de exclusão definitiva no banco de dados
      if (!accId.startsWith("mock-") && !accId.startsWith("local-")) {
        const res = await deleteBankAccountAction(accId);
        if (!res.success) {
          throw new Error(res.error || "Falha ao excluir conta no banco de dados.");
        }
      }

      showAlert(`Conta "${accName}" excluída com sucesso!`, { variant: "success" });
      setAccountToDelete(null);
      await loadData(false);
    } catch (err: any) {
      showAlert(err?.message || "Erro ao excluir conta bancária.", { variant: "error" });
      await loadData(false);
    } finally {
      setDeletingAccount(false);
    }
  };

  // Handlers: Ajustar Saldo da Conta Bancária
  const handleOpenManageModal = (acc: any) => {
    setManagingAccount({ ...acc });
    setExactBalanceInput("");
  };

  const handleConfirmExactBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!managingAccount) return;

    const targetExact = parseCurrencyInput(exactBalanceInput);
    if (isNaN(targetExact)) {
      showAlert("Informe um valor de saldo válido.", { variant: "warning" });
      return;
    }

    const currentBal = Number(managingAccount.balance ?? managingAccount.saldoAtual ?? 0);
    const diff = Math.round((targetExact - currentBal) * 100) / 100;

    if (diff === 0) {
      showAlert("O saldo digitado é idêntico ao saldo atual da conta.", { variant: "info" });
      setManagingAccount(null);
      return;
    }

    setSavingAdjustment(true);
    try {
      const now = new Date();
      const dateFormatted = now.toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });

      const newRecord: BalanceAdjustmentRecord = {
        id: `adj-${Date.now()}`,
        date: dateFormatted,
        type: "AJUSTE",
        amount: Math.abs(diff),
        diff,
        description: `Ajuste para saldo real (${formatBRL(targetExact)})`,
        previousBalance: currentBal,
        resultingBalance: targetExact,
        isVisualOnly: false,
      };

      if (!managingAccount.id.startsWith("mock-") && !managingAccount.id.startsWith("local-")) {
        const res = await setExactBankAccountBalanceAction({
          contaId: managingAccount.id,
          novoSaldo: targetExact,
          descricao: newRecord.description,
          isVisualOnly: true,
        });
        if (!res?.success) {
          throw new Error("Não foi possível salvar o ajuste de saldo no banco de dados.");
        }
      }

      const updatedHistory = [newRecord, ...(managingAccount.history || [])];
      saveAccountHistory(managingAccount.id, updatedHistory);

      const updatedAccount = {
        ...managingAccount,
        balance: targetExact,
        saldoAtual: targetExact,
        history: updatedHistory,
      };

      // Atualização Reativa Imediata do Dashboard (Conta, Saldo Geral e Sobra Prevista)
      setAccounts((prev) =>
        prev.map((acc) => (acc.id === managingAccount.id ? updatedAccount : acc))
      );
      setContasBancarias((prev) =>
        prev.map((acc) => (acc.id === managingAccount.id ? { ...acc, saldoAtual: targetExact, balance: targetExact } : acc))
      );
      setManagingAccount(null);

      showAlert(`Saldo de ${managingAccount.bankName || managingAccount.title || managingAccount.name} atualizado para ${formatBRL(targetExact)}!`, { variant: "success" });

      // Recarrega os dados completos para sincronização 100% com o backend
      await loadData();
    } catch (err: any) {
      console.error("Erro ao atualizar saldo:", err);
      showAlert(err?.message || "Erro ao atualizar saldo no banco de dados.", { variant: "error" });
    } finally {
      setSavingAdjustment(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-6 min-h-screen text-slate-800 dark:text-zinc-100 font-sans">
      {/* ── 1. TOPO DA PÁGINA: NAVEGAÇÃO ──────────────────────────────────── */}
      <div className="flex items-center justify-between gap-3 pt-1">
        <Link
          href="/"
          prefetch={false}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors w-fit"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Voltar para o Dashboard</span>
        </Link>
      </div>

      {/* CARD: SALDO GERAL DISPONÍVEL & SOBRA PREVISTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-zinc-900/70 p-5 sm:p-6 rounded-lg border border-slate-200 dark:border-white/[0.08]">
        <div>
          <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
            Saldo geral disponível
          </span>
          <h1 className="text-3xl font-semibold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums tracking-[-0.025em]">
            <CurrencyValue value={totalSaldoGeral} />
          </h1>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1.5">
            Sobra prevista após contas pendentes:{" "}
            <span className={`font-semibold tabular-nums ${sobraPrevista >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
              <CurrencyValue value={sobraPrevista} />
            </span>
            {excludedPendingCount > 0 && (
              <span className="ml-1.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                (simulação · {excludedPendingCount} {excludedPendingCount === 1 ? "ignorada" : "ignoradas"})
              </span>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
          <button
            type="button"
            onClick={() => setNewAccountModalOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 dark:bg-zinc-900 dark:hover:bg-zinc-800 dark:text-zinc-200 dark:border-white/[0.1] text-xs font-medium rounded-md transition-colors cursor-pointer"
          >
            <Plus size={14} />
            <span>Nova conta</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setNewCommitmentMonth(selectedMonth === "ALL" ? currentMonthNum : selectedMonth);
              setNewCommitmentYear(selectedYear || currentYearNum);
              setNewCommitmentModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-medium rounded-md transition-colors cursor-pointer"
          >
            <Plus size={14} />
            <span>Nova despesa</span>
          </button>
        </div>
      </div>

      {/* ── 2. LISTA DE CONTAS CORRENTES (BANCOS) ─────────────────────────── */}
      <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-white/[0.06] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
              Contas correntes
            </h2>
            <span className="text-xs text-slate-400 dark:text-zinc-500 hidden sm:inline">
              · Clique para gerenciar saldo e extrato
            </span>
          </div>
          <div className="flex items-center gap-3">
            {contasCorrentes.length >= 2 && (
              <button
                type="button"
                onClick={openTransferModal}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 dark:bg-zinc-900 dark:hover:bg-zinc-800 dark:text-zinc-200 dark:border-white/[0.1] transition-colors cursor-pointer"
                title="Transferir valor entre suas contas bancárias"
              >
                <ArrowLeftRight size={13} className="text-slate-400 dark:text-zinc-400" />
                <span>Transferir</span>
              </button>
            )}
            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
              <CurrencyValue value={totalSaldoGeral} />
            </span>
          </div>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
          {contasCorrentes.length === 0 ? (
            <div className="px-5 py-8 text-center text-slate-400 dark:text-zinc-500 text-xs">
              <p>Nenhuma conta corrente cadastrada.</p>
              <button
                type="button"
                onClick={() => setNewAccountModalOpen(true)}
                className="mt-2 text-slate-700 dark:text-zinc-200 font-medium hover:underline cursor-pointer"
              >
                + Adicionar primeira conta
              </button>
            </div>
          ) : (
            contasCorrentes.map((acc) => {
              const bankStyle = getBankStyle(acc.bankName || acc.title || acc.name);
              const bName = acc.bankName || acc.title || acc.name || "";
              const currentBal = Number(acc.balance ?? acc.saldoAtual ?? 0);
              const isSelectedFilter = selectedBankFilter.toLowerCase() === bName.toLowerCase();

              return (
                <div
                  key={acc.id}
                  className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-zinc-800/35 transition-colors select-none group"
                >
                  <div className="flex items-center justify-between gap-3 flex-1 min-w-0">
                    <Link
                      href={`/contas/${acc.id}`}
                      className="flex items-center gap-3 flex-1 min-w-0 cursor-pointer"
                      title={`Ver detalhes e extrato de ${bName}`}
                    >
                      <div className={`w-8 h-8 rounded-md flex items-center justify-center font-semibold text-[11px] ${bankStyle.iconBg} shrink-0`}>
                        {bankStyle.initials}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="font-medium text-slate-900 dark:text-zinc-100 text-sm truncate">
                            {bName}
                          </p>
                          {isSelectedFilter && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium shrink-0">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              Filtrado
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 dark:text-zinc-500 truncate">
                          <span>Titular: {acc.holder || "Titular"}</span>
                        </p>
                      </div>
                    </Link>

                    <span className={`sm:hidden font-semibold text-base tabular-nums shrink-0 ${currentBal >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                      <CurrencyValue value={currentBal} />
                    </span>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-2 sm:gap-2.5 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 dark:border-white/[0.06]">
                    <span className={`hidden sm:inline font-semibold text-sm tabular-nums ${currentBal >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                      <CurrencyValue value={currentBal} />
                    </span>
                    <div className="flex items-center gap-1.5 flex-1 sm:flex-initial">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenManageModal(acc);
                        }}
                        className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 border border-slate-200 dark:border-white/[0.08] transition-colors cursor-pointer"
                        title={`Ajustar saldo de ${bName}`}
                      >
                        <SlidersHorizontal size={13} className="text-slate-400 dark:text-zinc-400" />
                        <span>Ajustar saldo</span>
                      </button>
                      <Link
                        href={`/contas/${acc.id}`}
                        className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-slate-100 hover:bg-slate-200/80 dark:bg-zinc-800/80 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 transition-colors cursor-pointer"
                        title={`Ver extrato de ${bName}`}
                      >
                        <span>Extrato</span>
                        <ChevronRight size={13} />
                      </Link>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setAccountToDelete(acc);
                      }}
                      className="p-2 sm:p-1.5 text-slate-400 hover:text-rose-600 dark:text-zinc-500 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-md transition-colors cursor-pointer shrink-0"
                      title={`Excluir conta ${bName}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>



      {/* ── 3 & 4. TABELA DE CONTAS FIXAS & DESPESAS DO MÊS ──────────────── */}
      <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] relative min-h-[350px] overflow-hidden">
        {/* Topo da Seção de Contas Fixas */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
              {selectedMonth === "ALL"
                ? `Contas fixas e despesas (${selectedYear})`
                : `Contas fixas e despesas · ${MONTH_NAMES_LIST[selectedMonth - 1]} ${selectedYear}`}
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              {selectedMonth === "ALL"
                ? `Visão consolidada das despesas de ${selectedYear}`
                : `Gestão das despesas de ${MONTH_NAMES_LIST[selectedMonth - 1]}`}
            </p>
          </div>

          <div className="flex items-center gap-4 flex-wrap text-xs">
            {paidBillsList.length > 0 && (
              <div className="inline-flex items-center gap-1.5 text-slate-600 dark:text-zinc-300 tabular-nums">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                <span>Pago:</span>
                <strong className="font-semibold text-emerald-600 dark:text-emerald-400"><CurrencyValue value={paidBillsTotal} /></strong>
              </div>
            )}
            <div className="inline-flex items-center gap-1.5 text-slate-600 dark:text-zinc-300 tabular-nums">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              <span>A pagar:</span>
              <strong className="font-semibold text-slate-900 dark:text-zinc-100"><CurrencyValue value={pendingBillsTotal} /></strong>
            </div>
          </div>
        </div>

        {/* Barra de Progresso de Quitação do Período */}
        {filteredBills.length > 0 && (() => {
          const totalCount = filteredBills.length;
          const paidCount = paidBillsList.length;
          const pct = Math.round((paidCount / totalCount) * 100);
          return (
            <div className="px-5 py-2.5 border-b border-slate-100/80 dark:border-white/[0.06] bg-white/70 dark:bg-zinc-900/40 flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-slate-600 dark:text-zinc-300">
                  {paidCount} de {totalCount} {totalCount === 1 ? "conta paga" : "contas pagas"}
                </span>
                <span className={`font-semibold tabular-nums ${pct === 100 ? "text-emerald-600 dark:text-emerald-400" : "text-slate-500 dark:text-zinc-400"}`}>
                  {pct}% quitado
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })()}

        {/* ── SELETOR DE ANOS & MESES FLUIDO COM PILLS E FILTRO DE BANCO ─────── */}
        <div className="px-5 py-3 border-b border-slate-100/80 dark:border-white/[0.06] bg-slate-50/50 dark:bg-zinc-950/35 space-y-2.5">
          {/* Seletor Interativo de Ano, Copiar em Lote & Atalho para Mês Atual */}
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="inline-flex items-center gap-1 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] px-1 py-0.5 rounded-md">
                <button
                  type="button"
                  onClick={() => {
                    if (prevYear) prevYear();
                    else if (setYear) setYear(selectedYear - 1);
                  }}
                  className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                  title="Ano anterior"
                >
                  <ChevronLeft size={14} />
                </button>
                <select
                  value={selectedYear}
                  onChange={(e) => {
                    const y = Number(e.target.value);
                    if (setYear) setYear(y);
                  }}
                  className="bg-transparent text-xs font-semibold text-slate-700 dark:text-zinc-100 focus:outline-none cursor-pointer px-1 tabular-nums"
                  title="Alterar ano das despesas"
                >
                  {availableYears.map((y) => (
                    <option key={y} value={y} className="bg-white dark:bg-zinc-950 text-slate-800 dark:text-zinc-100 font-medium">
                      {y}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    if (nextYear) nextYear();
                    else if (setYear) setYear(selectedYear + 1);
                  }}
                  className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                  title="Próximo ano"
                >
                  <ChevronRight size={14} />
                </button>
              </div>

              {selectedMonth !== "ALL" && copyableBillsInView.length > 0 && (
                <button
                  type="button"
                  onClick={openBatchCopyModal}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 dark:bg-zinc-900 dark:hover:bg-zinc-800 dark:text-zinc-200 dark:border-white/[0.1] transition-colors cursor-pointer"
                  title="Copiar contas fixas selecionadas para outro mês"
                >
                  <CopyPlus size={13} className="text-slate-400 dark:text-zinc-400" />
                  <span>
                    Copiar para {MONTH_TABS[(selectedMonth === 12 ? 0 : selectedMonth)].short}/{selectedMonth === 12 ? selectedYear + 1 : selectedYear}
                  </span>
                </button>
              )}
            </div>

            {(selectedMonth !== currentMonthNum || selectedYear !== currentYearNum) && (
              <button
                type="button"
                onClick={() => {
                  setSelectedMonth(currentMonthNum);
                  if (setYear) setYear(currentYearNum);
                  if (goToCurrentMonth) goToCurrentMonth();
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-zinc-300 hover:text-slate-950 dark:hover:text-white hover:underline cursor-pointer transition-colors"
                title={`Voltar para Mês Atual (${MONTH_NAMES_LIST[currentMonthNum - 1]}/${currentYearNum})`}
              >
                <RotateCcw size={12} />
                <span>Voltar para mês atual ({MONTH_NAMES_LIST[currentMonthNum - 1]}/{currentYearNum})</span>
              </button>
            )}
          </div>

          {/* Abas dos 12 meses do ano + Ano Todo */}
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5">
            {MONTH_TABS.map((m) => {
              const isSelected = selectedMonth === m.num;
              const isCurrent = m.num === currentMonthNum && selectedYear === currentYearNum;
              return (
                <button
                  key={m.num}
                  type="button"
                  onClick={() => setSelectedMonth(m.num)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer flex items-center gap-1 ${
                    isSelected
                      ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                      : isCurrent
                      ? "bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-white/[0.14]"
                      : "text-slate-600 dark:text-zinc-400 hover:bg-slate-200/60 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-zinc-100"
                  }`}
                >
                  <span>{m.short}</span>
                  {isCurrent && !isSelected && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  )}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setSelectedMonth("ALL")}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                selectedMonth === "ALL"
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                  : "text-slate-600 dark:text-zinc-400 hover:bg-slate-200/60 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-zinc-100"
              }`}
            >
              Ano todo
            </button>
          </div>

          {/* Linha de Filtros: Status + Categoria + Banco + Ordenação + Busca */}
          <div className="flex flex-col gap-2 pt-2 border-t border-slate-200/60 dark:border-white/[0.06]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <div className="inline-flex items-center p-0.5 rounded-md bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setStatusFilter("ALL")}
                    className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                      statusFilter === "ALL"
                        ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-100"
                        : "text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200"
                    }`}
                  >
                    <span>Todas</span>
                    <span className="text-[11px] text-slate-400 dark:text-zinc-500 tabular-nums">
                      {filteredBills.length}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusFilter("PENDING")}
                    className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                      statusFilter === "PENDING"
                        ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-100"
                        : "text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200"
                    }`}
                  >
                    <span>A pagar</span>
                    <span className="text-[11px] text-slate-400 dark:text-zinc-500 tabular-nums">
                      {pendingBills.length}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusFilter("PAID")}
                    className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                      statusFilter === "PAID"
                        ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-100"
                        : "text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200"
                    }`}
                  >
                    <span>Pagas</span>
                    <span className="text-[11px] text-slate-400 dark:text-zinc-500 tabular-nums">
                      {paidBillsList.length}
                    </span>
                  </button>
                </div>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors cursor-pointer"
                  >
                    <X size={12} />
                    <span>Limpar filtros</span>
                  </button>
                )}
              </div>

              {/* Busca Rápida */}
              <div className="relative w-full sm:w-56">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-zinc-500" />
                <input
                  type="text"
                  value={agendaSearch}
                  onChange={(e) => setAgendaSearch(e.target.value)}
                  placeholder="Buscar conta..."
                  className="w-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-md pl-8 pr-7 py-1.5 text-xs text-slate-800 dark:text-zinc-100 placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                />
                {agendaSearch && (
                  <button
                    type="button"
                    onClick={() => setAgendaSearch("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 p-0.5 cursor-pointer"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* Filtro por Categoria */}
              <select
                value={selectedCategoryFilter}
                onChange={(e) => setSelectedCategoryFilter(e.target.value)}
                className="flex-1 sm:flex-initial bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-md px-2.5 py-1.5 text-xs text-slate-700 dark:text-zinc-200 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 cursor-pointer font-medium"
                title="Filtrar por categoria"
              >
                <option value="ALL">Todas as categorias</option>
                {availableCategoryNames.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              {/* Filtro por Banco */}
              <select
                value={selectedBankFilter}
                onChange={(e) => setSelectedBankFilter(e.target.value)}
                className="flex-1 sm:flex-initial bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-md px-2.5 py-1.5 text-xs text-slate-700 dark:text-zinc-200 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 cursor-pointer font-medium"
                title="Filtrar por banco"
              >
                <option value="ALL">Todos os bancos</option>
                {availableBankNames.map((bName) => (
                  <option key={bName} value={bName}>
                    {bName}
                  </option>
                ))}
              </select>

              {/* Ordenação */}
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="flex-1 sm:flex-initial bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-md px-2.5 py-1.5 text-xs text-slate-700 dark:text-zinc-200 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 cursor-pointer font-medium"
                title="Ordenar contas"
              >
                <option value="DEFAULT">Ordem: {selectedMonth === "ALL" ? "Mês / vencimento" : "Padrão"}</option>
                <option value="AMOUNT_DESC">Maior valor</option>
                <option value="AMOUNT_ASC">Menor valor</option>
                <option value="NAME_ASC">Nome (A–Z)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Barra discreta de Simulação quando houver despesas fora do cálculo */}
        {excludedCountInView > 0 && (
          <div className="px-4 sm:px-5 py-2.5 bg-amber-50/70 dark:bg-amber-500/[0.08] border-b border-amber-200/70 dark:border-amber-500/20 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300">
              <EyeOff size={14} className="shrink-0" />
              <span>
                <strong className="font-semibold">
                  {excludedCountInView} {excludedCountInView === 1 ? "conta fora do cálculo" : "contas fora do cálculo"}
                </strong>{" "}
                <span className="tabular-nums opacity-85">
                  (−<CurrencyValue value={excludedTotalAmount} /> no somatório)
                </span>
              </span>
            </div>
            <button
              type="button"
              onClick={() => setExcludedFromTotalIds([])}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-white dark:bg-zinc-900 border border-amber-300/80 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 hover:bg-amber-100/70 dark:hover:bg-amber-500/15 transition-colors cursor-pointer"
            >
              <Eye size={13} />
              <span>Voltar todas ao cálculo</span>
            </button>
          </div>
        )}

        {/* ── 4. TABELA DE CONTAS FIXAS & DESPESAS DO MÊS (DESKTOP) ─────────── */}
        <div className="hidden md:block w-full relative min-h-[350px] overflow-x-auto">
          <table className="w-full table-auto text-left text-sm text-slate-600 dark:text-zinc-300">
            <thead className="bg-slate-50/70 dark:bg-zinc-950/50 text-xs font-semibold uppercase text-slate-400 dark:text-zinc-500 border-b border-slate-100 dark:border-white/[0.06]">
              <tr>
                <th className="w-28 px-3 py-3 text-center">Status</th>
                <th className="w-auto px-4 py-3">Descrição</th>
                <th className="w-44 px-4 py-3 text-left text-xs text-slate-400 dark:text-zinc-500">Categoria</th>
                <th className="w-32 px-4 py-3 text-right font-semibold">Valor</th>
                <th className="w-28 px-3 py-3 text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {(() => {
                const renderBillRow = (bill: BillItem) => {
                  const activeMonth = getBillActiveMonth(bill);
                  const calcKey = getBillCalcKey(bill, activeMonth);
                  const isExcluded = excludedFromTotalIds.includes(calcKey);
                  const isPaid = isBillItemPaid(bill);
                  const IconComponent = getBillIcon(bill.description, bill.category, bill.tipo);

                  return (
                    <tr
                      key={`${bill.id}_${activeMonth}`}
                      className={`transition-all group hover:bg-slate-50/70 dark:hover:bg-zinc-800/40 ${
                        isExcluded
                          ? "opacity-55 bg-slate-50/60 dark:bg-zinc-950/40"
                          : isPaid
                          ? "bg-emerald-50/15 dark:bg-emerald-500/[0.03]"
                          : ""
                      }`}
                    >
              {/* 1. Status (Badge clicável ou Checkbox no modo Baixa em Lote) */}
                      <td className="w-28 px-3 py-3.5 text-center whitespace-nowrap">
                        {batchSelectMode && !isPaid ? (
                          <label className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium bg-slate-100 dark:bg-zinc-800 text-slate-800 dark:text-zinc-200 border border-slate-300 dark:border-white/[0.14] cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={selectedCommitmentIds.includes(bill.id)}
                              onChange={() => {
                                setSelectedCommitmentIds((prev) =>
                                  prev.includes(bill.id)
                                    ? prev.filter((id) => id !== bill.id)
                                    : [...prev, bill.id]
                                );
                              }}
                              className="w-3.5 h-3.5 rounded border-slate-300 dark:border-zinc-600 accent-zinc-900 dark:accent-zinc-100 cursor-pointer"
                            />
                            <span>{selectedCommitmentIds.includes(bill.id) ? "Marcada" : "Marcar"}</span>
                          </label>
                        ) : (
                          <button
                            type="button"
                            onClick={() => toggleBillStatus(bill.id, activeMonth)}
                            className={`inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-full text-[11px] transition-all cursor-pointer whitespace-nowrap ${
                              isPaid
                                ? "font-bold tracking-wide bg-emerald-100 text-emerald-700 border border-emerald-200/80 hover:bg-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30 dark:hover:bg-emerald-500/25"
                                : "font-semibold bg-slate-100 text-slate-600 border border-dashed border-slate-300 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300 dark:bg-zinc-800/70 dark:text-zinc-300 dark:border-zinc-600 dark:hover:bg-emerald-500/15 dark:hover:text-emerald-400 dark:hover:border-emerald-500/40"
                            }`}
                            title={isPaid ? "Clique para desfazer pagamento" : "Clique para registrar pagamento"}
                          >
                            {isPaid ? (
                              <>
                                <Check size={12} strokeWidth={3} className="shrink-0" />
                                <span>PAGO</span>
                              </>
                            ) : (
                              <span>Pagar</span>
                            )}
                          </button>
                        )}
                      </td>

                      {/* 2. Descrição com Ícone Contextual & Banco como subtítulo (sem riscado) */}
                      <td className="w-auto px-4 py-3.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`p-2 rounded-xl shrink-0 ${
                              isPaid
                                ? "bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                                : "bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300"
                            }`}
                          >
                            <IconComponent size={15} />
                          </div>
                          <div className="flex flex-col min-w-0 flex-1">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`font-semibold text-sm leading-tight truncate ${
                                  isExcluded
                                    ? "text-slate-500 dark:text-zinc-400"
                                    : isPaid
                                    ? "text-slate-700 dark:text-zinc-300"
                                    : "text-slate-900 dark:text-zinc-100"
                                }`}
                              >
                                {bill.isCardInvoice || bill.tipo === "FATURA_CARTAO"
                                  ? (bill.description?.includes("Fatura") ? bill.description : `Fatura ${bill.bank || "Cartão"} – ${MONTH_NAMES_LIST[(bill.competenceMonth || activeMonth) - 1]}/${bill.competenceYear || selectedYear}`)
                                  : bill.description}
                              </span>
                              {isExcluded && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-100/90 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300 shrink-0">
                                  Fora do cálculo
                                </span>
                              )}
                            </div>
                            {isPaid ? (
                              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400 dark:text-zinc-400 mt-0.5">
                                {selectedMonth === "ALL" && (
                                  <>
                                    <span className="font-semibold text-slate-600 dark:text-zinc-300 tabular-nums shrink-0">
                                      {MONTH_TABS[(activeMonth || 1) - 1]?.short}/{bill.competenceYear || selectedYear}
                                    </span>
                                    <span>•</span>
                                  </>
                                )}
                                <Building2 size={11} className="text-slate-400 dark:text-zinc-500 shrink-0" />
                                <span className="truncate">
                                  Via {(() => {
                                    const paidAccId = paidAccountByBill[`${bill.id}_${activeMonth}`] || paidAccountByBill[bill.id] || bill.paidWalletId || bill.walletId;
                                    const matchAcc = (accounts.length > 0 ? accounts : contasBancarias).find((a: any) => a.id === paidAccId);
                                    return matchAcc?.bankName || matchAcc?.banco || matchAcc?.title || bill.bank || "Conta Bancária";
                                  })()}
                                </span>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400 dark:text-zinc-500 mt-0.5">
                                {selectedMonth === "ALL" && (
                                  <>
                                    <span className="font-semibold text-slate-600 dark:text-zinc-300 tabular-nums shrink-0">
                                      {MONTH_TABS[(activeMonth || 1) - 1]?.short}/{bill.competenceYear || selectedYear}
                                    </span>
                                    <span>•</span>
                                  </>
                                )}
                                <CreditCard size={11} className="text-slate-400 shrink-0" />
                                <span className="truncate italic">
                                  {bill.isCardInvoice || bill.tipo === "FATURA_CARTAO"
                                    ? `Fatura ${bill.bank || "Cartão"}`
                                    : "A definir no pagamento"}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* 3. Categoria */}
                      <td className="w-44 px-4 py-3.5 text-left text-sm text-slate-500 dark:text-zinc-400 truncate">
                        {bill.category || bill.tipoLabel || "Conta Fixa"}
                      </td>

                      {/* 4. Valor (R$) — legível e em verde quando quitado */}
                      <td className="w-32 px-4 py-3.5 text-right font-medium whitespace-nowrap">
                        <span
                          className={`font-semibold font-tnum tabular-nums ${
                            isExcluded
                              ? "text-slate-400 dark:text-zinc-500 line-through"
                              : isPaid
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-slate-900 dark:text-zinc-100"
                          }`}
                        >
                          <CurrencyValue value={bill.amount} />
                        </span>
                      </td>

                      {/* 5. Ações (Botões Diretos na Linha - Sem Menu Dropdown) */}
                      <td className="w-28 px-3 py-3.5 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => toggleExcludeFromTotal(calcKey)}
                            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                              isExcluded
                                ? "text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25"
                                : "text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-500/10"
                            }`}
                            title={isExcluded ? "Voltar conta para o somatório total" : "Ocultar do somatório total (simulação)"}
                          >
                            {isExcluded ? <EyeOff size={15} /> : <Eye size={15} />}
                          </button>
                          {!isInvoiceItem(bill) && (
                            <button
                              type="button"
                              onClick={() => handleDuplicateToNextMonth(bill)}
                              disabled={duplicatingId === bill.id}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition-colors cursor-pointer disabled:opacity-50"
                              title="Duplicar para o próximo mês"
                            >
                              <CopyPlus size={15} />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              const descToEdit = bill.isCardInvoice || bill.tipo === "FATURA_CARTAO"
                                ? (bill.description?.includes("Fatura") ? bill.description : `Fatura ${bill.bank || "Cartão"} – ${MONTH_NAMES_LIST[(bill.competenceMonth || activeMonth) - 1]}/${bill.competenceYear || selectedYear}`)
                                : bill.description;
                              setEditItem({ ...bill, description: descToEdit });
                              setEditDesc(descToEdit);
                              setEditAmount(String(bill.amount));
                              setEditMonth(bill.competenceMonth || activeMonth);
                              setEditYear(bill.competenceYear || selectedYear);
                              const currentCat = bill.category || (bill.isCardInvoice ? "Fatura de Cartão" : "Outros Fixos");
                              if (CATEGORIAS_COMUNS.includes(currentCat)) {
                                setEditCategory(currentCat);
                                setEditCustomCategory("");
                              } else {
                                setEditCategory("OUTRO");
                                setEditCustomCategory(currentCat);
                              }
                              setEditWalletId(bill.walletId || "");
                            }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            title="Editar Conta"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const descToDelete = bill.isCardInvoice || bill.tipo === "FATURA_CARTAO"
                                ? (bill.description?.includes("Fatura") ? bill.description : `Fatura ${bill.bank || "Cartão"} – ${MONTH_NAMES_LIST[(bill.competenceMonth || activeMonth) - 1]}/${bill.competenceYear || selectedYear}`)
                                : bill.description;
                              setItemToDelete({ ...bill, description: descToDelete });
                            }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                            title="Excluir Conta"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                };

                if (filteredBills.length === 0) {
                  return (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-slate-400">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <CheckCircle2 className="w-8 h-8 text-emerald-500/80" />
                          <p className="font-semibold text-xs text-slate-600 dark:text-slate-300">
                            Nenhuma conta encontrada para o filtro selecionado.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setNewCommitmentMonth(selectedMonth === "ALL" ? currentMonthNum : selectedMonth);
                              setNewCommitmentYear(selectedYear || currentYearNum);
                              setNewCommitmentModalOpen(true);
                            }}
                            className="mt-1 text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                          >
                            + Cadastrar uma conta fixa
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                }

                const renderDesktopPendingHeader = () => (
                  <tr className="bg-amber-50/50 dark:bg-amber-500/[0.06]">
                    <td colSpan={5} className="px-4 py-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                            <Clock size={12} className="shrink-0" />
                            <span>A pagar</span>
                          </span>
                          <span className="text-[11px] font-medium text-amber-700/80 dark:text-amber-300/90 tabular-nums">
                            ({pendingBills.length})
                          </span>
                          {pendingBills.length >= 2 && (
                            <button
                              type="button"
                              onClick={() => {
                                if (batchSelectMode) {
                                  setBatchSelectMode(false);
                                  setSelectedCommitmentIds([]);
                                } else {
                                  setBatchSelectMode(true);
                                }
                              }}
                              className={`inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-md border transition-colors cursor-pointer ${
                                batchSelectMode
                                  ? "bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100"
                                  : "bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 border-slate-200 dark:border-white/[0.1] hover:bg-slate-50 dark:hover:bg-zinc-800"
                              }`}
                            >
                              <ListChecks size={11} />
                              <span>{batchSelectMode ? "Sair da seleção" : "Selecionar várias"}</span>
                            </button>
                          )}
                          {batchSelectMode && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  if (selectedCommitmentIds.length === pendingBills.length) {
                                    setSelectedCommitmentIds([]);
                                  } else {
                                    setSelectedCommitmentIds(pendingBills.map((b) => b.id));
                                  }
                                }}
                                className="text-[11px] font-medium text-slate-700 dark:text-zinc-200 hover:underline cursor-pointer"
                              >
                                {selectedCommitmentIds.length === pendingBills.length ? "Desmarcar" : "Todas"}
                              </button>
                              {selectedCommitmentIds.length > 0 && (
                                <>
                                  <button
                                    type="button"
                                    onClick={handleOpenBatchModal}
                                    className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer"
                                  >
                                    <Check size={11} strokeWidth={3} />
                                    <span>
                                      Pagar {selectedCommitmentIds.length} (
                                      <CurrencyValue
                                        value={pendingBills
                                          .filter((b) => selectedCommitmentIds.includes(b.id))
                                          .reduce((s, b) => s + Number(b.amount || 0), 0)}
                                      />
                                      )
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={deletingBatchCommitments}
                                    onClick={handleBatchDeleteCommitments}
                                    className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white transition-colors cursor-pointer disabled:opacity-50"
                                  >
                                    <Trash2 size={11} />
                                    <span>{deletingBatchCommitments ? "Excluindo..." : `Excluir (${selectedCommitmentIds.length})`}</span>
                                  </button>
                                </>
                              )}
                            </>
                          )}
                        </div>
                        <span className="text-xs font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
                          <CurrencyValue value={pendingBillsTotal} />
                        </span>
                      </div>
                    </td>
                  </tr>
                );

                if (statusFilter === "PENDING") {
                  if (pendingBills.length === 0) {
                    return (
                      <tr>
                        <td colSpan={5} className="py-12 text-center text-slate-400">
                          <div className="flex flex-col items-center justify-center gap-2">
                            <CheckCircle2 className="w-8 h-8 text-emerald-500" />
                            <p className="font-semibold text-xs text-slate-700 dark:text-zinc-200">
                              Tudo quitado! Nenhuma conta pendente neste período.
                            </p>
                            <button
                              type="button"
                              onClick={() => setStatusFilter("ALL")}
                              className="mt-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                            >
                              Ver contas pagas ({paidBillsList.length})
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  }
                  return (
                    <>
                      {renderDesktopPendingHeader()}
                      {pendingBills.map(renderBillRow)}
                    </>
                  );
                }

                if (statusFilter === "PAID") {
                  if (paidBillsList.length === 0) {
                    return (
                      <tr>
                        <td colSpan={5} className="py-12 text-center text-slate-400">
                          <div className="flex flex-col items-center justify-center gap-2">
                            <Clock className="w-8 h-8 text-amber-500/80" />
                            <p className="font-semibold text-xs text-slate-600 dark:text-zinc-300">
                              Nenhuma conta marcada como paga neste período ainda.
                            </p>
                          </div>
                        </td>
                      </tr>
                    );
                  }
                  return paidBillsList.map(renderBillRow);
                }

                // Modo "ALL": separa claramente Pendentes no topo e Pagas logo abaixo (recolhível)
                return (
                  <>
                    {pendingBills.length > 0 && (
                      <>
                        {renderDesktopPendingHeader()}
                        {pendingBills.map(renderBillRow)}
                      </>
                    )}

                    {paidBillsList.length > 0 && (
                      <>
                        <tr
                          onClick={() => setPaidSectionExpanded((prev) => !prev)}
                          className="bg-emerald-50/50 dark:bg-emerald-500/[0.06] hover:bg-emerald-50/90 dark:hover:bg-emerald-500/[0.1] transition-colors cursor-pointer select-none"
                          title={paidSectionExpanded ? "Clique para recolher contas pagas" : "Clique para expandir contas pagas"}
                        >
                          <td colSpan={5} className="px-4 py-2">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <ChevronDown
                                  size={14}
                                  className={`text-emerald-600 dark:text-emerald-400 transition-transform duration-200 ${
                                    paidSectionExpanded ? "rotate-0" : "-rotate-90"
                                  }`}
                                />
                                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                                  <CheckCircle2 size={12} className="shrink-0" />
                                  <span>Pagas</span>
                                </span>
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100/90 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 tabular-nums">
                                  {paidBillsList.length} {paidBillsList.length === 1 ? "conta" : "contas"}
                                </span>
                                <span className="text-[10px] font-medium text-emerald-600/80 dark:text-emerald-400/70 hidden sm:inline">
                                  ({paidSectionExpanded ? "clique para ocultar" : "clique para mostrar"})
                                </span>
                              </div>
                              <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                                <CurrencyValue value={paidBillsTotal} />
                              </span>
                            </div>
                          </td>
                        </tr>
                        {paidSectionExpanded && paidBillsList.map(renderBillRow)}
                      </>
                    )}
                  </>
                );
              })()}
            </tbody>
          </table>
        </div>

        {/* ── 4B. VISÃO MOBILE NATIVA: CARDS EMPILHADOS (ZERO SCROLL LATERAL) ── */}
        <div className="md:hidden divide-y divide-slate-100 dark:divide-white/[0.06]">
          {(() => {
            const renderMobileBillCard = (bill: BillItem) => {
              const activeMonth = getBillActiveMonth(bill);
              const calcKey = getBillCalcKey(bill, activeMonth);
              const isExcluded = excludedFromTotalIds.includes(calcKey);
              const isPaid = isBillItemPaid(bill);
              const IconComponent = getBillIcon(bill.description, bill.category, bill.tipo);
              const displayTitle =
                bill.isCardInvoice || bill.tipo === "FATURA_CARTAO"
                  ? bill.description?.includes("Fatura")
                    ? bill.description
                    : `Fatura ${bill.bank || "Cartão"} – ${MONTH_NAMES_LIST[(bill.competenceMonth || activeMonth) - 1]}/${bill.competenceYear || selectedYear}`
                  : bill.description;

              const paidBankLabel = (() => {
                const paidAccId =
                  paidAccountByBill[`${bill.id}_${activeMonth}`] ||
                  paidAccountByBill[bill.id] ||
                  bill.paidWalletId ||
                  bill.walletId;
                const matchAcc = (accounts.length > 0 ? accounts : contasBancarias).find(
                  (a: any) => a.id === paidAccId
                );
                return matchAcc?.bankName || matchAcc?.banco || matchAcc?.title || bill.bank || "Conta Bancária";
              })();

              return (
                <div
                  key={`mob-${bill.id}_${activeMonth}`}
                  className={`p-4 space-y-3 transition-all ${
                    isExcluded
                      ? "opacity-55 bg-slate-50/60 dark:bg-zinc-950/40"
                      : isPaid
                      ? "bg-emerald-50/15 dark:bg-emerald-500/[0.03]"
                      : ""
                  }`}
                >
                  {/* Linha superior: Ícone + Título/Subtítulo + Valor */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <div
                        className={`p-2 rounded-xl shrink-0 mt-0.5 ${
                          isPaid
                            ? "bg-emerald-50/80 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                            : "bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300"
                        }`}
                      >
                        <IconComponent size={15} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p
                            className={`font-semibold text-sm leading-snug break-words ${
                              isExcluded
                                ? "text-slate-500 dark:text-zinc-400"
                                : isPaid
                                ? "text-slate-700 dark:text-zinc-300"
                                : "text-slate-900 dark:text-zinc-100"
                            }`}
                          >
                            {displayTitle}
                          </p>
                          {isExcluded && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-100/90 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                              Fora do cálculo
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-zinc-500 mt-0.5 flex-wrap">
                          {selectedMonth === "ALL" && (
                            <>
                              <span className="font-semibold text-slate-600 dark:text-zinc-300 tabular-nums">
                                {MONTH_TABS[(activeMonth || 1) - 1]?.short}/{bill.competenceYear || selectedYear}
                              </span>
                              <span>•</span>
                            </>
                          )}
                          <span>{isPaid ? `Via ${paidBankLabel}` : bill.isCardInvoice || bill.tipo === "FATURA_CARTAO" ? `Fatura ${bill.bank || "Cartão"}` : "A definir"}</span>
                          <span>•</span>
                          <span>{bill.category || bill.tipoLabel || "Conta Fixa"}</span>
                        </div>
                      </div>
                    </div>

                    <span
                      className={`text-base font-bold font-tnum tabular-nums shrink-0 ${
                        isExcluded
                          ? "text-slate-400 dark:text-zinc-500 line-through"
                          : isPaid
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-slate-900 dark:text-zinc-100"
                      }`}
                    >
                      <CurrencyValue value={bill.amount} />
                    </span>
                  </div>

                  {/* Linha inferior: Status / Checkbox + Botões de ação confortáveis */}
                  <div className="flex items-center justify-between gap-2 pt-1">
                    {batchSelectMode && !isPaid ? (
                      <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium bg-slate-100 dark:bg-zinc-800 text-slate-800 dark:text-zinc-200 border border-slate-300 dark:border-white/[0.14] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={selectedCommitmentIds.includes(bill.id)}
                          onChange={() => {
                            setSelectedCommitmentIds((prev) =>
                              prev.includes(bill.id)
                                ? prev.filter((id) => id !== bill.id)
                                : [...prev, bill.id]
                            );
                          }}
                          className="w-4 h-4 rounded border-slate-300 dark:border-zinc-600 accent-zinc-900 dark:accent-zinc-100"
                        />
                        <span>{selectedCommitmentIds.includes(bill.id) ? "Selecionada" : "Selecionar"}</span>
                      </label>
                    ) : (
                      <button
                        type="button"
                        onClick={() => toggleBillStatus(bill.id, activeMonth)}
                        className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs transition-all cursor-pointer ${
                          isPaid
                            ? "font-bold tracking-wide bg-emerald-100 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30"
                            : "font-semibold bg-slate-100 text-slate-700 border border-dashed border-slate-300 active:bg-emerald-50 dark:bg-zinc-800/80 dark:text-zinc-200 dark:border-zinc-600"
                        }`}
                      >
                        {isPaid ? (
                          <>
                            <Check size={13} strokeWidth={3} />
                            <span>PAGO</span>
                          </>
                        ) : (
                          <span>Pagar</span>
                        )}
                      </button>
                    )}

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => toggleExcludeFromTotal(calcKey)}
                        className={`p-2 rounded-xl transition-colors cursor-pointer ${
                          isExcluded
                            ? "text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/15"
                            : "text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-500/10"
                        }`}
                        title={isExcluded ? "Voltar para o somatório total" : "Ocultar do somatório total (simulação)"}
                      >
                        {isExcluded ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                      {!isInvoiceItem(bill) && (
                        <button
                          type="button"
                          onClick={() => handleDuplicateToNextMonth(bill)}
                          disabled={duplicatingId === bill.id}
                          className="p-2 rounded-xl text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 transition-colors cursor-pointer disabled:opacity-50"
                          title="Duplicar para o próximo mês"
                        >
                          <CopyPlus size={16} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditItem({ ...bill, description: displayTitle });
                          setEditDesc(displayTitle);
                          setEditAmount(String(bill.amount));
                          setEditMonth(bill.competenceMonth || activeMonth);
                          setEditYear(bill.competenceYear || selectedYear);
                          const currentCat = bill.category || (bill.isCardInvoice ? "Fatura de Cartão" : "Outros Fixos");
                          if (CATEGORIAS_COMUNS.includes(currentCat)) {
                            setEditCategory(currentCat);
                            setEditCustomCategory("");
                          } else {
                            setEditCategory("OUTRO");
                            setEditCustomCategory(currentCat);
                          }
                          setEditWalletId(bill.walletId || "");
                        }}
                        className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                        title="Editar Conta"
                      >
                        <Pencil size={16} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setItemToDelete({ ...bill, description: displayTitle })}
                        className="p-2 rounded-xl text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                        title="Excluir Conta"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            };

            if (filteredBills.length === 0) {
              return (
                <div className="py-12 px-4 text-center text-slate-400 flex flex-col items-center gap-2">
                  <CheckCircle2 className="w-8 h-8 text-emerald-500/80" />
                  <p className="font-semibold text-xs text-slate-600 dark:text-zinc-300">
                    Nenhuma conta encontrada para o filtro selecionado.
                  </p>
                </div>
              );
            }

            const renderMobilePendingBlock = () => (
              <div>
                <div className="px-4 py-2.5 bg-amber-50/60 dark:bg-amber-500/[0.07] flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                      <Clock size={12} />
                      <span>A pagar ({pendingBills.length})</span>
                    </span>
                    {pendingBills.length >= 2 && (
                      <button
                        type="button"
                        onClick={() => {
                          if (batchSelectMode) {
                            setBatchSelectMode(false);
                            setSelectedCommitmentIds([]);
                          } else {
                            setBatchSelectMode(true);
                          }
                        }}
                        className={`inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-md border cursor-pointer ${
                          batchSelectMode
                            ? "bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100"
                            : "bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 border-slate-200 dark:border-white/[0.1]"
                        }`}
                      >
                        <ListChecks size={11} />
                        <span>{batchSelectMode ? "Sair" : "Selecionar"}</span>
                      </button>
                    )}
                  </div>
                  <span className="text-xs font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
                    <CurrencyValue value={pendingBillsTotal} />
                  </span>
                </div>
                {batchSelectMode && selectedCommitmentIds.length > 0 && (
                  <div className="px-4 py-2.5 bg-slate-50 dark:bg-zinc-950/60 border-b border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-medium text-slate-700 dark:text-zinc-300">
                      {selectedCommitmentIds.length} selecionada(s)
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleOpenBatchModal}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-emerald-600 text-white cursor-pointer"
                      >
                        <Check size={12} strokeWidth={3} />
                        <span>
                          Pagar (
                          <CurrencyValue
                            value={pendingBills
                              .filter((b) => selectedCommitmentIds.includes(b.id))
                              .reduce((s, b) => s + Number(b.amount || 0), 0)}
                          />
                          )
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={deletingBatchCommitments}
                        onClick={handleBatchDeleteCommitments}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-rose-600 text-white cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 size={12} />
                        <span>Excluir</span>
                      </button>
                    </div>
                  </div>
                )}
                <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {pendingBills.map(renderMobileBillCard)}
                </div>
              </div>
            );

            if (statusFilter === "PENDING") {
              if (pendingBills.length === 0) {
                return (
                  <div className="py-12 px-4 text-center flex flex-col items-center gap-2">
                    <CheckCircle2 className="w-8 h-8 text-emerald-500" />
                    <p className="font-semibold text-xs text-slate-700 dark:text-zinc-200">
                      Tudo quitado! Nenhuma conta pendente neste período.
                    </p>
                  </div>
                );
              }
              return renderMobilePendingBlock();
            }

            if (statusFilter === "PAID") {
              if (paidBillsList.length === 0) {
                return (
                  <div className="py-12 px-4 text-center flex flex-col items-center gap-2">
                    <Clock className="w-8 h-8 text-amber-500/80" />
                    <p className="font-semibold text-xs text-slate-600 dark:text-zinc-300">
                      Nenhuma conta marcada como paga ainda.
                    </p>
                  </div>
                );
              }
              return paidBillsList.map(renderMobileBillCard);
            }

            return (
              <>
                {pendingBills.length > 0 && renderMobilePendingBlock()}

                {paidBillsList.length > 0 && (
                  <div>
                    <button
                      type="button"
                      onClick={() => setPaidSectionExpanded((prev) => !prev)}
                      className="w-full px-4 py-2.5 bg-emerald-50/60 dark:bg-emerald-500/[0.07] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <ChevronDown
                          size={14}
                          className={`text-emerald-600 dark:text-emerald-400 transition-transform duration-200 ${
                            paidSectionExpanded ? "rotate-0" : "-rotate-90"
                          }`}
                        />
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 size={12} />
                          <span>Pagas ({paidBillsList.length})</span>
                        </span>
                      </div>
                      <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        <CurrencyValue value={paidBillsTotal} />
                      </span>
                    </button>
                    {paidSectionExpanded && (
                      <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                        {paidBillsList.map(renderMobileBillCard)}
                      </div>
                    )}
                  </div>
                )}
              </>
            );
          })()}
        </div>
      </div>

      {/* ── MODAL: TRANSFERÊNCIA ENTRE CONTAS BANCÁRIAS ─────────────────── */}
      {transferModalOpen && (() => {
        const fromAcc = contasCorrentes.find((a) => a.id === transferFromId);
        const toAcc = contasCorrentes.find((a) => a.id === transferToId);
        const parsedVal = parseCurrencyInput(transferAmount);
        const validVal = Number.isFinite(parsedVal) && parsedVal > 0 ? parsedVal : 0;
        const fromBal = Number(fromAcc?.balance ?? fromAcc?.saldoAtual ?? 0);
        const toBal = Number(toAcc?.balance ?? toAcc?.saldoAtual ?? 0);

        return (
          <div
            onClick={() => !savingTransfer && setTransferModalOpen(false)}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-[2px] animate-in fade-in duration-150"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 rounded-t-2xl sm:rounded-xl max-w-md w-full shadow-xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-150"
            >
              <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto mb-4 sm:hidden" />
              <div className="flex items-start justify-between pb-3.5 border-b border-slate-100 dark:border-white/[0.06] mb-4">
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
                    Transferir entre contas
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                    Move saldo sem alterar despesas ou receitas do mês
                  </p>
                </div>
                <button
                  type="button"
                  disabled={savingTransfer}
                  onClick={() => setTransferModalOpen(false)}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleConfirmTransfer} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                      De (origem)
                    </label>
                    <select
                      value={transferFromId}
                      onChange={(e) => setTransferFromId(e.target.value)}
                      className="w-full border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 px-3 py-2 rounded-md text-xs font-medium focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors cursor-pointer"
                    >
                      {contasCorrentes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.bankName || c.title} ({formatBRL(Number(c.balance ?? c.saldoAtual ?? 0))})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                      Para (destino)
                    </label>
                    <select
                      value={transferToId}
                      onChange={(e) => setTransferToId(e.target.value)}
                      className="w-full border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 px-3 py-2 rounded-md text-xs font-medium focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors cursor-pointer"
                    >
                      {contasCorrentes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.bankName || c.title} ({formatBRL(Number(c.balance ?? c.saldoAtual ?? 0))})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                    Valor da transferência (R$)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400 dark:text-zinc-500">
                      R$
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="0,00"
                      value={transferAmount}
                      onChange={(e) => setTransferAmount(e.target.value.replace(/[^0-9.,]/g, ""))}
                      className="w-full border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 pl-9 pr-3 py-2 rounded-md text-sm font-semibold tabular-nums focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                      autoFocus
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                    Observação (opcional)
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: Pix para pagamento de boletos"
                    value={transferDesc}
                    onChange={(e) => setTransferDesc(e.target.value)}
                    className="w-full border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 px-3 py-2 rounded-md text-sm placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                  />
                </div>

                {validVal > 0 && fromAcc && toAcc && transferFromId !== transferToId && (
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-zinc-950/70 border border-slate-200/80 dark:border-white/[0.08] space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 dark:text-zinc-400 truncate">{fromAcc.bankName || fromAcc.title}:</span>
                      <span className="font-semibold text-slate-800 dark:text-zinc-200 tabular-nums">
                        <CurrencyValue value={fromBal} /> →{" "}
                        <span className={fromBal - validVal < 0 ? "text-rose-600 dark:text-rose-400" : "text-slate-900 dark:text-zinc-100"}>
                          <CurrencyValue value={fromBal - validVal} />
                        </span>
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 dark:text-zinc-400 truncate">{toAcc.bankName || toAcc.title}:</span>
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        <CurrencyValue value={toBal} /> → <CurrencyValue value={toBal + validVal} />
                      </span>
                    </div>
                  </div>
                )}

                <div className="flex gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                  <button
                    type="button"
                    disabled={savingTransfer}
                    onClick={() => setTransferModalOpen(false)}
                    className="w-1/2 py-2.5 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 rounded-md text-slate-700 dark:text-zinc-300 font-medium hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer text-xs"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={savingTransfer || validVal <= 0 || transferFromId === transferToId}
                    className="w-1/2 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 font-medium rounded-md transition-colors cursor-pointer disabled:opacity-50 text-xs flex items-center justify-center gap-1.5"
                  >
                    <ArrowLeftRight size={13} />
                    <span>{savingTransfer ? "Transferindo..." : "Confirmar"}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* ── MODAL: COPIAR CONTAS FIXAS EM LOTE PARA OUTRO MÊS ───────────── */}
      {batchCopyModalOpen && (
        <div
          onClick={() => !copyingBatchBills && setBatchCopyModalOpen(false)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-[2px] animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 rounded-t-2xl sm:rounded-xl max-w-md w-full shadow-xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-150 max-h-[88vh] flex flex-col"
          >
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto mb-4 sm:hidden shrink-0" />
            <div className="flex items-start justify-between pb-3.5 border-b border-slate-100 dark:border-white/[0.06] mb-4 shrink-0">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
                  Copiar contas em lote
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  Escolha o mês de destino e as contas que deseja replicar
                </p>
              </div>
              <button
                type="button"
                disabled={copyingBatchBills}
                onClick={() => setBatchCopyModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Mês e Ano de Destino */}
            <div className="grid grid-cols-2 gap-3 mb-4 shrink-0">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                  Mês de destino
                </label>
                <select
                  value={batchCopyTargetMonth}
                  onChange={(e) => setBatchCopyTargetMonth(Number(e.target.value))}
                  className="w-full border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 px-3 py-2 rounded-md text-xs font-medium focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors cursor-pointer"
                >
                  {MONTH_TABS.map((m) => (
                    <option key={m.num} value={m.num}>
                      {m.full}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                  Ano de destino
                </label>
                <select
                  value={batchCopyTargetYear}
                  onChange={(e) => setBatchCopyTargetYear(Number(e.target.value))}
                  className="w-full border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 px-3 py-2 rounded-md text-xs font-medium focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors cursor-pointer tabular-nums"
                >
                  {availableYears.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Barra de Seleção */}
            <div className="flex items-center justify-between text-xs mb-2 shrink-0">
              <span className="font-medium text-slate-600 dark:text-zinc-400 tabular-nums">
                {batchCopySelectedIds.length} de {copyableBillsInView.length} selecionadas
              </span>
              <button
                type="button"
                onClick={() => {
                  if (batchCopySelectedIds.length === copyableBillsInView.length) {
                    setBatchCopySelectedIds([]);
                  } else {
                    setBatchCopySelectedIds(copyableBillsInView.map((b) => b.id));
                  }
                }}
                className="font-medium text-slate-900 dark:text-zinc-200 hover:underline cursor-pointer"
              >
                {batchCopySelectedIds.length === copyableBillsInView.length ? "Desmarcar todas" : "Selecionar todas"}
              </button>
            </div>

            {/* Lista de Contas */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-white/[0.06] border border-slate-200/80 dark:border-white/[0.08] rounded-lg mb-4">
              {copyableBillsInView.map((bill) => {
                const checked = batchCopySelectedIds.includes(bill.id);
                return (
                  <label
                    key={bill.id}
                    className={`flex items-center justify-between gap-3 px-3 py-2.5 cursor-pointer transition-colors ${
                      checked
                        ? "bg-slate-50 dark:bg-zinc-800/60"
                        : "hover:bg-slate-50/70 dark:hover:bg-zinc-800/30"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setBatchCopySelectedIds((prev) =>
                            prev.includes(bill.id) ? prev.filter((id) => id !== bill.id) : [...prev, bill.id]
                          );
                        }}
                        className="w-4 h-4 rounded border-slate-300 dark:border-zinc-700 accent-zinc-900 dark:accent-zinc-100 cursor-pointer shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-800 dark:text-zinc-100 truncate">
                          {bill.description}
                        </p>
                        <p className="text-[11px] text-slate-400 dark:text-zinc-500 truncate">
                          {bill.category || "Outros Fixos"}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-slate-700 dark:text-zinc-200 tabular-nums shrink-0">
                      <CurrencyValue value={bill.amount} />
                    </span>
                  </label>
                );
              })}
            </div>

            {/* Ações */}
            <div className="flex gap-2 shrink-0 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
              <button
                type="button"
                disabled={copyingBatchBills}
                onClick={() => setBatchCopyModalOpen(false)}
                className="w-1/2 py-2.5 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 rounded-md text-slate-700 dark:text-zinc-300 font-medium hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer text-xs"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={copyingBatchBills || batchCopySelectedIds.length === 0}
                onClick={handleConfirmBatchCopy}
                className="w-1/2 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 font-medium rounded-md transition-colors cursor-pointer disabled:opacity-50 text-xs flex items-center justify-center gap-1.5"
              >
                <CopyPlus size={13} />
                <span>
                  {copyingBatchBills
                    ? "Copiando..."
                    : `Copiar (${batchCopySelectedIds.length})`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 5. MODAL: + NOVA CONTA FIXA / BOLETO ──────────────────────────── */}
      {newCommitmentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-[2px] animate-in fade-in duration-150">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 rounded-t-2xl sm:rounded-xl max-w-md w-full shadow-xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-150 max-h-[90vh] overflow-y-auto">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto mb-4 sm:hidden" />
            <div className="flex items-start justify-between pb-3.5 border-b border-slate-100 dark:border-white/[0.06] mb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
                  Nova conta fixa / boleto
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  Adicione uma despesa prevista para o período
                </p>
              </div>
              <button
                onClick={() => setNewCommitmentModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveNewCommitment} className="space-y-4">
              {/* 1. Descrição */}
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                  Descrição
                </label>
                <input
                  type="text"
                  placeholder="Ex: Internet, Energia, Aluguel"
                  value={newCommitmentDesc}
                  onChange={(e) => setNewCommitmentDesc(e.target.value)}
                  className="w-full border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 px-3 py-2 rounded-md text-sm focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                />
              </div>

              {/* 2. Valor, Mês & Ano */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                    Valor (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="0,00"
                    value={newCommitmentAmount}
                    onChange={(e) => setNewCommitmentAmount(e.target.value.replace(/[^0-9.,]/g, ""))}
                    className="w-full border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 px-3 py-2 rounded-md text-sm tabular-nums focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                    Mês
                  </label>
                  <select
                    value={newCommitmentMonth}
                    onChange={(e) => setNewCommitmentMonth(Number(e.target.value))}
                    className="w-full border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 px-3 py-2 rounded-md text-sm focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors cursor-pointer"
                  >
                    {MONTH_TABS.map((m) => (
                      <option key={m.num} value={m.num}>
                        {m.full} {m.num === currentMonthNum && newCommitmentYear === currentYearNum ? "(Atual)" : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                    Ano
                  </label>
                  <select
                    value={newCommitmentYear}
                    onChange={(e) => setNewCommitmentYear(Number(e.target.value))}
                    className="w-full border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 px-3 py-2 rounded-md text-sm focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors cursor-pointer tabular-nums"
                  >
                    {availableYears.map((y) => (
                      <option key={y} value={y}>
                        {y} {y === currentYearNum ? "(Atual)" : ""}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 3. Categoria */}
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                  Categoria
                </label>
                <select
                  value={newCommitmentCategory}
                  onChange={(e) => setNewCommitmentCategory(e.target.value)}
                  className="w-full border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 px-3 py-2 rounded-md text-sm focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors cursor-pointer"
                >
                  {CATEGORIAS_COMUNS.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                  <option value="OUTRO">Outra categoria (Digitar)...</option>
                </select>
              </div>

              {newCommitmentCategory === "OUTRO" && (
                <div>
                  <input
                    type="text"
                    placeholder="Digite o nome da categoria..."
                    value={newCommitmentCustomCat}
                    onChange={(e) => setNewCommitmentCustomCat(e.target.value)}
                    className="w-full border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 px-3 py-2 rounded-md text-sm focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                  />
                </div>
              )}

              {/* 4. Repetir por quantos meses */}
              <div className="p-3 rounded-lg bg-slate-50/80 dark:bg-zinc-950/60 border border-slate-200/80 dark:border-white/[0.06] space-y-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block">
                  Repetir por quantos meses
                </label>
                <select
                  value={newCommitmentRepeatMonths}
                  onChange={(e) => setNewCommitmentRepeatMonths(Number(e.target.value))}
                  className="w-full border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 px-3 py-2 rounded-md text-xs font-medium focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors cursor-pointer"
                >
                  <option value={1}>Apenas este mês (1x)</option>
                  {[2, 3, 4, 5, 6, 8, 10, 12].map((n) => (
                    <option key={n} value={n}>
                      Repetir por {n} meses consecutivos ({n}x)
                    </option>
                  ))}
                </select>
                {newCommitmentRepeatMonths > 1 && (() => {
                  const endOffset = (newCommitmentMonth - 1) + (newCommitmentRepeatMonths - 1);
                  const endY = newCommitmentYear + Math.floor(endOffset / 12);
                  const endM = (endOffset % 12) + 1;
                  return (
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                      Será criada de{" "}
                      <strong className="font-medium text-slate-700 dark:text-zinc-200">
                        {MONTH_TABS[newCommitmentMonth - 1]?.short}/{newCommitmentYear}
                      </strong>{" "}
                      até{" "}
                      <strong className="font-medium text-slate-700 dark:text-zinc-200">
                        {MONTH_TABS[endM - 1]?.short}/{endY}
                      </strong>{" "}
                      ({newCommitmentRepeatMonths} meses).
                    </p>
                  );
                })()}
              </div>

              <div className="flex gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setNewCommitmentModalOpen(false)}
                  className="w-1/2 py-2.5 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 text-xs font-medium rounded-md transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingCommitment}
                  className="w-1/2 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-medium rounded-md transition-colors cursor-pointer disabled:opacity-50"
                >
                  {savingCommitment ? "Salvando..." : "Cadastrar conta"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── 6. MINI-MODAL: CONFIRMAR PAGAMENTO (SELECIONA CONTA & ABATE SALDO AUTOMATICAMENTE) ─────── */}
      {payCommitmentItem && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-[2px] animate-in fade-in duration-150">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 rounded-t-2xl sm:rounded-xl max-w-md w-full shadow-xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto mb-4 sm:hidden" />
            {/* Cabeçalho */}
            <div className="flex items-start justify-between pb-3.5 border-b border-slate-100 dark:border-white/[0.06] mb-4">
              <div className="min-w-0 pr-2">
                <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight truncate">
                  Confirmar pagamento – {payCommitmentItem.description}
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5 truncate">
                  Baixa e conciliação bancária direta
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayCommitmentItem(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              {/* Card Destaque: Valor da Conta */}
              <div className="bg-slate-50 dark:bg-zinc-950/70 border border-slate-200/80 dark:border-white/[0.08] rounded-lg p-4 text-center">
                <span className="text-xs font-medium text-slate-500 dark:text-zinc-400 block mb-1">
                  Valor da conta
                </span>
                <span className="text-2xl font-semibold tabular-nums text-slate-900 dark:text-zinc-100 tracking-tight">
                  <CurrencyValue value={payCommitmentItem.amount} />
                </span>
                <div className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                  Mês de referência:{" "}
                  <span className="font-medium text-slate-700 dark:text-zinc-200">
                    {MONTH_NAMES_LIST[(payMonth || currentMonthNum) - 1]}/{selectedYear}
                  </span>
                </div>
              </div>

              {/* Select Obrigatório: De qual conta saiu o pagamento? */}
              {(() => {
                const payableAccounts = contasCorrentes.length > 0 ? contasCorrentes : (accounts.length > 0 ? accounts : contasBancarias);
                const selectedAcc = payableAccounts.find((c: any) => c.id === baixaContaId) || payableAccounts[0];
                const currentAccBal = Number(selectedAcc?.saldoAtual ?? selectedAcc?.balance ?? 0);
                const billVal = Number(payCommitmentItem.amount || 0);
                const afterBal = currentAccBal - billVal;

                return (
                  <>
                    <div>
                      <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                        De qual conta saiu o pagamento?
                      </label>
                      <select
                        className="w-full border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 px-3 py-2.5 rounded-md text-sm focus:border-slate-400 dark:focus:border-zinc-500 focus:outline-none transition-colors cursor-pointer"
                        value={baixaContaId}
                        onChange={(e) => setBaixaContaId(e.target.value)}
                        required={!baixaSkipBalance}
                      >
                        {payableAccounts.map((conta: any) => {
                          const bankName = conta.bankName || conta.banco || conta.title || "Conta";
                          const bal = Number(conta.saldoAtual ?? conta.balance ?? 0);
                          return (
                            <option key={conta.id} value={conta.id}>
                              {bankName} - {formatBRL(bal)}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    {/* Data do pagamento */}
                    <div>
                      <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                        Data do pagamento
                      </label>
                      <input
                        type="date"
                        value={baixaData}
                        onChange={(e) => setBaixaData(e.target.value)}
                        className="w-full border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 px-3 py-2 rounded-md text-sm focus:border-slate-400 dark:focus:border-zinc-500 focus:outline-none transition-colors [color-scheme:light] dark:[color-scheme:dark]"
                      />
                    </div>

                    {/* Prévia do saldo após o pagamento */}
                    {!baixaSkipBalance && selectedAcc && (
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-zinc-950/70 border border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between text-xs">
                        <span className="text-slate-500 dark:text-zinc-400 truncate pr-2">
                          Saldo após pagar ({selectedAcc.bankName || selectedAcc.title}):
                        </span>
                        <span className="font-semibold text-slate-700 dark:text-zinc-300 tabular-nums shrink-0">
                          <CurrencyValue value={currentAccBal} /> →{" "}
                          <span className={afterBal < 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}>
                            <CurrencyValue value={afterBal} />
                          </span>
                        </span>
                      </div>
                    )}

                    {/* Checkbox: Não descontar do saldo */}
                    <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50/80 dark:bg-zinc-950/50 border border-slate-200/80 dark:border-white/[0.06] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={baixaSkipBalance}
                        onChange={(e) => setBaixaSkipBalance(e.target.checked)}
                        className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-zinc-700 accent-zinc-900 dark:accent-zinc-100 cursor-pointer"
                      />
                      <span className="text-xs text-slate-700 dark:text-zinc-300">
                        <strong className="block text-slate-900 dark:text-zinc-100 font-medium">
                          Saldo já considerado (não descontar do saldo)
                        </strong>
                        <span className="text-[11px] text-slate-400 dark:text-zinc-500 block mt-0.5">
                          Marca esta conta como paga sem subtrair novamente do saldo bancário.
                        </span>
                      </span>
                    </label>
                  </>
                );
              })()}

              {/* Botões Cancelar e Confirmar */}
              <div className="flex gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setPayCommitmentItem(null)}
                  disabled={payingCommitment}
                  className="w-1/2 py-2.5 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 rounded-md text-slate-700 dark:text-zinc-300 font-medium hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmBaixa}
                  disabled={payingCommitment}
                  className="w-1/2 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 font-medium rounded-md transition-colors cursor-pointer disabled:opacity-50 text-xs flex items-center justify-center gap-1.5"
                >
                  <Check size={14} strokeWidth={2.5} />
                  {payingCommitment ? "Processando..." : "Confirmar pagamento"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── 7. MODAL: NOVA CONTA BANCÁRIA ─────────────────────────────────── */}
      {newAccountModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-[2px] animate-in fade-in duration-150">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 rounded-t-2xl sm:rounded-xl max-w-md w-full shadow-xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto mb-4 sm:hidden" />
            <div className="flex items-start justify-between pb-3.5 border-b border-slate-100 dark:border-white/[0.06] mb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
                  Nova conta bancária
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  Cadastre um banco ou carteira para acompanhar seu saldo
                </p>
              </div>
              <button
                onClick={() => setNewAccountModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveNewAccount} className="space-y-4">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                  Nome do banco / conta
                </label>
                <input
                  type="text"
                  placeholder="Ex: Santander, Nubank, Itaú"
                  value={accBankName}
                  onChange={(e) => setAccBankName(e.target.value)}
                  className="w-full border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 px-3 py-2 rounded-md text-sm focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                  Titular (opcional)
                </label>
                <input
                  type="text"
                  placeholder="Ex: Nome do titular"
                  value={accHolder}
                  onChange={(e) => setAccHolder(e.target.value)}
                  className="w-full border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 px-3 py-2 rounded-md text-sm focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                  Saldo inicial (R$)
                </label>
                <input
                  type="number"
                  step="0.01"
                  placeholder="0,00"
                  value={accInitialBalance}
                  onChange={(e) => setAccInitialBalance(e.target.value === "" ? "" : Number(e.target.value))}
                  className="w-full border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 px-3 py-2 rounded-md text-sm tabular-nums focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                />
              </div>

              <div className="flex gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setNewAccountModalOpen(false)}
                  className="w-1/2 py-2.5 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 text-xs font-medium rounded-md transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingAccount}
                  className="w-1/2 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-medium rounded-md transition-colors cursor-pointer disabled:opacity-50"
                >
                  {savingAccount ? "Cadastrando..." : "Cadastrar conta"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── 8. MODAL: EDITAR CONTA FIXA ───────────────────────────────────── */}
      {editItem && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-[2px] animate-in fade-in duration-150">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 rounded-t-2xl sm:rounded-xl max-w-md w-full shadow-xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-150 max-h-[90vh] overflow-y-auto">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto mb-4 sm:hidden" />
            <div className="flex items-start justify-between pb-3.5 border-b border-slate-100 dark:border-white/[0.06] mb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
                  Editar conta fixa
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  Alterar descrição, valor, período ou categoria
                </p>
              </div>
              <button
                onClick={() => setEditItem(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                  Descrição
                </label>
                <input
                  type="text"
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 px-3 py-2 rounded-md text-sm focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                  Valor (R$)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={editAmount}
                  onChange={(e) => setEditAmount(e.target.value.replace(/[^0-9.,]/g, ""))}
                  className="w-full border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 px-3 py-2 rounded-md text-sm tabular-nums focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                />
              </div>

              {!isInvoiceItem(editItem) && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                        Mês
                      </label>
                      <select
                        value={editMonth}
                        onChange={(e) => setEditMonth(Number(e.target.value))}
                        className="w-full border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 px-3 py-2 rounded-md text-sm focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors cursor-pointer"
                      >
                        {MONTH_TABS.map((m) => (
                          <option key={m.num} value={m.num}>
                            {m.full}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                        Ano
                      </label>
                      <select
                        value={editYear}
                        onChange={(e) => setEditYear(Number(e.target.value))}
                        className="w-full border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 px-3 py-2 rounded-md text-sm focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors cursor-pointer tabular-nums"
                      >
                        {availableYears.map((y) => (
                          <option key={y} value={y}>
                            {y}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                      Categoria
                    </label>
                    <select
                      value={editCategory}
                      onChange={(e) => setEditCategory(e.target.value)}
                      className="w-full border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 px-3 py-2 rounded-md text-sm focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors cursor-pointer"
                    >
                      {CATEGORIAS_COMUNS.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                      <option value="OUTRO">Outra categoria (Digitar)...</option>
                    </select>
                  </div>

                  {editCategory === "OUTRO" && (
                    <div>
                      <input
                        type="text"
                        placeholder="Digite o nome da categoria..."
                        value={editCustomCategory}
                        onChange={(e) => setEditCustomCategory(e.target.value)}
                        className="w-full border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 px-3 py-2 rounded-md text-sm focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                      />
                    </div>
                  )}
                </>
              )}

              <div className="flex gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setEditItem(null)}
                  className="w-1/2 py-2.5 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 rounded-md text-slate-700 dark:text-zinc-300 text-xs font-medium cursor-pointer hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={editingCommitment}
                  className="w-1/2 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-medium rounded-md cursor-pointer transition-colors disabled:opacity-50"
                >
                  {editingCommitment ? "Salvando..." : "Salvar alterações"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── 9. MODAL: EXCLUIR CONTA FIXA ─────────────────────────────────── */}
      {itemToDelete && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-[2px] animate-in fade-in duration-150">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl max-w-md w-full shadow-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 space-y-4 animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto sm:hidden" />
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                  <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
                    Excluir conta fixa
                  </h3>
                </div>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  Esta ação não poderá ser desfeita.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setItemToDelete(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
              Tem certeza que deseja excluir{" "}
              <strong className="text-slate-900 dark:text-zinc-100 font-medium">{itemToDelete.description}</strong>{" "}
              (<span className="tabular-nums">{brl(itemToDelete.amount)}</span>)?
            </p>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
              <button
                type="button"
                onClick={() => setItemToDelete(null)}
                className="px-4 py-2 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 text-xs font-medium transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deletingCommitment}
                className="px-4 py-2 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
              >
                {deletingCommitment ? "Excluindo..." : "Excluir"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: EXCLUIR CONTA BANCÁRIA ─────────────────────────────────── */}
      {accountToDelete && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-[2px] animate-in fade-in duration-150">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl max-w-md w-full shadow-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 space-y-4 animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto sm:hidden" />
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                  <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
                    Excluir conta bancária
                  </h3>
                </div>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  Esta ação não poderá ser desfeita.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAccountToDelete(null)}
                disabled={deletingAccount}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
              Tem certeza que deseja excluir a conta{" "}
              <strong className="text-slate-900 dark:text-zinc-100 font-medium">
                {accountToDelete.bankName || accountToDelete.title || accountToDelete.name || "Conta Bancária"}
              </strong>
              ? Esta ação removerá a conta e suas configurações associadas.
            </p>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
              <button
                type="button"
                onClick={() => setAccountToDelete(null)}
                disabled={deletingAccount}
                className="px-4 py-2 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 text-xs font-medium text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteAccount}
                disabled={deletingAccount}
                className="px-4 py-2 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
              >
                {deletingAccount ? (
                  <span>Excluindo...</span>
                ) : (
                  <>
                    <Trash2 size={13} />
                    <span>Excluir conta</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 10. MODAL: BAIXA EM LOTE ──────────────────────────────────────── */}
      {batchModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-[2px] animate-in fade-in duration-150">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 rounded-t-2xl sm:rounded-xl max-w-md w-full shadow-xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto mb-4 sm:hidden" />
            <div className="flex items-start justify-between pb-3.5 border-b border-slate-100 dark:border-white/[0.06] mb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
                  Baixa em lote
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  Liquidar {selectedCommitmentIds.length} conta(s) selecionada(s)
                </p>
              </div>
              <button
                onClick={() => setBatchModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                  Qual conta bancária debitar?
                </label>
                <select
                  value={batchBaixaContaId}
                  onChange={(e) => setBatchBaixaContaId(e.target.value)}
                  className="w-full border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 px-3 py-2 rounded-md text-sm focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors cursor-pointer"
                >
                  {(contasCorrentes.length > 0 ? contasCorrentes : (accounts.length > 0 ? accounts : contasBancarias)).map((conta: any) => (
                    <option key={conta.id} value={conta.id}>
                      {conta.bankName || conta.banco || conta.title} - Saldo: {brl(Number(conta.saldoCalculado ?? conta.saldoAtual ?? conta.currentTotal ?? conta.balance ?? 0))}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                  Data da baixa
                </label>
                <input
                  type="date"
                  value={batchBaixaData}
                  onChange={(e) => setBatchBaixaData(e.target.value)}
                  className="w-full border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 px-3 py-2 rounded-md text-sm focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                />
              </div>

              <div className="flex gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setBatchModalOpen(false)}
                  disabled={payingBatch}
                  className="w-1/2 py-2.5 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 rounded-md text-slate-700 dark:text-zinc-300 text-xs font-medium hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmBatchBaixa}
                  disabled={payingBatch}
                  className="w-1/2 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-medium rounded-md transition-colors cursor-pointer disabled:opacity-50"
                >
                  {payingBatch ? "Liquidando..." : "Confirmar baixa"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── 11. MODAL: AJUSTAR SALDO DA CONTA BANCÁRIA ────────────────── */}
      {managingAccount && (
        <div
          onClick={() => setManagingAccount(null)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-[2px] animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 rounded-t-2xl sm:rounded-xl max-w-md w-full shadow-xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-150"
          >
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto mb-4 sm:hidden" />
            {/* Topo do Modal */}
            <div className="flex items-start justify-between pb-3.5 border-b border-slate-100 dark:border-white/[0.06] mb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
                  Ajustar saldo – {managingAccount.bankName || managingAccount.title || managingAccount.name}
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  {managingAccount.holder ? `Titular: ${managingAccount.holder}` : "Conta bancária"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManagingAccount(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer transition-colors"
                title="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Card de Destaque: Saldo Atual da Conta */}
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-zinc-950/70 border border-slate-200/80 dark:border-white/[0.08] mb-4 flex items-center justify-between gap-3">
              <div>
                <span className="text-xs font-medium text-slate-500 dark:text-zinc-400 block">
                  Saldo atual no sistema
                </span>
                <p
                  className={`text-2xl font-semibold tracking-tight mt-0.5 tabular-nums ${
                    Number(managingAccount.balance ?? managingAccount.saldoAtual ?? 0) >= 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  <CurrencyValue value={Number(managingAccount.balance ?? managingAccount.saldoAtual ?? 0)} />
                </p>
              </div>
              <div className="text-right">
                <span className="text-[11px] font-medium text-slate-400 dark:text-zinc-500 block">
                  Saldo geral
                </span>
                <span className="text-xs font-semibold text-slate-700 dark:text-zinc-300 tabular-nums">
                  <CurrencyValue value={totalSaldoGeral} />
                </span>
              </div>
            </div>

            {/* Formulário Direto de Ajuste de Saldo */}
            <form onSubmit={handleConfirmExactBalance} className="space-y-4">
              <div>
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                  Qual é o saldo atual no banco?
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400 dark:text-zinc-500">
                    R$
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="Ex: 60,00"
                    value={exactBalanceInput}
                    onChange={(e) => setExactBalanceInput(e.target.value.replace(/[^0-9.,-]/g, ""))}
                    className="w-full border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 pl-9 pr-3 py-2.5 rounded-md text-base font-semibold tabular-nums focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                    autoFocus
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setManagingAccount(null)}
                  className="w-1/2 py-2.5 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 font-medium text-xs rounded-md transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingAdjustment || exactBalanceInput.trim() === ""}
                  className="w-1/2 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 font-medium text-xs rounded-md transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
                >
                  <Check size={14} strokeWidth={2.5} />
                  <span>{savingAdjustment ? "Atualizando..." : "Salvar saldo"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
