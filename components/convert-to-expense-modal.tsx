"use client";

import React, { useState, useEffect } from "react";
import { X, ArrowUpRight, Wallet, Calendar, Tag, Check, Loader2, DollarSign } from "lucide-react";
import { getAllWalletsSimple } from "@/lib/actions";
import { convertItemToExpenseAction } from "@/lib/planning-actions";
import { useModal } from "@/components/ui/custom-dialog-provider";

type SimpleWallet = {
  id: string;
  title: string;
  walletType: string;
};

interface ConvertToExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  item: {
    id: string;
    description: string;
    maxAmount: number;
    minAmount?: number | null;
    paidAmount?: number | null;
  } | null;
}

export function ConvertToExpenseModal({
  isOpen,
  onClose,
  onSuccess,
  item,
}: ConvertToExpenseModalProps) {
  const { showAlert } = useModal();
  const [wallets, setWallets] = useState<SimpleWallet[]>([]);
  const [selectedWalletId, setSelectedWalletId] = useState("");
  const [category, setCategory] = useState("Lazer");
  const [date, setDate] = useState(new Date().toISOString().split("T")[0]);
  const [actualPaidAmount, setActualPaidAmount] = useState<number | "">("");
  const [formType, setFormType] = useState<"vista" | "parcelado">("vista");
  const [installmentsCount, setInstallmentsCount] = useState<number>(2);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen && item) {
      const initialPaid = (item.paidAmount && item.paidAmount > 0) 
        ? item.paidAmount 
        : item.maxAmount;
      setActualPaidAmount(initialPaid);

      getAllWalletsSimple()
        .then(data => {
          setWallets(data);
          if (data.length > 0 && !selectedWalletId) {
            setSelectedWalletId(data[0].id);
          }
        })
        .catch(console.error);
    }
  }, [isOpen, item]);

  if (!isOpen || !item) return null;

  const currentWallet = wallets.find(w => w.id === selectedWalletId);
  const isCredit = currentWallet?.walletType === "CREDIT_CARD";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWalletId) {
      showAlert("Por favor, selecione a conta ou cartão para o lançamento.", { variant: "warning" });
      return;
    }

    const finalAmount = Number(actualPaidAmount || item.maxAmount);
    if (finalAmount <= 0) {
      showAlert("Informe um valor real pago válido.", { variant: "warning" });
      return;
    }

    const installments = formType === "parcelado" ? installmentsCount : undefined;

    setLoading(true);
    try {
      await convertItemToExpenseAction(item.id, selectedWalletId, category, date, finalAmount, installments);
      if (onSuccess) onSuccess();
      onClose();
    } catch (err: any) {
      console.error(err);
      showAlert("Erro ao converter item em despesa. Tente novamente.", { variant: "error" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-white dark:bg-zinc-900 rounded-t-2xl sm:rounded-xl border border-slate-200 dark:border-white/[0.1] w-full max-w-md flex flex-col overflow-hidden text-slate-900 dark:text-zinc-100 max-h-[92vh]">
        <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto mt-3 sm:hidden shrink-0" />
        
        {/* Header do Modal */}
        <div className="flex justify-between items-center px-5 pt-4 sm:pt-5 pb-4 border-b border-slate-200 dark:border-white/[0.08]">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-50 tracking-tight">
              Lançar item do planejamento
            </h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              Registrar despesa no extrato ou cartão de crédito
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-md text-slate-400 dark:text-zinc-500 hover:text-slate-700 dark:hover:text-zinc-200 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex flex-col gap-4 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5 overflow-y-auto">
          
          {/* Resumo do Item */}
          <div className="p-3.5 bg-slate-50 dark:bg-zinc-950/60 border border-slate-200 dark:border-white/[0.08] rounded-lg flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 dark:text-zinc-100 truncate">{item.description}</p>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">Item do planejamento</p>
            </div>
            <div className="text-right shrink-0">
              <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">Estimativa</span>
              <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">
                {item.maxAmount.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
              </span>
            </div>
          </div>

          {/* Valor Real Pago */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-slate-700 dark:text-zinc-300">
              Valor real pago (R$)
            </label>
            <input
              required
              type="number"
              min="0.01"
              step="0.01"
              value={actualPaidAmount}
              onChange={e => setActualPaidAmount(e.target.value === "" ? "" : Number(e.target.value))}
              placeholder="0,00"
              className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-semibold tabular-nums text-emerald-600 dark:text-emerald-400 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 transition-colors"
            />
          </div>

          {/* Seletor de Conta / Cartão */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-slate-700 dark:text-zinc-300">
              Conta ou cartão de crédito
            </label>
            <select
              required
              value={selectedWalletId}
              onChange={e => setSelectedWalletId(e.target.value)}
              className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 transition-colors cursor-pointer"
            >
              <option value="" disabled className="bg-white dark:bg-zinc-900 text-slate-400">
                Selecione a conta ou cartão
              </option>
              {wallets.map(w => (
                <option key={w.id} value={w.id} className="bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100">
                  {w.title} ({w.walletType === "CREDIT_CARD" ? "Cartão de Crédito" : w.walletType === "TICKET" ? "VA/VR" : "Conta Corrente"})
                </option>
              ))}
            </select>
            {currentWallet && (
              <p className={`text-[11px] font-medium mt-0.5 ${isCredit ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                {isCredit 
                  ? "O lançamento entrará na fatura do cartão de crédito selecionado."
                  : "O valor será debitado automaticamente do saldo desta conta corrente."}
              </p>
            )}
          </div>

          {/* Forma de Pagamento (À Vista vs Parcelado) */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-slate-700 dark:text-zinc-300">
              Forma de pagamento
            </label>
            <div className="flex gap-1 bg-slate-100 dark:bg-zinc-950 p-1 rounded-md border border-slate-200 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => setFormType("vista")}
                className={`flex-1 py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer ${
                  formType === "vista"
                    ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                    : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100"
                }`}
              >
                À vista (1x)
              </button>
              <button
                type="button"
                onClick={() => setFormType("parcelado")}
                className={`flex-1 py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer ${
                  formType === "parcelado"
                    ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                    : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100"
                }`}
              >
                Parcelado
              </button>
            </div>
          </div>

          {/* Cálculo e Opções de Parcelamento */}
          {formType === "parcelado" && (
            <div className="flex flex-col gap-2 p-3 bg-slate-50 dark:bg-zinc-950/60 border border-slate-200 dark:border-white/[0.08] rounded-lg">
              <div className="flex justify-between items-center gap-2">
                <label className="text-xs font-medium text-slate-700 dark:text-zinc-300">
                  Quantidade de parcelas
                </label>
                <select
                  value={installmentsCount}
                  onChange={e => setInstallmentsCount(Number(e.target.value))}
                  className="rounded-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 cursor-pointer"
                >
                  {Array.from({ length: 23 }, (_, i) => i + 2).map(n => (
                    <option key={n} value={n}>
                      {n}x parcelas
                    </option>
                  ))}
                </select>
              </div>

              {Number(actualPaidAmount || item.maxAmount) > 0 && (
                <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-white/[0.08]">
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                    Valor por parcela
                  </span>
                  <p className="text-xs font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">
                    {installmentsCount}x de{" "}
                    <span className="text-emerald-600 dark:text-emerald-400">
                      {(Number(actualPaidAmount || item.maxAmount) / installmentsCount).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                    </span>
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Categoria */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-slate-700 dark:text-zinc-300">
              Categoria da despesa
            </label>
            <input
              type="text"
              value={category}
              onChange={e => setCategory(e.target.value)}
              placeholder="Ex: Lazer, Viagem, Hospedagem"
              className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 transition-colors"
            />
          </div>

          {/* Data da 1ª Parcela / Lançamento */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-slate-700 dark:text-zinc-300">
              {formType === "parcelado" ? "Data da 1ª parcela" : "Data do lançamento"}
            </label>
            <input
              type="date"
              value={date}
              onChange={e => setDate(e.target.value)}
              className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 [color-scheme:light] dark:[color-scheme:dark] transition-colors"
            />
          </div>

          {/* Ações */}
          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 text-xs font-medium transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 py-2.5 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 font-medium text-xs transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-1.5"
            >
              {loading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Lançando...</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Confirmar lançamento</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
