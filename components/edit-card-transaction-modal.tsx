"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  CreditCard,
  Calendar,
  DollarSign,
  Tag,
  Pencil,
  Layers,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import { CATEGORIES, getCategoryColor } from "@/constants/categories";
import { parseCurrencyInput } from "@/lib/constants";
import { updateCreditCardTransactionAction } from "@/lib/actions";
import { useModal } from "@/components/ui/custom-dialog-provider";

export interface EditCardTransactionData {
  id: string;
  description: string;
  amount: number;
  category?: string;
  purchaseDate?: string;
  date?: string;
  walletId: string;
  walletName?: string;
  installmentsCount?: number;
  currentInstallment?: number;
  installmentGroupId?: string;
  isEstorno?: boolean;
  tags?: string;
  tipo?: string;
}

interface EditCardTransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  transaction: EditCardTransactionData | null;
  cards: Array<{
    id: string;
    title?: string;
    bankName?: string;
    diaFechamento?: number;
    diaVencimento?: number;
  }>;
  onSuccess?: () => Promise<void> | void;
}

export function EditCardTransactionModal({
  isOpen,
  onClose,
  transaction,
  cards,
  onSuccess,
}: EditCardTransactionModalProps) {
  const { showAlert } = useModal();

  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("Alimentação");
  const [amount, setAmount] = useState<string | number>("");
  const [purchaseDate, setPurchaseDate] = useState("");
  const [walletId, setWalletId] = useState("");
  const [applyToAllInstallments, setApplyToAllInstallments] = useState(false);
  const [isEstorno, setIsEstorno] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Detecta se o lançamento faz parte de compra parcelada
  const isInstallment = Boolean(
    transaction &&
      ((transaction.installmentsCount && transaction.installmentsCount > 1) ||
        Boolean(transaction.installmentGroupId) ||
        /\((\d+)\/(\d+)\)/.test(transaction.description || "") ||
        /Parcela\s*\d+\/\d+/i.test(transaction.description || ""))
  );

  const installmentMatch = transaction?.description?.match(/\((\d+)\/(\d+)\)/);
  const currentInst =
    transaction?.currentInstallment ||
    (installmentMatch ? Number(installmentMatch[1]) : 1);
  const totalInst =
    transaction?.installmentsCount ||
    (installmentMatch ? Number(installmentMatch[2]) : 1);

  // Preenche o formulário quando a transação é aberta
  useEffect(() => {
    if (transaction && isOpen) {
      // Limpa sufixo "(X/Y)" e prefixos de estorno da descrição no formulário para facilitar a edição limpa
      const cleanDesc = (transaction.description || "")
        .replace(/\s*\(\d+\/\d+\)$/, "")
        .replace(/\s*Parcela\s*\d+\/\d+/i, "")
        .replace(/^\[estorno\]\s*/i, "")
        .replace(/^estorno:\s*/i, "")
        .replace(/^estorno\s*-\s*/i, "")
        .trim();

      setDescription(cleanDesc || transaction.description || "");
      setCategory(transaction.category || "Outros");
      setAmount(transaction.amount != null ? Math.abs(Number(transaction.amount)) : "");

      const isEst = Boolean(
        transaction.isEstorno ||
        transaction.tipo === "ESTORNO" ||
        (transaction.tags && transaction.tags.toLowerCase().includes("estorno")) ||
        (transaction.description && transaction.description.toLowerCase().startsWith("[estorno]"))
      );
      setIsEstorno(isEst);

      const dateStr =
        transaction.purchaseDate ||
        transaction.date ||
        new Date().toISOString().split("T")[0];
      setPurchaseDate(dateStr.split("T")[0]);

      setWalletId(transaction.walletId || (cards.length > 0 ? cards[0].id : ""));
      setApplyToAllInstallments(false);
    }
  }, [transaction, isOpen, cards]);

  if (!isOpen || !transaction) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!description.trim()) {
      showAlert("Por favor, preencha a descrição do lançamento.", { variant: "warning" });
      return;
    }

    const numAmount = parseCurrencyInput(amount);
    if (numAmount <= 0) {
      showAlert("Informe um valor válido maior que zero para a parcela.", { variant: "warning" });
      return;
    }

    if (!purchaseDate) {
      showAlert("Por favor, informe a data da compra.", { variant: "warning" });
      return;
    }

    if (!walletId) {
      showAlert("Por favor, selecione o cartão vinculado.", { variant: "warning" });
      return;
    }

    setIsSaving(true);
    try {
      // Chama a Server Action de atualização
      const res = await updateCreditCardTransactionAction({
        id: transaction.id,
        description: description.trim(),
        category,
        amount: numAmount,
        purchaseDate,
        walletId,
        applyToAllInstallments,
        isEstorno,
      });

      if (!res.success) {
        throw new Error(res.error || "Erro ao salvar alterações.");
      }

      const updatedCount = res.updatedCount || 1;
      showAlert(
        applyToAllInstallments && updatedCount > 1
          ? `Todas as ${updatedCount} parcelas foram atualizadas com sucesso!`
          : "Lançamento do cartão atualizado com sucesso!",
        { variant: "success" }
      );

      onClose();
      if (onSuccess) {
        await onSuccess();
      }
    } catch (err: any) {
      console.error("Erro ao salvar lançamento do cartão:", err);
      showAlert(err?.message || "Erro ao atualizar lançamento do cartão.", { variant: "error" });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-white dark:bg-zinc-900 rounded-t-2xl sm:rounded-xl border border-slate-200 dark:border-white/[0.1] shadow-xl w-full max-w-lg p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 animate-in slide-in-from-bottom sm:slide-in-from-bottom-0 sm:zoom-in-95 duration-150 flex flex-col gap-5 max-h-[90vh] overflow-y-auto">
        {/* Puxador decorativo para celular */}
        <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mb-2 sm:hidden shrink-0" />
        {/* Cabeçalho */}
        <div className="flex justify-between items-start pb-3.5 border-b border-slate-100 dark:border-white/[0.06]">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
              {isEstorno ? "Editar estorno / crédito" : "Editar lançamento do cartão"}
            </h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              {isEstorno
                ? "Altere os dados do estorno ou crédito na fatura"
                : "Altere os dados da compra, fatura ou parcelamento"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Informação de Compra Parcelada */}
        {isInstallment && (
          <div className="bg-slate-50 dark:bg-zinc-950/70 border border-slate-200/80 dark:border-white/[0.08] rounded-lg p-3.5 flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 dark:text-zinc-200">
                <Layers className="w-3.5 h-3.5 text-slate-500 dark:text-zinc-400" /> Compra parcelada
              </span>
              <span className="text-[11px] font-medium tabular-nums text-slate-500 dark:text-zinc-400">
                Parcela {currentInst} de {totalInst}
              </span>
            </div>

            <label className="flex items-start gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={applyToAllInstallments}
                onChange={(e) => setApplyToAllInstallments(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-zinc-700 accent-zinc-900 dark:accent-zinc-100 cursor-pointer"
              />
              <div className="flex flex-col">
                <span className="text-xs font-medium text-slate-900 dark:text-zinc-100">
                  Aplicar alterações a todas as parcelas deste lançamento
                </span>
                <span className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                  {applyToAllInstallments
                    ? `Atualizará a descrição, categoria, valor unitário (R$ ${Number(amount || 0).toFixed(2)}) e cartão em todas as ${totalInst} parcelas.`
                    : "Edita apenas a parcela desta fatura específica, sem afetar as demais parcelas."}
                </span>
              </div>
            </label>
          </div>
        )}

        {/* Formulário */}
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {/* Tipo de Lançamento */}
          <div>
            <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
              Tipo de lançamento
            </label>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-zinc-950 border border-slate-200/80 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => setIsEstorno(false)}
                className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                  !isEstorno
                    ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-100 shadow-2xs"
                    : "text-slate-500 dark:text-zinc-400 hover:text-slate-700 dark:hover:text-zinc-200"
                }`}
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>Compra / Despesa</span>
              </button>
              <button
                type="button"
                onClick={() => setIsEstorno(true)}
                className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                  isEstorno
                    ? "bg-white dark:bg-zinc-800 text-emerald-700 dark:text-emerald-400 shadow-2xs"
                    : "text-slate-500 dark:text-zinc-400 hover:text-slate-700 dark:hover:text-zinc-200"
                }`}
              >
                <span>Estorno / Crédito</span>
              </button>
            </div>
            {isEstorno && (
              <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1.5">
                Entrará como crédito na fatura, abatendo o total e liberando limite imediatamente.
              </p>
            )}
          </div>

          {/* Descrição */}
          <div>
            <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
              {isEstorno ? "Descrição do estorno / crédito" : "Descrição da compra"}
            </label>
            <input
              type="text"
              required
              placeholder={isEstorno ? "Ex: Estorno de compra cancelada, Devolução" : "Ex: Supermercado, Farmácia, Assinatura"}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
            />
            {isInstallment && (
              <p className="text-[11px] text-slate-400 dark:text-zinc-500 mt-1">
                {applyToAllInstallments
                  ? `As parcelas serão identificadas como "${description.trim()} (1/${totalInst})", etc.`
                  : `Esta parcela será mantida como "${description.trim()} (${currentInst}/${totalInst})".`}
              </p>
            )}
          </div>

          {/* Grid: Categoria & Valor da Parcela */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* Categoria */}
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                Categoria
              </label>
              <div className="relative">
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 appearance-none cursor-pointer transition-colors"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <div
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full pointer-events-none"
                  style={{ backgroundColor: getCategoryColor(category) }}
                />
              </div>
            </div>

            {/* Valor da Parcela */}
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                Valor da parcela (R$)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400 dark:text-zinc-500">
                  R$
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="0,00"
                  value={amount}
                  onChange={(e) =>
                    setAmount(e.target.value === "" ? "" : Number(e.target.value))
                  }
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] pl-9 pr-3 py-2 text-sm font-medium tabular-nums text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                />
              </div>
              {isInstallment && (
                <p className="text-[11px] text-slate-400 dark:text-zinc-500 mt-1">
                  {applyToAllInstallments
                    ? `Valor aplicado a cada uma das ${totalInst} parcelas.`
                    : "Valor apenas desta parcela selecionada."}
                </p>
              )}
            </div>
          </div>

          {/* Grid: Data da Compra & Cartão Vinculado */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* Data da Compra */}
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                Data da compra
              </label>
              <input
                type="date"
                required
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 cursor-pointer transition-colors"
              />
            </div>

            {/* Cartão Vinculado */}
            <div>
              <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 block mb-1.5">
                Cartão vinculado
              </label>
              <select
                required
                value={walletId}
                onChange={(e) => setWalletId(e.target.value)}
                className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 cursor-pointer transition-colors"
              >
                {cards.map((card) => (
                  <option key={card.id} value={card.id}>
                    {card.title || card.bankName || "Cartão"}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Botões de Ação */}
          <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06] mt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="flex-1 py-2.5 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 font-medium text-xs rounded-md transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex-1 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 font-medium text-xs rounded-md transition-colors disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5"
            >
              {isSaving ? (
                <>Salvando...</>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {isEstorno ? "Salvar estorno" : "Salvar alterações"}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
