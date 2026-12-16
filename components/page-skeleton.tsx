import React from "react";

interface PageSkeletonProps {
  variant?: "dashboard" | "table" | "cards";
  maxWidthClass?: string;
}

export function PageSkeleton({
  variant = "dashboard",
  maxWidthClass = "max-w-7xl",
}: PageSkeletonProps) {
  return (
    <div className={`${maxWidthClass} mx-auto p-4 sm:p-6 md:p-8 space-y-6 animate-pulse`}>
      {/* Header placeholder */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="h-3 w-28 rounded-lg bg-slate-200/80 dark:bg-zinc-800/80" />
          <div className="h-7 w-56 rounded-xl bg-slate-200 dark:bg-zinc-800" />
          <div className="h-3.5 w-72 rounded-lg bg-slate-100 dark:bg-zinc-900" />
        </div>
        <div className="flex items-center gap-2">
          <div className="h-9 w-28 rounded-xl bg-slate-200/80 dark:bg-zinc-800/80" />
          <div className="h-9 w-36 rounded-xl bg-slate-200 dark:bg-zinc-800" />
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-36 rounded-2xl bg-white dark:bg-zinc-900/70 border border-slate-200/70 dark:border-white/[0.08] p-5 flex flex-col justify-between"
          >
            <div className="flex items-center justify-between">
              <div className="h-3 w-28 rounded bg-slate-200 dark:bg-zinc-800" />
              <div className="h-8 w-8 rounded-xl bg-slate-100 dark:bg-zinc-800/80" />
            </div>
            <div className="h-8 w-40 rounded-lg bg-slate-200 dark:bg-zinc-800" />
            <div className="h-3 w-full rounded bg-slate-100 dark:bg-zinc-800/60" />
          </div>
        ))}
      </div>

      {/* Main content area */}
      {variant === "cards" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-56 rounded-2xl bg-white dark:bg-zinc-900/70 border border-slate-200/70 dark:border-white/[0.08] p-5 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between">
                <div className="h-5 w-32 rounded-lg bg-slate-200 dark:bg-zinc-800" />
                <div className="h-7 w-20 rounded-xl bg-slate-100 dark:bg-zinc-800/80" />
              </div>
              <div className="h-16 w-full rounded-xl bg-slate-100/80 dark:bg-zinc-950/60" />
              <div className="h-2.5 w-full rounded-full bg-slate-200/80 dark:bg-zinc-800" />
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl bg-white dark:bg-zinc-900/70 border border-slate-200/70 dark:border-white/[0.08] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-white/[0.06] flex items-center justify-between">
            <div className="h-4 w-48 rounded bg-slate-200 dark:bg-zinc-800" />
            <div className="h-6 w-28 rounded-lg bg-slate-100 dark:bg-zinc-800/80" />
          </div>
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {[0, 1, 2, 3, 4].map((row) => (
              <div key={row} className="px-5 py-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 flex-1">
                  <div className="h-8 w-8 rounded-xl bg-slate-100 dark:bg-zinc-800/80 shrink-0" />
                  <div className="space-y-1.5 flex-1 max-w-xs">
                    <div className="h-3.5 w-44 rounded bg-slate-200 dark:bg-zinc-800" />
                    <div className="h-2.5 w-28 rounded bg-slate-100 dark:bg-zinc-800/60" />
                  </div>
                </div>
                <div className="h-4 w-24 rounded bg-slate-200 dark:bg-zinc-800" />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
