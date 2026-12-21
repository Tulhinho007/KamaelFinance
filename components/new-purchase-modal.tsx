"use client";
import React, { useState, useEffect } from "react";
import { X, DollarSign, Edit3, Calendar, Repeat } from "lucide-react";
import { parseCurrencyInput } from "@/lib/constants";
import { CATEGORIES } from "@/constants/categories";
import { getAllWalletsSimple, createCardPurchase, updateCardPurchase, duplicateExpenseToNextMonthAction } from "@/lib/actions";
import { useModal } from "@/components/ui/custom-dialog-provider";

type SimpleWallet = {
  id: string;
  title: string;
  bankName?: string;
  walletType: string;
  diaFechamento?: number;
  diaVencimento?: number;
};

// Calcula automaticamente a fatura de destino baseado na Data da Compra e no Dia de Fechamento do Cartão
export function calcularFaturaDestino(dataCompraStr: string, diaFechamentoCartao: number = 1): string {
  if (!dataCompraStr) return "";
  const parts = dataCompraStr.split("-");
  if (parts.length < 3) return dataCompraStr.substring(0, 7);

  const ano = parseInt(parts[0], 10);
  const mes = parseInt(parts[1], 10) - 1; // 0 a 11
  const dia = parseInt(parts[2], 10);

  let mesFatura = mes;
  let anoFatura = ano;

  // Se comprou no dia do fechamento ou depois, vai para a fatura seguinte
  if (dia >= diaFechamentoCartao) {
    mesFatura += 1;
    if (mesFatura > 11) {
      mesFatura = 0;
      anoFatura += 1;
    }
  }

  const mm = String(mesFatura + 1).padStart(2, "0");
  return `${anoFatura}-${mm}`;
}

export type ExpenseInitialData = {
  id?: string;
  walletId?: string;
  description?: string;
  category?: string;
  amount?: number;
  type?: "vista" | "parcelado";
  installmentsCount?: number;
  date?: string;
  purchaseDate?: string;
  paymentDate?: string;
  dueDate?: string;
  competenceDate?: string;
  competenceMonth?: number;
  competenceYear?: number;
  referenceMonth?: string; // Formato "YYYY-MM" (ex: "2026-08")
  repeatNextMonth?: boolean;
  tags?: string;
  isRecurring?: boolean;
  recurringDay?: number;
  status?: string;
  isPaid?: boolean;
  paymentMethod?: string;
  isEstorno?: boolean;
  tipo?: string;
};

interface NewPurchaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  defaultWalletId?: string;
  initialData?: ExpenseInitialData | null;
  onlyCreditCards?: boolean;
}

const getMonthYearLabel = (val: string): string => {
  if (!val) return "";
  const parts = val.split("-");
  if (parts.length >= 2) {
    const months = [
      "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
      "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
    ];
    const m = Number(parts[1]);
    const name = months[m - 1] || parts[1];
    return `${name}/${parts[0]}`;
  }
  return val;
};

export function NewPurchaseModal({
  isOpen,
  onClose,
  onSuccess,
  defaultWalletId = "",
  initialData = null,
  onlyCreditCards = false,
}: NewPurchaseModalProps) {
  const { showAlert } = useModal();
  const [wallets, setWallets] = useState<SimpleWallet[]>([]);
  const [selectedWalletId, setSelectedWalletId] = useState(defaultWalletId);
  const [formType, setFormType] = useState<"vista" | "parcelado">("vista");
  const [operationType, setOperationType] = useState<"EXPENSE" | "ESTORNO">("EXPENSE");
  const [formDescription, setFormDescription] = useState("");
  const [formCategory, setFormCategory] = useState("Alimentação");
  const [formAmount, setFormAmount] = useState<string | number>("");
  const [formInstallmentsCount, setFormInstallmentsCount] = useState<number>(2);
  const [formPurchaseDate, setFormPurchaseDate] = useState(new Date().toISOString().split("T")[0]);
  const [formReferenceMonth, setFormReferenceMonth] = useState<string>("");
  const [formIsPaid, setFormIsPaid] = useState(true);
  const [formPaymentMethod, setFormPaymentMethod] = useState<string>("PIX");
  const [formRepeatNextMonth, setFormRepeatNextMonth] = useState(false);
  const [saving, setSaving] = useState(false);

  const isEditMode = !!(initialData && initialData.id);

  useEffect(() => {
    if (isOpen) {
      getAllWalletsSimple()
        .then(rawData => {
          const data = onlyCreditCards
            ? rawData.filter(w => w.walletType === "CREDIT_CARD")
            : rawData;
          setWallets(data);
          if (initialData) {
            const activeWalletId = initialData.walletId || defaultWalletId || (data.length > 0 ? data[0].id : "");
            setSelectedWalletId(activeWalletId);
            const isEst = Boolean(
              initialData.isEstorno ||
              initialData.tipo === "ESTORNO" ||
              (initialData.tags && initialData.tags.toLowerCase().includes("estorno")) ||
              (initialData.description && initialData.description.toLowerCase().startsWith("[estorno]"))
            );
            setOperationType(isEst ? "ESTORNO" : "EXPENSE");
            setFormType(isEst ? "vista" : (initialData.type || (initialData.installmentsCount && initialData.installmentsCount > 1 ? "parcelado" : "vista")));
            const cleanDesc = (initialData.description || "")
              .replace(/^\[estorno\]\s*/i, "")
              .replace(/^estorno:\s*/i, "")
              .replace(/^estorno\s*-\s*/i, "")
              .trim();
            setFormDescription(cleanDesc || initialData.description || "");
            setFormCategory(initialData.category || "Alimentação");
            setFormAmount(initialData.amount != null ? Math.abs(Number(initialData.amount)) : "");
            setFormInstallmentsCount(initialData.installmentsCount || 2);
            const isInitiallyPaid = initialData.status
              ? (initialData.status !== "PENDING" && (initialData as any).status !== "pendente")
              : (initialData.isPaid ?? true);
            setFormIsPaid(isInitiallyPaid);
            const wObj = data.find(w => w.id === activeWalletId);
            const isCred = wObj?.walletType === "CREDIT_CARD";
            const rawPm = (initialData.paymentMethod || "").toUpperCase();
            if (rawPm === "CARTAO_CREDITO" || rawPm === "CREDITO") {
              setFormPaymentMethod("CREDITO");
            } else if (rawPm === "BOLETO") {
              setFormPaymentMethod("BOLETO");
            } else if (rawPm === "DEBITO") {
              setFormPaymentMethod("DEBITO");
            } else if (rawPm === "DINHEIRO") {
              setFormPaymentMethod("DINHEIRO");
            } else if (rawPm === "PIX") {
              setFormPaymentMethod("PIX");
            } else {
              setFormPaymentMethod(isCred ? "CREDITO" : "DEBITO");
            }
            setFormRepeatNextMonth(Boolean(initialData.repeatNextMonth || initialData.isRecurring));
            
            const targetDate = initialData.paymentDate
              ? initialData.paymentDate.split("T")[0]
              : (initialData.purchaseDate
                ? initialData.purchaseDate.split("T")[0]
                : (initialData.date ? initialData.date.split("T")[0] : (initialData.dueDate ? initialData.dueDate.split("T")[0] : new Date().toISOString().split("T")[0])));
            setFormPurchaseDate(targetDate);

            // Mês de referência (competência da fatura ou da despesa)
            let initialRef = "";
            if (initialData.referenceMonth) {
              initialRef = initialData.referenceMonth.substring(0, 7);
            } else if (initialData.competenceDate) {
              initialRef = initialData.competenceDate.split("T")[0].substring(0, 7);
            } else if (initialData.competenceYear && initialData.competenceMonth) {
              initialRef = `${initialData.competenceYear}-${String(initialData.competenceMonth).padStart(2, "0")}`;
            } else if (isCred) {
              initialRef = calcularFaturaDestino(targetDate, wObj?.diaFechamento ?? 1);
            } else {
              initialRef = targetDate.substring(0, 7);
            }
            setFormReferenceMonth(initialRef);
          } else {
            const initialWallet = defaultWalletId || (data.length > 0 ? data[0].id : "");
            const todayStr = new Date().toISOString().split("T")[0];
            const wObj = data.find(w => w.id === initialWallet);
            const isCred = wObj?.walletType === "CREDIT_CARD";

            setSelectedWalletId(initialWallet);
            setOperationType("EXPENSE");
            setFormDescription("");
            setFormCategory("Alimentação");
            setFormAmount("");
            setFormType("vista");
            setFormPurchaseDate(todayStr);
            
            // Se for cartão de crédito, calcula a fatura de destino pelo dia de fechamento
            const autoRef = isCred
              ? calcularFaturaDestino(todayStr, wObj?.diaFechamento ?? 1)
              : todayStr.substring(0, 7);
            setFormReferenceMonth(autoRef);
            
            // Compras no cartão de crédito nascem como PENDENTE por padrão
            setFormIsPaid(isCred ? false : true);
            setFormPaymentMethod(isCred ? "CREDITO" : "PIX");
            setFormRepeatNextMonth(false);
          }
        })
        .catch(console.error);
    }
  }, [isOpen, defaultWalletId, initialData, onlyCreditCards]);

  if (!isOpen) return null;

  const currentWallet = wallets.find(w => w.id === selectedWalletId);
  const isCredit = !currentWallet || currentWallet.walletType === "CREDIT_CARD";

  const handlePurchaseDateChange = (val: string) => {
    setFormPurchaseDate(val);
    const isCreditOperation = formPaymentMethod === "CREDITO" || isCredit;

    if (isCreditOperation && val) {
      const closingDay = currentWallet?.diaFechamento ?? 1;
      const autoRef = calcularFaturaDestino(val, closingDay);
      setFormReferenceMonth(autoRef);
    } else if (val && val.length >= 7) {
      setFormReferenceMonth(val.substring(0, 7));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWalletId) {
      showAlert("Por favor, selecione um cartão ou conta.", { variant: "warning" });
      return;
    }
    if (!formDescription.trim()) {
      showAlert("Preencha a descrição da despesa.", { variant: "warning" });
      return;
    }
    if (!formPurchaseDate) {
      showAlert("Preencha a data da despesa.", { variant: "warning" });
      return;
    }

    const totalAmountVal = parseCurrencyInput(formAmount);
    if (totalAmountVal <= 0) {
      showAlert("Informe um valor válido maior que zero.", { variant: "warning" });
      return;
    }

    const isEstorno = isCredit && operationType === "ESTORNO";
    const installments = isCredit && !isEstorno && formType === "parcelado" && formInstallmentsCount > 1 ? formInstallmentsCount : undefined;
    const parts = formPurchaseDate.split("-");
    const status = formIsPaid ? "COMPLETED" : "PENDING";
    const paymentMethod = isCredit ? "CREDITO" : (formPaymentMethod === "CREDITO" ? "DEBITO" : formPaymentMethod);
    const dueDateStr = !formIsPaid ? formPurchaseDate : undefined;

    // Competência / Mês de Referência da compra
    const compDateStr = formReferenceMonth
      ? `${formReferenceMonth}-01`
      : (parts.length >= 2 ? `${parts[0]}-${parts[1]}-01` : undefined);

    const effectiveDate = formPurchaseDate;
    let finalTags = initialData?.tags || "";
    if (isEstorno && !finalTags.toLowerCase().includes("estorno")) {
      finalTags = finalTags ? `${finalTags} #estorno` : "#estorno";
    }
    // Duplicação pontual P2P (+1 mês apenas): não salva como série recorrente infinita no banco
    const isRecurring = false;

    setSaving(true);
    try {
      let savedId: string | undefined = initialData?.id;

      if (isEditMode && initialData?.id) {
        const updateRes = await updateCardPurchase(
          initialData.id,
          selectedWalletId,
          formDescription,
          formCategory,
          totalAmountVal,
          installments,
          effectiveDate,
          finalTags,
          isRecurring,
          undefined,
          compDateStr,
          formIsPaid ? effectiveDate : undefined,
          effectiveDate,
          status,
          paymentMethod,
          dueDateStr,
          isEstorno
        );
        savedId = updateRes?.id || initialData.id;
      } else {
        const createRes = await createCardPurchase(
          selectedWalletId,
          formDescription,
          formCategory,
          totalAmountVal,
          installments,
          effectiveDate,
          finalTags,
          isRecurring,
          undefined,
          compDateStr,
          formIsPaid ? effectiveDate : undefined,
          effectiveDate,
          status,
          paymentMethod,
          dueDateStr,
          isEstorno
        );
        savedId = createRes?.id;
      }

      // Se marcado para repetir no próximo mês, agenda a duplicação imediata com base na data da compra/pagamento
      if (formRepeatNextMonth && savedId) {
        try {
          const dateParts = formPurchaseDate.split("-");
          const baseM = Number(dateParts[1]); // Mês da despesa de origem (ex: 9 para Setembro)
          const baseY = Number(dateParts[0]); // Ano da despesa de origem (ex: 2026)
          await duplicateExpenseToNextMonthAction(savedId, baseM, baseY);
        } catch (dupErr) {
          console.warn("Aviso ao agendar repetição no próximo mês:", dupErr);
        }
      }

      if (onSuccess) onSuccess();
      onClose();
    } catch (err) {
      console.error(err);
      showAlert(`Erro ao ${isEditMode ? "atualizar" : "salvar"} a despesa. Tente novamente.`, { variant: "error" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-zinc-900 rounded-t-2xl sm:rounded-xl border border-slate-200 dark:border-white/[0.1] shadow-2xl w-full sm:max-w-lg flex flex-col animate-in slide-in-from-bottom-6 sm:zoom-in-95 duration-150 overflow-hidden text-slate-900 dark:text-zinc-100 max-h-[92vh] pb-[env(safe-area-inset-bottom)] sm:pb-0"
      >
        {/* Puxador decorativo para celular */}
        <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto mt-3 sm:hidden shrink-0" />

        {/* Header */}
        <div className="flex justify-between items-center px-5 pt-4 pb-3.5 border-b border-slate-100 dark:border-white/[0.06] shrink-0">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
            {isEditMode
              ? (operationType === "ESTORNO" ? "Editar estorno" : "Editar despesa")
              : (operationType === "ESTORNO" ? "Novo estorno na fatura" : "Nova despesa")
            }
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar Modal"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:text-zinc-500 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Formulário */}
        <form onSubmit={handleSubmit} className="px-5 py-4 flex flex-col gap-3.5 overflow-y-auto">
          
          {/* 1. Conta / Cartão */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
              {onlyCreditCards ? "Cartão de crédito" : "Cartão ou conta"}
            </label>
            <select
              value={selectedWalletId}
              onChange={e => {
                const nextId = e.target.value;
                setSelectedWalletId(nextId);
                const w = wallets.find(item => item.id === nextId);
                const isCred = w?.walletType === "CREDIT_CARD";
                if (!isEditMode) {
                  setFormIsPaid(isCred ? false : true);
                }
                const nextPm = isCred ? "CREDITO" : (formPaymentMethod === "CREDITO" ? "PIX" : formPaymentMethod);
                setFormPaymentMethod(nextPm);

                // Recalcula competência da fatura se for cartão
                if (isCred && formPurchaseDate) {
                  const closingDay = w?.diaFechamento ?? 1;
                  const autoRef = calcularFaturaDestino(formPurchaseDate, closingDay);
                  setFormReferenceMonth(autoRef);
                }
              }}
              className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 cursor-pointer transition-colors"
            >
              {wallets.map(w => (
                <option key={w.id} value={w.id}>
                  {w.bankName ? `${w.bankName} - ` : ""}{w.title} ({w.walletType === "CREDIT_CARD" ? `Cartão · Fecha dia ${w.diaFechamento ?? 1}, vence dia ${w.diaVencimento ?? 10}` : "Conta corrente"})
                </option>
              ))}
            </select>
          </div>

          {/* Toggle: Tipo de Lançamento (Despesa vs Estorno / Crédito) */}
          {isCredit && (
            <div className="flex flex-col gap-1.5 p-3 bg-slate-50/80 dark:bg-zinc-950/50 rounded-lg border border-slate-200/80 dark:border-white/[0.06]">
              <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                Tipo de lançamento
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setOperationType("EXPENSE")}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                    operationType === "EXPENSE"
                      ? "bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100"
                      : "bg-white dark:bg-zinc-900 border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800"
                  }`}
                >
                  Compra / Despesa
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOperationType("ESTORNO");
                    setFormType("vista");
                  }}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                    operationType === "ESTORNO"
                      ? "bg-emerald-600 text-white border-emerald-600"
                      : "bg-white dark:bg-zinc-900 border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800"
                  }`}
                >
                  Estorno / Crédito
                </button>
              </div>

              {operationType === "ESTORNO" && (
                <p className="mt-1 text-[11px] text-emerald-700 dark:text-emerald-400 leading-snug">
                  O estorno subtrai do total da fatura selecionada e devolve limite imediatamente no cartão.
                </p>
              )}
            </div>
          )}

          {/* 2. Descrição */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
              {operationType === "ESTORNO" ? "Descrição do estorno" : "Descrição"}
            </label>
            <input
              required
              type="text"
              placeholder={operationType === "ESTORNO" ? "Ex: Estorno de compra cancelada..." : "Ex: Supermercado, Almoço, Gasolina..."}
              value={formDescription}
              onChange={e => setFormDescription(e.target.value)}
              className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-base sm:text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors placeholder:text-slate-400"
            />
          </div>

          {/* 3. Valor + Categoria */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                {operationType === "ESTORNO" ? "Valor do estorno (R$)" : "Valor (R$)"}
              </label>
              <input
                required
                type="text"
                inputMode="decimal"
                placeholder="R$ 0,00"
                value={formAmount}
                onChange={e => setFormAmount(e.target.value)}
                className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-base sm:text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors tabular-nums"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                Categoria
              </label>
              <select
                value={formCategory}
                onChange={e => setFormCategory(e.target.value)}
                className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-base sm:text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 cursor-pointer transition-colors"
              >
                {CATEGORIES.map(cat => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 4. Modo de Pagamento (À Vista ou Parcelado no Crédito) */}
          {isCredit && operationType !== "ESTORNO" && (
            <div className="flex flex-col gap-1.5 p-3 bg-slate-50/80 dark:bg-zinc-950/50 rounded-lg border border-slate-200/80 dark:border-white/[0.06]">
              <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                Condição de pagamento
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setFormType("vista")}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                    formType === "vista"
                      ? "bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100"
                      : "bg-white dark:bg-zinc-900 border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800"
                  }`}
                >
                  À vista
                </button>
                <button
                  type="button"
                  onClick={() => setFormType("parcelado")}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                    formType === "parcelado"
                      ? "bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100"
                      : "bg-white dark:bg-zinc-900 border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800"
                  }`}
                >
                  Parcelado
                </button>
              </div>

              {formType === "parcelado" && (
                <div className="flex items-center gap-2 mt-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 whitespace-nowrap">
                    Parcelas:
                  </label>
                  <select
                    value={formInstallmentsCount}
                    onChange={e => setFormInstallmentsCount(Number(e.target.value))}
                    className="flex-1 rounded-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 cursor-pointer tabular-nums"
                  >
                    {[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 18, 24, 36, 48].map(n => (
                      <option key={n} value={n}>
                        {n}x {parseCurrencyInput(formAmount) > 0 ? `de R$ ${(parseCurrencyInput(formAmount) / n).toFixed(2).replace(".", ",")}` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {/* 5. Forma de Liquidação e Status do Pagamento */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                Forma de pagamento
              </label>
              {isCredit ? (
                <div className="w-full h-[36px] rounded-md bg-slate-50 dark:bg-zinc-950/60 border border-slate-200 dark:border-white/[0.08] px-3 flex items-center justify-between text-xs font-medium text-slate-700 dark:text-zinc-300">
                  <span>Cartão de crédito</span>
                  <span className="text-[11px] text-slate-400 dark:text-zinc-500">Crédito</span>
                </div>
              ) : (
                <select
                  value={formPaymentMethod}
                  onChange={e => setFormPaymentMethod(e.target.value)}
                  className="w-full h-[36px] rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 cursor-pointer transition-colors"
                >
                  <option value="PIX">PIX</option>
                  <option value="DEBITO">Débito em conta</option>
                  <option value="BOLETO">Boleto bancário</option>
                  <option value="DINHEIRO">Dinheiro</option>
                </select>
              )}
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                Status
              </label>
              <div className="flex items-center h-[36px] bg-slate-100 dark:bg-zinc-950 p-0.5 rounded-md border border-slate-200 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setFormIsPaid(true)}
                  className={`flex-1 h-full text-xs font-medium rounded transition-colors cursor-pointer ${
                    formIsPaid
                      ? "bg-white dark:bg-zinc-800 text-emerald-700 dark:text-emerald-400"
                      : "text-slate-500 hover:text-slate-800 dark:text-zinc-400 dark:hover:text-zinc-200"
                  }`}
                >
                  Pago
                </button>
                <button
                  type="button"
                  onClick={() => setFormIsPaid(false)}
                  className={`flex-1 h-full text-xs font-medium rounded transition-colors cursor-pointer ${
                    !formIsPaid
                      ? "bg-white dark:bg-zinc-800 text-amber-700 dark:text-amber-400"
                      : "text-slate-500 hover:text-slate-800 dark:text-zinc-400 dark:hover:text-zinc-200"
                  }`}
                >
                  Pendente
                </button>
              </div>
            </div>
          </div>

          {/* 6. Campo de Data */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
              {formPaymentMethod === "CREDITO" || isCredit
                ? "Data da compra"
                : (formIsPaid ? "Data do pagamento" : "Data de vencimento")
              }
            </label>
            <input
              required
              type="date"
              value={formPurchaseDate}
              onChange={e => handlePurchaseDateChange(e.target.value)}
              className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-base sm:text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 [color-scheme:light] dark:[color-scheme:dark] transition-colors"
            />
            {(formPaymentMethod === "CREDITO" || isCredit) && (
              <span className="text-[11px] text-slate-400 dark:text-zinc-500 mt-0.5 block">
                O vencimento será o da própria fatura ({currentWallet?.diaVencimento ? `dia ${currentWallet.diaVencimento}` : "definido no cartão"}).
              </span>
            )}
          </div>

          {/* 7. Mês de Referência da Compra / Fatura de Destino */}
          <div className="flex flex-col gap-1.5 p-3 bg-slate-50/80 dark:bg-zinc-950/50 rounded-lg border border-slate-200/80 dark:border-white/[0.06]">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <span>{formPaymentMethod === "CREDITO" || isCredit ? "Fatura de destino" : "Mês de referência"}</span>
              </label>
              {formReferenceMonth && (
                <span className="text-[11px] font-medium text-slate-600 dark:text-zinc-300">
                  {getMonthYearLabel(formReferenceMonth)}
                </span>
              )}
            </div>
            <input
              type="month"
              value={formReferenceMonth}
              onChange={e => setFormReferenceMonth(e.target.value)}
              className="w-full rounded-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 [color-scheme:light] dark:[color-scheme:dark] transition-colors"
            />
            <p className="text-[11px] text-slate-400 dark:text-zinc-500 leading-tight">
              {formPaymentMethod === "CREDITO" || isCredit
                ? `Calculada pelo fechamento do cartão (dia ${currentWallet?.diaFechamento ?? 1}).`
                : "Mês de competência ao qual a despesa pertence."}
            </p>
          </div>

          {/* 8. Opção: Repetir despesa no próximo mês */}
          <div className="p-3 bg-slate-50/80 dark:bg-zinc-950/50 rounded-lg border border-slate-200/80 dark:border-white/[0.06] flex items-center justify-between gap-3">
            <div className="flex flex-col">
              <span className="text-xs font-medium text-slate-800 dark:text-zinc-200">
                Repetir no próximo mês
              </span>
              <span className="text-[11px] text-slate-400 dark:text-zinc-500 leading-snug">
                Cria um lançamento agendado no mês seguinte com o mesmo valor.
              </span>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={formRepeatNextMonth}
                onChange={e => setFormRepeatNextMonth(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-zinc-800 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all dark:border-zinc-600 peer-checked:bg-zinc-900 dark:peer-checked:bg-zinc-100"></div>
            </label>
          </div>

          {/* Submit */}
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 text-xs font-medium transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className={`flex-1 py-2.5 px-4 rounded-md font-medium text-xs transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer ${
                operationType === "ESTORNO"
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                  : "bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950"
              }`}
            >
              {saving
                ? (isEditMode ? "Salvando..." : "Registrando...")
                : (isEditMode
                    ? (operationType === "ESTORNO" ? "Salvar estorno" : "Salvar alterações")
                    : (operationType === "ESTORNO" ? "Registrar estorno" : "Registrar despesa")
                  )
              }
            </button>
          </div>

        </form>
      </div>
    </div>
  );
}

export const EditarDespesaModal = NewPurchaseModal;
export const ExpenseFormModal = NewPurchaseModal;
