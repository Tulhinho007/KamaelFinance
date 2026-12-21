import React from "react";
import Link from "next/link";
import { ShieldCheck, ArrowLeft, FileText, UserCheck, AlertCircle, Scale } from "lucide-react";

export const metadata = {
  title: "Termos de Uso | Kamael Finance",
  description: "Condições gerais de uso da plataforma Kamael Finance.",
};

export default function TermosPage() {
  return (
    <div className="min-h-screen bg-[#f8fafc] dark:bg-[#09090b] text-slate-900 dark:text-zinc-100 px-4 py-8 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Topo */}
        <div className="flex items-center justify-between gap-4">
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Voltar</span>
          </Link>
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-zinc-200">
            <ShieldCheck className="w-4 h-4" />
            <span>Kamael Finance</span>
          </div>
        </div>

        {/* Documento principal */}
        <article className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-6 sm:p-8 space-y-6">
          <header className="border-b border-slate-100 dark:border-white/[0.08] pb-5 space-y-1.5">
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-zinc-50">
              Termos de Uso
            </h1>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Última atualização: Dezembro de 2026
            </p>
          </header>

          <p className="text-sm text-slate-600 dark:text-zinc-300 leading-relaxed">
            Ao criar uma conta e utilizar o <strong>Kamael Finance</strong>, você concorda com as regras abaixo,
            elaboradas para manter a plataforma simples, transparente e segura para todos os usuários.
          </p>

          <section className="space-y-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
              <FileText className="w-4 h-4 text-slate-500 dark:text-zinc-400" />
              1. Finalidade da plataforma
            </h2>
            <p className="text-sm text-slate-600 dark:text-zinc-300 leading-relaxed">
              O Kamael Finance é uma ferramenta de <strong>organização e controle financeiro pessoal</strong>. A
              plataforma não realiza movimentações bancárias reais, não presta consultoria financeira, contábil ou
              tributária, e não faz recomendações de compra ou venda de ativos.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-slate-500 dark:text-zinc-400" />
              2. Conta e responsabilidade do usuário
            </h2>
            <ul className="list-disc pl-5 space-y-1.5 text-sm text-slate-600 dark:text-zinc-300">
              <li>O acesso é pessoal e intransferível. Mantenha sua senha forte e em sigilo.</li>
              <li>
                Você é responsável pela veracidade das informações lançadas e pela conferência de valores, datas de
                vencimento e saldos junto às suas instituições financeiras.
              </li>
              <li>
                É proibido tentar explorar vulnerabilidades, automatizar ataques ou acessar dados que não pertençam à sua
                própria conta, sujeito ao bloqueio imediato do acesso.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-slate-500 dark:text-zinc-400" />
              3. Disponibilidade e evolução contínua
            </h2>
            <p className="text-sm text-slate-600 dark:text-zinc-300 leading-relaxed">
              O sistema recebe melhorias contínuas e pode passar por janelas breves de manutenção técnica. Recomendamos
              exportar periodicamente seus dados pela tela de Configurações como cópia pessoal de segurança.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
              <Scale className="w-4 h-4 text-slate-500 dark:text-zinc-400" />
              4. Privacidade e encerramento
            </h2>
            <p className="text-sm text-slate-600 dark:text-zinc-300 leading-relaxed">
              O tratamento dos seus dados segue integralmente a nossa{" "}
              <Link href="/privacidade" className="underline underline-offset-2 font-medium text-slate-900 dark:text-zinc-100">
                Política de Privacidade (LGPD)
              </Link>
              . Você pode cancelar e excluir permanentemente sua conta e todos os seus dados a qualquer momento em
              Configurações.
            </p>
          </section>

          <footer className="pt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-zinc-400 border-t border-slate-100 dark:border-white/[0.08]">
            <Link href="/privacidade" className="underline underline-offset-2 hover:text-slate-900 dark:hover:text-zinc-100">
              Ler Política de Privacidade (LGPD)
            </Link>
            <Link href="/cadastro" className="underline underline-offset-2 hover:text-slate-900 dark:hover:text-zinc-100">
              Ir para o Cadastro
            </Link>
          </footer>
        </article>
      </div>
    </div>
  );
}
