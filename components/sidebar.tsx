"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Settings,
  ShieldCheck,
  Target,
  TrendingUp,
  CreditCard,
  Building2,
  BarChart3,
  PieChart,
  Sun,
  Moon,
  Users,
  LogOut,
  Menu,
  X,
  Wrench,
  Plane,
  Eye,
  EyeOff,
  FileText,
  ChevronDown,
  Search,
  BookOpen,
  Trophy,
  ShoppingBag,
  CalendarCheck2,
  Activity,
  Clock,
  Scale,
} from "lucide-react";
import { openCommandPalette } from "@/components/command-palette";
import { useTheme } from "@/components/theme-context";
import { usePrivacyMode } from "@/components/privacy-context";
import { getUserProfile } from "@/lib/actions";
import { logoutAction } from "@/lib/auth-actions";

export interface SidebarNavItem {
  name: string;
  href: string;
  icon: React.ElementType;
  badge?: string;
}

export interface SidebarNavGroup {
  group: string;
  collapsible?: boolean;
  items: SidebarNavItem[];
}

export const sidebarNavigation: SidebarNavGroup[] = [
  {
    group: "PRINCIPAL",
    items: [
      { name: "Dashboard", href: "/", icon: LayoutDashboard },
      { name: "Contas & Despesas", href: "/contas", icon: Building2 },
      { name: "Cartões de Crédito", href: "/cartoes", icon: CreditCard },
      { name: "Entradas & Receitas", href: "/receitas", icon: TrendingUp },
      { name: "Investimentos", href: "/investimentos", icon: PieChart },
    ],
  },
  {
    group: "VISÃO FINANCEIRA",
    collapsible: true,
    items: [
      { name: "Posso Comprar?", href: "/visao/posso-comprar", icon: ShoppingBag },
      { name: "Dia da Liberdade", href: "/visao/liberdade", icon: CalendarCheck2 },
      { name: "Raio-X de Vazamentos", href: "/visao/raio-x", icon: Activity },
      { name: "Projeção 12 Meses", href: "/visao/projecao", icon: Clock },
      { name: "Divisão Justa", href: "/visao/divisao-justa", icon: Scale },
    ],
  },
  {
    group: "MAIS FERRAMENTAS",
    collapsible: true,
    items: [
      { name: "Reservas & Metas", href: "/metas", icon: Target },
      { name: "Desafios Financeiros", href: "/desafios", icon: Trophy },
      { name: "Planejamento de Viagens", href: "/planejamento", icon: Plane },
      { name: "Guia Orçamentário", href: "/gestao-financeira/orcamentos", icon: BarChart3 },
      { name: "Anotações Financeiras", href: "/anotacoes", icon: FileText },
    ],
  },
  {
    group: "SISTEMA",
    items: [
      { name: "Manual", href: "/manual", icon: BookOpen },
      { name: "Usuários", href: "/usuarios", icon: Users },
      { name: "Configurações", href: "/configuracoes", icon: Settings },
    ],
  },
];

export function Sidebar() {
  const pathname = usePathname();
  const { theme, toggleTheme } = useTheme();
  const { isPrivate, togglePrivacy } = usePrivacyMode();
  const [userName, setUserName] = useState("Usuário");
  const [userAvatar, setUserAvatar] = useState<string | null>(null);
  const [isMaster, setIsMaster] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set());

  // Expande automaticamente o grupo recolhível correspondente à rota ativa
  useEffect(() => {
    const activeCollapsible = sidebarNavigation.filter(
      (g) =>
        g.collapsible &&
        g.items.some(
          (item) =>
            pathname === item.href ||
            (item.href !== "/" && pathname.startsWith(item.href))
        )
    );
    if (activeCollapsible.length > 0) {
      setOpenGroups((prev) => {
        const next = new Set(prev);
        for (const g of activeCollapsible) next.add(g.group);
        return next;
      });
    }
  }, [pathname]);

  const toggleSidebarGroup = (groupName: string) => {
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupName)) next.delete(groupName);
      else next.add(groupName);
      return next;
    });
  };

  useEffect(() => {
    getUserProfile().then((user) => {
      if (user?.name) {
        setUserName(user.name);
      }
      const master = user?.role === "MASTER" || user?.impersonatedBy?.role === "MASTER";
      setIsMaster(Boolean(master));
    });

    try {
      const savedAvatar = localStorage.getItem("kamael-user-avatar");
      if (savedAvatar) setUserAvatar(savedAvatar);
    } catch {
      // Ignora erro de acesso a localStorage
    }

    const handleStorage = () => {
      try {
        const name = localStorage.getItem("kamael-user-name");
        if (name) setUserName(name);
        setUserAvatar(localStorage.getItem("kamael-user-avatar"));
      } catch {
        // Ignora erro
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  // Fecha o menu mobile automaticamente ao trocar de rota
  useEffect(() => {
    setIsMobileOpen(false);
  }, [pathname]);

  const getInitials = (name: string) => {
    const parts = name.trim().split(" ");
    if (parts.length >= 2) return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    return (name[0] || "U").toUpperCase();
  };

  const initials = getInitials(userName);



  const navLink = (href: string, label: string, Icon: React.ElementType, badge?: string) => {
    const active =
      pathname === href ||
      (href !== "/" && pathname.startsWith(href));

    if (badge) {
      return (
        <Link
          key={href}
          href={href}
          prefetch={false}
          onClick={() => setIsMobileOpen(false)}
          className="flex items-center gap-3 px-3.5 py-2.5 text-xs rounded-xl transition-all duration-150 text-slate-400 dark:text-slate-500 hover:bg-amber-50/60 dark:hover:bg-amber-500/5 hover:text-amber-700 dark:hover:text-amber-400 font-semibold group"
          title="Módulo em manutenção — disponível em breve"
        >
          <Icon className="w-4 h-4 flex-shrink-0 text-slate-300 dark:text-slate-600 group-hover:text-amber-500 transition-colors" />
          <span className="flex-1">{label}</span>
          <span className="ml-auto inline-flex items-center gap-1 bg-amber-100 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-400 text-[9px] font-black px-2 py-0.5 rounded-full uppercase tracking-wider whitespace-nowrap">
            <Wrench className="w-2.5 h-2.5" />
            {badge}
          </span>
        </Link>
      );
    }

    return (
      <Link
        key={href}
        href={href}
        prefetch={false}
        onClick={() => setIsMobileOpen(false)}
        className={`flex items-center gap-2.5 px-3 py-1.5 text-[13px] rounded-md transition-colors duration-150 ${
          active
            ? "bg-slate-100 text-slate-950 font-medium dark:bg-zinc-800/90 dark:text-zinc-50"
            : "text-slate-600 hover:text-slate-950 hover:bg-slate-50 font-normal dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-900/70"
        }`}
      >
        <Icon
          className={`w-4 h-4 flex-shrink-0 transition-colors ${
            active ? "text-slate-900 dark:text-zinc-100" : "text-slate-400 dark:text-zinc-500"
          }`}
          strokeWidth={1.75}
        />
        <span>{label}</span>
      </Link>
    );
  };

  const sectionLabel = (text: string) => (
    <span className="text-[9px] font-semibold text-slate-400 dark:text-zinc-500 tracking-[0.16em] px-3 uppercase block mb-1.5">
      {text}
    </span>
  );

  const navigationContent = (
    <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
      {/* Atalho de Busca Rápida (Ctrl+K) */}
      <button
        type="button"
        onClick={() => {
          setIsMobileOpen(false);
          openCommandPalette();
        }}
        className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-xs text-slate-500 dark:text-zinc-400 bg-slate-50 hover:bg-slate-100 dark:bg-zinc-900/80 dark:hover:bg-zinc-800/80 border border-slate-200 dark:border-white/[0.08] transition-colors cursor-pointer"
        title="Abrir busca rápida (Ctrl+K)"
      >
        <span className="flex items-center gap-2">
          <Search className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500" />
          <span className="font-medium">Busca rápida...</span>
        </span>
        <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono font-semibold text-slate-400 dark:text-zinc-500 bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.08] rounded-md">
          Ctrl K
        </kbd>
      </button>

      {sidebarNavigation.map((group) => {
        if (group.collapsible) {
          const isGroupOpen = openGroups.has(group.group);
          return (
            <div key={group.group} className="space-y-0.5">
              <button
                type="button"
                onClick={() => toggleSidebarGroup(group.group)}
                className="w-full flex items-center justify-between px-3 py-1 mb-1 rounded-lg text-[9px] font-semibold text-slate-400 dark:text-zinc-500 hover:text-slate-600 dark:hover:text-zinc-300 tracking-[0.16em] uppercase transition-colors cursor-pointer"
              >
                <span>{group.group}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                    isGroupOpen ? "rotate-180" : ""
                  }`}
                />
              </button>
              {isGroupOpen && (
                <div className="space-y-0.5">
                  {group.items.map((item) =>
                    navLink(item.href, item.name, item.icon, item.badge)
                  )}
                </div>
              )}
            </div>
          );
        }

        const visibleItems = group.items.filter(
          (item) => item.href !== "/usuarios" || isMaster
        );
        if (visibleItems.length === 0) return null;

        return (
          <div key={group.group} className="space-y-0.5">
            {sectionLabel(group.group)}
            {visibleItems.map((item) =>
              navLink(item.href, item.name, item.icon, item.badge)
            )}
          </div>
        );
      })}
    </nav>
  );

  const footerProfile = (
    <div className="p-3 border-t border-slate-100 dark:border-white/[0.06] flex flex-col gap-2">
      <div className="flex items-center justify-between gap-1.5 pt-1">
        <Link
          href="/configuracoes"
          prefetch={false}
          onClick={() => setIsMobileOpen(false)}
          className="flex-1 min-w-0 flex items-center gap-2.5 p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-zinc-900/60 transition-colors duration-150 group"
        >
          {userAvatar ? (
            <img
              src={userAvatar}
              alt={userName}
              className="w-7 h-7 rounded-md object-cover border border-slate-200 dark:border-white/[0.12] flex-shrink-0"
            />
          ) : (
            <div className="w-7 h-7 rounded-md bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 flex items-center justify-center font-semibold text-xs flex-shrink-0">
              {initials}
            </div>
          )}
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-slate-900 dark:text-zinc-100 truncate">{userName}</p>
            <p className="text-[11px] text-slate-400 dark:text-zinc-500 truncate">Minha conta</p>
          </div>
        </Link>
        <button
          onClick={togglePrivacy}
          title={isPrivate ? "Mostrar valores (Modo Privacidade ativo)" : "Ocultar valores (Modo Privacidade)"}
          className={`p-2 rounded-xl transition-all cursor-pointer flex-shrink-0 ${
            isPrivate ? "text-amber-400 bg-amber-400/10" : "text-slate-500 hover:text-slate-800 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-900/60"
          }`}
        >
          {isPrivate ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
        <button
          onClick={toggleTheme}
          title={theme === "dark" ? "Alternar para Modo Claro" : "Alternar para Modo Escuro"}
          className="p-2 text-slate-500 hover:text-slate-800 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-900/60 rounded-xl transition-all cursor-pointer flex-shrink-0"
        >
          {theme === "dark" ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
        </button>
        <button
          onClick={() => {
            try {
              sessionStorage.clear();
            } catch {}
            logoutAction();
          }}
          title="Encerrar Sessão (Sair)"
          className="p-2 text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 rounded-xl transition-all cursor-pointer flex-shrink-0"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* 
        BREAKPOINT RESPONSIVO: MOBILE TOPBAR (< 1024px)
        Menu Hambúrguer com cabeçalho fixo no topo em celulares e tablets, adaptado ao notch
      */}
      <header className="lg:hidden fixed top-0 left-0 right-0 h-[calc(4rem+env(safe-area-inset-top))] pt-[env(safe-area-inset-top)] bg-white/95 dark:bg-[#09090b]/95 backdrop-blur-md border-b border-slate-200/80 dark:border-white/[0.06] px-4 flex items-center justify-between z-40 shadow-xs">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsMobileOpen(!isMobileOpen)}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-900 rounded-xl transition-colors cursor-pointer"
            aria-label="Abrir Menu"
          >
            {isMobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          <Link href="/" prefetch={false} className="flex items-center gap-2">
            <div className="bg-zinc-900 dark:bg-zinc-100 p-1.5 rounded-md text-white dark:text-zinc-950 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" strokeWidth={1.75} />
            </div>
            <span className="font-semibold text-slate-900 dark:text-zinc-100 text-sm tracking-tight">
              Kamael <span className="font-normal text-slate-500 dark:text-zinc-400">Finance</span>
            </span>
          </Link>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => openCommandPalette()}
            title="Busca rápida"
            aria-label="Busca rápida"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
          >
            <Search className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            title={theme === "dark" ? "Alternar para Modo Claro" : "Alternar para Modo Escuro"}
            aria-label="Alternar Tema"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
          >
            {theme === "dark" ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
          </button>
          <button
            type="button"
            onClick={togglePrivacy}
            title={isPrivate ? "Mostrar valores" : "Ocultar valores"}
            aria-label="Alternar Modo Privacidade"
            className={`min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl transition-colors cursor-pointer ${
              isPrivate ? "text-amber-400 bg-amber-400/10" : "text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-900"
            }`}
          >
            {isPrivate ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
          <Link
            href="/configuracoes"
            prefetch={false}
            className="w-8 h-8 ml-0.5 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-white flex items-center justify-center font-bold text-xs shrink-0"
            title="Configurações do perfil"
          >
            {initials}
          </Link>
        </div>
      </header>

      {/* 
        BREAKPOINT RESPONSIVO: MOBILE DRAWER OVERLAY (< 1024px)
        Menu deslizante que abre ao clicar no ícone hambúrguer, com 100dvh e safe areas
      */}
      {isMobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
            onClick={() => setIsMobileOpen(false)}
          />

          <aside className="relative w-72 max-w-[85vw] bg-white dark:bg-[#09090b] border-r border-slate-200 dark:border-white/[0.06] h-[100dvh] pb-[env(safe-area-inset-bottom)] flex flex-col z-10 shadow-2xl animate-in slide-in-from-left duration-200">
            <div className="h-16 pt-[env(safe-area-inset-top)] flex items-center justify-between px-5 border-b border-slate-100 dark:border-white/[0.06]">
              <div className="flex items-center gap-2.5">
                <div className="bg-zinc-900 dark:bg-zinc-100 p-1.5 rounded-md text-white dark:text-zinc-950 flex items-center justify-center">
                  <ShieldCheck className="w-4 h-4" strokeWidth={1.75} />
                </div>
                <span className="font-semibold text-slate-900 dark:text-zinc-100 text-sm tracking-tight">
                  Kamael <span className="font-normal text-slate-500 dark:text-zinc-400">Finance</span>
                </span>
              </div>

              <button
                onClick={() => setIsMobileOpen(false)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 rounded-xl transition-colors cursor-pointer"
                aria-label="Fechar Menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {navigationContent}
            {footerProfile}
          </aside>
        </div>
      )}

      {/* 
        BREAKPOINT RESPONSIVO: DESKTOP SIDEBAR FIXA (> 1024px / lg)
        Menu lateral permanente e fixo para monitores e desktops
      */}
      <aside className="hidden lg:flex w-64 bg-white dark:bg-[#09090b] border-r border-slate-200 dark:border-white/[0.08] h-screen fixed left-0 top-0 flex-col z-30">
        <div className="h-14 flex items-center px-4 border-b border-slate-100 dark:border-white/[0.06] gap-2.5">
          <div className="bg-zinc-900 dark:bg-zinc-100 p-1.5 rounded-md text-white dark:text-zinc-950 flex items-center justify-center flex-shrink-0">
            <ShieldCheck className="w-4 h-4" strokeWidth={1.75} />
          </div>
          <span className="font-semibold text-slate-900 dark:text-zinc-100 text-sm tracking-tight">
            Kamael <span className="font-normal text-slate-500 dark:text-zinc-400">Finance</span>
          </span>
        </div>

        {navigationContent}
        {footerProfile}
      </aside>
    </>
  );
}
