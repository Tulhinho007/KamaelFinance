"use client";

import React, { useState, useRef, useEffect } from "react";
import { ChevronLeft, ChevronRight, Calendar, Eye, EyeOff } from "lucide-react";
import { usePeriod } from "./period-context";
import { usePrivacyMode } from "./privacy-context";

type PeriodHeaderProps = {
  title: string;
  tagline?: string;
  badge?: string;
  mode?: "monthly" | "annual";
  children?: React.ReactNode;
};

const MONTH_NAMES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
];

const YEARS_LIST = Array.from({ length: 11 }, (_, i) => 2020 + i);

export function PeriodHeader({ title, tagline, mode = "monthly", children }: PeriodHeaderProps) {
  const {
    selectedMonth,
    selectedYear,
    prevMonth,
    nextMonth,
    prevYear,
    nextYear,
    setPeriod,
    setYear,
    goToCurrentMonth,
    goToCurrentYear,
  } = usePeriod();
  const { isPrivate, togglePrivacy } = usePrivacyMode();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const isAnnual = mode === "annual";

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const monthLabel = MONTH_NAMES[selectedMonth - 1];

  const handleSelectMonth = (monthIndex: number) => {
    setPeriod(monthIndex + 1, selectedYear);
  };

  const handleSelectYear = (year: number) => {
    if (isAnnual) {
      setYear(year);
    } else {
      setPeriod(selectedMonth, year);
    }
  };

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 select-none relative">
      {/* 1. Título limpo direto no canvas (sem pílulas redundantes) */}
      <div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 dark:text-zinc-100 tracking-[-0.025em]">
            {title}
          </h1>
          {children}
        </div>
        {tagline && (
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
            {tagline}
          </p>
        )}
      </div>

      {/* 2. Controles de Período e Privacidade alinhados à direita */}
      <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap w-full sm:w-auto justify-between sm:justify-end" ref={dropdownRef}>
        <div className="flex items-center justify-between bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] p-0.5 rounded-md text-slate-700 dark:text-zinc-300 text-xs font-medium relative flex-1 sm:flex-initial max-w-full">
          <button
            type="button"
            onClick={isAnnual ? prevYear : prevMonth}
            className="hover:text-slate-950 dark:hover:text-zinc-100 transition-colors min-w-[34px] min-h-[34px] flex items-center justify-center rounded hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
            aria-label={isAnnual ? "Ano Anterior" : "Mês Anterior"}
            title={isAnnual ? "Ano Anterior" : "Mês Anterior"}
          >
            <ChevronLeft className="w-4 h-4 text-slate-500 dark:text-zinc-400" />
          </button>

          <span className="px-2 sm:px-3 font-medium text-slate-900 dark:text-zinc-100 min-w-[90px] sm:min-w-[116px] text-center text-xs truncate">
            {isAnnual ? selectedYear : `${monthLabel} ${selectedYear}`}
          </span>

          <button
            type="button"
            onClick={isAnnual ? nextYear : nextMonth}
            className="hover:text-slate-950 dark:hover:text-zinc-100 transition-colors min-w-[34px] min-h-[34px] flex items-center justify-center rounded hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
            aria-label={isAnnual ? "Próximo Ano" : "Próximo Mês"}
            title={isAnnual ? "Próximo Ano" : "Próximo Mês"}
          >
            <ChevronRight className="w-4 h-4 text-slate-500 dark:text-zinc-400" />
          </button>

          <button
            type="button"
            onClick={() => setDropdownOpen(!dropdownOpen)}
            className={`min-w-[34px] min-h-[34px] flex items-center justify-center border-l border-slate-200 dark:border-white/[0.08] ml-0.5 transition-colors rounded-r cursor-pointer shrink-0 ${
              dropdownOpen
                ? "text-slate-900 dark:text-zinc-100 bg-slate-100 dark:bg-zinc-800"
                : "text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200"
            }`}
            aria-label={isAnnual ? "Escolher Ano" : "Escolher Período"}
            title={isAnnual ? "Escolher Ano" : "Escolher Período"}
          >
            <Calendar className="w-3.5 h-3.5" />
          </button>

          {/* Dropdown de Calendário / Ano */}
          {dropdownOpen && (
            <div className="absolute top-full right-0 mt-1.5 bg-white dark:bg-zinc-950 rounded-lg border border-slate-200 dark:border-white/[0.1] p-3.5 shadow-lg z-50 w-[min(calc(100vw-32px),19rem)] flex flex-col gap-3">
              {isAnnual ? (
                <>
                  <span className="text-[11px] font-medium text-slate-400 dark:text-zinc-500 uppercase tracking-wider pb-1 border-b border-slate-100 dark:border-white/[0.06]">
                    Selecione o ano
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {YEARS_LIST.map((y) => {
                      const isSelected = selectedYear === y;
                      return (
                        <button
                          key={y}
                          type="button"
                          onClick={() => {
                            handleSelectYear(y);
                            setDropdownOpen(false);
                          }}
                          className={`min-h-[36px] flex items-center justify-center rounded-md font-medium text-xs text-center transition-colors cursor-pointer ${
                            isSelected
                              ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950 font-semibold"
                              : "text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-zinc-100"
                          }`}
                        >
                          {y}
                        </button>
                      );
                    })}
                  </div>
                </>
              ) : (
                <>
                  <div className="flex justify-between items-center pb-2.5 border-b border-slate-100 dark:border-white/[0.06]">
                    <span className="text-[11px] font-medium text-slate-400 dark:text-zinc-500 uppercase tracking-wider">
                      Ano
                    </span>
                    <select
                      value={selectedYear}
                      onChange={(e) => handleSelectYear(Number(e.target.value))}
                      className="bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] text-slate-900 dark:text-zinc-100 font-medium text-xs rounded-md px-2.5 py-1 focus:outline-none"
                    >
                      {YEARS_LIST.map((y) => (
                        <option key={y} value={y}>{y}</option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    {MONTH_NAMES.map((name, i) => {
                      const isSelected = selectedMonth === i + 1;
                      return (
                        <button
                          key={name}
                          type="button"
                          onClick={() => {
                            handleSelectMonth(i);
                            setDropdownOpen(false);
                          }}
                          className={`min-h-[36px] flex items-center justify-center rounded-md font-medium text-xs text-center transition-colors cursor-pointer ${
                            isSelected
                              ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950 font-semibold"
                              : "text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-zinc-100"
                          }`}
                        >
                          {name.substring(0, 3)}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={isAnnual ? goToCurrentYear : goToCurrentMonth}
          className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 hover:text-slate-950 dark:hover:text-zinc-100 px-3 h-[38px] flex items-center justify-center rounded-md transition-colors text-xs font-medium shrink-0 cursor-pointer whitespace-nowrap"
        >
          {isAnnual ? "Ano atual" : "Mês atual"}
        </button>

        <button
          type="button"
          onClick={togglePrivacy}
          title={isPrivate ? "Mostrar valores (Modo Privacidade ativo)" : "Ocultar valores (Modo Privacidade)"}
          className={`h-[38px] w-[38px] rounded-md border transition-colors cursor-pointer hidden sm:flex items-center justify-center shrink-0 ${
            isPrivate
              ? "bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-400"
              : "bg-white dark:bg-zinc-900 border-slate-200 dark:border-white/[0.1] text-slate-500 dark:text-zinc-400 hover:bg-slate-50 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-zinc-100"
          }`}
        >
          {isPrivate ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
}
