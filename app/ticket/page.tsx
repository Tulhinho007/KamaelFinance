"use client";

import React, { useState, useEffect } from "react";
import {
  Trash2, X, Edit2, DollarSign, Wallet, TrendingDown, Settings, Plus, Sparkles, Calendar, Zap, AlertCircle, CheckCircle2, Minus
} from "lucide-react";
import { usePeriod } from "@/components/period-context";
import { PeriodHeader } from "@/components/period-header";
import { getTicketData, saveTicketCarga, addTicketCarga, removeTicketCarga, createTicketExpense, updateTicketExpense, deleteTicketExpense, deleteBatchPurchasesAction } from "@/lib/actions";

import { CATEGORIES } from "@/constants/categories";
import { useModal } from "@/components/ui/custom-dialog-provider";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

type TicketExpense = {
  id: string;
  description: string;
  category?: string;
  amount: number;
  date: string; // YYYY-MM-DD
};

export default function TicketAlimentacaoPage() {
  const { selectedMonth, selectedYear } = usePeriod();
  const { showAlert } = useModal();

  // Dados do Ticket
  const [walletId, setWalletId] = useState<string | null>(null);
  const [saldoDisponivel, setSaldoDisponivel] = useState(0);
  const [saldoInicial, setSaldoInicial] = useState(0);

  // Lista de lançamentos do Ticket
  const [expenses, setExpenses] = useState<TicketExpense[]>([]);
  const [loading, setLoading] = useState(true);

  // Múltipla Seleção (Exclusão em Lote)
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchDeleteModalOpen, setBatchDeleteModalOpen] = useState(false);
  const [deletingBatch, setDeletingBatch] = useState(false);

  // Estados dos Modais
  const [modalType, setModalType] = useState<"carga" | "cargaRemove" | "cargaSet" | "expense" | "edit" | "delete" | null>(null);
  const [selectedExpense, setSelectedExpense] = useState<TicketExpense | null>(null);

  // Form Fields State
  const [formCarga, setFormCarga] = useState<number | "">("");
  const [formDescription, setFormDescription] = useState("");
  const [formCategory, setFormCategory] = useState("Alimentação");
  const [formAmount, setFormAmount] = useState<number | "">("");
  const [formDate, setFormDate] = useState("");

  // --- CARREGAMENTO DO BANCO DE DADOS ---
  const loadData = async () => {
    setLoading(true);
    try {
      const data = await getTicketData(selectedMonth, selectedYear);
      setWalletId(data.walletId);
      setSaldoDisponivel(data.saldoDisponivel);
      setSaldoInicial(data.saldoInicial);
      setExpenses(data.expenses);
    } catch (err) {
      console.error("Erro ao obter dados do ticket:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [selectedMonth, selectedYear]);

  // Os gastos já vêm filtrados do backend pelo período selecionado
  const filteredExpenses = expenses;

  // --- Cálculos de Saldo Acumulado ---
  const totalUtilizado = filteredExpenses.reduce((sum, e) => sum + e.amount, 0);
  const saldoAtual = saldoDisponivel; // Saldo Final do mês M/Y com Rollover

  const baseBalance = saldoInicial > 0 ? saldoInicial : (saldoAtual + totalUtilizado);
  const usagePct = baseBalance > 0 ? Math.min(100, Math.round((totalUtilizado / baseBalance) * 100)) : 0;
  const remainingPct = 100 - usagePct;

  // --- Handlers do CRUD ---
  const handleAddCarga = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formCarga === "" || isNaN(Number(formCarga))) return;
    const val = Number(formCarga);
    if (val <= 0 || !walletId) return;
    try {
      await addTicketCarga(walletId, val);
      setSaldoDisponivel(prev => prev + val);
      setModalType(null);
      setFormCarga("");
    } catch (err) {
      console.error(err);
      showAlert("Erro ao adicionar carga.", { variant: "error" });
    }
  };

  const handleRemoveCarga = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formCarga === "" || isNaN(Number(formCarga))) return;
    const val = Number(formCarga);
    if (val <= 0 || !walletId) return;
    try {
      await removeTicketCarga(walletId, val);
      setSaldoDisponivel(prev => prev - val);
      setModalType(null);
      setFormCarga("");
    } catch (err) {
      console.error(err);
      showAlert("Erro ao remover carga.", { variant: "error" });
    }
  };

  const handleSetCarga = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formCarga === "" || isNaN(Number(formCarga))) return;
    const val = Number(formCarga);
    if (val < 0 || !walletId) return;
    try {
      await saveTicketCarga(walletId, val);
      setSaldoDisponivel(val);
      setModalType(null);
      setFormCarga("");
    } catch (err) {
      console.error(err);
      showAlert("Erro ao redefinir saldo total.", { variant: "error" });
    }
  };

  const openExpenseModal = () => {
    setFormDescription("");
    setFormCategory("Alimentação");
    setFormAmount("");
    const defaultDate = `${selectedYear}-${String(selectedMonth).padStart(2, "0")}-01`;
    setFormDate(defaultDate);
    setModalType("expense");
  };

  const handleExpenseAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(formAmount);
    if (!formDescription || val <= 0 || !formDate || !walletId) return;

    try {
      await createTicketExpense(walletId, formDescription, formCategory, val, formDate);
      await loadData();
      setModalType(null);
    } catch (err) {
      console.error(err);
      showAlert("Erro ao lançar gasto.", { variant: "error" });
    }
  };

  const openEditModal = (exp: TicketExpense) => {
    setSelectedExpense(exp);
    setFormDescription(exp.description);
    setFormCategory(exp.category || "Alimentação");
    setFormAmount(exp.amount);
    setFormDate(exp.date);
    setModalType("edit");
  };

  const handleExpenseEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(formAmount);
    if (!selectedExpense || !formDescription || val <= 0 || !formDate) return;

    try {
      await updateTicketExpense(selectedExpense.id, formDescription, formCategory, val, formDate);
      await loadData();
      setModalType(null);
    } catch (err) {
      console.error(err);
      showAlert("Erro ao editar gasto.", { variant: "error" });
    }
  };

  const handleDelete = async () => {
    if (!selectedExpense) return;
    try {
      await deleteTicketExpense(selectedExpense.id);
      setExpenses(prev => prev.filter(item => item.id !== selectedExpense.id));
      setModalType(null);
    } catch (err) {
      console.error(err);
      showAlert("Erro ao excluir gasto.", { variant: "error" });
    }
  };

  const selectedTotalAmount = React.useMemo(() => {
    if (selectedIds.length === 0) return 0;
    return expenses.filter(e => selectedIds.includes(e.id)).reduce((acc, e) => acc + e.amount, 0);
  }, [expenses, selectedIds]);

  const handleBatchDelete = async () => {
    if (selectedIds.length === 0) return;
    setDeletingBatch(true);
    try {
      const count = selectedIds.length;
      await deleteBatchPurchasesAction(selectedIds);
      await loadData();
      setSelectedIds([]);
      setSelectionMode(false);
      setBatchDeleteModalOpen(false);
      showAlert(`${count} ${count === 1 ? "despesa excluída" : "despesas excluídas"} com sucesso!`, { variant: "success" });
    } catch (err) {
      console.error(err);
      showAlert("Erro ao excluir despesas selecionadas.", { variant: "error" });
    } finally {
      setDeletingBatch(false);
    }
  };

  const formatDateDisplay = (dateStr: string) => {
    const parts = dateStr.split("-");
    if (parts.length !== 3) return dateStr;
    const [year, month, day] = parts;
    return `${day}/${month}/${year}`;
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto flex flex-col gap-6 relative select-none text-slate-900 dark:text-zinc-100">
      
      {/* 1. HEADER INTEGRADO */}
      <PeriodHeader 
        title="Ticket alimentação" 
        tagline="Gestão de saldo e uso do cartão alimentação." 
      />

      {/* 2. BOTÕES DE AÇÃO */}
      <div className="flex flex-wrap items-center justify-end gap-2 -mt-2">
        <button 
          onClick={() => {
            setFormCarga("");
            setModalType("carga");
          }}
          className="px-3.5 py-2 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 transition-colors font-medium text-xs flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>Adicionar carga</span>
        </button>

        <button 
          onClick={() => {
            setFormCarga("");
            setModalType("cargaRemove");
          }}
          className="px-3.5 py-2 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 transition-colors font-medium text-xs flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
          <span>Remover carga</span>
        </button>

        <button 
          onClick={openExpenseModal}
          className="px-3.5 py-2 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 transition-colors font-medium text-xs flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Lançar gasto</span>
        </button>
      </div>

      {/* 3. TOPO: 3 KPIS LIMPOS */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        
        {/* KPI 1 — Saldo Disponível */}
        <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">Saldo disponível</span>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-zinc-300 tabular-nums">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              {remainingPct}% livre
            </span>
          </div>
          <p className="text-2xl font-semibold text-emerald-600 dark:text-emerald-400 tracking-tight tabular-nums">
            {brl(saldoAtual)}
          </p>
          <div className="space-y-1.5">
            <div className="h-1.5 w-full bg-slate-100 dark:bg-zinc-800 rounded-full overflow-hidden">
              <div 
                className="h-full bg-emerald-500 rounded-full transition-all duration-500" 
                style={{ width: `${remainingPct}%` }}
              />
            </div>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Disponível para compras no cartão
            </p>
          </div>
        </div>

        {/* KPI 2 — Consumo no Período */}
        <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 flex flex-col justify-between gap-3">
          <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">Total utilizado</span>
          <p className="text-2xl font-semibold text-amber-600 dark:text-amber-400 tracking-tight tabular-nums">
            {brl(totalUtilizado)}
          </p>
          <p className="text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
            {usagePct}% do saldo consumido no período
          </p>
        </div>

        {/* KPI 3 — Base do Período */}
        <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 flex flex-col justify-between gap-3">
          <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">Base do período</span>
          <p className="text-2xl font-semibold text-slate-900 dark:text-zinc-50 tracking-tight tabular-nums">
            {brl(baseBalance)}
          </p>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            Carga acumulada + saldo anterior
          </p>
        </div>

      </section>

      {/* 4. TABELA: USO DO CARTÃO ALIMENTAÇÃO */}
      <section className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200/80 dark:border-white/[0.08]">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-50">
              Uso do cartão alimentação
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5 tabular-nums">
              {filteredExpenses.length} {filteredExpenses.length === 1 ? "lançamento no período" : "lançamentos no período"}
            </p>
          </div>

          {filteredExpenses.length > 0 && (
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
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer border ${
                selectionMode
                  ? "bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-50 dark:text-zinc-950 dark:border-zinc-50"
                  : "bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 border-slate-200 dark:border-white/[0.1]"
              }`}
            >
              {selectionMode ? "Cancelar seleção" : "Selecionar vários"}
            </button>
          )}
        </div>
          
        {loading ? (
          <div className="py-12 text-center text-xs font-medium text-slate-500 dark:text-zinc-400 animate-pulse">
            Carregando lançamentos do ticket...
          </div>
        ) : filteredExpenses.length === 0 ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2 text-center">
            <CheckCircle2 className="w-7 h-7 text-slate-300 dark:text-zinc-600" />
            <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Nenhum gasto registrado para este período.</p>
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="sm:hidden divide-y divide-slate-100 dark:divide-white/[0.06]">
              {filteredExpenses.map((exp) => {
                const isSelected = selectedIds.includes(exp.id);
                return (
                  <div
                    key={exp.id}
                    className={`py-3 flex items-start justify-between gap-3 ${isSelected ? "bg-slate-50 dark:bg-zinc-800/40 -mx-2 px-2 rounded-md" : ""}`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      {selectionMode && (
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {
                            setSelectedIds(prev =>
                              prev.includes(exp.id) ? prev.filter(id => id !== exp.id) : [...prev, exp.id]
                            );
                          }}
                          className="mt-1 w-4 h-4 rounded border-slate-300 dark:border-zinc-700 text-zinc-900 focus:ring-zinc-500 cursor-pointer"
                        />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-zinc-100 truncate">
                          {exp.description}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                          {formatDateDisplay(exp.date)} • {exp.category || "Alimentação"}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">
                        {brl(exp.amount)}
                      </span>
                      <button
                        onClick={() => openEditModal(exp)}
                        className="p-1.5 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-md text-slate-400 dark:text-zinc-500 hover:text-slate-700 dark:hover:text-zinc-200 transition-colors cursor-pointer"
                        title="Editar"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => { setSelectedExpense(exp); setModalType("delete"); }}
                        className="p-1.5 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-md text-slate-400 dark:text-zinc-500 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                        title="Excluir"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
              <div className="pt-3 flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-zinc-100">
                <span>Total utilizado</span>
                <span className="tabular-nums">{brl(totalUtilizado)}</span>
              </div>
            </div>

            {/* Desktop Table */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-[11px] font-medium text-slate-400 dark:text-zinc-500 uppercase tracking-wider border-b border-slate-200/80 dark:border-white/[0.08]">
                    {selectionMode && (
                      <th className="pb-2.5 w-10 text-center">
                        <input
                          type="checkbox"
                          checked={filteredExpenses.length > 0 && filteredExpenses.every(exp => selectedIds.includes(exp.id))}
                          onChange={() => {
                            const allSelected = filteredExpenses.every(exp => selectedIds.includes(exp.id));
                            if (allSelected) {
                              setSelectedIds(prev => prev.filter(id => !filteredExpenses.some(exp => exp.id === id)));
                            } else {
                              const newIds = Array.from(new Set([...selectedIds, ...filteredExpenses.map(exp => exp.id)]));
                              setSelectedIds(newIds);
                            }
                          }}
                          className="w-4 h-4 rounded border-slate-300 dark:border-zinc-700 text-zinc-900 focus:ring-zinc-500 cursor-pointer"
                          title="Selecionar todos"
                        />
                      </th>
                    )}
                    <th className="pb-2.5">Data</th>
                    <th className="pb-2.5">Descrição</th>
                    <th className="pb-2.5">Categoria</th>
                    <th className="pb-2.5 text-right">Valor</th>
                    <th className="pb-2.5 text-center whitespace-nowrap">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06] text-slate-700 dark:text-zinc-300">
                  {filteredExpenses.map((exp) => (
                    <tr
                      key={exp.id}
                      className={`hover:bg-slate-50/70 dark:hover:bg-zinc-800/30 transition-colors ${
                        selectedIds.includes(exp.id) ? "bg-slate-50 dark:bg-zinc-800/40" : ""
                      }`}
                    >
                      {selectionMode && (
                        <td className="py-3 w-10 text-center">
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(exp.id)}
                            onChange={() => {
                              setSelectedIds(prev =>
                                prev.includes(exp.id) ? prev.filter(id => id !== exp.id) : [...prev, exp.id]
                              );
                            }}
                            className="w-4 h-4 rounded border-slate-300 dark:border-zinc-700 text-zinc-900 focus:ring-zinc-500 cursor-pointer"
                          />
                        </td>
                      )}
                      <td className="py-3 text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                        {formatDateDisplay(exp.date)}
                      </td>
                      <td className="py-3 font-medium text-slate-900 dark:text-zinc-100">
                        {exp.description}
                      </td>
                      <td className="py-3 text-xs text-slate-500 dark:text-zinc-400">
                        {exp.category || "Alimentação"}
                      </td>
                      <td className="py-3 text-right font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">
                        {brl(exp.amount)}
                      </td>
                      <td className="py-3 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1 whitespace-nowrap">
                          <button
                            onClick={() => openEditModal(exp)}
                            className="p-1.5 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-md text-slate-400 dark:text-zinc-500 hover:text-slate-700 dark:hover:text-zinc-200 transition-colors cursor-pointer"
                            title="Editar"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => { setSelectedExpense(exp); setModalType("delete"); }}
                            className="p-1.5 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-md text-slate-400 dark:text-zinc-500 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                            title="Excluir"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-200 dark:border-white/[0.08]">
                    <td colSpan={selectionMode ? 4 : 3} className="pt-3.5 font-semibold text-slate-700 dark:text-zinc-300 text-xs">
                      Total utilizado
                    </td>
                    <td className="pt-3.5 text-right font-semibold text-slate-900 dark:text-zinc-50 text-sm tabular-nums">
                      {brl(totalUtilizado)}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          </>
        )}
      </section>

      {/* ── MODAIS ─────────────────────────────────────────────────────────────── */}

      {/* Modal 1: Adicionar Carga (Soma ao saldo) */}
      {modalType === "carga" && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 w-full max-w-sm flex flex-col gap-5 text-slate-900 dark:text-zinc-100">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mt-1 sm:hidden" />
            <div className="flex justify-between items-start pb-3 border-b border-slate-200 dark:border-white/[0.08]">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-50">Adicionar carga ao ticket</h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">Soma o valor digitado ao saldo atual.</p>
              </div>
              <button onClick={() => setModalType(null)} className="p-1.5 rounded-md text-slate-400 dark:text-zinc-500 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddCarga} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-zinc-300">Valor a somar (R$)</label>
                <input
                  required
                  autoFocus
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={formCarga}
                  onChange={e => setFormCarga(e.target.value === "" ? "" : Number(e.target.value))}
                  placeholder="0,00"
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300"
                />
              </div>
              <div className="flex gap-2 pt-2">
                <button type="button" onClick={() => setModalType(null)} className="flex-1 py-2.5 text-xs font-medium text-slate-700 dark:text-zinc-200 bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 border border-slate-200 dark:border-white/[0.1] rounded-md cursor-pointer transition-colors">Cancelar</button>
                <button type="submit" className="flex-1 py-2.5 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md cursor-pointer transition-colors">Somar carga</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 1.5: Remover/Subtrair Carga */}
      {modalType === "cargaRemove" && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 w-full max-w-sm flex flex-col gap-5 text-slate-900 dark:text-zinc-100">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mt-1 sm:hidden" />
            <div className="flex justify-between items-start pb-3 border-b border-slate-200 dark:border-white/[0.08]">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-50">Remover carga do ticket</h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">Subtrai o valor digitado do saldo atual.</p>
              </div>
              <button onClick={() => setModalType(null)} className="p-1.5 rounded-md text-slate-400 dark:text-zinc-500 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleRemoveCarga} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-zinc-300">Valor a subtrair (R$)</label>
                <input
                  required
                  autoFocus
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={formCarga}
                  onChange={e => setFormCarga(e.target.value === "" ? "" : Number(e.target.value))}
                  placeholder="0,00"
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300"
                />
              </div>
              <div className="flex gap-2 pt-2">
                <button type="button" onClick={() => setModalType(null)} className="flex-1 py-2.5 text-xs font-medium text-slate-700 dark:text-zinc-200 bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 border border-slate-200 dark:border-white/[0.1] rounded-md cursor-pointer transition-colors">Cancelar</button>
                <button type="submit" className="flex-1 py-2.5 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-md cursor-pointer transition-colors">Subtrair carga</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 3: Lançar Gasto */}
      {modalType === "expense" && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 w-full max-w-md flex flex-col gap-5 text-slate-900 dark:text-zinc-100 max-h-[92vh] overflow-y-auto">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mt-1 sm:hidden" />
            <div className="flex justify-between items-center pb-3 border-b border-slate-200 dark:border-white/[0.08]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-50">Lançar gasto no ticket</h3>
              <button onClick={() => setModalType(null)} className="p-1.5 rounded-md text-slate-400 dark:text-zinc-500 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleExpenseAdd} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-zinc-300">Descrição</label>
                <input
                  required
                  autoFocus
                  type="text"
                  value={formDescription}
                  onChange={e => setFormDescription(e.target.value)}
                  placeholder="Ex: Almoço, Lanche, Mercado..."
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-zinc-300">Categoria</label>
                <select
                  value={formCategory}
                  onChange={e => setFormCategory(e.target.value)}
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 cursor-pointer"
                >
                  {CATEGORIES.map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300">Valor (R$)</label>
                  <input
                    required
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={formAmount}
                    onChange={e => setFormAmount(e.target.value === "" ? "" : Number(e.target.value))}
                    placeholder="0,00"
                    className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300">Data</label>
                  <input
                    required
                    type="date"
                    value={formDate}
                    onChange={e => setFormDate(e.target.value)}
                    className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 [color-scheme:light] dark:[color-scheme:dark]"
                  />
                </div>
              </div>
              <div className="flex gap-2 pt-2">
                <button type="button" onClick={() => setModalType(null)} className="flex-1 py-2.5 text-xs font-medium text-slate-700 dark:text-zinc-200 bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 border border-slate-200 dark:border-white/[0.1] rounded-md cursor-pointer transition-colors">Cancelar</button>
                <button type="submit" className="flex-1 py-2.5 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md cursor-pointer transition-colors">Registrar gasto</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 4: Editar Gasto */}
      {modalType === "edit" && selectedExpense && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 w-full max-w-md flex flex-col gap-5 text-slate-900 dark:text-zinc-100 max-h-[92vh] overflow-y-auto">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mt-1 sm:hidden" />
            <div className="flex justify-between items-center pb-3 border-b border-slate-200 dark:border-white/[0.08]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-50">Editar gasto no ticket</h3>
              <button onClick={() => setModalType(null)} className="p-1.5 rounded-md text-slate-400 dark:text-zinc-500 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleExpenseEdit} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-zinc-300">Descrição</label>
                <input
                  required
                  type="text"
                  value={formDescription}
                  onChange={e => setFormDescription(e.target.value)}
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-zinc-300">Categoria</label>
                <select
                  value={formCategory}
                  onChange={e => setFormCategory(e.target.value)}
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 cursor-pointer"
                >
                  {CATEGORIES.map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300">Valor (R$)</label>
                  <input
                    required
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={formAmount}
                    onChange={e => setFormAmount(e.target.value === "" ? "" : Number(e.target.value))}
                    className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300">Data</label>
                  <input
                    required
                    type="date"
                    value={formDate}
                    onChange={e => setFormDate(e.target.value)}
                    className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 [color-scheme:light] dark:[color-scheme:dark]"
                  />
                </div>
              </div>
              <div className="flex gap-2 pt-2">
                <button type="button" onClick={() => setModalType(null)} className="flex-1 py-2.5 text-xs font-medium text-slate-700 dark:text-zinc-200 bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 border border-slate-200 dark:border-white/[0.1] rounded-md cursor-pointer transition-colors">Cancelar</button>
                <button type="submit" className="flex-1 py-2.5 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md cursor-pointer transition-colors">Salvar alterações</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 5: Excluir Gasto */}
      {modalType === "delete" && selectedExpense && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 w-full max-w-sm flex flex-col gap-4 text-slate-900 dark:text-zinc-100">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mt-1 sm:hidden" />
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-50">Excluir lançamento</h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1.5 leading-relaxed">
                Tem certeza que deseja excluir <strong className="font-semibold text-slate-900 dark:text-zinc-100">&quot;{selectedExpense.description}&quot;</strong>?
              </p>
            </div>
            <div className="flex gap-2 pt-2">
              <button onClick={() => setModalType(null)} className="flex-1 py-2.5 text-xs font-medium text-slate-700 dark:text-zinc-200 bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 border border-slate-200 dark:border-white/[0.1] rounded-md cursor-pointer transition-colors">Cancelar</button>
              <button onClick={handleDelete} className="flex-1 py-2.5 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-md cursor-pointer transition-colors">Excluir</button>
            </div>
          </div>
        </div>
      )}

      {/* ── BARRA DE AÇÕES EM LOTE (FLOATING ACTION BAR) ───────────────────── */}
      {selectedIds.length > 0 && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 bg-zinc-900 dark:bg-zinc-950 border border-white/[0.12] rounded-lg px-4 py-3 flex items-center gap-4 sm:gap-6 max-w-[92vw]">
          <div className="flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-md bg-white/10 text-zinc-100 flex items-center justify-center font-semibold text-xs tabular-nums">
              {selectedIds.length}
            </span>
            <div>
              <p className="text-xs font-semibold text-zinc-100">
                {selectedIds.length} {selectedIds.length === 1 ? "selecionada" : "selecionadas"}
              </p>
              <p className="text-[11px] text-zinc-400 tabular-nums">
                Total: <strong className="text-zinc-100 font-medium">{brl(selectedTotalAmount)}</strong>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setSelectedIds([]);
                setSelectionMode(false);
              }}
              className="px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-white bg-zinc-800 hover:bg-zinc-700 rounded-md transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              onClick={() => setBatchDeleteModalOpen(true)}
              className="px-3 py-1.5 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-md flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Excluir</span>
            </button>
          </div>
        </div>
      )}

      {/* ── MODAL CUSTOMIZADO DE CONFIRMAÇÃO DE EXCLUSÃO EM LOTE ────────────── */}
      {batchDeleteModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-zinc-900 rounded-t-2xl sm:rounded-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 w-full max-w-sm flex flex-col gap-4 border border-slate-200 dark:border-white/[0.1] text-slate-900 dark:text-zinc-100">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mt-1 sm:hidden" />
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-50">Excluir {selectedIds.length} {selectedIds.length === 1 ? "despesa" : "despesas"}?</h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1.5 leading-relaxed">
                Tem certeza que deseja excluir <strong className="text-slate-900 dark:text-zinc-100 font-semibold">{selectedIds.length} despesas</strong> no valor total de <strong className="text-rose-600 dark:text-rose-400 font-semibold tabular-nums">{brl(selectedTotalAmount)}</strong>?
              </p>
            </div>
            <div className="flex items-center gap-2 pt-2 border-t border-slate-200 dark:border-white/[0.08]">
              <button
                onClick={() => setBatchDeleteModalOpen(false)}
                className="flex-1 py-2.5 text-xs font-medium text-slate-700 dark:text-zinc-200 bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 rounded-md cursor-pointer border border-slate-200 dark:border-white/[0.1] transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={handleBatchDelete}
                disabled={deletingBatch}
                className="flex-1 py-2.5 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-md cursor-pointer transition-colors disabled:opacity-60"
              >
                {deletingBatch ? "Excluindo..." : "Confirmar exclusão"}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

