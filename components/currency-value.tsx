"use client";

import React from "react";
import { usePrivacyMode } from "@/components/privacy-context";

export interface CurrencyValueProps {
  value: number | string | null | undefined;
  className?: string;
  prefix?: string;
  currencyPrefix?: string;
  mask?: string;
  showSign?: boolean;
  title?: string;
  allowPrivate?: boolean;
  subtleCents?: boolean;
}

export function formatBRL(amount: number): string {
  return amount.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

export function CurrencyValue({
  value,
  className = "",
  prefix = "",
  currencyPrefix = "R$",
  mask = "•••••",
  showSign = false,
  title,
  allowPrivate = true,
  subtleCents = true,
}: CurrencyValueProps) {
  const { isPrivate } = usePrivacyMode();

  const num = typeof value === "string" ? parseFloat(value) : (value ?? 0);
  const isValidNum = !isNaN(num);

  if (allowPrivate && isPrivate) {
    return (
      <span
        className={`font-mono tracking-widest text-slate-400 dark:text-zinc-500 select-none ${className}`}
        title={title || "Valor oculto no Modo Privacidade"}
      >
        {currencyPrefix} {mask}
      </span>
    );
  }

  const formatted = isValidNum ? formatBRL(Math.abs(num)) : `${currencyPrefix} 0,00`;

  let signPrefix = prefix;
  if (showSign && isValidNum) {
    if (num > 0 && !prefix.includes("+")) {
      signPrefix = `+ ${prefix}`;
    } else if (num < 0 && !prefix.includes("-")) {
      signPrefix = `- ${prefix}`;
    }
  } else if (isValidNum && num < 0 && !prefix.includes("-")) {
    signPrefix = `- ${prefix}`;
  }

  const commaIndex = subtleCents ? formatted.lastIndexOf(",") : -1;

  if (commaIndex !== -1) {
    const integerPart = formatted.slice(0, commaIndex);
    const centsPart = formatted.slice(commaIndex);
    return (
      <span className={`tabular-nums ${className}`} title={title}>
        {signPrefix}
        {integerPart}
        <span className="text-[0.82em] font-medium opacity-55">{centsPart}</span>
      </span>
    );
  }

  return (
    <span className={`tabular-nums ${className}`} title={title}>
      {signPrefix}{formatted}
    </span>
  );
}
