"use client";

import React from "react";
import { BudgetCalculator } from "@/components/budget-calculator";

export default function OrcamentosPage() {
  return (
    <main className="min-h-screen bg-[#F8FAFC] dark:bg-[#09090b] px-4 py-6 sm:px-6 lg:px-8">
      <BudgetCalculator />
    </main>
  );
}
