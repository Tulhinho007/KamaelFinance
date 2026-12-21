"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { Sidebar } from "@/components/sidebar";
import { MobileNav } from "@/components/mobile-nav";
import { ImpersonationBanner } from "@/components/impersonation-banner";
import { CommandPalette } from "@/components/command-palette";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAuthPage = pathname === "/login" || pathname === "/cadastro";
  const isLegalPage = pathname === "/privacidade" || pathname === "/termos";

  if (isAuthPage) {
    return <main className="w-full min-h-screen bg-[#09090b] text-zinc-100 auth-dark-surface">{children}</main>;
  }

  if (isLegalPage) {
    return <main className="w-full min-h-screen bg-[#f8fafc] text-slate-900 dark:bg-[#09090b] dark:text-zinc-100">{children}</main>;
  }

  return (
    <>
      <Sidebar />
      {/* 
        BREAKPOINT RESPONSIVO:
        Mobile (< 1024px): pt-[calc(4rem+env(safe-area-inset-top))] e pl-0 (largura total)
        Desktop (>= 1024px): pt-0 e pl-64 (espaço da sidebar fixa)
        Proteções: 100dvh para evitar saltos de barra de URL móvel e overflow-x-hidden
      */}
      <main className="flex-1 pl-0 lg:pl-64 pt-[calc(4rem+env(safe-area-inset-top))] lg:pt-0 pb-24 lg:pb-8 min-h-[100dvh] w-full max-w-full overflow-x-hidden transition-all duration-200 flex flex-col">
        <ImpersonationBanner />
        <div className="flex-1 w-full">
          {children}
        </div>
      </main>
      <MobileNav />
      <CommandPalette />
    </>
  );
}
