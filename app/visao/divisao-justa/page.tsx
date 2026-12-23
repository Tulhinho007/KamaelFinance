"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  Users,
  Plus,
  Trash2,
  Copy,
  Check,
  ArrowRight,
  Loader2,
  Scale,
  CheckCircle2,
  Lightbulb,
  ChevronDown,
} from "lucide-react";
import {
  calculateFairSplit,
  type FairSplitData,
  type FinancialVisionSnapshot,
} from "@/lib/financial-vision-types";
import { parseCurrencyInput } from "@/lib/constants";
import { CurrencyValue } from "@/components/currency-value";
import { useModal } from "@/components/ui/custom-dialog-provider";

const DEFAULT_SPLIT: FairSplitData = {
  mode: "proportional",
  participants: [
    { id: "p-1", name: "Pessoa 1", monthlyIncome: 0 },
    { id: "p-2", name: "Pessoa 2", monthlyIncome: 0 },
  ],
  expenses: [],
};

export default function DivisaoJustaPage() {
  const { showAlert } = useModal();

  const [data, setData] = useState<FairSplitData>(DEFAULT_SPLIT);
  const [incomeDrafts, setIncomeDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [showHowItWorks, setShowHowItWorks] = useState<boolean>(false);

  // Form nova despesa compartilhada
  const [expTitle, setExpTitle] = useState<string>("");
  const [expAmount, setExpAmount] = useState<string>("");
  const [expPaidBy, setExpPaidBy] = useState<string>("p-1");

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    document.title = "Divisão Justa | Kamael Finance";
    let active = true;

    fetch("/api/visao-financeira", { cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw new Error("Falha ao carregar Divisão Justa");
        return r.json();
      })
      .then((snapshot: FinancialVisionSnapshot) => {
        if (!active) return;
        const loaded = snapshot.fairSplit || DEFAULT_SPLIT;
        setData(loaded);
        const drafts: Record<string, string> = {};
        for (const p of loaded.participants) {
          drafts[p.id] =
            p.monthlyIncome > 0
              ? p.monthlyIncome.toLocaleString("pt-BR", {
                  minimumFractionDigits: Number.isInteger(p.monthlyIncome)
                    ? 0
                    : 2,
                  maximumFractionDigits: 2,
                })
              : "";
        }
        setIncomeDrafts(drafts);
        if (loaded.participants[0]) {
          setExpPaidBy(loaded.participants[0].id);
        }
      })
      .catch((err) => {
        console.error("Erro ao carregar Divisão Justa:", err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const persistSplit = (next: FairSplitData, debounceMs = 0) => {
    setData(next);
    setSaving(true);

    const run = async () => {
      try {
        const res = await fetch("/api/visao-financeira", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind: "fair_split", fairSplit: next }),
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) {
          showAlert(json?.error || "Não foi possível salvar a divisão.", {
            variant: "error",
          });
        }
      } catch {
        showAlert("Erro ao sincronizar Divisão Justa.", { variant: "error" });
      } finally {
        setSaving(false);
      }
    };

    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    if (debounceMs > 0) {
      saveTimerRef.current = setTimeout(run, debounceMs);
    } else {
      void run();
    }
  };

  const calc = useMemo(() => calculateFairSplit(data), [data]);

  const handleAddParticipant = () => {
    if (data.participants.length >= 10) return;
    const newId = `p-${Date.now()}`;
    const next: FairSplitData = {
      ...data,
      participants: [
        ...data.participants,
        {
          id: newId,
          name: `Pessoa ${data.participants.length + 1}`,
          monthlyIncome: 0,
        },
      ],
    };
    setIncomeDrafts((prev) => ({ ...prev, [newId]: "" }));
    persistSplit(next, 0);
  };

  const handleRemoveParticipant = (id: string) => {
    if (data.participants.length <= 2) return;
    const remaining = data.participants.filter((p) => p.id !== id);
    const fallbackId = remaining[0].id;
    const next: FairSplitData = {
      ...data,
      participants: remaining,
      expenses: data.expenses.map((e) =>
        e.paidById === id ? { ...e, paidById: fallbackId } : e
      ),
    };
    if (expPaidBy === id) setExpPaidBy(fallbackId);
    persistSplit(next, 0);
  };

  const handleAddExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const title = expTitle.trim();
    const amount = parseCurrencyInput(expAmount);
    if (!title) {
      showAlert("Informe o nome da despesa.", { variant: "warning" });
      return;
    }
    if (!amount || amount <= 0) {
      showAlert("Informe um valor válido.", { variant: "warning" });
      return;
    }

    const paidById = data.participants.some((p) => p.id === expPaidBy)
      ? expPaidBy
      : data.participants[0]?.id || "p-1";

    const next: FairSplitData = {
      ...data,
      expenses: [
        {
          id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          title,
          amount,
          paidById,
        },
        ...data.expenses,
      ],
    };
    setExpTitle("");
    setExpAmount("");
    persistSplit(next, 0);
  };

  const handleDeleteExpense = (id: string) => {
    const next: FairSplitData = {
      ...data,
      expenses: data.expenses.filter((e) => e.id !== id),
    };
    persistSplit(next, 0);
  };

  const handleCopyWhatsapp = async () => {
    try {
      await navigator.clipboard.writeText(calc.whatsappSummary);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      showAlert("Não foi possível copiar para a área de transferência.", {
        variant: "warning",
      });
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#09090b] px-4 py-6 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto pb-12 space-y-6">
        {/* Cabeçalho */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-zinc-50">
              Divisão Justa
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 mt-0.5">
              Divida contas da casa ou casal de forma proporcional à renda ou
              50/50 — com acerto pronto para copiar no WhatsApp.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            {saving && (
              <span className="text-xs text-slate-400 inline-flex items-center gap-1 mr-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Salvando...
              </span>
            )}
            <button
              type="button"
              onClick={handleCopyWhatsapp}
              disabled={data.expenses.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-xs font-medium transition-colors cursor-pointer disabled:opacity-40"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-600" />
                  <span>Copiado pro WhatsApp!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copiar resumo</span>
                </>
              )}
            </button>
          </div>
        </div>

        {loading ? (
          <div className="py-24 flex flex-col items-center justify-center gap-2 text-slate-400 dark:text-zinc-500 text-xs">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>Carregando Divisão Justa...</span>
          </div>
        ) : (
          <>
            {/* Modo de divisão + 3 KPIs */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl px-4 py-3">
              <div className="flex items-center gap-2">
                <Scale className="w-4 h-4 text-slate-500 dark:text-zinc-400 shrink-0" />
                <span className="text-xs font-semibold text-slate-800 dark:text-zinc-100">
                  Regra de divisão
                </span>
              </div>

              <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.08] rounded-lg text-xs self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() =>
                    persistSplit({ ...data, mode: "proportional" }, 0)
                  }
                  className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                    data.mode === "proportional"
                      ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-50 shadow-2xs"
                      : "text-slate-600 dark:text-zinc-400"
                  }`}
                >
                  Proporcional à renda
                </button>
                <button
                  type="button"
                  onClick={() => persistSplit({ ...data, mode: "equal" }, 0)}
                  className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                    data.mode === "equal"
                      ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-50 shadow-2xs"
                      : "text-slate-600 dark:text-zinc-400"
                  }`}
                >
                  Igual (50/50)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 flex flex-col">
                <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                  Total das contas
                </span>
                <p className="text-2xl font-semibold text-slate-900 dark:text-zinc-50 tracking-tight mt-2">
                  <CurrencyValue value={calc.totalExpenses} />
                </p>
                <div className="mt-auto pt-3">
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    {data.expenses.length}{" "}
                    {data.expenses.length === 1
                      ? "despesa lançada"
                      : "despesas lançadas"}
                  </p>
                </div>
              </div>

              <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 flex flex-col">
                <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                  Renda combinada
                </span>
                <p className="text-2xl font-semibold text-emerald-600 dark:text-emerald-400 tracking-tight mt-2">
                  <CurrencyValue value={calc.totalIncome} />
                </p>
                <div className="mt-auto pt-3">
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    {data.participants.length} participantes
                  </p>
                </div>
              </div>

              <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 flex flex-col">
                <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                  Comprometimento conjunto
                </span>
                <p className="text-2xl font-semibold text-slate-900 dark:text-zinc-50 tracking-tight tabular-nums mt-2">
                  {calc.totalIncome > 0
                    ? `${((calc.totalExpenses / calc.totalIncome) * 100)
                        .toFixed(1)
                        .replace(".", ",")}%`
                    : "—"}
                </p>
                <div className="mt-auto pt-3">
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    Das rendas somadas da casa
                  </p>
                </div>
              </div>
            </div>

            {/* Resultado do Acerto Final */}
            {data.expenses.length > 0 && (
              <div className="bg-emerald-50/75 dark:bg-emerald-950/25 border border-emerald-200/80 dark:border-emerald-500/30 rounded-xl p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <h2 className="text-sm font-semibold text-emerald-950 dark:text-emerald-100">
                    Acerto do mês (
                    {data.mode === "proportional"
                      ? "Proporcional à renda"
                      : "Divisão 50/50"}
                    )
                  </h2>
                </div>

                {calc.transfers.length === 0 ? (
                  <p className="text-xs text-emerald-800 dark:text-emerald-200">
                    Tudo já está 100% equilibrado — ninguém precisa transferir
                    nada!
                  </p>
                ) : (
                  <div className="space-y-2">
                    {calc.transfers.map((t, idx) => (
                      <div
                        key={idx}
                        className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-white/90 dark:bg-zinc-900/80 border border-emerald-200/70 dark:border-emerald-500/25 text-xs"
                      >
                        <div className="flex items-center gap-1.5 font-medium text-slate-800 dark:text-zinc-100 flex-wrap">
                          <span className="font-semibold">{t.fromName}</span>
                          <span className="text-slate-500 dark:text-zinc-400 font-normal">
                            transfere para
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span className="font-semibold">{t.toName}</span>
                        </div>
                        <span className="text-sm font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                          <CurrencyValue value={t.amount} />
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Como funciona o cálculo (colapsável para manter a tela limpa) */}
            <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl overflow-hidden">
              <button
                type="button"
                onClick={() => setShowHowItWorks((v) => !v)}
                className="w-full px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-zinc-800/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Lightbulb className="w-4 h-4 text-amber-500 shrink-0" />
                  <span className="text-xs font-semibold text-slate-800 dark:text-zinc-100">
                    Como funciona o cálculo da parte justa e do acerto do mês?
                  </span>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                    showHowItWorks ? "rotate-180" : ""
                  }`}
                />
              </button>

              {showHowItWorks && (
                <div className="px-4 sm:px-5 pb-4 pt-3 border-t border-slate-100 dark:border-white/[0.06] space-y-3 text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
                  <ol className="space-y-2 list-decimal pl-4">
                    <li>
                      <strong className="text-slate-800 dark:text-zinc-100">
                        Proporção da renda:
                      </strong>{" "}
                      somamos a renda de todos e descobrimos qual percentual da
                      renda da casa vem de cada pessoa (
                      <span className="font-mono text-[11px]">
                        Renda da pessoa ÷ Renda combinada
                      </span>
                      ).
                    </li>
                    <li>
                      <strong className="text-slate-800 dark:text-zinc-100">
                        Parte justa (Cota):
                      </strong>{" "}
                      aplicamos esse mesmo percentual sobre o total das despesas
                      da casa. Assim, todos comprometem exatamente a{" "}
                      <strong>mesma fatia do próprio salário</strong>
                      {calc.totalIncome > 0 && calc.totalExpenses > 0 && (
                        <>
                          {" "}
                          (no seu cenário atual:{" "}
                          <strong className="text-emerald-600 dark:text-emerald-400">
                            {((calc.totalExpenses / calc.totalIncome) * 100)
                              .toFixed(1)
                              .replace(".", ",")}
                            %
                          </strong>{" "}
                          do salário de cada um)
                        </>
                      )}
                      .
                    </li>
                    <li>
                      <strong className="text-slate-800 dark:text-zinc-100">
                        Acerto do mês:
                      </strong>{" "}
                      comparamos a parte justa com o que cada um já pagou. Quem
                      pagou menos que sua cota transfere a diferença (ex.: via
                      Pix) para quem pagou a mais — deixando tudo empatado.
                    </li>
                  </ol>
                  <p className="text-[11px] text-slate-400 dark:text-zinc-500">
                    Prefere dividir meio a meio independente do salário? Basta
                    trocar para <strong>Igual (50/50)</strong> no topo.
                  </p>
                </div>
              )}
            </div>

            {/* Participantes e Rendas */}
            <section className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-slate-500 dark:text-zinc-400" />
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                    Participantes e rendas mensais
                  </h2>
                </div>

                {data.participants.length < 10 && (
                  <button
                    type="button"
                    onClick={handleAddParticipant}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Adicionar pessoa</span>
                  </button>
                )}
              </div>

              <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {calc.breakdowns.map((b) => (
                  <div
                    key={b.id}
                    className="py-3 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center"
                  >
                    <div className="sm:col-span-4">
                      <input
                        type="text"
                        value={b.name}
                        onChange={(e) => {
                          const name = e.target.value.slice(0, 50);
                          persistSplit(
                            {
                              ...data,
                              participants: data.participants.map((p) =>
                                p.id === b.id ? { ...p, name } : p
                              ),
                            },
                            500
                          );
                        }}
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-zinc-950 text-xs font-medium text-slate-900 dark:text-zinc-100"
                      />
                    </div>

                    <div className="sm:col-span-3">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={incomeDrafts[b.id] ?? ""}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/[^0-9.,]/g, "");
                          setIncomeDrafts((prev) => ({ ...prev, [b.id]: raw }));
                          const val = parseCurrencyInput(raw);
                          persistSplit(
                            {
                              ...data,
                              participants: data.participants.map((p) =>
                                p.id === b.id ? { ...p, monthlyIncome: val } : p
                              ),
                            },
                            500
                          );
                        }}
                        placeholder="Renda mensal (R$)"
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-zinc-950 text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100"
                      />
                    </div>

                    <div className="sm:col-span-4 text-xs tabular-nums space-y-0.5">
                      <div className="flex items-center justify-between text-slate-700 dark:text-zinc-200">
                        <span>Cota ({b.sharePct}%):</span>
                        <strong>
                          <CurrencyValue value={b.activeShare} />
                        </strong>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-400 dark:text-zinc-500">
                        <span>Já pagou:</span>
                        <span>
                          <CurrencyValue value={b.totalPaid} />
                        </span>
                      </div>
                    </div>

                    <div className="sm:col-span-1 flex justify-end">
                      {data.participants.length > 2 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveParticipant(b.id)}
                          title="Remover participante"
                          className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Despesas compartilhadas */}
            <section className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 space-y-4">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                Despesas compartilhadas do mês
              </h2>

              <form
                onSubmit={handleAddExpense}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
              >
                <div className="sm:col-span-5 space-y-1">
                  <label className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
                    Descrição
                  </label>
                  <input
                    type="text"
                    required
                    value={expTitle}
                    onChange={(e) => setExpTitle(e.target.value)}
                    placeholder="Ex: Aluguel, Supermercado, Internet..."
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-zinc-950 text-xs text-slate-900 dark:text-zinc-100"
                  />
                </div>

                <div className="sm:col-span-2 space-y-1">
                  <label className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
                    Valor (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    value={expAmount}
                    onChange={(e) =>
                      setExpAmount(e.target.value.replace(/[^0-9.,]/g, ""))
                    }
                    placeholder="Ex: 1.500"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-zinc-950 text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100"
                  />
                </div>

                <div className="sm:col-span-3 space-y-1">
                  <label className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
                    Quem pagou?
                  </label>
                  <select
                    value={expPaidBy}
                    onChange={(e) => setExpPaidBy(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-zinc-950 text-xs text-slate-900 dark:text-zinc-100 cursor-pointer"
                  >
                    {data.participants.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    className="w-full h-9 px-3 rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Lançar</span>
                  </button>
                </div>
              </form>

              {data.expenses.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400 dark:text-zinc-500 border border-dashed border-slate-200 dark:border-white/[0.08] rounded-lg">
                  Nenhuma despesa compartilhada ainda. Lance aluguel, mercado ou
                  contas da casa acima.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-white/[0.06] border border-slate-200/80 dark:border-white/[0.06] rounded-lg overflow-hidden">
                  {data.expenses.map((exp) => {
                    const payer = data.participants.find(
                      (p) => p.id === exp.paidById
                    );
                    return (
                      <div
                        key={exp.id}
                        className="px-4 py-2.5 flex items-center justify-between gap-3 bg-white dark:bg-zinc-950/40 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-medium text-slate-900 dark:text-zinc-100 block truncate">
                            {exp.title}
                          </span>
                          <span className="text-[11px] text-slate-400 dark:text-zinc-500">
                            Pago por {payer?.name || "Participante"}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">
                            <CurrencyValue value={exp.amount} />
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteExpense(exp.id)}
                            title="Remover despesa"
                            className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
