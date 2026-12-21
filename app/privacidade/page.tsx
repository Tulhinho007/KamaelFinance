import React from "react";
import Link from "next/link";
import { ShieldCheck, ArrowLeft, Lock, Database, Download, Trash2, Mail } from "lucide-react";

export const metadata = {
  title: "Política de Privacidade (LGPD) | Kamael Finance",
  description: "Como o Kamael Finance protege seus dados pessoais e financeiros conforme a LGPD.",
};

export default function PrivacidadePage() {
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
              Política de Privacidade e Proteção de Dados (LGPD)
            </h1>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Última atualização: Dezembro de 2026 · Em conformidade com a Lei nº 13.709/2018 (LGPD)
            </p>
          </header>

          <p className="text-sm text-slate-600 dark:text-zinc-300 leading-relaxed">
            A sua privacidade financeira é prioridade no <strong>Kamael Finance</strong>. Esta política explica de forma
            direta quais informações coletamos, como protegemos sua conta e quais direitos você tem sobre os seus dados.
          </p>

          <section className="space-y-2.5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
              <Database className="w-4 h-4 text-slate-500 dark:text-zinc-400" />
              1. Quais dados coletamos
            </h2>
            <ul className="list-disc pl-5 space-y-1.5 text-sm text-slate-600 dark:text-zinc-300">
              <li>
                <strong>Dados cadastrais:</strong> nome, e-mail, telefone (opcional) e senha armazenada exclusivamente em
                formato criptografado irreversível (<code className="text-xs">scrypt</code> com salt único).
              </li>
              <li>
                <strong>Dados financeiros inseridos por você:</strong> contas, cartões, receitas, despesas, investimentos,
                metas, planejamentos de viagem e anotações financeiras.
              </li>
              <li>
                <strong>Registros mínimos de segurança:</strong> data/hora de acesso, endereço IP e navegador para
                prevenção contra invasões, força bruta e abuso automatizado.
              </li>
            </ul>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              O Kamael Finance <strong>não solicita nem armazena senhas bancárias, números completos de cartão de crédito ou CVV</strong>.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
              <Lock className="w-4 h-4 text-slate-500 dark:text-zinc-400" />
              2. Isolamento, segurança e não compartilhamento
            </h2>
            <ul className="list-disc pl-5 space-y-1.5 text-sm text-slate-600 dark:text-zinc-300">
              <li>
                <strong>Isolamento por conta:</strong> seus lançamentos são vinculados estritamente ao seu identificador de
                usuário e validados no servidor em cada operação. Nenhum outro usuário consegue visualizar, editar ou apagar seus dados.
              </li>
              <li>
                <strong>Sem venda ou compartilhamento:</strong> nunca vendemos, alugamos ou compartilhamos seus dados
                financeiros com terceiros, anunciantes ou bureaus de crédito.
              </li>
              <li>
                <strong>Proteção técnica:</strong> comunicação criptografada via HTTPS/TLS, cookies de sessão{" "}
                <code className="text-xs">HttpOnly</code> assinados com HMAC-SHA256, bloqueio automático contra tentativas
                de força bruta e proteção nativa contra bots.
              </li>
            </ul>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
              <Download className="w-4 h-4 text-slate-500 dark:text-zinc-400" />
              3. Seus direitos pela LGPD (acesso, portabilidade e exclusão)
            </h2>
            <p className="text-sm text-slate-600 dark:text-zinc-300 leading-relaxed">
              A qualquer momento, diretamente na tela de <strong>Configurações → Privacidade e LGPD</strong> dentro do
              sistema, você pode:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-sm text-slate-600 dark:text-zinc-300">
              <li>Corrigir seus dados cadastrais e atualizar sua senha.</li>
              <li>Encerrar todas as sessões abertas em outros dispositivos com 1 clique.</li>
              <li>
                <strong>Exportar uma cópia completa dos seus dados</strong> em formato estruturado (<code className="text-xs">JSON</code>).
              </li>
              <li>
                <strong>Excluir permanentemente sua conta e todos os seus registros</strong> com confirmação de senha.
              </li>
            </ul>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-slate-500 dark:text-zinc-400" />
              4. Retenção e eliminação de dados
            </h2>
            <p className="text-sm text-slate-600 dark:text-zinc-300 leading-relaxed">
              Seus dados permanecem armazenados apenas enquanto sua conta estiver ativa. Ao solicitar a exclusão da conta,
              todas as carteiras, lançamentos, metas, investimentos, planejamentos, assinaturas e registros associados são
              removidos definitivamente do banco de dados.
            </p>
          </section>

          <section className="space-y-2 border-t border-slate-100 dark:border-white/[0.08] pt-5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
              <Mail className="w-4 h-4 text-slate-500 dark:text-zinc-400" />
              5. Contato e dúvidas
            </h2>
            <p className="text-sm text-slate-600 dark:text-zinc-300 leading-relaxed">
              Em caso de dúvidas sobre privacidade ou solicitações relacionadas à LGPD, entre em contato diretamente com o
              administrador da plataforma pelo canal oficial de suporte informado no momento da contratação.
            </p>
          </section>

          <footer className="pt-2 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-zinc-400 border-t border-slate-100 dark:border-white/[0.08]">
            <Link href="/termos" className="underline underline-offset-2 hover:text-slate-900 dark:hover:text-zinc-100">
              Ler Termos de Uso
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
