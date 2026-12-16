"use client";

import React from "react";
import { usePrivacyMode } from "@/components/privacy-context";

export type MetricKpiVariant = "neutral" | "success" | "danger" | "warning";

export interface MetricKpiBadgeObject {
  text: string;
  variant?: MetricKpiVariant | string;
}

export interface MetricKpiCardProps {
  label: string;
  value: React.ReactNode;
  subtext?: React.ReactNode;
  variant?: MetricKpiVariant;
  icon?: React.ElementType;
  badge?: React.ReactNode | MetricKpiBadgeObject;
  footer?: React.ReactNode;
  onClick?: () => void;
  className?: string;
  isLoading?: boolean;
  children?: React.ReactNode;
}

const valueColorByVariant: Record<MetricKpiVariant, string> = {
  success: "text-emerald-600 dark:text-emerald-400",
  danger: "text-rose-600 dark:text-rose-400",
  warning: "text-amber-600 dark:text-amber-400",
  neutral: "text-slate-900 dark:text-zinc-100",
};

const dotColorByVariant: Record<string, string> = {
  success: "bg-emerald-500",
  danger: "bg-rose-500",
  warning: "bg-amber-500",
  neutral: "bg-slate-400 dark:bg-zinc-500",
};

function renderFormattedValue(val: React.ReactNode) {
  if (typeof val === "string") {
    const commaIdx = val.lastIndexOf(",");
    if (commaIdx !== -1 && /,\d{2}$/.test(val.trim())) {
      const intPart = val.slice(0, commaIdx);
      const decPart = val.slice(commaIdx);
      return (
        <>
          {intPart}
          <span className="text-[0.82em] font-medium opacity-55">{decPart}</span>
        </>
      );
    }
  }
  return val;
}

export function MetricKpiCard({
  label,
  value,
  subtext,
  variant = "neutral",
  badge,
  footer,
  onClick,
  className = "",
  isLoading = false,
  children,
}: MetricKpiCardProps) {
  const { isPrivate } = usePrivacyMode();
  const valueColor = valueColorByVariant[variant] || valueColorByVariant.neutral;

  const renderMetadataLine = () => {
    if (subtext) {
      return (
        <div className="text-xs text-slate-500 dark:text-zinc-400 mt-1.5 line-clamp-1">
          {subtext}
        </div>
      );
    }
    if (badge && typeof badge === "object" && "text" in badge) {
      const bObj = badge as MetricKpiBadgeObject;
      const dot = dotColorByVariant[bObj.variant || "neutral"] || dotColorByVariant.neutral;
      const text =
        isPrivate && typeof bObj.text === "string" && (bObj.text.includes("%") || bObj.text.includes("R$"))
          ? "••••"
          : bObj.text;
      return (
        <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-zinc-400 mt-1.5">
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dot}`} />
          <span className="truncate">{text}</span>
        </div>
      );
    }
    return null;
  };

  return (
    <div
      onClick={onClick}
      className={`rounded-lg p-5 bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] flex flex-col justify-between transition-colors ${
        onClick ? "cursor-pointer hover:border-slate-300 dark:hover:border-white/[0.16]" : ""
      } ${className}`}
    >
      <div>
        {/* 1. Rótulo discreto em sentence case */}
        <p className="text-xs font-medium text-slate-500 dark:text-zinc-400 leading-tight">
          {label}
        </p>

        {/* 2. Valor principal com peso 600 e tracking fechado */}
        {isLoading ? (
          <div className="h-8 w-32 bg-slate-100 dark:bg-zinc-800 rounded-md animate-pulse mt-2" />
        ) : (
          <div
            className={`text-2xl font-semibold tracking-[-0.025em] tabular-nums font-tnum mt-2 leading-none ${valueColor}`}
          >
            {isPrivate ? (
              <span className="font-mono tracking-widest text-slate-400 dark:text-zinc-500 select-none">
                R$ •••••
              </span>
            ) : (
              renderFormattedValue(value)
            )}
          </div>
        )}

        {/* 3. Metadado único e discreto */}
        {!isLoading && renderMetadataLine()}

        {/* Conteúdo adicional opcional */}
        {children && !isLoading && children}
      </div>

      {footer && (
        <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-white/[0.06] flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
          {footer}
        </div>
      )}
    </div>
  );
}

export default MetricKpiCard;
