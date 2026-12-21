"use client";

import React, { useState, useEffect, useRef, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ShieldCheck,
  User,
  Mail,
  Phone,
  Lock,
  Eye,
  EyeOff,
  UserPlus,
  AlertCircle,
  Loader2,
  CheckCircle2,
  Ticket,
  Clock,
  Sun,
  Moon,
  Check,
} from "lucide-react";
import {
  registerAction,
  getPublicRegistrationConfigAction,
  type RegistrationMode,
} from "@/lib/auth-actions";
import type { PowSolution } from "@/lib/pow-challenge";
import { evaluatePasswordStrength } from "@/lib/security-hygiene";
import { useTheme } from "@/components/theme-context";
import { NativeBotShield } from "@/components/native-bot-shield";

function RegisterFormContent() {
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const searchParams = useSearchParams();
  const initialInvite = (searchParams.get("convite") || searchParams.get("code") || "").trim().toUpperCase();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [inviteCode, setInviteCode] = useState(initialInvite);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [hpWebsite, setHpWebsite] = useState("");
  const [hpConfirm, setHpConfirm] = useState("");
  const [powSolution, setPowSolution] = useState<PowSolution | null>(null);
  const [powResetKey, setPowResetKey] = useState(0);
  const [showPassword, setShowPassword] = useState(false);
  const [acceptedLgpd, setAcceptedLgpd] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [pendingMessage, setPendingMessage] = useState("");

  // Configuração pública de cadastro + validação do código vindo na URL
  const [regMode, setRegMode] = useState<RegistrationMode>("INVITE_ONLY");
  const [inviteStatus, setInviteStatus] = useState<{
    checked: boolean;
    valid: boolean;
    label: string | null;
    error: string | null;
  }>({ checked: false, valid: false, label: null, error: null });

  const formLoadedAtRef = useRef<number>(Date.now());

  useEffect(() => {
    formLoadedAtRef.current = Date.now();
    let active = true;
    getPublicRegistrationConfigAction(initialInvite)
      .then((cfg) => {
        if (!active) return;
        setRegMode(cfg.mode);
        if (initialInvite) {
          setInviteStatus({
            checked: true,
            valid: cfg.inviteValid,
            label: cfg.inviteLabel,
            error: cfg.inviteError,
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [initialInvite]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage("");
    setPendingMessage("");

    if (!email.trim()) {
      setErrorMessage("Por favor, informe seu e-mail de acesso.");
      return;
    }
    if (!password) {
      setErrorMessage("Por favor, defina uma senha de acesso.");
      return;
    }
    if (password.length < 8) {
      setErrorMessage("A senha deve conter no mínimo 8 caracteres.");
      return;
    }
    if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
      setErrorMessage("A senha deve conter pelo menos uma letra e um número.");
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage("As senhas informadas não coincidem.");
      return;
    }

    if (!acceptedLgpd) {
      setErrorMessage("Para criar sua conta, concorde com os Termos de Uso e a Política de Privacidade.");
      return;
    }

    if (!powSolution) {
      setErrorMessage("Aguarde a verificação anti-bot concluir (menos de 1 segundo).");
      return;
    }

    setIsLoading(true);

    try {
      const res = await registerAction({
        name,
        email,
        phone,
        password,
        inviteCode: inviteCode.trim() || undefined,
        powSolution,
        formLoadedAt: formLoadedAtRef.current,
        hp_website: hpWebsite,
        hp_confirm: hpConfirm,
      });

      if (res.success) {
        if (res.pendingApproval) {
          setPendingMessage(
            res.message ||
              "Cadastro enviado! Sua conta aguarda aprovação do administrador para liberar o acesso."
          );
          return;
        }
        router.push("/");
        router.refresh();
      } else {
        setErrorMessage(res.error || "Erro ao registrar conta. Tente novamente.");
        setPowResetKey((k) => k + 1);
      }
    } catch {
      setErrorMessage("Ocorreu um erro ao conectar ao servidor. Tente novamente.");
      setPowResetKey((k) => k + 1);
    } finally {
      setIsLoading(false);
    }
  };

  const showInviteField = regMode !== "OPEN" || Boolean(initialInvite);
  const passwordStrength = evaluatePasswordStrength(password);
  const strengthBarColor =
    passwordStrength.score <= 1
      ? "bg-rose-500"
      : passwordStrength.score === 2
      ? "bg-amber-500"
      : "bg-emerald-500";
  const strengthTextColor =
    passwordStrength.score <= 1
      ? "text-rose-600 dark:text-rose-400"
      : passwordStrength.score === 2
      ? "text-amber-600 dark:text-amber-400"
      : "text-emerald-600 dark:text-emerald-400";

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
          {pendingMessage ? (
            <div className="py-6 text-center space-y-4">
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-600 dark:text-amber-400 mx-auto">
                <Clock className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">Cadastro aguardando aprovação</h2>
                <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed">{pendingMessage}</p>
              </div>
              <Link
                href="/login"
                className="inline-flex items-center justify-center w-full py-2.5 px-4 bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-xs font-semibold rounded-lg transition-colors"
              >
                Voltar para o login
              </Link>
            </div>
          ) : (
            <>
              <div className="mb-5">
                <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">Criar nova conta</h2>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                  {regMode === "INVITE_ONLY"
                    ? "Informe seu código de convite ou utilize um e-mail autorizado."
                    : regMode === "APPROVAL"
                    ? "Preencha seus dados. Com código de convite o acesso é imediato; sem código, aguarda aprovação."
                    : "Cadastre-se para começar a organizar suas finanças."}
                </p>
              </div>

              {errorMessage && (
                <div className="mb-5 p-3 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-lg flex items-start gap-2.5 text-rose-700 dark:text-rose-400 text-xs font-medium">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {/* Campo Código de Convite */}
                {showInviteField && (
                  <div>
                    <label
                      htmlFor="register-invite-code"
                      className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5"
                    >
                      Código de convite{" "}
                      <span className="text-slate-400 dark:text-zinc-500 font-normal">
                        {regMode === "INVITE_ONLY"
                          ? "(ou e-mail pré-autorizado)"
                          : "(opcional — libera acesso imediato)"}
                      </span>
                    </label>
                    <div className="relative">
                      <Ticket className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="register-invite-code"
                        name="inviteCode"
                        type="text"
                        autoComplete="off"
                        value={inviteCode}
                        onChange={(e) => {
                          setInviteCode(e.target.value.toUpperCase());
                          if (inviteStatus.checked) {
                            setInviteStatus({ checked: false, valid: false, label: null, error: null });
                          }
                        }}
                        placeholder="Ex: KML-A7B2C9"
                        className="w-full pl-9 pr-4 py-2.5 bg-slate-50/70 dark:bg-zinc-950/80 border border-slate-200 dark:border-white/[0.1] rounded-lg text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 uppercase tracking-wider font-mono focus:bg-white dark:focus:bg-zinc-950 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400 transition-colors"
                      />
                    </div>
                    {inviteStatus.checked && inviteStatus.valid && (
                      <p className="mt-1.5 text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Convite válido{inviteStatus.label ? ` · ${inviteStatus.label}` : ""}
                        </span>
                      </p>
                    )}
                    {inviteStatus.checked && !inviteStatus.valid && inviteStatus.error && (
                      <p className="mt-1.5 text-[11px] text-amber-600 dark:text-amber-400 flex items-center gap-1.5 font-medium">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{inviteStatus.error}</span>
                      </p>
                    )}
                  </div>
                )}

                {/* Campo Nome Completo */}
                <div>
                  <label htmlFor="register-name" className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                    Nome completo <span className="text-slate-400 dark:text-zinc-500 font-normal">(opcional)</span>
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="register-name"
                      name="name"
                      type="text"
                      autoComplete="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Seu nome"
                      className="w-full pl-9 pr-4 py-2.5 bg-slate-50/70 dark:bg-zinc-950/80 border border-slate-200 dark:border-white/[0.1] rounded-lg text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:bg-white dark:focus:bg-zinc-950 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400 transition-colors"
                    />
                  </div>
                </div>

                {/* Campo E-mail */}
                <div>
                  <label htmlFor="register-email" className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                    E-mail *
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="register-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="seu@email.com"
                      required
                      className="w-full pl-9 pr-4 py-2.5 bg-slate-50/70 dark:bg-zinc-950/80 border border-slate-200 dark:border-white/[0.1] rounded-lg text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:bg-white dark:focus:bg-zinc-950 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400 transition-colors"
                    />
                  </div>
                </div>

                {/* Campo Telefone */}
                <div>
                  <label htmlFor="register-phone" className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                    Telefone / Celular <span className="text-slate-400 dark:text-zinc-500 font-normal">(opcional)</span>
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="register-phone"
                      name="phone"
                      type="tel"
                      autoComplete="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="(11) 99999-9999"
                      className="w-full pl-9 pr-4 py-2.5 bg-slate-50/70 dark:bg-zinc-950/80 border border-slate-200 dark:border-white/[0.1] rounded-lg text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:bg-white dark:focus:bg-zinc-950 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400 transition-colors"
                    />
                  </div>
                </div>

                {/* Campo Senha */}
                <div>
                  <label htmlFor="register-password" className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                    Senha *
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="register-password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Mínimo 8 caracteres (letras e números)"
                      required
                      minLength={8}
                      className="w-full pl-9 pr-10 py-2.5 bg-slate-50/70 dark:bg-zinc-950/80 border border-slate-200 dark:border-white/[0.1] rounded-lg text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:bg-white dark:focus:bg-zinc-950 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:text-zinc-500 dark:hover:text-zinc-300 transition-colors cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {/* Medidor de força da senha em tempo real */}
                  {password.length > 0 && (
                    <div className="mt-2.5 p-3 rounded-lg bg-slate-50 dark:bg-zinc-950/70 border border-slate-200/80 dark:border-white/[0.08] space-y-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-500 dark:text-zinc-400 font-medium">Força da senha</span>
                        <span className={`font-semibold ${strengthTextColor}`}>{passwordStrength.label}</span>
                      </div>
                      <div className="w-full bg-slate-200 dark:bg-zinc-800 rounded-full h-1.5 overflow-hidden flex gap-1">
                        <div className={`h-full transition-all duration-300 ${passwordStrength.score >= 1 ? strengthBarColor : "bg-transparent"}`} style={{ width: "33.3%" }} />
                        <div className={`h-full transition-all duration-300 ${passwordStrength.score >= 2 ? strengthBarColor : "bg-transparent"}`} style={{ width: "33.3%" }} />
                        <div className={`h-full transition-all duration-300 ${passwordStrength.score >= 3 ? strengthBarColor : "bg-transparent"}`} style={{ width: "33.4%" }} />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 pt-0.5 text-[11px]">
                        <div className={`flex items-center gap-1 font-medium ${passwordStrength.minLength ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400 dark:text-zinc-500"}`}>
                          <Check className="w-3 h-3 shrink-0" />
                          <span>8+ caracteres</span>
                        </div>
                        <div className={`flex items-center gap-1 font-medium ${passwordStrength.hasLetter && passwordStrength.hasNumber ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400 dark:text-zinc-500"}`}>
                          <Check className="w-3 h-3 shrink-0" />
                          <span>Letras e números</span>
                        </div>
                        <div className={`flex items-center gap-1 font-medium ${passwordStrength.hasSpecialOrUpper ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400 dark:text-zinc-500"}`}>
                          <Check className="w-3 h-3 shrink-0" />
                          <span>Maiúsc. / símbolo</span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Campo Confirmação de Senha */}
                <div>
                  <label htmlFor="register-confirm-password" className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                    Confirmar senha *
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="register-confirm-password"
                      name="confirmPassword"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repita sua senha"
                      required
                      className="w-full pl-9 pr-10 py-2.5 bg-slate-50/70 dark:bg-zinc-950/80 border border-slate-200 dark:border-white/[0.1] rounded-lg text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:bg-white dark:focus:bg-zinc-950 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-400 transition-colors"
                    />
                  </div>
                  {confirmPassword && password === confirmPassword && (
                    <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 text-[11px] mt-1 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Senhas coincidem</span>
                    </div>
                  )}
                </div>

                {/* Aceite LGPD / Termos de Uso */}
                <label className="flex items-start gap-2.5 pt-1 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={acceptedLgpd}
                    onChange={(e) => setAcceptedLgpd(e.target.checked)}
                    required
                    className="mt-0.5 w-3.5 h-3.5 rounded border-slate-300 dark:border-zinc-700 accent-zinc-900 dark:accent-zinc-100 cursor-pointer shrink-0"
                  />
                  <span className="text-[11px] text-slate-600 dark:text-zinc-400 leading-relaxed">
                    Li e concordo com os{" "}
                    <Link
                      href="/termos"
                      target="_blank"
                      className="font-medium text-slate-900 dark:text-zinc-100 underline underline-offset-2"
                    >
                      Termos de Uso
                    </Link>{" "}
                    e a{" "}
                    <Link
                      href="/privacidade"
                      target="_blank"
                      className="font-medium text-slate-900 dark:text-zinc-100 underline underline-offset-2"
                    >
                      Política de Privacidade (LGPD)
                    </Link>
                    .
                  </span>
                </label>

                {/* Proteção Anti-Bot 100% Nativa (Proof-of-Work SHA-256 invisível) */}
                <NativeBotShield
                  onSolved={(sol) => setPowSolution(sol)}
                  resetKey={powResetKey}
                />

                {/* Botão Registrar */}
                <button
                  type="submit"
                  disabled={isLoading || !powSolution || !acceptedLgpd}
                  className="w-full mt-2 py-2.5 px-4 bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Criando conta...</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-4 h-4" />
                      <span>Criar conta</span>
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

              {/* Link para Login */}
              <div className="text-center">
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  Já possui uma conta?{" "}
                  <Link
                    href="/login"
                    className="font-medium text-slate-900 hover:text-zinc-700 dark:text-zinc-100 dark:hover:text-white transition-colors underline underline-offset-4"
                  >
                    Faça login
                  </Link>
                </p>
              </div>
            </>
          )}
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
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen w-full bg-[#f8fafc] dark:bg-[#09090b] flex items-center justify-center text-slate-500 dark:text-zinc-400 text-xs">
          Carregando...
        </div>
      }
    >
      <RegisterFormContent />
    </Suspense>
  );
}
