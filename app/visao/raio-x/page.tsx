"use client";

import React, { useState, useEffect } from "react";
import {
  Flame,
  Calendar,
  Lightbulb,
  Repeat,
  Loader2,
  ShieldCheck,
  AlertTriangle,
  Percent,
  ChevronDown,
} from "lucide-react";
import type { FinancialVisionSnapshot } from "@/lib/financial-vision-types";
import { CurrencyValue } from "@/components/currency-value";
import { usePrivacyMode } from "@/components/privacy-context";

function formatBRL(v: number): string {
  return (v || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

export default function RaioXVazamentosPage() {
  const { isPrivate } = usePrivacyMode();
  const [snapshot, setSnapshot] = useState<FinancialVisionSnapshot | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [showHowItWorks, setShowHowItWorks] = useState<boolean>(false);

  useEffect(() => {
    document.title = "Raio-X de Vazamentos | Kamael Finance";
    let active = true;

    fetch("/api/visao-financeira", { cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw new Error("Falha ao carregar Raio-X");
        return r.json();
      })
      .then((data: FinancialVisionSnapshot) => {
        if (active) setSnapshot(data);
      })
      .catch((err) => {
        console.error("Erro ao carregar Raio-X:", err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const raioX = snapshot?.raioX;
  const maxDayTotal = Math.max(
    1,
    ...(raioX?.weekdayHeatmap.map((d) => d.total) || [1])
  );

  const scoreColor =
    !raioX
      ? "text-slate-900 dark:text-zinc-50"
      : raioX.healthScore >= 80
      ? "text-emerald-600 dark:text-emerald-400"
      : raioX.healthScore >= 60
      ? "text-sky-600 dark:text-sky-400"
      : raioX.healthScore >= 40
      ? "text-amber-600 dark:text-amber-400"
      : "text-rose-600 dark:text-rose-400";

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#09090b] px-4 py-6 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto pb-12 space-y-6">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-zinc-50">
            Raio-X de Vazamentos
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 mt-0.5">
            Auditoria automática dos últimos 90 dias para revelar pequenos
            gastos invisíveis, dias mais caros e comprometimento do salário.
          </p>
        </div>

        {loading || !raioX ? (
          <div className="py-24 flex flex-col items-center justify-center gap-2 text-slate-400 dark:text-zinc-500 text-xs">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>Auditando seus gastos dos últimos 90 dias...</span>
          </div>
        ) : (
          <>
            {/* 4 KPIs Alinhados */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 flex flex-col">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                    Saúde Financeira
                  </span>
                  <ShieldCheck className="w-4 h-4 text-emerald-500" />
                </div>
                <p
                  className={`text-2xl font-semibold tracking-tight tabular-nums mt-2 ${scoreColor}`}
                >
                  {raioX.healthScore}
                  <span className="text-sm font-normal text-slate-400 dark:text-zinc-500">
                    /100
                  </span>
                </p>
                <div className="mt-auto pt-3">
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    Classificação:{" "}
                    <strong className="font-medium text-slate-800 dark:text-zinc-200">
                      {raioX.healthRating}
                    </strong>
                  </p>
                </div>
              </div>

              <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 flex flex-col">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                    Renda comprometida (dia 1º)
                  </span>
                  <Percent className="w-4 h-4 text-slate-400 dark:text-zinc-500" />
                </div>
                <p
                  className={`text-2xl font-semibold tracking-tight tabular-nums mt-2 ${
                    raioX.committedSalaryPct > 75
                      ? "text-rose-600 dark:text-rose-400"
                      : raioX.committedSalaryPct > 55
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-emerald-600 dark:text-emerald-400"
                  }`}
                >
                  {raioX.committedSalaryPct.toFixed(1).replace(".", ",")}%
                </p>
                <div className="mt-auto pt-3">
                  <p className="text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                    Fixas + faturas:{" "}
                    <CurrencyValue
                      value={raioX.committedMonthlyAmount}
                      subtleCents={false}
                    />
                  </p>
                </div>
              </div>

              <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 flex flex-col">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                    Pequenos gastos (até R$ 80)
                  </span>
                  <Flame className="w-4 h-4 text-amber-500" />
                </div>
                <p className="text-2xl font-semibold text-amber-600 dark:text-amber-400 tracking-tight mt-2">
                  <CurrencyValue value={raioX.smallLeaksAnnualized} />
                  <span className="text-xs font-normal text-slate-400 dark:text-zinc-500">
                    /ano
                  </span>
                </p>
                <div className="mt-auto pt-3">
                  <p className="text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                    Média de{" "}
                    <CurrencyValue
                      value={raioX.smallLeaksMonthly}
                      subtleCents={false}
                    />
                    /mês ({raioX.smallLeaksCount} lanç.)
                  </p>
                </div>
              </div>

              <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 flex flex-col">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                    Assinaturas anuais
                  </span>
                  <Repeat className="w-4 h-4 text-slate-400 dark:text-zinc-500" />
                </div>
                <p className="text-2xl font-semibold text-slate-900 dark:text-zinc-50 tracking-tight mt-2">
                  <CurrencyValue
                    value={(snapshot?.subscriptionsTotal || 0) * 12}
                  />
                </p>
                <div className="mt-auto pt-3">
                  <p className="text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                    {raioX.subscriptions.length}{" "}
                    {raioX.subscriptions.length === 1
                      ? "assinatura ativa"
                      : "assinaturas ativas"}{" "}
                    (
                    <CurrencyValue
                      value={snapshot?.subscriptionsTotal || 0}
                      subtleCents={false}
                    />
                    /mês)
                  </p>
                </div>
              </div>
            </div>

            {/* Como funcionam os cards e cálculos (colapsável) */}
            <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl overflow-hidden">
              <button
                type="button"
                onClick={() => setShowHowItWorks((v) => !v)}
                className="w-full px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-zinc-800/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Lightbulb className="w-4 h-4 text-amber-500 shrink-0" />
                  <span className="text-xs font-semibold text-slate-800 dark:text-zinc-100">
                    Como funcionam os cards e a nota do Raio-X?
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
                        Saúde Financeira (0 a 100):
                      </strong>{" "}
                      combina 3 pilares — <strong>Comprometimento da renda</strong>{" "}
                      (até 40 pts), <strong>Reserva acumulada</strong> frente a 6
                      meses de custo (até 30 pts) e{" "}
                      <strong>Controle de pequenos gastos</strong> (até 30 pts).
                      Faixas: 80+ <em>Excelente</em>, 60–79 <em>Saudável</em>,
                      40–59 <em>Atenção</em>, abaixo de 40 <em>Crítico</em>.
                    </li>
                    <li>
                      <strong className="text-slate-800 dark:text-zinc-100">
                        Renda comprometida (dia 1º):
                      </strong>{" "}
                      mostra qual percentual da sua renda mensal já nasce travado
                      com contas fixas, assinaturas e faturas de cartão do mês
                      atual antes mesmo dos gastos do dia a dia.
                    </li>
                    <li>
                      <strong className="text-slate-800 dark:text-zinc-100">
                        Pequenos gastos (até R$ 80):
                      </strong>{" "}
                      soma todos os gastos variáveis pequenos (até R$ 80 cada)
                      dos últimos 90 dias, calcula a média mensal e projeta para
                      12 meses para revelar o impacto invisível no ano.
                    </li>
                    <li>
                      <strong className="text-slate-800 dark:text-zinc-100">
                        Assinaturas anuais:
                      </strong>{" "}
                      soma todas as assinaturas ativas cadastradas e multiplica
                      por 12 meses para mostrar quanto elas custam no ano.
                    </li>
                    <li>
                      <strong className="text-slate-800 dark:text-zinc-100">
                        Mapa de calor por dia da semana:
                      </strong>{" "}
                      agrupa seus gastos dos últimos 90 dias de domingo a sábado
                      para mostrar os dias em que você mais gasta (verde = leve,
                      amarelo = moderado, vermelho = pico).
                    </li>
                  </ul>
                </div>
              )}
            </div>

            {/* Ações recomendadas */}
            <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Lightbulb className="w-4 h-4 text-amber-500 shrink-0" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                  Diagnóstico e ações práticas para o próximo mês
                </h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {raioX.actionTips.map((tip, i) => (
                  <div
                    key={i}
                    className="p-3.5 rounded-lg bg-slate-50/80 dark:bg-zinc-950/50 border border-slate-200/70 dark:border-white/[0.06] text-xs text-slate-700 dark:text-zinc-300 leading-relaxed flex items-start gap-2.5"
                  >
                    <span className="w-5 h-5 rounded-full bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                      {i + 1}
                    </span>
                    <span>{tip}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Mapa de Calor por Dia da Semana */}
            <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-slate-500 dark:text-zinc-400" />
                    <span>Mapa de calor por dia da semana</span>
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                    {raioX.peakWeekdaysLabel}
                  </p>
                </div>
                <span className="text-[11px] text-slate-400 dark:text-zinc-500">
                  Base: últimos 90 dias
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-7 gap-2.5">
                {raioX.weekdayHeatmap.map((day) => {
                  const intensity = day.total / maxDayTotal;
                  const cellBg =
                    day.total <= 0
                      ? "bg-slate-50 dark:bg-zinc-950/50 border-slate-200/80 dark:border-white/[0.06]"
                      : intensity >= 0.75
                      ? "bg-rose-50 dark:bg-rose-950/35 border-rose-300/80 dark:border-rose-500/40"
                      : intensity >= 0.45
                      ? "bg-amber-50 dark:bg-amber-950/30 border-amber-300/70 dark:border-amber-500/35"
                      : "bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200/70 dark:border-emerald-500/25";

                  return (
                    <div
                      key={day.dayIndex}
                      className={`rounded-xl border p-3.5 flex flex-col justify-between gap-2 transition-colors ${cellBg}`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-800 dark:text-zinc-100">
                          {day.shortLabel}
                        </span>
                        <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 tabular-nums">
                          {day.pct}%
                        </span>
                      </div>

                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-zinc-50 tabular-nums">
                          {isPrivate ? "R$ •••" : formatBRL(day.total)}
                        </p>
                        <p className="text-[10px] text-slate-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                          {day.count} {day.count === 1 ? "gasto" : "gastos"}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Assinaturas fixas */}
            <section className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl overflow-hidden flex flex-col">
              <div className="px-5 py-4 border-b border-slate-100 dark:border-white/[0.06]">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-500" />
                  <span>Assinaturas fixas</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  Custo silencioso em 12 meses.
                </p>
              </div>

              {raioX.subscriptions.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400 dark:text-zinc-500 my-auto">
                  Nenhuma assinatura cadastrada no sistema.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {raioX.subscriptions.map((sub) => (
                    <div
                      key={sub.id}
                      className="px-5 py-3 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="font-medium text-slate-800 dark:text-zinc-200 truncate">
                        {sub.name}
                      </span>
                      <div className="text-right tabular-nums shrink-0">
                        <span className="font-semibold text-slate-900 dark:text-zinc-100 block">
                          <CurrencyValue value={sub.annual} subtleCents={false} />
                          /ano
                        </span>
                        <span className="text-[11px] text-slate-400 dark:text-zinc-500">
                          <CurrencyValue value={sub.amount} subtleCents={false} />
                          /mês
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
