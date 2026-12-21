"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import {
  BookOpen,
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
  ArrowUpRight,
  ChevronDown,
  Eye,
  Sun,
  Command,
  X,
} from "lucide-react";

interface QuickStep {
  number: string;
  title: string;
  description: string;
  href: string;
  cta: string;
}

interface ModuleGuide {
  id: string;
  title: string;
  group: "Principal" | "Ferramentas";
  summary: string;
  href: string;
  secondaryHref?: { label: string; href: string };
  icon: React.ElementType;
  tips: string[];
  keywords: string;
}

interface FaqItem {
  id: string;
  question: string;
  answer: string;
  keywords: string;
}

const QUICK_STEPS: QuickStep[] = [
  {
    number: "01",
    title: "Cadastre suas contas",
    description:
      "Adicione os bancos que você usa informando o saldo real atual para começar com o caixa certo.",
    href: "/contas",
    cta: "Ir para Contas",
  },
  {
    number: "02",
    title: "Registre suas entradas",
    description:
      "Lance salário, freelas ou outras receitas do mês para saber quanto entra no seu orçamento.",
    href: "/receitas",
    cta: "Ir para Receitas",
  },
  {
    number: "03",
    title: "Lance despesas e cartões",
    description:
      "Cadastre contas fixas, boletos e cartões de crédito para controlar vencimentos e faturas.",
    href: "/cartoes",
    cta: "Ir para Cartões",
  },
  {
    number: "04",
    title: "Acompanhe no Dashboard",
    description:
      "Veja saldo consolidado, total a pagar no período e projeção de fechamento em tempo real.",
    href: "/",
    cta: "Abrir Dashboard",
  },
];

const MODULE_GUIDES: ModuleGuide[] = [
  {
    id: "dashboard",
    title: "Dashboard",
    group: "Principal",
    summary: "Resumo financeiro do mês selecionado e visão rápida do caixa.",
    href: "/",
    icon: LayoutDashboard,
    tips: [
      "Use o seletor de mês e ano no topo para consultar meses passados ou planejar meses futuros.",
      "Confira Saldo Consolidado, Total a Pagar, Receitas e a projeção de sobra ou déficit do mês.",
      "Dê baixa rápida em contas pendentes e acompanhe o resumo dos cartões direto da tela inicial.",
    ],
    keywords: "inicio painel resumo saldo consolidado projecao mes ano dashboard",
  },
  {
    id: "contas",
    title: "Contas & Despesas",
    group: "Principal",
    summary: "Contas bancárias, contas fixas do mês e extrato detalhado.",
    href: "/contas",
    icon: Building2,
    tips: [
      "Cadastre suas contas bancárias e clique em qualquer conta para abrir o extrato e ajustar o saldo real.",
      "Em Contas Fixas, clique no botão Pagar para quitar uma conta ou use Pagar várias para baixar em lote.",
      "Navegue para anos futuros (ex.: 2027) no seletor de ano para lançar despesas antecipadamente.",
      "Ao excluir um item do extrato, você escolhe se deseja manter o saldo atual ou reverter para o anterior.",
    ],
    keywords: "banco conta corrente despesas fixas extrato boleto pagar lote 2027 saldo",
  },
  {
    id: "cartoes",
    title: "Cartões de Crédito",
    group: "Principal",
    summary: "Controle de limite total, fatura aberta e compras parceladas.",
    href: "/cartoes",
    icon: CreditCard,
    tips: [
      "Acompanhe Limite Total, Fatura Aberta, Parcelas Futuras e o Limite Real Disponível.",
      "Ao registrar uma compra parcelada, o sistema distribui automaticamente as parcelas nos próximos meses.",
      "Clique em Pagar fatura para quitar o mês e debitar o valor automaticamente da conta bancária escolhida.",
    ],
    keywords: "cartao credito fatura limite disponivel parcela parcelado pagar fatura",
  },
  {
    id: "receitas",
    title: "Entradas & Receitas",
    group: "Principal",
    summary: "Registro de salário, rendas extras e valores a receber.",
    href: "/receitas",
    icon: TrendingUp,
    tips: [
      "Lance salário, serviços, reembolsos ou ganhos extras com categoria e data de recebimento.",
      "Edite ou exclua qualquer lançamento rapidamente, inclusive filtrando por período.",
      "Gerencie também Valores a Receber e abata parcelas com crédito automático direto na conta escolhida.",
    ],
    keywords: "entrada receita salario renda extra receber cobranca parcela dinheiro",
  },
  {
    id: "investimentos",
    title: "Investimentos",
    group: "Principal",
    summary: "Patrimônio consolidado por classe de ativo e gestão de bancas.",
    href: "/investimentos",
    icon: PieChart,
    tips: [
      "Organize seus ativos entre Renda Fixa, Ações e FIIs, Criptomoedas, Apostas / Bancas e Outros.",
      "Acompanhe a distribuição da carteira em gráficos e registre novos aportes ou atualizações de valor.",
      "Em Bancas, o saldo é calculado automaticamente: Banca Inicial + Lucro Acumulado + Depósitos − Saques.",
    ],
    keywords: "investimento patrimonio renda fixa acoes fii cripto banca apostas stake aporte",
  },
  {
    id: "metas",
    title: "Reservas & Metas",
    group: "Ferramentas",
    summary: "Objetivos financeiros com metas e calculadora de reserva.",
    href: "/metas",
    icon: Target,
    tips: [
      "Crie objetivos (ex.: reserva de emergência, troca de equipamento, reforma) com valor-alvo.",
      "Registre aportes e acompanhe o percentual concluído de cada meta.",
      "Use a Calculadora de Reserva de Emergência para dimensionar quantos meses de custo fixo guardar.",
    ],
    keywords: "meta reserva emergencia objetivo guardar dinheiro calculadora",
  },
  {
    id: "planejamento",
    title: "Planejamento de Viagens",
    group: "Ferramentas",
    summary: "Orçamento de viagens/eventos com checklist e roteiro.",
    href: "/planejamento",
    icon: Plane,
    tips: [
      "Crie uma viagem com datas de início e fim e cadastre despesas estimadas por categoria.",
      "Clique diretamente nos valores para editar ou marque o status como Pago conforme for quitando.",
      "Use o botão Lançar para enviar uma despesa da viagem direto para o extrato da conta ou cartão.",
      "Organize mala, documentos e programação no checklist em duas colunas.",
    ],
    keywords: "viagem evento planejamento checklist roteiro passagem hotel lancar",
  },
  {
    id: "orcamentos-anotacoes",
    title: "Guia Orçamentário & Anotações",
    group: "Ferramentas",
    summary: "Tetos de gasto por categoria e bloco de notas financeiras.",
    href: "/gestao-financeira/orcamentos",
    secondaryHref: { label: "Abrir Anotações", href: "/anotacoes" },
    icon: BarChart3,
    tips: [
      "No Guia Orçamentário, defina limites mensais por categoria para identificar excessos cedo.",
      "Em Anotações Financeiras, escreva planos anuais, regras de corte de gastos e lembretes.",
      "Fixe anotações importantes no topo e alterne entre os anos de referência quando quiser.",
    ],
    keywords: "orcamento categoria limite teto anotacoes notas lembretes plano anual",
  },
];

const FAQ_ITEMS: FaqItem[] = [
  {
    id: "desfazer-pagamento",
    question: "Paguei uma conta fixa por engano. Como desfazer?",
    answer:
      "Na tela Contas & Despesas, basta clicar novamente no botão verde 'Pago' da linha correspondente para voltar o status para pendente. Se quiser remover o registro do extrato bancário, abra o extrato da conta e exclua a movimentação escolhendo reverter o saldo.",
    keywords: "desfazer pagar pago conta fixa estornar",
  },
  {
    id: "excluir-sem-alterar-saldo",
    question: "Como apago um registro do extrato sem alterar meu saldo atual?",
    answer:
      "Abra a conta bancária desejada em Contas & Despesas, clique no ícone de lixeira na linha do extrato e escolha a opção 'Não alterar saldo'. Assim o histórico fica limpo mantendo exatamente o saldo atual.",
    keywords: "excluir apagar extrato manter saldo reverter historico",
  },
  {
    id: "limite-cartao-diferente",
    question: "Por que o limite disponível do cartão considera mais do que a fatura do mês?",
    answer:
      "O Limite Real Disponível desconta tanto a fatura aberta do mês atual quanto todas as parcelas futuras de compras parceladas que ainda vão vencer. Isso garante que o número mostrado seja igual ao poder de compra real no banco.",
    keywords: "cartao limite disponivel fatura parcelas futuras diferenca",
  },
  {
    id: "despesas-futuras",
    question: "Consigo cadastrar despesas para o próximo ano (ex.: 2027)?",
    answer:
      "Sim. Em Contas & Despesas, use as setas ao lado do seletor de ano para avançar para 2027 (ou outros anos) ou escolha diretamente o mês e ano desejados ao criar/editar uma despesa.",
    keywords: "ano futuro 2027 despesas futuras cadastrar proximo ano",
  },
  {
    id: "usar-no-celular",
    question: "Qual a melhor forma de navegar no celular?",
    answer:
      "Use a barra fixa na parte inferior para alternar rapidamente entre Início, Contas, Cartões, Receitas e Investimentos. Para acessar Metas, Planejamento, Configurações e este Manual, toque no botão de menu no canto superior esquerdo.",
    keywords: "celular mobile telefone navegacao menu",
  },
];

export default function ManualPage() {
  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState<"Todos" | "Principal" | "Ferramentas">("Todos");
  const [openFaqId, setOpenFaqId] = useState<string | null>(FAQ_ITEMS[0].id);

  const normalizedSearch = search.trim().toLowerCase();

  const filteredModules = useMemo(() => {
    return MODULE_GUIDES.filter((mod) => {
      const matchesGroup = groupFilter === "Todos" || mod.group === groupFilter;
      if (!matchesGroup) return false;
      if (!normalizedSearch) return true;
      const haystack = `${mod.title} ${mod.summary} ${mod.tips.join(" ")} ${mod.keywords}`.toLowerCase();
      return haystack.includes(normalizedSearch);
    });
  }, [groupFilter, normalizedSearch]);

  const filteredFaqs = useMemo(() => {
    if (!normalizedSearch) return FAQ_ITEMS;
    return FAQ_ITEMS.filter((faq) => {
      const haystack = `${faq.question} ${faq.answer} ${faq.keywords}`.toLowerCase();
      return haystack.includes(normalizedSearch);
    });
  }, [normalizedSearch]);

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto space-y-8 text-slate-900 dark:text-zinc-100">
      {/* ── 1. HEADER DA PÁGINA ────────────────────────────────────────────── */}
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-zinc-50">
            Manual de uso
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 mt-1 max-w-2xl">
            Guia rápido com o essencial de cada tela para começar a organizar suas finanças no Kamael Finance.
          </p>
        </div>

        {/* Busca rápida no manual */}
        <div className="relative w-full md:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar tópico (ex: fatura, extrato, 2027)..."
            className="w-full rounded-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] pl-8 pr-8 py-2 text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 transition-colors"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 cursor-pointer"
              aria-label="Limpar busca"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </header>

      {/* ── 2. PRIMEIROS PASSOS (4 PASSOS RÁPIDOS) ─────────────────────────── */}
      {!normalizedSearch && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-50">
              Comece por aqui — 4 passos rápidos
            </h2>
            <span className="text-xs text-slate-500 dark:text-zinc-400 hidden sm:inline">
              Ordem recomendada para configurar sua conta
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {QUICK_STEPS.map((step) => (
              <div
                key={step.number}
                className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <span className="text-[11px] font-semibold text-slate-400 dark:text-zinc-500 tabular-nums">
                    Passo {step.number}
                  </span>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-50">
                    {step.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed">
                    {step.description}
                  </p>
                </div>

                <Link
                  href={step.href}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-900 dark:text-zinc-100 hover:underline underline-offset-4 w-fit"
                >
                  <span>{step.cta}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ── 3. GUIA BÁSICO POR TELA ────────────────────────────────────────── */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-50">
              O básico de cada tela
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              Veja para que serve cada módulo e o que você pode fazer no dia a dia.
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.08] rounded-md self-start">
            {(["Todos", "Principal", "Ferramentas"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setGroupFilter(tab)}
                className={`px-3 py-1 text-xs font-medium rounded-sm transition-colors cursor-pointer ${
                  groupFilter === tab
                    ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-50 border border-slate-200/80 dark:border-white/[0.08]"
                    : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {filteredModules.length === 0 ? (
          <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-10 text-center space-y-2">
            <BookOpen className="w-6 h-6 text-slate-400 dark:text-zinc-500 mx-auto" />
            <p className="text-xs font-medium text-slate-600 dark:text-zinc-300">
              Nenhum módulo encontrado para &quot;{search}&quot;.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setGroupFilter("Todos");
              }}
              className="text-xs font-medium text-slate-900 dark:text-zinc-100 underline underline-offset-2 cursor-pointer"
            >
              Limpar filtros
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredModules.map((mod) => {
              const Icon = mod.icon;
              return (
                <article
                  key={mod.id}
                  className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-md bg-slate-100 dark:bg-zinc-800 border border-slate-200/80 dark:border-white/[0.08] flex items-center justify-center shrink-0 text-slate-700 dark:text-zinc-200 mt-0.5">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-50">
                            {mod.title}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                            {mod.summary}
                          </p>
                        </div>
                      </div>

                      <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 shrink-0">
                        {mod.group}
                      </span>
                    </div>

                    <ul className="space-y-2 border-t border-slate-100 dark:border-white/[0.06] pt-3">
                      {mod.tips.map((tip, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2 text-xs text-slate-600 dark:text-zinc-300 leading-relaxed"
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-slate-300 dark:bg-zinc-600 mt-1.5 shrink-0" />
                          <span>{tip}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                    <Link
                      href={mod.href}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-xs font-medium text-slate-700 dark:text-zinc-200 transition-colors"
                    >
                      <span>Abrir tela</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>

                    {mod.secondaryHref && (
                      <Link
                        href={mod.secondaryHref.href}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-xs font-medium text-slate-700 dark:text-zinc-200 transition-colors"
                      >
                        <FileText className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500" />
                        <span>{mod.secondaryHref.label}</span>
                      </Link>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* ── 4. ATALHOS ÚTEIS DO SISTEMA ────────────────────────────────────── */}
      {!normalizedSearch && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-50">
            Atalhos e recursos úteis
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 flex items-start gap-3">
              <div className="w-8 h-8 rounded-md bg-slate-100 dark:bg-zinc-800 border border-slate-200/80 dark:border-white/[0.08] flex items-center justify-center shrink-0 text-slate-700 dark:text-zinc-200">
                <Command className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-semibold text-slate-900 dark:text-zinc-50">
                  Busca rápida (Ctrl + K)
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 leading-relaxed">
                  Pressione <kbd className="px-1.5 py-0.5 text-[10px] font-medium bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-white/[0.1] rounded">Ctrl</kbd> + <kbd className="px-1.5 py-0.5 text-[10px] font-medium bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-white/[0.1] rounded">K</kbd> no computador para pular para qualquer tela.
                </p>
              </div>
            </div>

            <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 flex items-start gap-3">
              <div className="w-8 h-8 rounded-md bg-slate-100 dark:bg-zinc-800 border border-slate-200/80 dark:border-white/[0.08] flex items-center justify-center shrink-0 text-slate-700 dark:text-zinc-200">
                <Eye className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-semibold text-slate-900 dark:text-zinc-50">
                  Modo privacidade
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 leading-relaxed">
                  Clique no ícone de olho na barra lateral para ocultar todos os valores financeiros da tela.
                </p>
              </div>
            </div>

            <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-4 flex items-start gap-3">
              <div className="w-8 h-8 rounded-md bg-slate-100 dark:bg-zinc-800 border border-slate-200/80 dark:border-white/[0.08] flex items-center justify-center shrink-0 text-slate-700 dark:text-zinc-200">
                <Sun className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-semibold text-slate-900 dark:text-zinc-50">
                  Tema claro e escuro
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 leading-relaxed">
                  Alterne entre o modo claro e o modo escuro grafite direto pelo menu lateral ou em Configurações.
                </p>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ── 5. DÚVIDAS FREQUENTES (FAQ) ────────────────────────────────────── */}
      {filteredFaqs.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-50">
            Dúvidas frequentes
          </h2>

          <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg divide-y divide-slate-200/80 dark:divide-white/[0.08]">
            {filteredFaqs.map((faq) => {
              const isOpen = openFaqId === faq.id;
              return (
                <div key={faq.id}>
                  <button
                    type="button"
                    onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                    className="w-full px-5 py-3.5 flex items-center justify-between gap-4 text-left hover:bg-slate-50/70 dark:hover:bg-zinc-800/30 transition-colors cursor-pointer"
                  >
                    <span className="text-xs sm:text-[13px] font-medium text-slate-900 dark:text-zinc-100">
                      {faq.question}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-400 dark:text-zinc-500 shrink-0 transition-transform duration-150 ${
                        isOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-4 text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
                      {faq.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
