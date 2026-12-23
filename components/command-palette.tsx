"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  LayoutDashboard,
  Building2,
  CreditCard,
  TrendingUp,
  PieChart,
  Target,
  Plane,
  BarChart3,
  FileText,
  Users,
  Settings,
  Sun,
  Moon,
  Eye,
  EyeOff,
  CornerDownLeft,
  X,
  BookOpen,
  Trophy,
  ShoppingBag,
  CalendarCheck2,
  Activity,
  Clock,
  Scale,
} from "lucide-react";
import { useTheme } from "@/components/theme-context";
import { usePrivacyMode } from "@/components/privacy-context";
import { getUserProfile } from "@/lib/actions";

interface CommandItem {
  id: string;
  label: string;
  subtitle: string;
  keywords: string;
  group: "Navegação" | "Ações Rápidas";
  icon: React.ElementType;
  action: () => void;
}

export function openCommandPalette() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("kamael-open-command-palette"));
  }
}

export function CommandPalette() {
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const { isPrivate, togglePrivacy } = usePrivacyMode();

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [isMaster, setIsMaster] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getUserProfile()
      .then((u: any) => {
        setIsMaster(Boolean(u?.role === "MASTER" || u?.impersonatedBy?.role === "MASTER"));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    };
    const onCustomOpen = () => setOpen(true);

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("kamael-open-command-palette", onCustomOpen);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("kamael-open-command-palette", onCustomOpen);
    };
  }, []);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const go = (href: string) => {
      setOpen(false);
      router.push(href);
    };

    return [
      {
        id: "nav-dashboard",
        label: "Dashboard",
        subtitle: "Visão geral, saldos, resumo do mês e baixa rápida",
        keywords: "inicio home painel saldo resumo",
        group: "Navegação",
        icon: LayoutDashboard,
        action: () => go("/"),
      },
      {
        id: "nav-contas",
        label: "Contas & Despesas",
        subtitle: "Contas bancárias, transferências, contas fixas e boletos",
        keywords: "banco conta corrente transferencia pix boleto pagar fixas despesas",
        group: "Navegação",
        icon: Building2,
        action: () => go("/contas"),
      },
      {
        id: "nav-cartoes",
        label: "Cartões de Crédito",
        subtitle: "Limites, faturas abertas e compras parceladas",
        keywords: "cartao credito fatura limite parcela hypercard",
        group: "Navegação",
        icon: CreditCard,
        action: () => go("/cartoes"),
      },
      {
        id: "nav-receitas",
        label: "Entradas & Receitas",
        subtitle: "Salário, recebimentos e previsões de entrada",
        keywords: "salario entrada receita renda dinheiro",
        group: "Navegação",
        icon: TrendingUp,
        action: () => go("/receitas"),
      },
      {
        id: "nav-investimentos",
        label: "Investimentos",
        subtitle: "Renda fixa, ações, cripto e gestão de bancas",
        keywords: "investimento acoes cripto renda fixa banca apostas stake patrimonio",
        group: "Navegação",
        icon: PieChart,
        action: () => go("/investimentos"),
      },
      {
        id: "nav-metas",
        label: "Reservas & Metas",
        subtitle: "Objetivos financeiros e reserva de emergência",
        keywords: "meta reserva emergencia objetivo",
        group: "Navegação",
        icon: Target,
        action: () => go("/metas"),
      },
      {
        id: "nav-posso-comprar",
        label: "Posso Comprar?",
        subtitle: "Visão Financeira · Simule impacto em 12 meses, horas de vida e CDI",
        keywords: "posso comprar simulador parcela avista cdi horas trabalho visao financeira",
        group: "Navegação",
        icon: ShoppingBag,
        action: () => go("/visao/posso-comprar"),
      },
      {
        id: "nav-liberdade",
        label: "Dia da Liberdade",
        subtitle: "Visão Financeira · Mapa de parcelas, bola de neve e quitação de dívidas",
        keywords: "dia liberdade dividas parcelas emprestimo bola de neve avalanche quitacao visao financeira",
        group: "Navegação",
        icon: CalendarCheck2,
        action: () => go("/visao/liberdade"),
      },
      {
        id: "nav-raio-x",
        label: "Raio-X de Vazamentos",
        subtitle: "Visão Financeira · Pequenos gastos anualizados, mapa de calor e saúde",
        keywords: "raio x vazamentos vampiros cafezinho heatmap mapa calor saude financeira visao",
        group: "Navegação",
        icon: Activity,
        action: () => go("/visao/raio-x"),
      },
      {
        id: "nav-projecao",
        label: "Projeção 12 Meses",
        subtitle: "Visão Financeira · Máquina do tempo, cenários E se e autonomia da reserva",
        keywords: "projecao 12 meses futuro maquina tempo cenarios reserva autonomia runway visao",
        group: "Navegação",
        icon: Clock,
        action: () => go("/visao/projecao"),
      },
      {
        id: "nav-divisao-justa",
        label: "Divisão Justa",
        subtitle: "Visão Financeira · Divisão proporcional à renda ou 50/50 para casal e casa",
        keywords: "divisao justa casal casa compartilhada proporcional 50 50 whatsapp acerto visao",
        group: "Navegação",
        icon: Scale,
        action: () => go("/visao/divisao-justa"),
      },
      {
        id: "nav-desafios",
        label: "Desafios Financeiros",
        subtitle: "16 desafios por nível (Iniciante, Intermediário, Avançado) e personalizados",
        keywords: "desafios 10 mil 100 depositos 5050 6 meses 52 semanas 30 dias 90 dias moedinhas 5 reais 100 300 500 1000 progressivo personalizado poupanca",
        group: "Navegação",
        icon: Trophy,
        action: () => go("/desafios"),
      },
      {
        id: "nav-planejamento",
        label: "Planejamento de Viagens",
        subtitle: "Orçamentos e metas de viagens",
        keywords: "viagem ferias planejamento",
        group: "Navegação",
        icon: Plane,
        action: () => go("/planejamento"),
      },
      {
        id: "nav-orcamentos",
        label: "Guia Orçamentário",
        subtitle: "Limites de gastos por categoria",
        keywords: "orcamento categoria limite gastos",
        group: "Navegação",
        icon: BarChart3,
        action: () => go("/gestao-financeira/orcamentos"),
      },
      {
        id: "nav-anotacoes",
        label: "Anotações Financeiras",
        subtitle: "Notas e lembretes pessoais",
        keywords: "notas anotacoes lembrete",
        group: "Navegação",
        icon: FileText,
        action: () => go("/anotacoes"),
      },
      {
        id: "nav-manual",
        label: "Manual",
        subtitle: "Guia básico de uso das telas e dúvidas frequentes",
        keywords: "manual ajuda guia instrucoes tutorial como usar duvidas faq",
        group: "Navegação",
        icon: BookOpen,
        action: () => go("/manual"),
      },
      ...(isMaster
        ? [
            {
              id: "nav-usuarios",
              label: "Usuários",
              subtitle: "Gerenciamento de contas de acesso",
              keywords: "usuarios acesso permissoes",
              group: "Navegação" as const,
              icon: Users,
              action: () => go("/usuarios"),
            },
          ]
        : []),
      {
        id: "nav-config",
        label: "Configurações",
        subtitle: "Perfil, senha e preferências do sistema",
        keywords: "configuracoes perfil senha conta",
        group: "Navegação",
        icon: Settings,
        action: () => go("/configuracoes"),
      },
      {
        id: "action-theme",
        label: theme === "dark" ? "Ativar Modo Claro" : "Ativar Modo Escuro",
        subtitle: "Alternar aparência entre tema claro e grafite escuro",
        keywords: "tema dark light escuro claro cor visual",
        group: "Ações Rápidas",
        icon: theme === "dark" ? Sun : Moon,
        action: () => {
          toggleTheme();
          setOpen(false);
        },
      },
      {
        id: "action-privacy",
        label: isPrivate ? "Mostrar Valores (Desativar Privacidade)" : "Ocultar Valores (Modo Privacidade)",
        subtitle: "Esconde ou revela os saldos e valores em todo o sistema",
        keywords: "privacidade ocultar esconder olho valores",
        group: "Ações Rápidas",
        icon: isPrivate ? Eye : EyeOff,
        action: () => {
          togglePrivacy();
          setOpen(false);
        },
      },
    ];
  }, [router, theme, toggleTheme, isPrivate, togglePrivacy, isMaster]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q)
    );
  }, [items, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === "Enter" && filtered[activeIndex]) {
      e.preventDefault();
      filtered[activeIndex].action();
    }
  };

  if (!open) return null;

  return (
    <div
      onClick={() => setOpen(false)}
      className="fixed inset-0 z-[70] flex items-start justify-center pt-[12vh] px-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white dark:bg-zinc-950 border border-slate-200/80 dark:border-white/[0.1] rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
      >
        {/* Barra de busca */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-100 dark:border-white/[0.06]">
          <Search className="w-4 h-4 text-slate-400 dark:text-zinc-500 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Ir para tela ou ação rápida... (ex: contas, cartões, tema)"
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-zinc-100 placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 cursor-pointer"
            title="Fechar (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Lista de resultados */}
        <div className="max-h-[55vh] overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400 dark:text-zinc-500">
              Nenhum resultado para &ldquo;{query}&rdquo;.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const isActive = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => item.action()}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                    isActive
                      ? "bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300"
                      : "text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-900"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        isActive
                          ? "bg-indigo-100 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400"
                          : "bg-slate-100 dark:bg-zinc-900 text-slate-500 dark:text-zinc-400"
                      }`}
                    >
                      <Icon className="w-4 h-4" strokeWidth={1.75} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-zinc-100 truncate">
                        {item.label}
                      </p>
                      <p className="text-[11px] text-slate-400 dark:text-zinc-500 truncate">
                        {item.subtitle}
                      </p>
                    </div>
                  </div>
                  {isActive && (
                    <CornerDownLeft className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400 shrink-0" />
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Rodapé de dicas */}
        <div className="px-4 py-2.5 border-t border-slate-100 dark:border-white/[0.06] bg-slate-50/70 dark:bg-zinc-900/50 flex items-center justify-between text-[10px] text-slate-400 dark:text-zinc-500">
          <div className="flex items-center gap-3">
            <span>↑↓ navegar</span>
            <span>↵ abrir</span>
            <span>Esc fechar</span>
          </div>
          <span className="font-mono font-semibold">Ctrl + K</span>
        </div>
      </div>
    </div>
  );
}
