"use client";

import React, { useState, useMemo } from "react";
import {
  ShieldCheck,
  Calendar,
  Percent,
  Flame,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Sparkles,
  Info,
  Building2,
  Briefcase,
  UserCheck
} from "lucide-react";
import {
  calculateEmergencyFund,
  EmploymentProfile,
  formatBRL
} from "@/lib/financial-engine";

interface EmergencyFundCalculatorProps {
  onApplyAsGoal?: (data: { title: string; targetAmount: number; currentAmount: number }) => void;
}

export function EmergencyFundCalculator({ onApplyAsGoal }: EmergencyFundCalculatorProps) {
  const [cost, setCost] = useState<number>(5000);
  const [profile, setProfile] = useState<EmploymentProfile>("clt");
  const [savings, setSavings] = useState<number>(10000);

  const result = useMemo(() => {
    return calculateEmergencyFund(cost, profile, savings);
  }, [cost, profile, savings]);

  const PROFILES = [
    {
      id: "public_servant" as EmploymentProfile,
      name: "Servidor Público",
      icon: UserCheck,
      months: 4,
      desc: "Alta estabilidade estatutária. Foco exclusivo em imprevistos pontuais de saúde ou reparos.",
      badge: "3 a 4 meses",
      color: "border-sky-500/40 text-sky-400 bg-sky-500/10",
    },
    {
      id: "clt" as EmploymentProfile,
      name: "Trabalhador CLT",
      icon: Building2,
      months: 6,
      desc: "Estabilidade moderada com FGTS e aviso prévio. Período seguro para recolocação no mercado.",
      badge: "6 meses",
      color: "border-indigo-500/40 text-indigo-400 bg-indigo-500/10",
    },
    {
      id: "freelancer" as EmploymentProfile,
      name: "Autônomo / PJ",
      icon: Briefcase,
      months: 12,
      desc: "Alta volatilidade e sazonalidade de faturamento. Exige blindagem robusta contra quebras de contratos.",
      badge: "12 meses",
      color: "border-amber-500/40 text-amber-400 bg-amber-500/10",
    },
  ];

  return (
    <div className="space-y-6">
      
      {/* ── HEADER DA FERRAMENTA ────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5">
        <div>
          <h3 className="text-lg font-semibold text-slate-900 dark:text-zinc-50 tracking-tight">
            Calculadora de reserva de emergência
          </h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
            Dimensione a proteção ideal do seu custo de vida antes de direcionar recursos para investimentos de maior risco.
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
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-medium transition-colors cursor-pointer shrink-0"
          >
            <span>Transformar em meta</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* ── 4 CARDS DE KPI DE BLINDAGEM ──────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1 — Meta Ideal */}
        <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5">
          <span className="text-xs font-medium text-slate-500 dark:text-zinc-400 block">
            Meta ideal da reserva
          </span>
          <div className="text-2xl font-semibold text-slate-900 dark:text-zinc-50 tracking-tight tabular-nums mt-2">
            {formatBRL(result.targetAmount)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-zinc-400">
            {result.recommendedMonths} meses de custo fixo
          </div>
        </div>

        {/* KPI 2 — Cobertura Atual */}
        <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5">
          <span className="text-xs font-medium text-slate-500 dark:text-zinc-400 block">
            Cobertura atual
          </span>
          <div className="text-2xl font-semibold text-emerald-600 dark:text-emerald-400 tracking-tight tabular-nums mt-2">
            {result.coverageMonths} <span className="text-sm font-medium text-slate-500 dark:text-zinc-400">meses</span>
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
            {formatBRL(result.currentSavings)} guardados
          </div>
        </div>

        {/* KPI 3 — Progresso da Meta */}
        <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5">
          <span className="text-xs font-medium text-slate-500 dark:text-zinc-400 block">
            Progresso da blindagem
          </span>
          <div className="text-2xl font-semibold text-slate-900 dark:text-zinc-50 tracking-tight tabular-nums mt-2">
            {result.coveragePercentage}%
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-zinc-400">
            {result.isFullyFunded ? "Blindagem total atingida" : "Em construção ativa"}
          </div>
        </div>

        {/* KPI 4 — Restante ou Superávit */}
        <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5">
          <span className="text-xs font-medium text-slate-500 dark:text-zinc-400 block">
            {result.isFullyFunded ? "Superávit livre" : "Valor restante"}
          </span>
          <div
            className={`text-2xl font-semibold tracking-tight tabular-nums mt-2 ${
              result.isFullyFunded ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"
            }`}
          >
            {formatBRL(result.isFullyFunded ? result.surplusAmount : result.remainingAmount)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-zinc-400">
            {result.isFullyFunded ? "Disponível para aportes de risco" : "Necessário para fechar a meta"}
          </div>
        </div>
      </div>

      {/* ── PAINEL DE CONTROLES E SELEÇÃO DE PERFIL ──────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        
        {/* Lado Esquerdo: Controles Interativos */}
        <div className="lg:col-span-7 bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 sm:p-6 space-y-6">
          
          {/* Perfil Profissional */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <h4 className="font-semibold text-slate-900 dark:text-zinc-100 text-sm">
                1. Selecione seu perfil de trabalho
              </h4>
              <span className="text-xs text-slate-500 dark:text-zinc-400">Estabilidade vs risco</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mb-4">
              A estabilidade da sua fonte de renda determina o número seguro de meses de cobertura.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {PROFILES.map((p) => {
                const isSelected = profile === p.id;
                const IconComp = p.icon;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setProfile(p.id)}
                    className={`flex flex-col text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-slate-50 dark:bg-zinc-800/80 border-zinc-900 dark:border-zinc-200 text-slate-900 dark:text-zinc-50"
                        : "bg-white hover:bg-slate-50 dark:bg-zinc-950/40 dark:hover:bg-zinc-800/40 border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-zinc-300"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2 w-full">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <IconComp className={`w-3.5 h-3.5 shrink-0 ${isSelected ? "text-zinc-900 dark:text-zinc-100" : "text-slate-400 dark:text-zinc-500"}`} />
                        <span className="font-medium text-xs truncate">{p.name}</span>
                      </div>
                      <span className={`text-[11px] font-medium shrink-0 tabular-nums ${
                        isSelected 
                          ? "text-zinc-900 dark:text-zinc-100" 
                          : "text-slate-500 dark:text-zinc-400"
                      }`}>
                        {p.badge}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
                      {p.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sliders e Inputs de Valores */}
          <div className="space-y-5 pt-4 border-t border-slate-200 dark:border-white/[0.08]">
            
            {/* Custo Fixo de Vida */}
            <div>
              <div className="flex justify-between items-center mb-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-zinc-300">
                  Custo fixo de vida mensal (R$)
                </label>
                <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">
                  {formatBRL(cost)}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400 mb-2">
                Aluguel, contas essenciais, supermercado, saúde e parcelas fixas indispensáveis.
              </p>
              <input
                type="number"
                min="0"
                step="200"
                value={cost}
                onChange={(e) => setCost(Math.max(0, Number(e.target.value)))}
                className="w-full bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] rounded-md px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 font-medium tabular-nums focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 transition-colors"
              />
              <input
                type="range"
                min="1000"
                max="30000"
                step="250"
                value={cost}
                onChange={(e) => setCost(Number(e.target.value))}
                className="w-full mt-2.5 accent-zinc-900 dark:accent-zinc-100 cursor-pointer"
              />
            </div>

            {/* Saldo Atual Guardado */}
            <div>
              <div className="flex justify-between items-center mb-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-zinc-300">
                  Saldo atual guardado na reserva (R$)
                </label>
                <span className="text-sm font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {formatBRL(savings)}
                </span>
              </div>
              <input
                type="number"
                min="0"
                step="500"
                value={savings}
                onChange={(e) => setSavings(Math.max(0, Number(e.target.value)))}
                className="w-full bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] rounded-md px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 font-medium tabular-nums focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 transition-colors"
              />
              <input
                type="range"
                min="0"
                max={Math.max(100000, result.targetAmount * 1.5)}
                step="500"
                value={savings}
                onChange={(e) => setSavings(Number(e.target.value))}
                className="w-full mt-2.5 accent-emerald-600 dark:accent-emerald-400 cursor-pointer"
              />
            </div>

          </div>

        </div>

        {/* Lado Direito: Diagnóstico & Recomendações */}
        <div className="lg:col-span-5 bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <h4 className="font-semibold text-slate-900 dark:text-zinc-100 text-sm">
                Diagnóstico de blindagem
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

            {/* Barra de Progresso Visual */}
            <div className="space-y-2 mb-6">
              <div className="flex justify-between text-xs text-slate-500 dark:text-zinc-400">
                <span>Progresso da blindagem</span>
                <span className="text-slate-900 dark:text-zinc-100 font-semibold tabular-nums">{result.coveragePercentage}%</span>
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

            {/* Recomendação de Consultoria */}
            <div className="bg-slate-50 dark:bg-zinc-950/60 border border-slate-200 dark:border-white/[0.08] rounded-lg p-4">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <h5 className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                    Recomendação
                  </h5>
                  <p className="text-xs text-slate-600 dark:text-zinc-400 mt-1 leading-relaxed">
                    {result.recommendationText}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Onde Alocar */}
          <div className="bg-slate-50 dark:bg-zinc-950/60 border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 mt-5 text-xs text-slate-600 dark:text-zinc-400">
            <strong className="block text-slate-900 dark:text-zinc-100 font-semibold mb-1">
              Onde alocar esta reserva?
            </strong>
            Priorize 100% liquidez diária (D+0) com baixo risco de crédito e sem oscilação negativa:
            <ul className="list-disc list-inside mt-2 space-y-1 text-slate-600 dark:text-zinc-400">
              <li>Tesouro Selic (Tesouro Direto com liquidez soberana)</li>
              <li>CDB de bancos sólidos com liquidez diária a 100%+ do CDI</li>
              <li>Contas remuneradas garantidas pelo FGC</li>
            </ul>
          </div>

        </div>

      </div>

    </div>
  );
}
