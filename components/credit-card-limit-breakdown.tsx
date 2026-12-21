"use client";

import React from "react";
import { CurrencyValue } from "@/components/currency-value";
import { ShieldCheck, Info, CheckCircle2, Clock, CalendarDays, Sparkles } from "lucide-react";

export interface CreditCardLimitBreakdownProps {
  limiteTotal: number;
  faturaCorrente: number;
  faturasFuturas: number;
  isInvoicePaid?: boolean;
  cardTitle?: string;
  className?: string;
}

export function CreditCardLimitBreakdown({
  limiteTotal,
  faturaCorrente,
  faturasFuturas,
  isInvoicePaid = false,
  cardTitle,
  className = "",
}: CreditCardLimitBreakdownProps) {
  const faturaCorrenteEfetiva = isInvoicePaid ? 0 : Math.max(0, faturaCorrente);
  const faturasFuturasEfetivas = Math.max(0, faturasFuturas);
  const totalComprometido = faturaCorrenteEfetiva + faturasFuturasEfetivas;
  const limiteDisponivel = limiteTotal - totalComprometido;

  const pctLivre = limiteTotal > 0 ? Math.min(100, Math.max(0, (limiteDisponivel / limiteTotal) * 100)) : 0;
  const pctFatura = limiteTotal > 0 ? Math.min(100, Math.max(0, (faturaCorrenteEfetiva / limiteTotal) * 100)) : 0;
  const pctFuturas = limiteTotal > 0 ? Math.min(100, Math.max(0, (faturasFuturasEfetivas / limiteTotal) * 100)) : 0;

  return (
    <div
      className={`bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 flex flex-col gap-4 ${className}`}
    >
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-white/[0.06] pb-3.5">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
            Gestão de limite comprometido
            {cardTitle && (
              <span className="text-xs font-normal text-slate-400 dark:text-zinc-500">
                · {cardTitle}
              </span>
            )}
          </h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
            Decomposição entre fatura corrente e parcelas futuras a vencer
          </p>
        </div>

        {/* Indicador discreto de status do limite */}
        <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-zinc-300 font-medium">
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              pctLivre >= 40 ? "bg-emerald-500" : pctLivre >= 15 ? "bg-amber-500" : "bg-rose-500"
            }`}
          />
          <span>
            {pctLivre >= 40
              ? `${pctLivre.toFixed(0)}% disponível`
              : pctLivre >= 15
              ? `${pctLivre.toFixed(0)}% limite apertado`
              : `Limite crítico (${pctLivre.toFixed(0)}% livre)`}
          </span>
        </div>
      </div>

      {/* ── BARRA DE PROGRESSO SEGMENTADA (3 CORES) ─────────────────────────── */}
      <div className="flex flex-col gap-2">
        <div className="flex justify-between items-center text-xs">
          <span className="text-slate-500 dark:text-zinc-400">
            Uso total do limite:{" "}
            <strong className="font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">
              {((totalComprometido / (limiteTotal || 1)) * 100).toFixed(1)}%
            </strong>
          </span>
          <span className="text-slate-500 dark:text-zinc-400">
            Total: <CurrencyValue value={limiteTotal} className="text-slate-900 dark:text-zinc-100 font-semibold" />
          </span>
        </div>

        {/* Barra fina de 3 cores */}
        <div className="w-full h-2 bg-slate-100 dark:bg-zinc-800 rounded-full overflow-hidden flex gap-0.5">
          {pctLivre > 0 && (
            <div
              style={{ width: `${pctLivre}%` }}
              className="h-full bg-emerald-500 transition-all duration-500 cursor-help"
              title={`Livre: ${pctLivre.toFixed(1)}%`}
            />
          )}
          {pctFatura > 0 && (
            <div
              style={{ width: `${pctFatura}%` }}
              className="h-full bg-indigo-500 transition-all duration-500 cursor-help"
              title={`Fatura do mês: ${pctFatura.toFixed(1)}%`}
            />
          )}
          {pctFuturas > 0 && (
            <div
              style={{ width: `${pctFuturas}%` }}
              className="h-full bg-amber-500 transition-all duration-500 cursor-help"
              title={`Parcelas futuras: ${pctFuturas.toFixed(1)}%`}
            />
          )}
        </div>

        {/* Legenda limpa */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            <span className="text-slate-500 dark:text-zinc-400">
              Livre:{" "}
              <strong className="text-slate-800 dark:text-zinc-200 font-medium tabular-nums">
                {pctLivre.toFixed(0)}%
              </strong>
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
            <span className="text-slate-500 dark:text-zinc-400">
              Fatura corrente:{" "}
              <strong className="text-slate-800 dark:text-zinc-200 font-medium tabular-nums">
                {pctFatura.toFixed(0)}%
              </strong>
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
            <span className="text-slate-500 dark:text-zinc-400">
              Parcelas futuras:{" "}
              <strong className="text-slate-800 dark:text-zinc-200 font-medium tabular-nums">
                {pctFuturas.toFixed(0)}%
              </strong>
            </span>
          </div>
        </div>
      </div>

      {/* ── 4 MÉTRICAS DETALHADAS ────────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
        <div className="p-3.5 rounded-lg bg-slate-50/70 dark:bg-zinc-950/50 border border-slate-200/80 dark:border-white/[0.06] flex flex-col justify-between">
          <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
            Limite total
          </span>
          <div className="my-1.5">
            <CurrencyValue
              value={limiteTotal}
              className="text-lg font-semibold text-slate-900 dark:text-zinc-100 tracking-[-0.025em] tabular-nums"
            />
          </div>
          <span className="text-[11px] text-slate-400 dark:text-zinc-500">
            Teto máximo contratado
          </span>
        </div>

        <div className="p-3.5 rounded-lg bg-slate-50/70 dark:bg-zinc-950/50 border border-slate-200/80 dark:border-white/[0.06] flex flex-col justify-between">
          <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
            Fatura corrente
          </span>
          <div className="my-1.5">
            <CurrencyValue
              value={faturaCorrenteEfetiva}
              className="text-lg font-semibold text-slate-900 dark:text-zinc-100 tracking-[-0.025em] tabular-nums"
            />
          </div>
          <span className="text-[11px] text-slate-400 dark:text-zinc-500">
            {isInvoicePaid ? "Liquidada no período" : "Compromisso em aberto"}
          </span>
        </div>

        <div className="p-3.5 rounded-lg bg-slate-50/70 dark:bg-zinc-950/50 border border-slate-200/80 dark:border-white/[0.06] flex flex-col justify-between">
          <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
            Parcelas futuras
          </span>
          <div className="my-1.5">
            <CurrencyValue
              value={faturasFuturasEfetivas}
              className="text-lg font-semibold text-slate-900 dark:text-zinc-100 tracking-[-0.025em] tabular-nums"
            />
          </div>
          <span className="text-[11px] text-slate-400 dark:text-zinc-500">
            Parcelas a vencer (D+30+)
          </span>
        </div>

        <div className="p-3.5 rounded-lg bg-slate-50/70 dark:bg-zinc-950/50 border border-slate-200/80 dark:border-white/[0.06] flex flex-col justify-between">
          <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
            Limite real disponível
          </span>
          <div className="my-1.5">
            <CurrencyValue
              value={limiteDisponivel}
              className={`text-lg font-semibold tracking-[-0.025em] tabular-nums ${
                limiteDisponivel < 0
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-emerald-600 dark:text-emerald-400"
              }`}
            />
          </div>
          <span className="text-[11px] text-slate-400 dark:text-zinc-500">
            {limiteDisponivel < 0 ? "Limite excedido" : "Poder de compra restante"}
          </span>
        </div>
      </div>

      {/* Fórmula Explicativa sutil */}
      <p className="text-[11px] text-slate-400 dark:text-zinc-500 flex items-center gap-1.5 pt-1 border-t border-slate-100 dark:border-white/[0.06]">
        <Info className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500 shrink-0" />
        <span>
          Limite disponível = Limite total − (Fatura corrente + Parcelas futuras).
        </span>
      </p>
    </div>
  );
}
