"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShieldCheck, Mail, Lock, Eye, EyeOff, ArrowRight, AlertCircle, Loader2, KeyRound, CheckCircle2, X, ShieldAlert, Sun, Moon } from "lucide-react";
import { loginAction, checkUserRecoveryStatusAction, recoverMasterPasswordAction } from "@/lib/auth-actions";
import type { PowSolution } from "@/lib/pow-challenge";
import { useTheme } from "@/components/theme-context";
import { NativeBotShield } from "@/components/native-bot-shield";

export default function LoginPage() {
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [hpWebsite, setHpWebsite] = useState("");
  const [hpConfirm, setHpConfirm] = useState("");
  const [powSolution, setPowSolution] = useState<PowSolution | null>(null);
  const [powResetKey, setPowResetKey] = useState(0);
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  // Limpa caches locais de sessão anterior ao abrir a tela de login (evita flash de dados entre contas no mesmo navegador)
  useEffect(() => {
    try {
      sessionStorage.clear();
    } catch {}
  }, []);

  // Modal de Recuperação de Senha
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotStep, setForgotStep] = useState<"check" | "membro" | "master" | "success">("check");
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotRecoveryConfigured, setForgotRecoveryConfigured] = useState(true);
  const [forgotKey, setForgotKey] = useState("");
  const [forgotNewPass, setForgotNewPass] = useState("");
  const [forgotConfirmPass, setForgotConfirmPass] = useState("");
  const [showForgotPass, setShowForgotPass] = useState(false);
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState("");

  const handleOpenForgot = () => {
    setForgotStep("check");
    setForgotEmail(email || "");
    setForgotKey("");
    setForgotNewPass("");
    setForgotConfirmPass("");
    setForgotError("");
    setShowForgotModal(true);
  };

  const handleCheckEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError("");

    if (!forgotEmail.trim()) {
      setForgotError("Informe o seu e-mail cadastrado.");
      return;
    }

    setForgotLoading(true);
    try {
      const res = await checkUserRecoveryStatusAction(forgotEmail);
      if (res.error) {
        setForgotError(res.error);
        return;
      }

      if (res.step === "master") {
        setForgotRecoveryConfigured(res.recoveryConfigured !== false);
        setForgotStep("master");
      } else {
        setForgotStep("membro");
      }
    } catch (err: any) {
      setForgotError(err.message || "Erro ao verificar e-mail.");
    } finally {
      setForgotLoading(false);
    }
  };

  const handleResetMaster = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError("");

    if (!forgotKey.trim()) {
      setForgotError("Informe a Chave Mestra de Segurança.");
      return;
    }
    if (!forgotNewPass || forgotNewPass.length < 8) {
      setForgotError("A nova senha deve ter no mínimo 8 caracteres.");
      return;
    }
    if (forgotNewPass !== forgotConfirmPass) {
      setForgotError("A confirmação da senha não confere.");
      return;
    }

    setForgotLoading(true);
    try {
      const res = await recoverMasterPasswordAction({
        email: forgotEmail,
        recoveryKey: forgotKey,
        newPassword: forgotNewPass,
      });

      if (!res.success) {
        setForgotError(res.error || "Falha ao redefinir senha.");
        return;
      }

      // Sucesso
      setForgotStep("success");
      // Atualiza os campos na tela de login
      setEmail(forgotEmail);
      setPassword(forgotNewPass);
    } catch (err: any) {
      setForgotError(err.message || "Erro ao conectar ao servidor.");
    } finally {
      setForgotLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage("");

    if (!email.trim()) {
      setErrorMessage("Por favor, informe seu e-mail de acesso.");
      return;
    }
    if (!password) {
      setErrorMessage("Por favor, informe sua senha.");
      return;
    }

    if (!powSolution) {
      setErrorMessage("Aguarde a verificação anti-bot concluir (menos de 1 segundo).");
      return;
    }

    setIsLoading(true);

    try {
      const res = await loginAction({
        email,
        password,
        powSolution,
        hp_website: hpWebsite,
        hp_confirm: hpConfirm,
      });
      if (res.success) {
        // Redireciona para o dashboard como tela inicial
        router.push("/");
        router.refresh();
      } else {
        setErrorMessage(res.error || "Falha ao efetuar login. Verifique suas credenciais.");
        setPowResetKey((k) => k + 1);
      }
    } catch (err: any) {
      setErrorMessage("Ocorreu um erro ao conectar ao servidor. Tente novamente.");
      setPowResetKey((k) => k + 1);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#f8fafc] dark:bg-[#09090b] text-slate-900 dark:text-zinc-100 flex flex-col justify-center items-center p-4 py-10 relative overflow-hidden selection:bg-zinc-900 selection:text-white dark:selection:bg-zinc-100 dark:selection:text-zinc-950 transition-colors duration-200">
      {/* Grade geométrica neutra e discreta de fundo */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#e2e8f070_1px,transparent_1px),linear-gradient(to_bottom,#e2e8f070_1px,transparent_1px)] dark:bg-[linear-gradient(to_right,#27272a28_1px,transparent_1px),linear-gradient(to_bottom,#27272a28_1px,transparent_1px)] bg-[size:4rem_4rem] [mask-image:radial-gradient(ellipse_65%_55%_at_50%_45%,#000_55%,transparent_100%)] pointer-events-none" />

      {/* Botão rápido de alternar tema (Light / Dark) */}
      <button
        type="button"
        onClick={toggleTheme}
        title={theme === "dark" ? "Alternar para modo claro" : "Alternar para modo escuro"}
        aria-label={theme === "dark" ? "Alternar para modo claro" : "Alternar para modo escuro"}
        className="absolute top-4 right-4 sm:top-6 sm:right-6 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-[#111113] border border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-900 text-xs font-medium transition-colors cursor-pointer"
      >
        {theme === "dark" ? (
          <>
            <Sun className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden sm:inline">Modo claro</span>
          </>
        ) : (
          <>
            <Moon className="w-3.5 h-3.5 text-slate-500" />
            <span className="hidden sm:inline">Modo escuro</span>
          </>
        )}
      </button>

      <div className="w-full max-w-md relative z-10">
        {/* Header da Marca (idêntico à Sidebar do sistema) */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-11 h-11 bg-zinc-900 dark:bg-zinc-100 rounded-xl text-white dark:text-zinc-950 mb-3.5 shadow-xs">
            <ShieldCheck className="w-5 h-5" strokeWidth={1.75} />
          </div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
            Kamael <span className="font-normal text-slate-500 dark:text-zinc-400">Finance</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
            Gestão financeira pessoal e patrimonial
          </p>
        </div>

        {/* Card do Formulário */}
        <div className="bg-white dark:bg-[#111113] border border-slate-200/90 dark:border-white/[0.08] rounded-xl p-6 sm:p-7 shadow-xs dark:shadow-none">
          <div className="mb-5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
              Acesse sua conta
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
              Informe suas credenciais para entrar no painel
            </p>
          </div>

          {errorMessage && (
            <div className="mb-5 p-3 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-lg flex items-start gap-2.5 text-rose-700 dark:text-rose-400 text-xs font-medium">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Campo E-mail */}
            <div>
              <label htmlFor="login-email" className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                E-mail
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seu@email.com"
                  required
                  className="w-full pl-9 pr-4 py-2.5 bg-slate-50/70 dark:bg-zinc-950/80 border border-slate-200 dark:border-white/[0.1] rounded-lg text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:bg-white dark:focus:bg-zinc-950 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400 transition-colors"
                />
              </div>
            </div>

            {/* Campo Senha */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="login-password" className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
                  Senha
                </label>
                <button
                  type="button"
                  onClick={handleOpenForgot}
                  className="text-[11px] font-medium text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors cursor-pointer"
                >
                  Esqueceu a senha?
                </button>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  required
                  className="w-full pl-9 pr-10 py-2.5 bg-slate-50/70 dark:bg-zinc-950/80 border border-slate-200 dark:border-white/[0.1] rounded-lg text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:bg-white dark:focus:bg-zinc-950 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400 transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:text-zinc-500 dark:hover:text-zinc-300 transition-colors cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Proteção Anti-Bot 100% Nativa (Proof-of-Work SHA-256 invisível) */}
            <NativeBotShield
              onSolved={(sol) => setPowSolution(sol)}
              resetKey={powResetKey}
            />

            {/* Botão Entrar */}
            <button
              type="submit"
              disabled={isLoading || !powSolution}
              className="w-full mt-2 py-2.5 px-4 bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Autenticando...</span>
                </>
              ) : (
                <>
                  <span>Entrar no sistema</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            {/* Honeypot Bot Trap */}
            <div className="sr-only hidden opacity-0 pointer-events-none absolute -left-[9999px]" aria-hidden="true" tabIndex={-1}>
              <input
                type="text"
                name="hp_website"
                value={hpWebsite}
                onChange={(e) => setHpWebsite(e.target.value)}
                tabIndex={-1}
                readOnly
                autoComplete="off"
                data-lpignore="true"
                data-1p-ignore="true"
                data-bwignore="true"
                data-form-type="other"
              />
              <input
                type="text"
                name="hp_confirm"
                value={hpConfirm}
                onChange={(e) => setHpConfirm(e.target.value)}
                tabIndex={-1}
                readOnly
                autoComplete="off"
                data-lpignore="true"
                data-1p-ignore="true"
                data-bwignore="true"
                data-form-type="other"
              />
            </div>
          </form>

          {/* Divisor */}
          <div className="my-5 border-t border-slate-100 dark:border-white/[0.08]" />

          {/* Link para Cadastro */}
          <div className="text-center">
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Não possui uma conta?{" "}
              <Link
                href="/cadastro"
                className="font-medium text-slate-900 hover:text-zinc-700 dark:text-zinc-100 dark:hover:text-white transition-colors underline underline-offset-4"
              >
                Cadastre-se
              </Link>
            </p>
          </div>
        </div>

        {/* Rodapé institucional */}
        <div className="mt-6 flex flex-col items-center gap-1.5">
          <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-zinc-500">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            <span>Acesso protegido e criptografado</span>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-slate-400 dark:text-zinc-500">
            <Link href="/privacidade" className="hover:text-slate-700 dark:hover:text-zinc-300 underline underline-offset-2">
              Privacidade (LGPD)
            </Link>
            <span>·</span>
            <Link href="/termos" className="hover:text-slate-700 dark:hover:text-zinc-300 underline underline-offset-2">
              Termos de Uso
            </Link>
          </div>
          <p className="text-center text-[11px] text-slate-400 dark:text-zinc-500">
            © {new Date().getFullYear()} Kamael Finance. Todos os direitos reservados.
          </p>
        </div>
      </div>

      {/* Modal de Recuperação de Acesso */}
      {showForgotModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 dark:bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-[#111113] border border-slate-200 dark:border-white/[0.1] rounded-xl p-6 max-w-md w-full relative text-slate-900 dark:text-zinc-100 shadow-lg dark:shadow-none">
            {/* Botão Fechar */}
            <button
              type="button"
              onClick={() => setShowForgotModal(false)}
              aria-label="Fechar modal"
              className="absolute top-4 right-4 p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Cabeçalho do Modal */}
            <div className="mb-5 pr-8">
              <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100">Recuperação de acesso</h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">Redefinição segura de credenciais</p>
            </div>

            {forgotError && (
              <div className="mb-4 p-3 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-lg flex items-start gap-2.5 text-rose-700 dark:text-rose-400 text-xs font-medium">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{forgotError}</span>
              </div>
            )}

            {/* PASSO 1: Verificação de E-mail */}
            {forgotStep === "check" && (
              <form onSubmit={handleCheckEmail} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                    E-mail cadastrado
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="email"
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      placeholder="seu@email.com"
                      required
                      autoFocus
                      className="w-full pl-9 pr-4 py-2.5 bg-slate-50/70 dark:bg-zinc-950/80 border border-slate-200 dark:border-white/[0.1] rounded-lg text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:bg-white dark:focus:bg-zinc-950 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400 transition-colors"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowForgotModal(false)}
                    className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50 dark:text-zinc-300 dark:hover:text-white dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={forgotLoading}
                    className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {forgotLoading ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Verificando...</span>
                      </>
                    ) : (
                      <>
                        <span>Continuar</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}

            {/* PASSO 2: Orientação segura (sem revelar existência ou nome da conta) */}
            {forgotStep === "membro" && (
              <div className="space-y-4">
                <div className="p-4 bg-slate-50 dark:bg-zinc-950/70 border border-slate-200 dark:border-white/[0.08] rounded-lg flex items-start gap-3">
                  <ShieldAlert className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
                    <p className="font-semibold text-slate-900 dark:text-zinc-100 mb-1">
                      Recuperação gerenciada pelo administrador
                    </p>
                    <p>
                      Se este e-mail estiver vinculado a uma conta de membro, a redefinição de senha deve ser solicitada diretamente ao <strong>Administrador Master</strong>.
                    </p>
                    <p className="mt-2 text-slate-500 dark:text-zinc-400">
                      O administrador pode definir uma nova senha imediatamente no painel de <strong>Usuários</strong>.
                    </p>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setForgotStep("check")}
                    className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50 dark:text-zinc-300 dark:hover:text-white dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                  >
                    Voltar
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowForgotModal(false)}
                    className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                  >
                    Entendido
                  </button>
                </div>
              </div>
            )}

            {/* PASSO 3: Conta Master - Redefinição com Chave de Segurança */}
            {forgotStep === "master" && (
              <form onSubmit={handleResetMaster} className="space-y-3.5">
                <div className="p-3 bg-slate-50 dark:bg-zinc-950/70 border border-slate-200 dark:border-white/[0.08] rounded-lg flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span className="text-xs font-medium text-slate-800 dark:text-zinc-200">Recuperação Master</span>
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400 font-mono truncate max-w-[150px]">
                    {forgotEmail}
                  </span>
                </div>

                {!forgotRecoveryConfigured && (
                  <div className="p-3 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-lg text-amber-700 dark:text-amber-300 text-xs">
                    A Chave Mestra ainda não foi configurada. Após entrar na conta Master, defina-a em <strong>Configurações → Perfil e conta</strong>.
                  </div>
                )}

                {/* Chave de Segurança Master */}
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                    Chave mestra de segurança
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="password"
                      value={forgotKey}
                      onChange={(e) => setForgotKey(e.target.value)}
                      placeholder="Insira sua chave de segurança"
                      required
                      className="w-full pl-9 pr-4 py-2.5 bg-slate-50/70 dark:bg-zinc-950/80 border border-slate-200 dark:border-white/[0.1] rounded-lg text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:bg-white dark:focus:bg-zinc-950 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400 transition-colors"
                    />
                  </div>
                </div>

                {/* Nova Senha */}
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                    Nova senha (mín. 8 caracteres)
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type={showForgotPass ? "text" : "password"}
                      value={forgotNewPass}
                      onChange={(e) => setForgotNewPass(e.target.value)}
                      placeholder="••••••••••••"
                      required
                      minLength={8}
                      className="w-full pl-9 pr-10 py-2.5 bg-slate-50/70 dark:bg-zinc-950/80 border border-slate-200 dark:border-white/[0.1] rounded-lg text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:bg-white dark:focus:bg-zinc-950 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowForgotPass(!showForgotPass)}
                      aria-label={showForgotPass ? "Ocultar senha" : "Mostrar senha"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:text-zinc-500 dark:hover:text-zinc-300 transition-colors cursor-pointer"
                    >
                      {showForgotPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Confirmar Nova Senha */}
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                    Confirmar nova senha
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type={showForgotPass ? "text" : "password"}
                      value={forgotConfirmPass}
                      onChange={(e) => setForgotConfirmPass(e.target.value)}
                      placeholder="••••••••••••"
                      required
                      minLength={8}
                      className="w-full pl-9 pr-4 py-2.5 bg-slate-50/70 dark:bg-zinc-950/80 border border-slate-200 dark:border-white/[0.1] rounded-lg text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:bg-white dark:focus:bg-zinc-950 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400 transition-colors"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setForgotStep("check")}
                    className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50 dark:text-zinc-300 dark:hover:text-white dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                  >
                    Voltar
                  </button>
                  <button
                    type="submit"
                    disabled={forgotLoading}
                    className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {forgotLoading ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Redefinindo...</span>
                      </>
                    ) : (
                      <>
                        <span>Atualizar senha</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}

            {/* PASSO 4: Sucesso */}
            {forgotStep === "success" && (
              <div className="text-center py-4 space-y-4">
                <div className="w-12 h-12 rounded-full bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 mx-auto">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="text-base font-semibold text-slate-900 dark:text-zinc-100 mb-1">Senha atualizada com sucesso</h4>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 max-w-xs mx-auto">
                    A nova senha da conta Master já está ativa e foi preenchida no formulário.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowForgotModal(false)}
                  className="w-full py-2.5 px-4 bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  Entrar no sistema
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
