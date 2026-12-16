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
} from "lucide-react";
import {
  registerAction,
  getPublicRegistrationConfigAction,
  type RegistrationMode,
} from "@/lib/auth-actions";

function RegisterFormContent() {
  const router = useRouter();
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
  const [showPassword, setShowPassword] = useState(false);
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
    if (password.length < 6) {
      setErrorMessage("A senha deve conter no mínimo 6 caracteres.");
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage("As senhas informadas não coincidem.");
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
      }
    } catch {
      setErrorMessage("Ocorreu um erro ao conectar ao servidor. Tente novamente.");
    } finally {
      setIsLoading(false);
    }
  };

  const showInviteField = regMode !== "OPEN" || Boolean(initialInvite);

  return (
    <div className="min-h-screen w-full bg-[#09090b] auth-dark-surface flex flex-col justify-center items-center p-4 py-8 relative overflow-hidden selection:bg-indigo-500 selection:text-white">
      {/* Elementos visuais de fundo */}
      <div className="absolute top-1/4 -right-32 w-96 h-96 bg-indigo-600/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 -left-32 w-96 h-96 bg-zinc-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#27272a25_1px,transparent_1px),linear-gradient(to_bottom,#27272a25_1px,transparent_1px)] bg-[size:4rem_4rem] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_50%,#000_70%,transparent_100%)] pointer-events-none" />

      <div className="w-full max-w-md relative z-10">
        {/* Header da Marca */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-12 h-12 bg-zinc-900 border border-white/[0.1] rounded-xl text-zinc-100 mb-3">
            <ShieldCheck className="w-6 h-6 text-zinc-100" />
          </div>
          <h1 className="text-2xl font-semibold text-zinc-100 tracking-tight">
            Kamael <span className="font-light text-zinc-400">Finance</span>
          </h1>
          <p className="text-xs text-zinc-400 mt-1">
            Gestão financeira pessoal e patrimonial
          </p>
        </div>

        {/* Card do Formulário */}
        <div className="bg-zinc-900/90 backdrop-blur-xl border border-white/[0.08] rounded-xl p-6 sm:p-7">
          {pendingMessage ? (
            <div className="py-6 text-center space-y-4">
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 mx-auto">
                <Clock className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-lg font-semibold text-zinc-100">Cadastro aguardando aprovação</h2>
                <p className="text-xs text-zinc-400 leading-relaxed">{pendingMessage}</p>
              </div>
              <Link
                href="/login"
                className="inline-flex items-center justify-center w-full py-2.5 px-4 bg-zinc-100 hover:bg-zinc-200 text-zinc-950 text-xs font-medium rounded-md transition-colors"
              >
                Voltar para o login
              </Link>
            </div>
          ) : (
            <>
              <div className="mb-5">
                <h2 className="text-lg font-semibold text-zinc-100">Criar nova conta</h2>
                <p className="text-xs text-zinc-400 mt-1">
                  {regMode === "INVITE_ONLY"
                    ? "Informe seu código de convite ou utilize um e-mail autorizado."
                    : regMode === "APPROVAL"
                    ? "Preencha seus dados. Com código de convite o acesso é imediato; sem código, aguarda aprovação."
                    : "Cadastre-se para começar a organizar suas finanças."}
                </p>
              </div>

              {errorMessage && (
                <div className="mb-5 p-3 bg-rose-500/10 border border-rose-500/30 rounded-lg flex items-start gap-2.5 text-rose-400 text-xs font-medium">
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
                      className="block text-xs font-medium text-zinc-300 mb-1.5"
                    >
                      Código de convite{" "}
                      <span className="text-zinc-500 font-normal">
                        {regMode === "INVITE_ONLY"
                          ? "(ou e-mail pré-autorizado)"
                          : "(opcional — libera acesso imediato)"}
                      </span>
                    </label>
                    <div className="relative">
                      <Ticket className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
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
                        className="w-full pl-9 pr-4 py-2 bg-zinc-950/80 border border-white/[0.1] rounded-md text-xs text-zinc-100 placeholder:text-zinc-500 uppercase tracking-wider font-mono focus:outline-none focus:border-zinc-400 transition-colors"
                      />
                    </div>
                    {inviteStatus.checked && inviteStatus.valid && (
                      <p className="mt-1.5 text-[11px] text-emerald-400 flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Convite válido{inviteStatus.label ? ` · ${inviteStatus.label}` : ""}
                        </span>
                      </p>
                    )}
                    {inviteStatus.checked && !inviteStatus.valid && inviteStatus.error && (
                      <p className="mt-1.5 text-[11px] text-amber-400 flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{inviteStatus.error}</span>
                      </p>
                    )}
                  </div>
                )}

                {/* Campo Nome Completo */}
                <div>
                  <label htmlFor="register-name" className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Nome completo <span className="text-zinc-500 font-normal">(opcional)</span>
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
                    <input
                      id="register-name"
                      name="name"
                      type="text"
                      autoComplete="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Seu nome"
                      className="w-full pl-9 pr-4 py-2 bg-zinc-950/80 border border-white/[0.1] rounded-md text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-zinc-400 transition-colors"
                    />
                  </div>
                </div>

                {/* Campo E-mail */}
                <div>
                  <label htmlFor="register-email" className="block text-xs font-medium text-zinc-300 mb-1.5">
                    E-mail *
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
                    <input
                      id="register-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="seu@email.com"
                      required
                      className="w-full pl-9 pr-4 py-2 bg-zinc-950/80 border border-white/[0.1] rounded-md text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-zinc-400 transition-colors"
                    />
                  </div>
                </div>

                {/* Campo Telefone */}
                <div>
                  <label htmlFor="register-phone" className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Telefone / Celular <span className="text-zinc-500 font-normal">(opcional)</span>
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
                    <input
                      id="register-phone"
                      name="phone"
                      type="tel"
                      autoComplete="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="(11) 99999-9999"
                      className="w-full pl-9 pr-4 py-2 bg-zinc-950/80 border border-white/[0.1] rounded-md text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-zinc-400 transition-colors"
                    />
                  </div>
                </div>

                {/* Campo Senha */}
                <div>
                  <label htmlFor="register-password" className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Senha *
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
                    <input
                      id="register-password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                      required
                      minLength={6}
                      className="w-full pl-9 pr-10 py-2 bg-zinc-950/80 border border-white/[0.1] rounded-md text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-zinc-400 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-2.5 text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Campo Confirmação de Senha */}
                <div>
                  <label htmlFor="register-confirm-password" className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Confirmar senha *
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
                    <input
                      id="register-confirm-password"
                      name="confirmPassword"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repita sua senha"
                      required
                      className="w-full pl-9 pr-10 py-2 bg-zinc-950/80 border border-white/[0.1] rounded-md text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-zinc-400 transition-colors"
                    />
                  </div>
                  {confirmPassword && password === confirmPassword && (
                    <div className="flex items-center gap-1.5 text-emerald-400 text-[11px] mt-1 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Senhas coincidem</span>
                    </div>
                  )}
                </div>

                {/* Botão Registrar */}
                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full mt-2 py-2.5 px-4 bg-zinc-50 hover:bg-zinc-200 text-zinc-950 text-xs font-semibold rounded-md transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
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
              <div className="my-5 border-t border-white/[0.08]" />

              {/* Link para Login */}
              <div className="text-center">
                <p className="text-xs text-zinc-400">
                  Já possui uma conta?{" "}
                  <Link
                    href="/login"
                    className="font-medium text-zinc-100 hover:text-white transition-colors underline underline-offset-4"
                  >
                    Faça login
                  </Link>
                </p>
              </div>
            </>
          )}
        </div>

        {/* Rodapé institucional */}
        <p className="text-center text-[11px] text-zinc-500 mt-5">
          © {new Date().getFullYear()} Kamael Finance. Todos os direitos reservados.
        </p>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen w-full bg-[#09090b] flex items-center justify-center text-zinc-400 text-xs">
          Carregando...
        </div>
      }
    >
      <RegisterFormContent />
    </Suspense>
  );
}
