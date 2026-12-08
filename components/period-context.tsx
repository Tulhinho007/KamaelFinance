"use client";

import React, { createContext, useContext, useState, ReactNode } from "react";

type PeriodContextType = {
  selectedMonth: number; // 1-12
  selectedYear: number;  // ex: 2026
  prevMonth: () => void;
  nextMonth: () => void;
  prevYear: () => void;
  nextYear: () => void;
  setPeriod: (month: number, year: number) => void;
  setYear: (year: number) => void;
  goToCurrentMonth: () => void;
  goToCurrentYear: () => void;
};

const PeriodContext = createContext<PeriodContextType | undefined>(undefined);

export function PeriodProvider({ children }: { children: ReactNode }) {
  const now = new Date();
  const currentYear = now.getFullYear();
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth() + 1); // Mês atual por padrão
  const [selectedYear, setSelectedYear] = useState(currentYear);   // Ano corrente dinâmico

  const prevMonth = () => {
    setSelectedMonth((prev) => {
      if (prev === 1) {
        setSelectedYear((y) => y - 1);
        return 12;
      }
      return prev - 1;
    });
  };

  const nextMonth = () => {
    setSelectedMonth((prev) => {
      if (prev === 12) {
        setSelectedYear((y) => y + 1);
        return 1;
      }
      return prev + 1;
    });
  };

  const prevYear = () => {
    setSelectedYear((y) => y - 1);
  };

  const nextYear = () => {
    setSelectedYear((y) => y + 1);
  };

  const setPeriod = (month: number, year: number) => {
    setSelectedMonth(month);
    setSelectedYear(year);
  };

  const setYear = (year: number) => {
    setSelectedYear(year);
  };

  const goToCurrentMonth = () => {
    const today = new Date();
    setSelectedMonth(today.getMonth() + 1);
    setSelectedYear(today.getFullYear());
  };

  const goToCurrentYear = () => {
    setSelectedYear(new Date().getFullYear());
  };

  return (
    <PeriodContext.Provider
      value={{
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
      }}
    >
      {children}
    </PeriodContext.Provider>
  );
}

export function usePeriod() {
  const context = useContext(PeriodContext);
  if (!context) {
    throw new Error("usePeriod must be used within a PeriodProvider");
  }
  return context;
}
