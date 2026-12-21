"use client";

import React, { useState, useMemo } from "react";
import {
  CheckCircle2,
  ArrowRight,
  Building2,
  Briefcase,
  UserCheck,
} from "lucide-react";
import {
  calculateEmergencyFund,
  EmploymentProfile,
} from "@/lib/financial-engine";
import { parseCurrencyInput } from "@/lib/constants";
import { CurrencyValue } from "@/components/currency-value";

interface EmergencyFundCalculatorProps {
  onApplyAsGoal?: (data: {
    title: string;
    targetAmount: number;
    currentAmount: number;
  }) => void;
}

function formatInput(val: number): string {
  if (!val || !Number.isFinite(val)) return "";
  return val.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function EmergencyFundCalculator({
  onApplyAsGoal,
}: EmergencyFundCalculatorProps) {
  const [costInput, setCostInput] = useState<string>("5.000,00");
  const [profile, setProfile] = useState<EmploymentProfile>("clt");
  const [savingsInput, setSavingsInput] = useState<string>("10.000,00");

  const cost = useMemo(() => Math.max(0, parseCurrencyInput(costInput)), [costInput]);
  const savings = useMemo(() => Math.max(0, parseCurrencyInput(savingsInput)), [savingsInput]);

  const result = useMemo(() => {
    return calculateEmergencyFund(cost, profile, savings);
  }, [cost, profile, savings]);

  const PROFILES = [
    {
      id: "public_servant" as EmploymentProfile,
      name: "Servidor público",
      icon: UserCheck,
      badge: "4 meses",
      desc: "Alta estabilidade; foco em imprevistos pontuais.",
    },
    {
      id: "clt" as EmploymentProfile,
      name: "CLT",
      icon: Building2,
      badge: "6 meses",
      desc: "Margem segura para transição ou recolocação.",
    },
    {
      id: "freelancer" as EmploymentProfile,
      name: "Autônomo / PJ",
      icon: Briefcase,
      badge: "12 meses",
      desc: "Proteção contra meses de menor faturamento.",
    },
  ];

  return (
    <div className="space-y-5">
      {/* ── HEADER COMPACTO ─────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-50 tracking-tight">
            Calculadora de reserva de emergência
          </h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
            Dimensione sua reserva conforme seu custo fixo e estabilidade de renda.
          </p>
        </div>

        {onApplyAsGoal && (
          <button
            type="button"
            onClick={() =>
              onApplyAsGoal({
                title: "Reserva de Emergência",
                targetAmount: result.targetAmount,
                currentAmount: result.currentSavings,
              })
            }
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-medium transition-colors cursor-pointer shrink-0 self-start sm:self-auto"
          >
            <span>Transformar em meta</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* ── 4 CARDS DE KPI ALINHADOS ────────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 flex flex-col">
          <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
            Meta ideal
          </span>
          <div className="text-2xl font-semibold text-slate-900 dark:text-zinc-50 tracking-tight mt-2">
            <CurrencyValue value={result.targetAmount} />
          </div>
          <div className="mt-auto pt-2 text-xs text-slate-500 dark:text-zinc-400">
            {result.recommendedMonths} meses de custo fixo
          </div>
        </div>

        <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 flex flex-col">
          <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
            Cobertura atual
          </span>
          <div className="text-2xl font-semibold text-emerald-600 dark:text-emerald-400 tracking-tight tabular-nums mt-2">
            {result.coverageMonths}{" "}
            <span className="text-sm font-medium text-slate-500 dark:text-zinc-400">
              meses
            </span>
          </div>
          <div className="mt-auto pt-2 text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
            <CurrencyValue value={result.currentSavings} subtleCents={false} /> guardados
          </div>
        </div>

        <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 flex flex-col">
          <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
            Progresso
          </span>
          <div className="text-2xl font-semibold text-slate-900 dark:text-zinc-50 tracking-tight tabular-nums mt-2">
            {result.coveragePercentage}%
          </div>
          <div className="mt-auto pt-2 text-xs text-slate-500 dark:text-zinc-400">
            {result.isFullyFunded ? "Reserva completa" : "Em construção"}
          </div>
        </div>

        <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 flex flex-col">
          <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
            {result.isFullyFunded ? "Excedente livre" : "Falta guardar"}
          </span>
          <div
            className={`text-2xl font-semibold tracking-tight mt-2 ${
              result.isFullyFunded
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-amber-600 dark:text-amber-400"
            }`}
          >
            <CurrencyValue
              value={
                result.isFullyFunded
                  ? result.surplusAmount
                  : result.remainingAmount
              }
            />
          </div>
          <div className="mt-auto pt-2 text-xs text-slate-500 dark:text-zinc-400">
            {result.isFullyFunded
              ? "Livre para outros investimentos"
              : "Para concluir a blindagem"}
          </div>
        </div>
      </div>

      {/* ── CONTROLES + DIAGNÓSTICO ENXUTO ──────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Esquerda: Perfil + Inputs PT-BR */}
        <div className="lg:col-span-7 bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 sm:p-6 space-y-5">
          <div>
            <h4 className="font-semibold text-slate-900 dark:text-zinc-100 text-sm mb-3">
              Perfil de renda
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {PROFILES.map((p) => {
                const isSelected = profile === p.id;
                const IconComp = p.icon;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setProfile(p.id)}
                    className={`flex flex-col text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-slate-50 dark:bg-zinc-800/80 border-zinc-900 dark:border-zinc-200 text-slate-900 dark:text-zinc-50"
                        : "bg-white hover:bg-slate-50 dark:bg-zinc-950/40 dark:hover:bg-zinc-800/40 border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-zinc-300"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5 w-full">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <IconComp
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isSelected
                              ? "text-zinc-900 dark:text-zinc-100"
                              : "text-slate-400 dark:text-zinc-500"
                          }`}
                        />
                        <span className="font-medium text-xs truncate">
                          {p.name}
                        </span>
                      </div>
                      <span className="text-[11px] font-semibold shrink-0 tabular-nums">
                        {p.badge}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-snug">
                      {p.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-4 pt-4 border-t border-slate-200 dark:border-white/[0.08]">
            <div>
              <div className="flex justify-between items-center mb-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-zinc-300">
                  Custo fixo mensal (R$)
                </label>
                <span className="text-xs font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">
                  <CurrencyValue value={cost} subtleCents={false} />
                </span>
              </div>
              <input
                type="text"
                inputMode="decimal"
                value={costInput}
                onChange={(e) =>
                  setCostInput(e.target.value.replace(/[^0-9.,]/g, ""))
                }
                placeholder="0,00"
                className="w-full bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] rounded-md px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 font-medium tabular-nums focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 transition-colors"
              />
              <input
                type="range"
                min="1000"
                max="30000"
                step="250"
                value={Math.min(30000, Math.max(1000, cost))}
                onChange={(e) => setCostInput(formatInput(Number(e.target.value)))}
                className="w-full mt-2 accent-zinc-900 dark:accent-zinc-100 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between items-center mb-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-zinc-300">
                  Saldo já guardado na reserva (R$)
                </label>
                <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  <CurrencyValue value={savings} subtleCents={false} />
                </span>
              </div>
              <input
                type="text"
                inputMode="decimal"
                value={savingsInput}
                onChange={(e) =>
                  setSavingsInput(e.target.value.replace(/[^0-9.,]/g, ""))
                }
                placeholder="0,00"
                className="w-full bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] rounded-md px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 font-medium tabular-nums focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 transition-colors"
              />
              <input
                type="range"
                min="0"
                max={Math.max(100000, result.targetAmount * 1.5)}
                step="500"
                value={Math.min(Math.max(100000, result.targetAmount * 1.5), savings)}
                onChange={(e) =>
                  setSavingsInput(formatInput(Number(e.target.value)))
                }
                className="w-full mt-2 accent-emerald-600 dark:accent-emerald-400 cursor-pointer"
              />
            </div>
          </div>
        </div>

        {/* Direita: Diagnóstico enxuto */}
        <div className="lg:col-span-5 bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-semibold text-slate-900 dark:text-zinc-100 text-sm">
                Diagnóstico
              </h4>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-zinc-300">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    result.coveragePercentage >= 100
                      ? "bg-emerald-500"
                      : result.coveragePercentage >= 50
                      ? "bg-blue-500"
                      : "bg-amber-500"
                  }`}
                />
                {result.statusLabel}
              </span>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-slate-500 dark:text-zinc-400">
                <span>Nível de proteção</span>
                <span className="text-slate-900 dark:text-zinc-100 font-semibold tabular-nums">
                  {result.coveragePercentage}%
                </span>
              </div>
              <div className="w-full h-1.5 bg-slate-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    result.coveragePercentage >= 100
                      ? "bg-emerald-500"
                      : result.coveragePercentage >= 50
                      ? "bg-zinc-900 dark:bg-zinc-100"
                      : "bg-amber-500"
                  }`}
                  style={{ width: `${Math.min(100, result.coveragePercentage)}%` }}
                />
              </div>
            </div>

            <div className="bg-slate-50 dark:bg-zinc-950/60 border border-slate-200 dark:border-white/[0.08] rounded-lg p-3.5 flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
                {result.recommendationText}
              </p>
            </div>
          </div>

          <div className="bg-slate-50 dark:bg-zinc-950/60 border border-slate-200 dark:border-white/[0.08] rounded-lg p-3.5 text-xs text-slate-600 dark:text-zinc-400">
            <strong className="block text-slate-900 dark:text-zinc-100 font-semibold mb-1.5">
              Onde deixar (liquidez diária D+0)
            </strong>
            <div className="flex flex-wrap gap-1.5">
              {["Tesouro Selic", "CDB 100%+ CDI (liquidez diária)", "Conta remunerada FGC"].map((opt) => (
                <span
                  key={opt}
                  className="px-2 py-1 rounded-md bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-white/[0.08] text-[11px] text-slate-700 dark:text-zinc-300"
                >
                  {opt}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
