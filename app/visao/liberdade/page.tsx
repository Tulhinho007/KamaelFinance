"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  Flame,
  CalendarCheck2,
  CreditCard,
  Plus,
  Trash2,
  Pencil,
  Loader2,
  TrendingDown,
  Sparkles,
  CheckCircle2,
  X,
  Lightbulb,
  ChevronDown,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import {
  simulateDebtStrategy,
  type DebtUnifiedItem,
  type ExtraDebtItem,
  type FinancialVisionSnapshot,
} from "@/lib/financial-vision-types";
import { parseCurrencyInput } from "@/lib/constants";
import { CurrencyValue } from "@/components/currency-value";
import { usePrivacyMode } from "@/components/privacy-context";
import { useModal } from "@/components/ui/custom-dialog-provider";

const QUICK_EXTRAS = [0, 100, 200, 500, 1000];

function formatBRL(v: number): string {
  return (v || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

export default function DiaDaLiberdadePage() {
  const { isPrivate } = usePrivacyMode();
  const { showAlert, showConfirm } = useModal();

  const [snapshot, setSnapshot] = useState<FinancialVisionSnapshot | null>(null);
  const [extraDebts, setExtraDebts] = useState<ExtraDebtItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);

  // Controles do simulador Bola de Neve vs Avalanche
  const [strategy, setStrategy] = useState<"snowball" | "avalanche">("snowball");
  const [extraMonthlyInput, setExtraMonthlyInput] = useState<string>("0");
  const [showHowItWorks, setShowHowItWorks] = useState<boolean>(false);

  // Modal Adicionar / Editar Dívida Extra
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formTitle, setFormTitle] = useState<string>("");
  const [formBalance, setFormBalance] = useState<string>("");
  const [formMonthly, setFormMonthly] = useState<string>("");
  const [formInterest, setFormInterest] = useState<string>("0");

  useEffect(() => {
    document.title = "Dia da Liberdade | Kamael Finance";
    let active = true;

    fetch("/api/visao-financeira", { cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw new Error("Falha ao carregar dados");
        return r.json();
      })
      .then((data: FinancialVisionSnapshot) => {
        if (!active) return;
        setSnapshot(data);
        setExtraDebts(data.extraDebts || []);
      })
      .catch((err) => {
        console.error("Erro ao carregar Dia da Liberdade:", err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const persistExtraDebts = async (nextList: ExtraDebtItem[]) => {
    setExtraDebts(nextList);
    setSaving(true);
    try {
      const res = await fetch("/api/visao-financeira", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "extra_debts", extraDebts: nextList }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        showAlert(data?.error || "Não foi possível salvar a dívida.", {
          variant: "error",
        });
      }
    } catch {
      showAlert("Erro ao sincronizar dívidas.", { variant: "error" });
    } finally {
      setSaving(false);
    }
  };

  const openCreateModal = () => {
    setEditingId(null);
    setFormTitle("");
    setFormBalance("");
    setFormMonthly("");
    setFormInterest("0");
    setModalOpen(true);
  };

  const openEditModal = (d: ExtraDebtItem) => {
    setEditingId(d.id);
    setFormTitle(d.title);
    setFormBalance(
      d.remainingBalance.toLocaleString("pt-BR", {
        minimumFractionDigits: Number.isInteger(d.remainingBalance) ? 0 : 2,
        maximumFractionDigits: 2,
      })
    );
    setFormMonthly(
      d.monthlyPayment.toLocaleString("pt-BR", {
        minimumFractionDigits: Number.isInteger(d.monthlyPayment) ? 0 : 2,
        maximumFractionDigits: 2,
      })
    );
    setFormInterest(String(d.monthlyInterestRate).replace(".", ","));
    setModalOpen(true);
  };

  const handleSubmitDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = formTitle.trim();
    const remainingBalance = parseCurrencyInput(formBalance);
    const monthlyPayment = parseCurrencyInput(formMonthly);
    const monthlyInterestRate = Math.max(
      0,
      Math.min(50, parseCurrencyInput(formInterest))
    );

    if (!title) {
      showAlert("Informe o nome da dívida ou empréstimo.", {
        variant: "warning",
      });
      return;
    }
    if (!remainingBalance || remainingBalance <= 0) {
      showAlert("Informe o saldo restante válido.", { variant: "warning" });
      return;
    }
    if (!monthlyPayment || monthlyPayment <= 0) {
      showAlert("Informe o valor da parcela mensal.", { variant: "warning" });
      return;
    }

    if (editingId) {
      const next = extraDebts.map((d) =>
        d.id === editingId
          ? {
              ...d,
              title,
              remainingBalance,
              monthlyPayment: Math.min(remainingBalance, monthlyPayment),
              monthlyInterestRate,
            }
          : d
      );
      setModalOpen(false);
      await persistExtraDebts(next);
    } else {
      const created: ExtraDebtItem = {
        id: `debt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title,
        remainingBalance,
        monthlyPayment: Math.min(remainingBalance, monthlyPayment),
        monthlyInterestRate,
        createdAt: new Date().toISOString(),
      };
      setModalOpen(false);
      await persistExtraDebts([created, ...extraDebts]);
    }
  };

  const handleDeleteDebt = async (d: ExtraDebtItem) => {
    const ok = await showConfirm(`Excluir "${d.title}" da sua lista?`, {
      title: "Remover dívida",
      variant: "danger",
      confirmText: "Excluir",
    });
    if (!ok) return;
    await persistExtraDebts(extraDebts.filter((item) => item.id !== d.id));
  };

  const now = new Date();
  const startYear = now.getFullYear();
  const startMonth = now.getMonth() + 1;

  // Unifica parcelamentos reais dos cartões + dívidas extras cadastradas
  const unifiedItems = useMemo<DebtUnifiedItem[]>(() => {
    const cardItems: DebtUnifiedItem[] = (snapshot?.activeInstallments || []).map(
      (inst) => ({
        id: inst.groupKey,
        title: inst.description,
        source: "card_installment",
        cardName: inst.cardName,
        remainingBalance: inst.remainingTotal,
        monthlyPayment: inst.monthlyAmount,
        monthlyInterestRate: 0,
        remainingMonthsBaseline: inst.remainingInstallments,
      })
    );

    const extraItems: DebtUnifiedItem[] = extraDebts.map((d) => ({
      id: d.id,
      title: d.title,
      source: "extra_debt",
      remainingBalance: d.remainingBalance,
      monthlyPayment: d.monthlyPayment,
      monthlyInterestRate: d.monthlyInterestRate,
      remainingMonthsBaseline: Math.ceil(
        d.remainingBalance / Math.max(1, d.monthlyPayment)
      ),
    }));

    return [...cardItems, ...extraItems];
  }, [snapshot, extraDebts]);

  const parsedExtra = Math.max(0, parseCurrencyInput(extraMonthlyInput));

  // Ritmo atual (sem aporte extra) vs. Estratégia escolhida com aporte extra
  const baselineResult = useMemo(
    () =>
      simulateDebtStrategy(unifiedItems, 0, "snowball", startYear, startMonth),
    [unifiedItems, startYear, startMonth]
  );

  const strategyResult = useMemo(
    () =>
      simulateDebtStrategy(
        unifiedItems,
        parsedExtra,
        strategy,
        startYear,
        startMonth
      ),
    [unifiedItems, parsedExtra, strategy, startYear, startMonth]
  );

  const totalRemaining = useMemo(
    () =>
      Number(
        unifiedItems
          .reduce((s, item) => s + item.remainingBalance, 0)
          .toFixed(2)
      ),
    [unifiedItems]
  );

  const totalMonthlyWeight = useMemo(
    () =>
      Number(
        unifiedItems
          .reduce((s, item) => s + item.monthlyPayment, 0)
          .toFixed(2)
      ),
    [unifiedItems]
  );

  // Próximo alívio mensal (primeiro compromisso que termina no ritmo atual)
  const nextRelief = useMemo(() => {
    if (baselineResult.payoffOrder.length === 0) return null;
    const first = baselineResult.payoffOrder[0];
    const obj = unifiedItems.find((i) => i.id === first.id);
    return {
      title: first.title,
      label: first.labelPaidOff,
      monthlyFreed: obj?.monthlyPayment || 0,
    };
  }, [baselineResult, unifiedItems]);

  // Dados combinados para o gráfico (ritmo atual vs. com aporte extra)
  const chartData = useMemo(() => {
    const maxLen = Math.max(
      baselineResult.monthlyWeightCurve.length,
      strategyResult.monthlyWeightCurve.length
    );
    return Array.from({ length: maxLen }, (_, idx) => {
      const basePt = baselineResult.monthlyWeightCurve[idx];
      const stratPt = strategyResult.monthlyWeightCurve[idx];
      return {
        label: basePt?.label || stratPt?.label || "",
        shortLabel: basePt?.shortLabel || stratPt?.shortLabel || "",
        atual: basePt ? basePt.remainingTotal : 0,
        acelerado: stratPt ? stratPt.remainingTotal : 0,
      };
    });
  }, [baselineResult, strategyResult]);

  const monthsSaved = Math.max(
    0,
    baselineResult.monthsToFreedom - strategyResult.monthsToFreedom
  );
  const interestSaved = Number(
    Math.max(
      0,
      baselineResult.totalInterestPaid - strategyResult.totalInterestPaid
    ).toFixed(2)
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#09090b] px-4 py-6 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto pb-12 space-y-6">
        {/* Cabeçalho */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-zinc-50">
              Dia da Liberdade
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 mt-0.5">
              Veja exatamente quando seus parcelamentos e dívidas terminam e
              quanto de renda volta pro seu bolso mês a mês.
            </p>
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-xs font-medium transition-colors cursor-pointer self-start sm:self-auto shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Adicionar dívida / empréstimo</span>
          </button>
        </div>

        {loading ? (
          <div className="py-24 flex flex-col items-center justify-center gap-2 text-slate-400 dark:text-zinc-500 text-xs">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>Mapeando seus parcelamentos e dívidas...</span>
          </div>
        ) : unifiedItems.length === 0 ? (
          <div className="bg-white dark:bg-zinc-900/70 border border-dashed border-slate-200 dark:border-white/[0.1] rounded-xl p-12 text-center space-y-3">
            <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
              Parabéns! Você está livre de parcelamentos e dívidas!
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400 max-w-md mx-auto">
              Não encontramos compras parceladas futuras nos seus cartões nem
              dívidas cadastradas. Se tiver algum empréstimo ou financiamento
              fora dos cartões, adicione acima para traçar seu plano de quitação.
            </p>
          </div>
        ) : (
          <>
            {/* 4 KPIs Alinhados */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 flex flex-col">
                <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                  Total restante
                </span>
                <p className="text-2xl font-semibold text-slate-900 dark:text-zinc-50 tracking-tight mt-2">
                  <CurrencyValue value={totalRemaining} />
                </p>
                <div className="mt-auto pt-3">
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    {unifiedItems.length}{" "}
                    {unifiedItems.length === 1
                      ? "compromisso ativo"
                      : "compromissos ativos"}
                  </p>
                </div>
              </div>

              <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 flex flex-col">
                <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                  Peso mensal hoje
                </span>
                <p className="text-2xl font-semibold text-rose-600 dark:text-rose-400 tracking-tight mt-2">
                  <CurrencyValue value={totalMonthlyWeight} />
                </p>
                <div className="mt-auto pt-3">
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    Soma das parcelas ativas por mês
                  </p>
                </div>
              </div>

              <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 flex flex-col">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                    Data da Liberdade
                  </span>
                  <CalendarCheck2 className="w-4 h-4 text-emerald-500" />
                </div>
                <p className="text-2xl font-semibold text-emerald-600 dark:text-emerald-400 tracking-tight mt-2">
                  {strategyResult.freedomLabel}
                </p>
                <div className="mt-auto pt-3">
                  <p className="text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                    Em {strategyResult.monthsToFreedom}{" "}
                    {strategyResult.monthsToFreedom === 1 ? "mês" : "meses"}
                    {monthsSaved > 0 && (
                      <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                        {" "}
                        (-{monthsSaved}{" "}
                        {monthsSaved === 1 ? "mês" : "meses"}!)
                      </span>
                    )}
                  </p>
                </div>
              </div>

              <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 flex flex-col">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                    Próximo alívio mensal
                  </span>
                  <Sparkles className="w-4 h-4 text-amber-500" />
                </div>
                <p className="text-2xl font-semibold text-emerald-600 dark:text-emerald-400 tracking-tight mt-2">
                  {nextRelief ? (
                    <>
                      +<CurrencyValue value={nextRelief.monthlyFreed} />
                    </>
                  ) : (
                    "—"
                  )}
                </p>
                <div className="mt-auto pt-3">
                  <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">
                    {nextRelief
                      ? `Em ${nextRelief.label} (${nextRelief.title})`
                      : "Sem alívio previsto"}
                  </p>
                </div>
              </div>
            </div>

            {/* Como funciona o Dia da Liberdade (colapsável) */}
            <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl overflow-hidden">
              <button
                type="button"
                onClick={() => setShowHowItWorks((v) => !v)}
                className="w-full px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-zinc-800/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Lightbulb className="w-4 h-4 text-amber-500 shrink-0" />
                  <span className="text-xs font-semibold text-slate-800 dark:text-zinc-100">
                    Como funcionam os dados e o simulador desta página?
                  </span>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                    showHowItWorks ? "rotate-180" : ""
                  }`}
                />
              </button>

              {showHowItWorks && (
                <div className="px-4 sm:px-5 pb-4 pt-3 border-t border-slate-100 dark:border-white/[0.06] space-y-2.5 text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
                  <ul className="space-y-1.5 list-disc pl-4">
                    <li>
                      <strong className="text-slate-800 dark:text-zinc-100">
                        De onde vêm os números:
                      </strong>{" "}
                      o sistema puxa automaticamente todos os{" "}
                      <strong>parcelamentos futuros dos seus cartões de crédito</strong>{" "}
                      (que ainda não venceram nem foram pagos) e soma com os{" "}
                      <strong>empréstimos ou dívidas extras</strong> que você
                      cadastrar no botão <em>+ Adicionar dívida / empréstimo</em>.
                    </li>
                    <li>
                      <strong className="text-slate-800 dark:text-zinc-100">
                        Data da Liberdade e Próximo alívio:
                      </strong>{" "}
                      mostra o mês exato em que todas as suas parcelas terminam
                      e qual é a próxima parcela que vai acabar — revelando
                      quanto de renda mensal volta a ficar livre no seu bolso.
                    </li>
                    <li>
                      <strong className="text-slate-800 dark:text-zinc-100">
                        Bola de Neve (menor saldo primeiro):
                      </strong>{" "}
                      direciona o valor extra + o dinheiro das parcelas que vão
                      acabando para quitar primeiro a menor dívida, gerando
                      vitórias rápidas e motivação.
                    </li>
                    <li>
                      <strong className="text-slate-800 dark:text-zinc-100">
                        Avalanche (maior juro primeiro):
                      </strong>{" "}
                      foca primeiro na dívida com a maior taxa de juros mensal,
                      gerando a maior economia possível em juros no total.
                    </li>
                  </ul>
                  <p className="text-[11px] text-slate-400 dark:text-zinc-500">
                    O simulador abaixo é 100% visual e não altera suas faturas
                    nem seus lançamentos reais.
                  </p>
                </div>
              )}
            </div>

            {/* Simulador Bola de Neve vs. Avalanche */}
            <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-white/[0.06]">
                <div className="space-y-1">
                  <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
                    <Flame className="w-4 h-4 text-amber-500" />
                    <span>Simulador de Aceleração (Bola de Neve vs. Avalanche)</span>
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    Simule colocar um valor extra por mês e veja quantos meses e
                    juros você economiza até zerar tudo.
                  </p>
                </div>

                <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.08] rounded-lg text-xs self-start lg:self-auto shrink-0">
                  <button
                    type="button"
                    onClick={() => setStrategy("snowball")}
                    className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                      strategy === "snowball"
                        ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-50 shadow-2xs"
                        : "text-slate-600 dark:text-zinc-400"
                    }`}
                  >
                    Bola de Neve (menor saldo)
                  </button>
                  <button
                    type="button"
                    onClick={() => setStrategy("avalanche")}
                    className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                      strategy === "avalanche"
                        ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-50 shadow-2xs"
                        : "text-slate-600 dark:text-zinc-400"
                    }`}
                  >
                    Avalanche (maior juro)
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-slate-600 dark:text-zinc-400 block">
                    Quanto consegue colocar a mais por mês?
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {QUICK_EXTRAS.map((val) => {
                      const active = parsedExtra === val;
                      return (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setExtraMonthlyInput(String(val))}
                          className={`px-2.5 py-1.5 rounded-md text-xs font-medium border tabular-nums transition-colors cursor-pointer ${
                            active
                              ? "bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100"
                              : "bg-slate-50 hover:bg-slate-100 dark:bg-zinc-950/60 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-white/[0.08]"
                          }`}
                        >
                          {val === 0 ? "Ritmo atual" : `+R$ ${val.toLocaleString("pt-BR")}`}
                        </button>
                      );
                    })}
                    <div className="relative w-36">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                        +R$
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={extraMonthlyInput}
                        onChange={(e) =>
                          setExtraMonthlyInput(
                            e.target.value.replace(/[^0-9.,]/g, "")
                          )
                        }
                        className="w-full h-8 pl-9 pr-2.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-950 text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100"
                      />
                    </div>
                  </div>
                </div>

                {(monthsSaved > 0 || interestSaved > 0) && (
                  <div className="px-4 py-2.5 rounded-lg bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-500/30 text-xs text-emerald-900 dark:text-emerald-200">
                    Você antecipa a liberdade em{" "}
                    <strong>
                      {monthsSaved} {monthsSaved === 1 ? "mês" : "meses"}
                    </strong>
                    {interestSaved > 0 && (
                      <>
                        {" "}
                        e economiza{" "}
                        <strong className="tabular-nums">
                          {isPrivate ? "R$ •••••" : formatBRL(interestSaved)}
                        </strong>{" "}
                        em juros
                      </>
                    )}
                    !
                  </div>
                )}
              </div>

              {/* Gráfico de Queda do Saldo Devedor */}
              {chartData.length > 0 && (
                <div className="h-60 w-full pt-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={chartData}
                      margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke="rgba(148,163,184,0.18)"
                      />
                      <XAxis
                        dataKey="shortLabel"
                        tick={{ fontSize: 11, fill: "#94a3b8" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: "#94a3b8" }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(v) =>
                          isPrivate
                            ? "•••"
                            : `R$ ${v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v}`
                        }
                      />
                      <Tooltip
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const row = payload[0].payload;
                          return (
                            <div className="bg-zinc-950 text-zinc-100 border border-white/10 rounded-lg px-3 py-2 text-xs shadow-lg space-y-1">
                              <p className="font-semibold">{row.label}</p>
                              <p className="text-zinc-400 tabular-nums">
                                Ritmo atual:{" "}
                                {isPrivate ? "R$ •••••" : formatBRL(row.atual)}
                              </p>
                              {parsedExtra > 0 && (
                                <p className="text-emerald-400 font-semibold tabular-nums">
                                  Com +
                                  {isPrivate ? "R$ •••" : formatBRL(parsedExtra)}
                                  /mês:{" "}
                                  {isPrivate
                                    ? "R$ •••••"
                                    : formatBRL(row.acelerado)}
                                </p>
                              )}
                            </div>
                          );
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="atual"
                        name="Ritmo atual"
                        stroke="#94a3b8"
                        fill="#94a3b8"
                        fillOpacity={0.14}
                        strokeWidth={2}
                      />
                      {parsedExtra > 0 && (
                        <Area
                          type="monotone"
                          dataKey="acelerado"
                          name="Acelerado"
                          stroke="#10b981"
                          fill="#10b981"
                          fillOpacity={0.2}
                          strokeWidth={2}
                        />
                      )}
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}

              {/* Ordem sugerida de quitação */}
              {strategyResult.payoffOrder.length > 0 && (
                <div className="pt-3 border-t border-slate-100 dark:border-white/[0.06] space-y-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-zinc-200 flex items-center gap-1.5">
                    <TrendingDown className="w-3.5 h-3.5 text-emerald-500" />
                    <span>
                      Ordem de quitação ({strategy === "snowball" ? "Bola de Neve" : "Avalanche"})
                    </span>
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {strategyResult.payoffOrder.slice(0, 6).map((item, idx) => (
                      <div
                        key={item.id}
                        className="px-3 py-2 rounded-lg bg-slate-50/80 dark:bg-zinc-950/60 border border-slate-200/70 dark:border-white/[0.06] flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-5 h-5 rounded-full bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-[10px] font-bold flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <span className="font-medium text-slate-800 dark:text-zinc-200 truncate">
                            {item.title}
                          </span>
                        </div>
                        <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 shrink-0 tabular-nums">
                          {item.labelPaidOff}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Lista 1: Parcelamentos ativos puxados dos cartões */}
            {(snapshot?.activeInstallments || []).length > 0 && (
              <section className="space-y-2">
                <div className="flex items-center justify-between px-0.5">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400 flex items-center gap-1.5">
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>
                      Parcelamentos nos cartões (automático ·{" "}
                      {snapshot?.activeInstallments.length})
                    </span>
                  </h2>
                </div>
                <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl divide-y divide-slate-100 dark:divide-white/[0.06] overflow-hidden">
                  {(snapshot?.activeInstallments || []).map((inst) => (
                    <div
                      key={inst.groupKey}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-medium text-slate-900 dark:text-zinc-100 truncate">
                            {inst.description}
                          </span>
                          <span className="text-[11px] text-slate-400 dark:text-zinc-500">
                            · {inst.cardName}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-zinc-400 tabular-nums mt-0.5">
                          Faltam {inst.remainingInstallments} de{" "}
                          {inst.totalInstallments} parcelas · Termina em{" "}
                          <strong className="font-medium text-emerald-600 dark:text-emerald-400">
                            {inst.endsLabel}
                          </strong>
                        </p>
                      </div>

                      <div className="flex items-center gap-4 tabular-nums shrink-0">
                        <div className="text-right">
                          <span className="text-[11px] text-slate-400 dark:text-zinc-500 block">
                            Parcela
                          </span>
                          <span className="text-xs font-semibold text-slate-800 dark:text-zinc-200">
                            <CurrencyValue value={inst.monthlyAmount} />/mês
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-[11px] text-slate-400 dark:text-zinc-500 block">
                            Restante
                          </span>
                          <span className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                            <CurrencyValue value={inst.remainingTotal} />
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Lista 2: Dívidas / Empréstimos extras cadastrados */}
            {extraDebts.length > 0 && (
              <section className="space-y-2">
                <div className="flex items-center justify-between px-0.5">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                    Empréstimos e dívidas extras ({extraDebts.length})
                  </h2>
                  {saving && (
                    <span className="text-[11px] text-slate-400 inline-flex items-center gap-1">
                      <Loader2 className="w-3 h-3 animate-spin" /> Salvando...
                    </span>
                  )}
                </div>
                <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl divide-y divide-slate-100 dark:divide-white/[0.06] overflow-hidden">
                  {extraDebts.map((d) => (
                    <div
                      key={d.id}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <span className="text-sm font-medium text-slate-900 dark:text-zinc-100 block truncate">
                          {d.title}
                        </span>
                        <p className="text-xs text-slate-500 dark:text-zinc-400 tabular-nums mt-0.5">
                          Parcela:{" "}
                          <CurrencyValue value={d.monthlyPayment} />/mês
                          {d.monthlyInterestRate > 0
                            ? ` · Juros: ${String(d.monthlyInterestRate).replace(".", ",")}% a.m.`
                            : " · Sem juros"}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs font-semibold text-slate-900 dark:text-zinc-100 tabular-nums mr-1">
                          <CurrencyValue value={d.remainingBalance} />
                        </span>
                        <button
                          type="button"
                          onClick={() => openEditModal(d)}
                          title="Editar dívida"
                          className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 hover:bg-slate-100 dark:text-zinc-500 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteDebt(d)}
                          title="Excluir dívida"
                          className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:text-zinc-500 dark:hover:text-rose-400 dark:hover:bg-rose-950/40 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>

      {/* Modal Adicionar / Editar Dívida Extra */}
      {modalOpen && (
        <div
          onClick={() => setModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl w-full max-w-md p-5 sm:p-6 space-y-4 text-slate-900 dark:text-zinc-100"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.08]">
              <h3 className="text-base font-semibold">
                {editingId
                  ? "Editar dívida / empréstimo"
                  : "Adicionar dívida / empréstimo"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitDebt} className="space-y-3.5">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block">
                  Descrição
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="Ex: Empréstimo banco, Financiamento moto..."
                  className="w-full rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block">
                    Saldo restante (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    value={formBalance}
                    onChange={(e) =>
                      setFormBalance(e.target.value.replace(/[^0-9.,]/g, ""))
                    }
                    placeholder="Ex: 4.500,00"
                    className="w-full rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block">
                    Parcela mensal (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    value={formMonthly}
                    onChange={(e) =>
                      setFormMonthly(e.target.value.replace(/[^0-9.,]/g, ""))
                    }
                    placeholder="Ex: 380,00"
                    className="w-full rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700 dark:text-zinc-300 block">
                  Juros mensal (% a.m., opcional)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={formInterest}
                  onChange={(e) =>
                    setFormInterest(e.target.value.replace(/[^0-9.,]/g, ""))
                  }
                  placeholder="Ex: 2,5 (ou 0 se sem juros)"
                  className="w-full rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-600 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-xs font-medium cursor-pointer"
                >
                  {editingId ? "Salvar" : "Adicionar"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
