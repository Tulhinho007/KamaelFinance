"use client";

import React, { useState, useEffect, useTransition, useRef, useMemo, useCallback } from "react";
import Link from "next/link";
import {
  Search,
  Filter,
  UserPlus,
  Pencil,
  Trash2,
  X,
  Mail,
  ShieldCheck,
  CheckCircle2,
  RotateCcw,
  Archive,
  User,
  Send,
  LogIn,
  LogOut,
  Ticket,
  Copy,
  Check,
  Plus,
  Power,
  Globe,
  UserCheck,
  UserX,
  Lock,
  LockOpen,
  Eye,
  EyeOff,
  Sparkles,
  Users as UsersIcon,
  ShieldAlert,
  Loader2,
  Clock,
} from "lucide-react";
import { startImpersonationAction } from "@/lib/auth-actions";
import {
  getUsers,
  createUserAction,
  updateUserAction,
  deleteUserAction,
  unlockUserAccountAction,
  forceLogoutUserAction,
  toggleUserStatusAction,
  rejectPendingUserAction,
  getAllowedEmails,
  addAllowedEmail,
  removeAllowedEmail,
  getRegistrationSettingsAction,
  updateRegistrationSettingsAction,
  getInviteCodesAction,
  createInviteCodeAction,
  toggleInviteCodeAction,
  deleteInviteCodeAction,
  approvePendingUserAction,
  RegistrationModeSetting,
  UserInput,
} from "@/lib/user-actions";
import { getUserProfile } from "@/lib/actions";
import { useModal } from "@/components/ui/custom-dialog-provider";

interface UserItem {
  id: string;
  name: string;
  email: string;
  phone: string;
  status: string;
  role: "MASTER" | "MEMBRO";
  isLocked: boolean;
  lockoutUntil: string | null;
  failedAttempts: number;
  lastLoginAt: string | null;
  createdAt: string;
}

// ── Máscara e Formatação de Telefone Brasileiro ──
function formatPhoneNumber(phoneStr?: string | null): { formatted: string; isPlaceholder: boolean } {
  if (!phoneStr || phoneStr.trim() === "") {
    return { formatted: "Sem telefone", isPlaceholder: true };
  }
  const clean = phoneStr.replace(/\D/g, "");
  if (clean.length === 11) {
    return { formatted: `(${clean.slice(0, 2)}) ${clean.slice(2, 7)}-${clean.slice(7)}`, isPlaceholder: false };
  }
  if (clean.length === 10) {
    return { formatted: `(${clean.slice(0, 2)}) ${clean.slice(2, 6)}-${clean.slice(6)}`, isPlaceholder: false };
  }
  if (clean.length === 9) {
    return { formatted: `${clean.slice(0, 5)}-${clean.slice(5)}`, isPlaceholder: false };
  }
  if (clean.length === 8) {
    return { formatted: `${clean.slice(0, 4)}-${clean.slice(4)}`, isPlaceholder: false };
  }
  return { formatted: phoneStr, isPlaceholder: false };
}

function applyPhoneInputMask(val: string): string {
  const clean = val.replace(/\D/g, "").slice(0, 11);
  if (clean.length <= 2) return clean;
  if (clean.length <= 6) return `(${clean.slice(0, 2)}) ${clean.slice(2)}`;
  if (clean.length <= 10) return `(${clean.slice(0, 2)}) ${clean.slice(2, 6)}-${clean.slice(6)}`;
  return `(${clean.slice(0, 2)}) ${clean.slice(2, 7)}-${clean.slice(7)}`;
}

function generateTempPassword(): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghjkmnpqrstuvwxyz";
  const digits = "23456789";
  const all = upper + lower + digits;
  const pick = (pool: string) => {
    if (typeof window !== "undefined" && window.crypto?.getRandomValues) {
      const arr = new Uint32Array(1);
      window.crypto.getRandomValues(arr);
      return pool[arr[0] % pool.length];
    }
    return pool[Math.floor(Math.random() * pool.length)];
  };
  const chars = [pick(upper), pick(upper), pick(lower), pick(lower), pick(digits), pick(digits)];
  while (chars.length < 10) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

export default function UsuariosPage() {
  const { showConfirm, showAlert } = useModal();

  // Sessão e permissão Master
  const [authChecked, setAuthChecked] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [currentUserEmail, setCurrentUserEmail] = useState<string | null>(null);
  const [isMaster, setIsMaster] = useState(false);

  // Navegação em abas
  const [activeTab, setActiveTab] = useState<"users" | "access">("users");

  // Lista completa de usuários + filtros client-side instantâneos
  const [users, setUsers] = useState<UserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"TODOS" | "ATIVO" | "PENDENTE" | "INATIVO" | "BLOQUEADO">("TODOS");
  const [actionFeedback, setActionFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Impersonation State
  const [impersonatingTarget, setImpersonatingTarget] = useState<UserItem | null>(null);
  const [impersonatingLoading, setImpersonatingLoading] = useState(false);
  const [impersonateError, setImpersonateError] = useState("");

  const [isPending, startTransition] = useTransition();

  // Modal Criar/Editar Usuário
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserItem | null>(null);
  const [deleteUserTarget, setDeleteUserTarget] = useState<UserItem | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [showModalPass, setShowModalPass] = useState(false);
  const [copiedModalPass, setCopiedModalPass] = useState(false);

  const [formData, setFormData] = useState<UserInput>({
    name: "",
    email: "",
    phone: "",
    status: "ATIVO",
    role: "MEMBRO",
    newPassword: "",
  });
  const [formError, setFormError] = useState("");

  // Ações por linha em andamento
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  // Whitelist State
  const [invites, setInvites] = useState<{ id: string; email: string; used: boolean; createdAt: string }[]>([]);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteError, setInviteError] = useState("");
  const [inviteSuccess, setInviteSuccess] = useState("");
  const [inviteLoading, setInviteLoading] = useState(false);
  const inviteInputRef = useRef<HTMLInputElement | null>(null);

  // Modo de Cadastro & Códigos de Convite
  const [regMode, setRegMode] = useState<RegistrationModeSetting>("INVITE_ONLY");
  const [dailySignupLimit, setDailySignupLimit] = useState<string>("20");
  const [signupsLast24h, setSignupsLast24h] = useState<number>(0);
  const [savingMode, setSavingMode] = useState(false);
  const [modeFeedback, setModeFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [inviteCodes, setInviteCodes] = useState<
    Array<{
      id: string;
      code: string;
      label: string;
      maxUses: number;
      usedCount: number;
      expiresAt: string | null;
      isActive: boolean;
      createdAt: string;
    }>
  >([]);
  const [newCodeInput, setNewCodeInput] = useState("");
  const [newCodeLabel, setNewCodeLabel] = useState("");
  const [newCodeMaxUses, setNewCodeMaxUses] = useState<string>("10");
  const [newCodeExpiresDays, setNewCodeExpiresDays] = useState<string>("7");
  const [creatingCode, setCreatingCode] = useState(false);
  const [codeFeedback, setCodeFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);

  const flashFeedback = (type: "success" | "error", text: string) => {
    setActionFeedback({ type, text });
    setTimeout(() => setActionFeedback(null), 4000);
  };

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getUsers();
      setUsers(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadInvites = useCallback(async () => {
    try {
      const data = await getAllowedEmails();
      setInvites(data);
    } catch (err) {
      console.error(err);
    }
  }, []);

  const loadRegistrationAccess = useCallback(async () => {
    try {
      const [settings, codes] = await Promise.all([
        getRegistrationSettingsAction(),
        getInviteCodesAction(),
      ]);
      setRegMode(settings.mode);
      setDailySignupLimit(String(settings.dailySignupLimit));
      setSignupsLast24h(settings.signupsLast24h);
      setInviteCodes(codes);
    } catch (err) {
      console.error(err);
    }
  }, []);

  // Verifica permissão Master e carrega dados iniciais apenas uma vez
  useEffect(() => {
    getUserProfile()
      .then((u: any) => {
        if (u?.id) setCurrentUserId(u.id);
        if (u?.email) setCurrentUserEmail(u.email);
        const master = Boolean(u?.role === "MASTER" || u?.impersonatedBy?.role === "MASTER");
        setIsMaster(master);
        setAuthChecked(true);

        if (master) {
          loadUsers();
          loadInvites();
          loadRegistrationAccess();
        } else {
          setLoading(false);
        }
      })
      .catch(() => {
        setAuthChecked(true);
        setLoading(false);
      });
  }, [loadUsers, loadInvites, loadRegistrationAccess]);

  // Estatísticas globais (KPIs clicáveis)
  const stats = useMemo(() => {
    const total = users.length;
    const active = users.filter((u) => u.status === "ATIVO").length;
    const pending = users.filter((u) => u.status === "PENDENTE").length;
    const inactiveOrLocked = users.filter((u) => u.status === "INATIVO" || u.isLocked).length;
    const locked = users.filter((u) => u.isLocked).length;
    return { total, active, pending, inactiveOrLocked, locked };
  }, [users]);

  const pendingUsers = useMemo(
    () => users.filter((u) => u.status === "PENDENTE"),
    [users]
  );

  // Filtragem local instantânea (zero queries extras ao digitar na busca)
  const filteredUsers = useMemo(() => {
    const term = search.trim().toLowerCase();
    return users.filter((u) => {
      if (statusFilter === "BLOQUEADO") {
        if (!u.isLocked && u.status !== "INATIVO") return false;
      } else if (statusFilter !== "TODOS") {
        if (u.status !== statusFilter) return false;
      }
      if (!term) return true;
      return (
        u.name.toLowerCase().includes(term) ||
        u.email.toLowerCase().includes(term) ||
        (u.phone && u.phone.toLowerCase().includes(term))
      );
    });
  }, [users, search, statusFilter]);

  const isUserProtected = (u: UserItem) => {
    return (
      u.role === "MASTER" ||
      (currentUserId && u.id === currentUserId) ||
      (currentUserEmail && u.email.toLowerCase() === currentUserEmail.toLowerCase())
    );
  };

  const isSelf = (u: UserItem | null) => {
    if (!u) return false;
    return Boolean(
      (currentUserId && u.id === currentUserId) ||
        (currentUserEmail && u.email.toLowerCase() === currentUserEmail.toLowerCase())
    );
  };

  // ── Handlers de Usuários ──
  const handleOpenAdd = () => {
    setEditingUser(null);
    setFormData({
      name: "",
      email: "",
      phone: "",
      status: "ATIVO",
      role: "MEMBRO",
      newPassword: "",
    });
    setFormError("");
    setShowModalPass(false);
    setCopiedModalPass(false);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (user: UserItem) => {
    setEditingUser(user);
    setFormData({
      name: user.name,
      email: user.email,
      phone: user.phone ? applyPhoneInputMask(user.phone) : "",
      status: user.status,
      role: user.role,
      newPassword: "",
    });
    setFormError("");
    setShowModalPass(false);
    setCopiedModalPass(false);
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");

    if (!formData.name || !formData.email) {
      setFormError("Nome e e-mail são obrigatórios.");
      return;
    }

    if (formData.newPassword && formData.newPassword.length < 8) {
      setFormError("A senha deve ter no mínimo 8 caracteres.");
      return;
    }

    startTransition(async () => {
      if (editingUser) {
        const res = await updateUserAction(editingUser.id, formData);
        if (res.success) {
          setIsModalOpen(false);
          flashFeedback("success", `Usuário ${formData.name} atualizado com sucesso.`);
          loadUsers();
        } else {
          setFormError(res.error || "Erro ao atualizar usuário.");
        }
      } else {
        const res = await createUserAction(formData);
        if (res.success) {
          setIsModalOpen(false);
          flashFeedback("success", `Usuário ${formData.name} criado com sucesso.`);
          loadUsers();
        } else {
          setFormError(res.error || "Erro ao criar usuário.");
        }
      }
    });
  };

  const handleDeleteConfirm = () => {
    if (!deleteUserTarget) return;
    setDeleteError("");
    startTransition(async () => {
      const res = await deleteUserAction(deleteUserTarget.id);
      if (res.success) {
        const deletedName = deleteUserTarget.name;
        setDeleteUserTarget(null);
        setDeleteError("");
        flashFeedback("success", `Usuário ${deletedName} excluído.`);
        loadUsers();
      } else {
        setDeleteError(res.error || "Falha ao excluir o usuário.");
      }
    });
  };

  const handleApproveUser = async (user: UserItem) => {
    setBusyUserId(user.id);
    const res = await approvePendingUserAction(user.id);
    if (res.success) {
      flashFeedback("success", `Acesso aprovado para ${user.name}.`);
      await loadUsers();
    } else {
      flashFeedback("error", res.error || "Erro ao aprovar usuário.");
    }
    setBusyUserId(null);
  };

  const handleRejectPending = async (user: UserItem) => {
    const ok = await showConfirm(
      `Recusar e remover a solicitação de cadastro de ${user.name} (${user.email})?`,
      {
        title: "Recusar cadastro pendente",
        variant: "danger",
        confirmText: "Recusar e remover",
      }
    );
    if (!ok) return;

    setBusyUserId(user.id);
    const res = await rejectPendingUserAction(user.id);
    if (res.success) {
      flashFeedback("success", `Solicitação de ${user.email} recusada.`);
      await loadUsers();
    } else {
      flashFeedback("error", res.error || "Erro ao recusar cadastro.");
    }
    setBusyUserId(null);
  };

  const handleUnlockUser = async (user: UserItem) => {
    setBusyUserId(user.id);
    const res = await unlockUserAccountAction(user.id);
    if (res.success) {
      flashFeedback("success", `Conta de ${user.name} desbloqueada com sucesso.`);
      await loadUsers();
    } else {
      flashFeedback("error", res.error || "Erro ao desbloquear conta.");
    }
    setBusyUserId(null);
  };

  const handleForceLogoutUser = async (user: UserItem) => {
    const ok = await showConfirm(
      `Desconectar ${user.name} de todos os celulares e navegadores agora? Ele precisará fazer login novamente.`,
      {
        title: "Encerrar sessões do usuário",
        variant: "danger",
        confirmText: "Desconectar agora",
      }
    );
    if (!ok) return;

    setBusyUserId(user.id);
    const res = await forceLogoutUserAction(user.id);
    if (res.success) {
      flashFeedback("success", `Sessões de ${user.name} encerradas em todos os dispositivos.`);
    } else {
      flashFeedback("error", res.error || "Erro ao desconectar usuário.");
    }
    setBusyUserId(null);
  };

  const handleQuickToggleStatus = async (user: UserItem) => {
    if (isUserProtected(user) || user.status === "PENDENTE") return;
    const nextStatus = user.status === "ATIVO" ? "INATIVO" : "ATIVO";
    if (nextStatus === "INATIVO") {
      const ok = await showConfirm(
        `Desativar a conta de ${user.name}? Ele será desconectado e não poderá entrar até ser reativado.`,
        {
          title: "Desativar usuário",
          variant: "danger",
          confirmText: "Desativar",
        }
      );
      if (!ok) return;
    }

    setBusyUserId(user.id);
    const res = await toggleUserStatusAction(user.id, nextStatus);
    if (res.success) {
      flashFeedback(
        "success",
        nextStatus === "ATIVO" ? `${user.name} reativado.` : `${user.name} desativado.`
      );
      await loadUsers();
    } else {
      flashFeedback("error", res.error || "Erro ao alterar status.");
    }
    setBusyUserId(null);
  };

  const handleExecuteImpersonate = async () => {
    if (!impersonatingTarget) return;
    setImpersonatingLoading(true);
    setImpersonateError("");
    try {
      const res = await startImpersonationAction(impersonatingTarget.id);
      if (res.success) {
        window.location.href = "/";
      } else {
        setImpersonateError(res.error || "Erro ao acessar conta de usuário.");
        setImpersonatingLoading(false);
      }
    } catch (err: any) {
      setImpersonateError(err.message || "Erro inesperado.");
      setImpersonatingLoading(false);
    }
  };

  // ── Handlers de Convites & Modo de Cadastro ──
  const handleSaveRegMode = async (nextMode: RegistrationModeSetting, nextLimitRaw?: string) => {
    setSavingMode(true);
    setModeFeedback(null);
    const parsedLimit = Math.max(1, Math.min(500, Number(nextLimitRaw ?? dailySignupLimit) || 20));
    const res = await updateRegistrationSettingsAction({
      mode: nextMode,
      dailySignupLimit: parsedLimit,
    });
    if (res.success) {
      setRegMode(nextMode);
      setDailySignupLimit(String(parsedLimit));
      setModeFeedback({ type: "success", text: "Configuração de cadastro atualizada." });
      setTimeout(() => setModeFeedback(null), 3000);
    } else {
      setModeFeedback({ type: "error", text: res.error || "Erro ao atualizar configuração." });
    }
    setSavingMode(false);
  };

  const handleCreateInviteCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingCode(true);
    setCodeFeedback(null);
    const daysNum = newCodeExpiresDays ? Number(newCodeExpiresDays) : null;
    const parsedMaxUses = Math.max(1, Math.min(1000, Number(newCodeMaxUses) || 1));
    const res = await createInviteCodeAction({
      code: newCodeInput,
      label: newCodeLabel,
      maxUses: parsedMaxUses,
      expiresInDays: daysNum && daysNum > 0 ? daysNum : null,
    });
    if (res.success && res.invite) {
      setNewCodeInput("");
      setNewCodeLabel("");
      setNewCodeMaxUses(String(parsedMaxUses));
      setCodeFeedback({
        type: "success",
        text: `Código ${res.invite.code} criado! Clique em "Copiar link" para compartilhar.`,
      });
      await loadRegistrationAccess();
    } else {
      setCodeFeedback({ type: "error", text: res.error || "Erro ao criar código de convite." });
    }
    setCreatingCode(false);
  };

  const handleDeleteInviteCode = async (ic: { id: string; code: string }) => {
    const ok = await showConfirm(
      `Excluir o código de convite "${ic.code}"? Quem ainda não usou não conseguirá mais se cadastrar com ele.`,
      {
        title: "Excluir código de convite",
        variant: "danger",
        confirmText: "Excluir código",
      }
    );
    if (!ok) return;
    await deleteInviteCodeAction(ic.id);
    await loadRegistrationAccess();
  };

  const handleCopyInviteLink = async (code: string, id: string) => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const url = `${origin}/cadastro?convite=${encodeURIComponent(code)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedCodeId(id);
      setTimeout(() => setCopiedCodeId((prev) => (prev === id ? null : prev)), 2500);
    } catch {
      setCodeFeedback({ type: "success", text: `Link: ${url}` });
    }
  };

  const handleCopyModalPassword = async () => {
    if (!formData.newPassword) return;
    try {
      await navigator.clipboard.writeText(formData.newPassword);
      setCopiedModalPass(true);
      setTimeout(() => setCopiedModalPass(false), 2000);
    } catch {
      showAlert("Não foi possível copiar automaticamente.", { variant: "warning" });
    }
  };

  const formatDate = (isoStr: string) => {
    try {
      const date = new Date(isoStr);
      const day = String(date.getDate()).padStart(2, "0");
      const month = String(date.getMonth() + 1).padStart(2, "0");
      const year = date.getFullYear();
      return `${day}/${month}/${year}`;
    } catch {
      return isoStr;
    }
  };

  const formatDateTime = (isoStr: string | null) => {
    if (!isoStr) return "Nunca acessou";
    try {
      return new Date(isoStr).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return isoStr;
    }
  };

  const getInitial = (name: string) => {
    if (!name) return "U";
    return name.trim().charAt(0).toUpperCase();
  };

  // ── Estado de verificação de permissão ──
  if (!authChecked) {
    return (
      <div className="p-8 max-w-7xl mx-auto flex items-center justify-center min-h-[50vh] text-slate-400 dark:text-zinc-500 text-xs gap-2">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Verificando permissões...</span>
      </div>
    );
  }

  // ── Tela de Acesso Restrito para não-MASTER ──
  if (!isMaster) {
    return (
      <div className="p-4 sm:p-8 max-w-lg mx-auto min-h-[60vh] flex items-center justify-center">
        <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-xl p-6 sm:p-8 text-center space-y-4 w-full">
          <div className="w-11 h-11 rounded-full bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h1 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
              Acesso restrito ao Administrador Master
            </h1>
            <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed">
              O gerenciamento de usuários, convites e permissões é exclusivo para contas Master.
            </p>
          </div>
          <Link
            href="/"
            className="inline-flex items-center justify-center px-4 py-2 rounded-md bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 text-xs font-medium transition-colors"
          >
            Voltar ao Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-7xl mx-auto space-y-5 animate-in fade-in duration-200">
      {/* ── CABEÇALHO ── */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-white/[0.08] pb-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
            Usuários e permissões
          </h1>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
            Controle de contas, sessões, modo de cadastro e convites de acesso.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveTab("access");
              setTimeout(() => inviteInputRef.current?.focus(), 200);
            }}
            className="border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 font-medium text-xs px-3.5 py-2 rounded-md flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Ticket className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-400" />
            <span>Convites e códigos</span>
          </button>

          <button
            type="button"
            onClick={handleOpenAdd}
            className="bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 font-medium text-xs px-3.5 py-2 rounded-md transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Novo usuário</span>
          </button>
        </div>
      </div>

      {/* ── ABAS PRINCIPAIS ── */}
      <div className="flex items-center gap-1 border-b border-slate-200 dark:border-white/[0.08]">
        <button
          type="button"
          onClick={() => setActiveTab("users")}
          className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium border-b-2 -mb-px transition-colors cursor-pointer ${
            activeTab === "users"
              ? "border-zinc-900 dark:border-zinc-100 text-slate-900 dark:text-zinc-100"
              : "border-transparent text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200"
          }`}
        >
          <UsersIcon className="w-3.5 h-3.5" />
          <span>Usuários</span>
          <span className="text-[11px] tabular-nums text-slate-400 dark:text-zinc-500">
            ({stats.total})
          </span>
          {stats.pending > 0 && (
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              {stats.pending}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("access")}
          className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium border-b-2 -mb-px transition-colors cursor-pointer ${
            activeTab === "access"
              ? "border-zinc-900 dark:border-zinc-100 text-slate-900 dark:text-zinc-100"
              : "border-transparent text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200"
          }`}
        >
          <Ticket className="w-3.5 h-3.5" />
          <span>Convites e acesso</span>
          <span className="text-[11px] tabular-nums text-slate-400 dark:text-zinc-500">
            ({inviteCodes.filter((c) => c.isActive).length})
          </span>
        </button>
      </div>

      {/* Feedback de ação rápida */}
      {actionFeedback && (
        <div
          className={`px-3.5 py-2.5 rounded-lg border text-xs font-medium flex items-center justify-between gap-2 ${
            actionFeedback.type === "success"
              ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
              : "bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400"
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {actionFeedback.text}
          </span>
          <button
            type="button"
            onClick={() => setActionFeedback(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════
          ABA 1: USUÁRIOS
         ═══════════════════════════════════════════════════════════════════════ */}
      {activeTab === "users" && (
        <div className="space-y-5">
          {/* 4 KPIs clicáveis para filtragem rápida */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              {
                key: "TODOS" as const,
                label: "Total de contas",
                value: stats.total,
                meta: "Todos os registros",
                dot: "bg-slate-400 dark:bg-zinc-500",
              },
              {
                key: "ATIVO" as const,
                label: "Contas ativas",
                value: stats.active,
                meta: "Acesso liberado",
                dot: "bg-emerald-500",
              },
              {
                key: "PENDENTE" as const,
                label: "Aguardando aprovação",
                value: stats.pending,
                meta: stats.pending > 0 ? "Requer sua análise" : "Fila vazia",
                dot: "bg-amber-500",
              },
              {
                key: "BLOQUEADO" as const,
                label: "Inativos / bloqueados",
                value: stats.inactiveOrLocked,
                meta: stats.locked > 0 ? `${stats.locked} bloqueado(s) agora` : "Acesso restrito",
                dot: "bg-rose-500",
              },
            ].map((kpi) => {
              const selected = statusFilter === kpi.key;
              return (
                <button
                  key={kpi.key}
                  type="button"
                  onClick={() => setStatusFilter(kpi.key)}
                  className={`text-left p-4 rounded-lg border transition-colors cursor-pointer ${
                    selected
                      ? "bg-white dark:bg-zinc-900 border-zinc-900 dark:border-zinc-200"
                      : "bg-white dark:bg-zinc-900/70 border-slate-200 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/[0.16]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-500 dark:text-zinc-400 font-medium">
                      {kpi.label}
                    </span>
                    <span className={`w-1.5 h-1.5 rounded-full ${kpi.dot}`} />
                  </div>
                  <p className="text-2xl font-semibold text-slate-900 dark:text-zinc-100 tabular-nums tracking-tight mt-1">
                    {kpi.value}
                  </p>
                  <p className="text-[11px] text-slate-400 dark:text-zinc-500 mt-0.5 truncate">
                    {kpi.meta}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Faixa destacada de cadastros pendentes (Aprovar / Recusar em 1 clique) */}
          {pendingUsers.length > 0 && (
            <div className="bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-500/25 rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                  <h2 className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                    {pendingUsers.length}{" "}
                    {pendingUsers.length === 1
                      ? "cadastro aguardando aprovação"
                      : "cadastros aguardando aprovação"}
                  </h2>
                </div>
                <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                  Aprove ou recuse em 1 clique
                </span>
              </div>

              <div className="space-y-2">
                {pendingUsers.map((pu) => (
                  <div
                    key={pu.id}
                    className="bg-white dark:bg-zinc-900/90 border border-amber-200/70 dark:border-white/[0.08] rounded-md px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-zinc-100 truncate">
                        {pu.name}{" "}
                        <span className="font-normal text-slate-400 dark:text-zinc-500">
                          · {pu.email}
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                        Solicitado em {formatDate(pu.createdAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busyUserId === pu.id}
                        onClick={() => handleApproveUser(pu)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>{busyUserId === pu.id ? "Processando..." : "Aprovar"}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyUserId === pu.id}
                        onClick={() => handleRejectPending(pu)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-950/50 text-rose-600 dark:text-rose-400 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <UserX className="w-3.5 h-3.5" />
                        <span>Recusar</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Barra de Busca e Filtro */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-8 relative">
              <Search className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Pesquisar por nome, e-mail ou telefone..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-md pl-9 pr-8 py-2 text-xs text-slate-800 dark:text-zinc-200 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Limpar busca"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="md:col-span-4">
              <div className="flex items-center bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-md px-3 py-2 text-xs text-slate-500 dark:text-zinc-400">
                <Filter className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500 mr-2 shrink-0" />
                <span className="mr-1.5 shrink-0">Status:</span>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as any)}
                  className="bg-transparent text-slate-800 dark:text-zinc-100 font-medium focus:outline-none cursor-pointer w-full text-xs"
                >
                  <option value="TODOS" className="bg-white dark:bg-zinc-900">Todos ({stats.total})</option>
                  <option value="ATIVO" className="bg-white dark:bg-zinc-900">Ativos ({stats.active})</option>
                  <option value="PENDENTE" className="bg-white dark:bg-zinc-900">Pendentes ({stats.pending})</option>
                  <option value="INATIVO" className="bg-white dark:bg-zinc-900">Inativos</option>
                  <option value="BLOQUEADO" className="bg-white dark:bg-zinc-900">Inativos / bloqueados ({stats.inactiveOrLocked})</option>
                </select>
              </div>
            </div>
          </div>

          {/* 1. Visão Desktop: Tabela de Usuários */}
          <div className="hidden md:block bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-white/[0.06] bg-slate-50/70 dark:bg-zinc-950/50 text-[11px] font-medium text-slate-400 dark:text-zinc-500 uppercase tracking-wider">
                    <th className="py-3 px-5">Usuário</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Cargo</th>
                    <th className="py-3 px-4">Último acesso</th>
                    <th className="py-3 px-4">Cadastro</th>
                    <th className="py-3 px-5 text-right">Ações</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-slate-400 dark:text-zinc-500">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <Loader2 className="w-5 h-5 animate-spin" />
                          <p className="text-xs">Carregando usuários...</p>
                        </div>
                      </td>
                    </tr>
                  ) : filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-slate-400 dark:text-zinc-500">
                        Nenhum usuário encontrado para este filtro.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((user) => {
                      const phoneInfo = formatPhoneNumber(user.phone);
                      const protectedUser = isUserProtected(user);
                      const rowBusy = busyUserId === user.id;

                      return (
                        <tr
                          key={user.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-zinc-800/40 transition-colors"
                        >
                          {/* USUÁRIO */}
                          <td className="py-3.5 px-5">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-zinc-200 font-semibold flex items-center justify-center text-xs shrink-0">
                                {getInitial(user.name)}
                              </div>
                              <div className="min-w-0">
                                <p className="font-semibold text-slate-900 dark:text-zinc-100 text-xs truncate flex items-center gap-1.5">
                                  {user.name}
                                  {user.id === currentUserId && (
                                    <span className="text-[10px] font-medium text-slate-400 dark:text-zinc-500">
                                      (Você)
                                    </span>
                                  )}
                                </p>
                                <p className="text-[11px] text-slate-400 dark:text-zinc-500 truncate">
                                  <span className="lowercase">{user.email}</span>
                                  {!phoneInfo.isPlaceholder && (
                                    <span className="tabular-nums"> · {phoneInfo.formatted}</span>
                                  )}
                                </p>
                              </div>
                            </div>
                          </td>

                          {/* STATUS (com alternância rápida para membros) */}
                          <td className="py-3.5 px-4">
                            <div className="flex flex-col gap-0.5">
                              {user.isLocked ? (
                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                                  Bloqueado (login)
                                </span>
                              ) : user.status === "PENDENTE" ? (
                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                  Pendente
                                </span>
                              ) : protectedUser ? (
                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-zinc-200">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                  Ativo
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={rowBusy}
                                  onClick={() => handleQuickToggleStatus(user)}
                                  title={
                                    user.status === "ATIVO"
                                      ? "Clique para desativar esta conta"
                                      : "Clique para reativar esta conta"
                                  }
                                  className="inline-flex items-center gap-1.5 text-xs font-medium w-fit hover:underline cursor-pointer disabled:opacity-50"
                                >
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full ${
                                      user.status === "ATIVO" ? "bg-emerald-500" : "bg-rose-500"
                                    }`}
                                  />
                                  <span
                                    className={
                                      user.status === "ATIVO"
                                        ? "text-slate-700 dark:text-zinc-200"
                                        : "text-rose-600 dark:text-rose-400"
                                    }
                                  >
                                    {user.status === "ATIVO" ? "Ativo" : "Inativo"}
                                  </span>
                                </button>
                              )}
                            </div>
                          </td>

                          {/* CARGO */}
                          <td className="py-3.5 px-4">
                            {user.role === "MASTER" ? (
                              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-900 dark:text-zinc-100">
                                <ShieldCheck className="w-3.5 h-3.5 text-slate-500 dark:text-zinc-400" />
                                Master
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-zinc-400">
                                <User className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500" />
                                Membro
                              </span>
                            )}
                          </td>

                          {/* ÚLTIMO ACESSO */}
                          <td className="py-3.5 px-4 tabular-nums">
                            <span
                              className={
                                user.lastLoginAt
                                  ? "text-slate-700 dark:text-zinc-300 text-xs"
                                  : "text-slate-400 dark:text-zinc-500 text-[11px] italic"
                              }
                            >
                              {formatDateTime(user.lastLoginAt)}
                            </span>
                          </td>

                          {/* CADASTRO */}
                          <td className="py-3.5 px-4 text-slate-500 dark:text-zinc-400 tabular-nums">
                            {formatDate(user.createdAt)}
                          </td>

                          {/* AÇÕES */}
                          <td className="py-3.5 px-5">
                            <div className="flex items-center justify-end gap-1.5">
                              {user.isLocked && (
                                <button
                                  type="button"
                                  onClick={() => handleUnlockUser(user)}
                                  disabled={rowBusy}
                                  title="Desbloquear tentativas de login agora"
                                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-medium text-[11px] transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  <LockOpen className="w-3.5 h-3.5" />
                                  <span>Desbloquear</span>
                                </button>
                              )}

                              {user.status === "PENDENTE" && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleApproveUser(user)}
                                    disabled={rowBusy}
                                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-[11px] transition-colors cursor-pointer disabled:opacity-50"
                                    title="Aprovar acesso deste usuário"
                                  >
                                    <UserCheck className="w-3.5 h-3.5" />
                                    <span>Aprovar</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRejectPending(user)}
                                    disabled={rowBusy}
                                    title="Recusar cadastro pendente"
                                    className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer disabled:opacity-50"
                                  >
                                    <UserX className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}

                              {user.id !== currentUserId && user.status === "ATIVO" && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setImpersonatingTarget(user);
                                    setImpersonateError("");
                                  }}
                                  title={`Gerenciar conta de ${user.name}`}
                                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 font-medium text-[11px] transition-colors cursor-pointer"
                                >
                                  <LogIn className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-400" />
                                  <span>Gerenciar</span>
                                </button>
                              )}

                              {user.id !== currentUserId && user.status === "ATIVO" && (
                                <button
                                  type="button"
                                  onClick={() => handleForceLogoutUser(user)}
                                  disabled={rowBusy}
                                  title="Desconectar todas as sessões deste usuário"
                                  className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  <LogOut className="w-3.5 h-3.5" />
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => handleOpenEdit(user)}
                                className="flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 font-medium text-[11px] transition-colors cursor-pointer"
                              >
                                <Pencil className="w-3 h-3 text-slate-400 dark:text-zinc-400" />
                                <span>Editar</span>
                              </button>

                              {protectedUser ? (
                                <button
                                  type="button"
                                  disabled
                                  title="Usuário MASTER ou conta logada protegida contra exclusão"
                                  className="p-1.5 rounded-md text-slate-300 dark:text-zinc-700 opacity-50 cursor-not-allowed"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setDeleteUserTarget(user)}
                                  title="Excluir usuário"
                                  className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* 2. Visão Mobile: Cards de Usuários */}
          <div className="md:hidden space-y-3">
            {loading ? (
              <div className="py-12 text-center text-slate-400 dark:text-zinc-500">
                <div className="flex flex-col items-center justify-center gap-2">
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <p className="text-xs">Carregando usuários...</p>
                </div>
              </div>
            ) : filteredUsers.length === 0 ? (
              <div className="bg-white dark:bg-zinc-900/70 p-8 rounded-lg border border-slate-200 dark:border-white/[0.08] text-center text-slate-400 dark:text-zinc-500 text-xs">
                Nenhum usuário encontrado.
              </div>
            ) : (
              filteredUsers.map((user) => {
                const phoneInfo = formatPhoneNumber(user.phone);
                const protectedUser = isUserProtected(user);
                const rowBusy = busyUserId === user.id;

                return (
                  <div
                    key={user.id}
                    className="bg-white dark:bg-zinc-900/70 p-4 rounded-lg border border-slate-200 dark:border-white/[0.08] space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-full bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-zinc-200 font-semibold flex items-center justify-center text-xs shrink-0">
                          {getInitial(user.name)}
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-zinc-100 text-sm truncate flex items-center gap-1.5">
                            {user.name}
                            {user.id === currentUserId && (
                              <span className="text-[11px] font-normal text-slate-400 dark:text-zinc-500">
                                (Você)
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-slate-400 dark:text-zinc-500 lowercase truncate">
                            {user.email}
                          </p>
                        </div>
                      </div>

                      {user.isLocked ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 shrink-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                          Bloqueado
                        </span>
                      ) : user.status === "ATIVO" ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-zinc-200 shrink-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          Ativo
                        </span>
                      ) : user.status === "PENDENTE" ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 shrink-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                          Pendente
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 shrink-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                          Inativo
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 bg-slate-50 dark:bg-zinc-950/60 p-2.5 rounded-md border border-slate-200/80 dark:border-white/[0.06] text-xs">
                      <div>
                        <span className="text-[11px] text-slate-400 dark:text-zinc-500 block">Último acesso</span>
                        <span className="font-medium text-slate-700 dark:text-zinc-300 tabular-nums text-[11px]">
                          {formatDateTime(user.lastLoginAt)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-400 dark:text-zinc-500 block">Cargo / Telefone</span>
                        <span className="font-medium text-slate-700 dark:text-zinc-300 text-[11px] truncate block">
                          {user.role === "MASTER" ? "Master" : "Membro"}
                          {!phoneInfo.isPlaceholder ? ` · ${phoneInfo.formatted}` : ""}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                      <span className="text-[11px] text-slate-400 dark:text-zinc-500 tabular-nums flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {formatDate(user.createdAt)}
                      </span>

                      <div className="flex items-center gap-1.5 flex-wrap justify-end">
                        {user.isLocked && (
                          <button
                            type="button"
                            onClick={() => handleUnlockUser(user)}
                            disabled={rowBusy}
                            className="min-h-[36px] px-3 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-medium text-xs transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <LockOpen className="w-3.5 h-3.5" />
                            <span>Desbloquear</span>
                          </button>
                        )}

                        {user.status === "PENDENTE" && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleApproveUser(user)}
                              disabled={rowBusy}
                              className="min-h-[36px] px-3 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              <span>Aprovar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRejectPending(user)}
                              disabled={rowBusy}
                              className="min-h-[36px] px-2.5 rounded-md border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs font-medium flex items-center gap-1 cursor-pointer"
                            >
                              <UserX className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}

                        {user.id !== currentUserId && user.status === "ATIVO" && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setImpersonatingTarget(user);
                                setImpersonateError("");
                              }}
                              className="min-h-[36px] px-3 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 font-medium text-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                            >
                              <LogIn className="w-3.5 h-3.5 text-slate-400" />
                              <span>Gerenciar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleForceLogoutUser(user)}
                              disabled={rowBusy}
                              title="Desconectar sessões"
                              className="min-w-[36px] min-h-[36px] flex items-center justify-center p-2 rounded-md border border-slate-200 dark:border-white/[0.1] text-slate-500 dark:text-zinc-400 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                            >
                              <LogOut className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => handleOpenEdit(user)}
                          className="min-h-[36px] px-3 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 font-medium text-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3 text-slate-400" />
                          <span>Editar</span>
                        </button>

                        {!protectedUser && (
                          <button
                            type="button"
                            onClick={() => setDeleteUserTarget(user)}
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center p-2 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                            title="Excluir"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════
          ABA 2: CONVITES E ACESSO
         ═══════════════════════════════════════════════════════════════════════ */}
      {activeTab === "access" && (
        <div className="space-y-5">
          {/* 1. MODO DE CADASTRO & PROTEÇÃO ANTI-BOT */}
          <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                  Modo de cadastro e proteção contra bots
                </h2>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  Escolha como novos usuários podem criar conta. Proteção anti-bot nativa (PoW), rate limit por IP, honeypot e bloqueio de e-mails temporários ficam sempre ativos.
                </p>
              </div>
              <div className="text-xs text-slate-500 dark:text-zinc-400 tabular-nums shrink-0">
                Últimas 24h:{" "}
                <strong className="font-semibold text-slate-900 dark:text-zinc-100">
                  {signupsLast24h}/{dailySignupLimit}
                </strong>{" "}
                cadastros
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {[
                {
                  id: "INVITE_ONLY" as RegistrationModeSetting,
                  title: "Restrito por convite",
                  desc: "Aceita código/link de convite válido ou e-mail na whitelist.",
                  icon: Lock,
                },
                {
                  id: "APPROVAL" as RegistrationModeSetting,
                  title: "Aprovação manual",
                  desc: "Qualquer pessoa se cadastra e entra como Pendente até você aprovar. Convites liberam na hora.",
                  icon: UserCheck,
                },
                {
                  id: "OPEN" as RegistrationModeSetting,
                  title: "Cadastro aberto",
                  desc: "Qualquer pessoa cria conta imediatamente (com proteção anti-bot, rate limit por IP e teto diário).",
                  icon: Globe,
                },
              ].map((opt) => {
                const Icon = opt.icon;
                const isSelected = regMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={savingMode}
                    onClick={() => handleSaveRegMode(opt.id)}
                    className={`text-left p-4 rounded-lg border transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed flex flex-col gap-1.5 ${
                      isSelected
                        ? "border-zinc-900 dark:border-zinc-100 bg-slate-50 dark:bg-zinc-800/70"
                        : "border-slate-200 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/[0.16] bg-white dark:bg-zinc-950/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-zinc-100">
                        <Icon className="w-3.5 h-3.5 text-slate-500 dark:text-zinc-400" />
                        {opt.title}
                      </span>
                      <span
                        className={`w-2 h-2 rounded-full ${
                          isSelected ? "bg-emerald-500" : "bg-slate-200 dark:bg-zinc-700"
                        }`}
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
                      {opt.desc}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Teto diário global */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
              <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-zinc-300">
                <span>Teto diário de novos cadastros:</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={dailySignupLimit}
                  disabled={savingMode}
                  onChange={(e) => setDailySignupLimit(e.target.value.replace(/\D/g, "").slice(0, 3))}
                  onBlur={() => {
                    const clamped = Math.max(1, Math.min(500, Number(dailySignupLimit) || 20));
                    setDailySignupLimit(String(clamped));
                  }}
                  className="w-20 px-2.5 py-1 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-md text-xs font-medium text-slate-800 dark:text-zinc-100 tabular-nums focus:outline-none focus:border-slate-400"
                />
                <button
                  type="button"
                  disabled={savingMode}
                  onClick={() => handleSaveRegMode(regMode, dailySignupLimit)}
                  className="px-2.5 py-1 text-xs font-medium bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-zinc-200 rounded-md transition-colors cursor-pointer"
                >
                  Salvar limite
                </button>
              </div>

              {modeFeedback && (
                <span
                  className={`text-xs font-medium ${
                    modeFeedback.type === "success"
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {modeFeedback.text}
                </span>
              )}
            </div>
          </div>

          {/* 2. CÓDIGOS E LINKS DE CONVITE COMPARTILHÁVEIS */}
          <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                Códigos e links de convite
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                Gere um código ou link com limite de usos e validade para compartilhar com quem vai testar — sem precisar cadastrar o e-mail antes.
              </p>
            </div>

            <form onSubmit={handleCreateInviteCode} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-medium text-slate-500 dark:text-zinc-400 mb-1">
                  Código (opcional)
                </label>
                <input
                  type="text"
                  value={newCodeInput}
                  onChange={(e) => setNewCodeInput(e.target.value.toUpperCase())}
                  placeholder="Auto (ex: KML-...)"
                  className="w-full px-3 py-2 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-md text-xs text-slate-800 dark:text-zinc-100 placeholder:text-slate-400 uppercase font-mono focus:outline-none focus:border-slate-400"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="block text-[11px] font-medium text-slate-500 dark:text-zinc-400 mb-1">
                  Descrição / Grupo
                </label>
                <input
                  type="text"
                  value={newCodeLabel}
                  onChange={(e) => setNewCodeLabel(e.target.value)}
                  placeholder="Ex: Turma Beta WhatsApp"
                  className="w-full px-3 py-2 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-md text-xs text-slate-800 dark:text-zinc-100 placeholder:text-slate-400 focus:outline-none focus:border-slate-400"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-slate-500 dark:text-zinc-400 mb-1">
                  Máx. usos
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={newCodeMaxUses}
                  onChange={(e) => setNewCodeMaxUses(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  onBlur={() => {
                    const clamped = Math.max(1, Math.min(1000, Number(newCodeMaxUses) || 1));
                    setNewCodeMaxUses(String(clamped));
                  }}
                  placeholder="10"
                  className="w-full px-3 py-2 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-md text-xs text-slate-800 dark:text-zinc-100 tabular-nums focus:outline-none focus:border-slate-400"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-slate-500 dark:text-zinc-400 mb-1">
                  Validade (dias)
                </label>
                <select
                  value={newCodeExpiresDays}
                  onChange={(e) => setNewCodeExpiresDays(e.target.value)}
                  className="w-full px-2.5 py-2 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-md text-xs text-slate-800 dark:text-zinc-100 cursor-pointer focus:outline-none focus:border-slate-400"
                >
                  <option value="1">1 dia</option>
                  <option value="7">7 dias</option>
                  <option value="15">15 dias</option>
                  <option value="30">30 dias</option>
                  <option value="">Sem validade</option>
                </select>
              </div>

              <div className="sm:col-span-1 flex items-end">
                <button
                  type="submit"
                  disabled={creatingCode}
                  className="w-full py-2 px-3 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-medium rounded-md transition-colors flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                  title="Gerar código de convite"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span className="sm:hidden">Gerar convite</span>
                </button>
              </div>
            </form>

            {codeFeedback && (
              <p
                className={`text-xs font-medium ${
                  codeFeedback.type === "success"
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                }`}
              >
                {codeFeedback.text}
              </p>
            )}

            <div className="space-y-2">
              {inviteCodes.length === 0 ? (
                <p className="text-xs text-slate-400 dark:text-zinc-500 text-center py-4 border border-dashed border-slate-200 dark:border-white/[0.08] rounded-md">
                  Nenhum código de convite criado ainda. Crie um acima para compartilhar o link de cadastro.
                </p>
              ) : (
                inviteCodes.map((ic) => {
                  const isExpired = Boolean(ic.expiresAt && new Date(ic.expiresAt) < new Date());
                  const isExhausted = ic.usedCount >= ic.maxUses;
                  const usable = ic.isActive && !isExpired && !isExhausted;

                  return (
                    <div
                      key={ic.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-md border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-zinc-950/40"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <Ticket className="w-4 h-4 text-slate-400 dark:text-zinc-500 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-xs font-semibold text-slate-900 dark:text-zinc-100">
                              {ic.code}
                            </span>
                            {ic.label && (
                              <span className="text-xs text-slate-500 dark:text-zinc-400 truncate">
                                · {ic.label}
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-zinc-300">
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  usable ? "bg-emerald-500" : "bg-slate-400 dark:bg-zinc-600"
                                }`}
                              />
                              {!ic.isActive
                                ? "Pausado"
                                : isExpired
                                ? "Expirado"
                                : isExhausted
                                ? "Esgotado"
                                : "Ativo"}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400 dark:text-zinc-500 mt-0.5 tabular-nums">
                            {ic.usedCount} de {ic.maxUses} {ic.maxUses === 1 ? "uso" : "usos"}
                            {ic.expiresAt ? ` · Válido até ${formatDate(ic.expiresAt)}` : " · Sem expiração"}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleCopyInviteLink(ic.code, ic.id)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-xs font-medium text-slate-700 dark:text-zinc-200 transition-colors cursor-pointer"
                        >
                          {copiedCodeId === ic.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                              <span>Copiado</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5 text-slate-400" />
                              <span>Copiar link</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={async () => {
                            await toggleInviteCodeAction(ic.id, !ic.isActive);
                            await loadRegistrationAccess();
                          }}
                          className="p-1.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-500 dark:text-zinc-400 transition-colors cursor-pointer"
                          title={ic.isActive ? "Pausar código" : "Reativar código"}
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteInviteCode(ic)}
                          className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                          title="Excluir código de convite"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* 3. WHITELIST POR E-MAIL (OPCIONAL) */}
          <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                Whitelist por e-mail (opcional)
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                E-mails cadastrados aqui podem criar conta diretamente sem precisar digitar código de convite.
              </p>
            </div>

            <div className="flex gap-2">
              <div className="relative flex-1">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={inviteInputRef}
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => {
                    setInviteEmail(e.target.value);
                    setInviteError("");
                    setInviteSuccess("");
                  }}
                  placeholder="email@dominio.com"
                  className="w-full pl-9 pr-4 py-2 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-md text-xs text-slate-700 dark:text-zinc-200 placeholder:text-slate-400 focus:outline-none focus:border-slate-400"
                />
              </div>
              <button
                type="button"
                onClick={async () => {
                  if (!inviteEmail.trim()) return;
                  setInviteLoading(true);
                  setInviteError("");
                  setInviteSuccess("");
                  const res = await addAllowedEmail(inviteEmail.trim());
                  if (res.success) {
                    setInviteSuccess(`E-mail autorizado: ${inviteEmail}`);
                    setInviteEmail("");
                    await loadInvites();
                  } else {
                    setInviteError(res.error || "Erro ao adicionar e-mail.");
                  }
                  setInviteLoading(false);
                }}
                disabled={inviteLoading || !inviteEmail.trim()}
                className="px-3.5 py-2 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 disabled:opacity-50 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Autorizar</span>
              </button>
            </div>

            {inviteError && <p className="text-xs text-rose-500 font-medium">{inviteError}</p>}
            {inviteSuccess && (
              <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {inviteSuccess}
              </p>
            )}

            <div className="space-y-2">
              {invites.length === 0 ? (
                <p className="text-xs text-slate-400 dark:text-zinc-500 text-center py-3">
                  Nenhum e-mail na whitelist individual.
                </p>
              ) : (
                invites.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between p-3 rounded-md border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-zinc-950/40"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          inv.used ? "bg-emerald-500" : "bg-amber-500"
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-800 dark:text-zinc-200 truncate">
                          {inv.email}
                        </p>
                        <p className="text-[11px] text-slate-400 dark:text-zinc-500">
                          {inv.used ? "Convite utilizado (conta criada)" : "Aguardando cadastro"}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!inv.used && (
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await addAllowedEmail(inv.email);
                            if (res.success) {
                              setInviteSuccess(`Autorização renovada para ${inv.email}`);
                              setTimeout(() => setInviteSuccess(""), 3000);
                            }
                          }}
                          className="px-2 py-1 text-xs font-medium text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-md transition-colors flex items-center gap-1 cursor-pointer"
                          title="Renovar autorização"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Renovar</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={async () => {
                          await removeAllowedEmail(inv.id);
                          await loadInvites();
                        }}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                        title={inv.used ? "Arquivar registro" : "Remover autorização"}
                      >
                        {inv.used ? <Archive className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════
          MODAL: ADICIONAR / EDITAR USUÁRIO
         ═══════════════════════════════════════════════════════════════════════ */}
      {isModalOpen && (
        <div
          onClick={() => setIsModalOpen(false)}
          className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4 z-50 animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl w-full max-w-md shadow-xl overflow-hidden animate-in slide-in-from-bottom sm:zoom-in-95 duration-150 max-h-[90vh] overflow-y-auto"
          >
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto mt-3 sm:hidden shrink-0" />
            <div className="flex items-center justify-between p-5 border-b border-slate-100 dark:border-white/[0.06]">
              <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
                {editingUser ? "Editar usuário" : "Novo usuário (cadastro direto)"}
              </h2>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Fechar"
                className="text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSubmit}
              className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5 space-y-4"
            >
              {formError && (
                <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs rounded-md p-3 font-medium">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                  Nome completo
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Victtor Gabriel"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] rounded-md px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                  E-mail
                </label>
                <input
                  type="email"
                  required
                  placeholder="exemplo@gmail.com"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="w-full bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] rounded-md px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                  Telefone (com DDD)
                </label>
                <input
                  type="text"
                  placeholder="(81) 99850-9116"
                  value={formData.phone || ""}
                  onChange={(e) =>
                    setFormData({ ...formData, phone: applyPhoneInputMask(e.target.value) })
                  }
                  className="w-full bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] rounded-md px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                    Status
                  </label>
                  <select
                    value={formData.status}
                    disabled={isSelf(editingUser)}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                    className="w-full bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] rounded-md px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    <option value="ATIVO">Ativo</option>
                    <option value="PENDENTE">Pendente</option>
                    <option value="INATIVO">Inativo</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                    Cargo
                  </label>
                  <select
                    value={formData.role}
                    disabled={isSelf(editingUser)}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        role: e.target.value as "MASTER" | "MEMBRO",
                      })
                    }
                    className="w-full bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] rounded-md px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    <option value="MEMBRO">Membro</option>
                    <option value="MASTER">Master</option>
                  </select>
                </div>
              </div>

              {isSelf(editingUser) && (
                <p className="text-[11px] text-slate-400 dark:text-zinc-500 -mt-2">
                  Status e cargo da sua própria conta Master ficam protegidos para evitar perda de acesso.
                </p>
              )}

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400">
                    {editingUser ? "Nova senha" : "Senha inicial"}
                    {editingUser && (
                      <span className="text-slate-400 dark:text-zinc-500 font-normal ml-1">
                        (opcional)
                      </span>
                    )}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const generated = generateTempPassword();
                      setFormData({ ...formData, newPassword: generated });
                      setShowModalPass(true);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Gerar senha</span>
                  </button>
                </div>

                <div className="flex gap-1.5">
                  <div className="relative flex-1">
                    <input
                      type={showModalPass ? "text" : "password"}
                      placeholder={
                        editingUser ? "Deixe em branco para manter" : "Mínimo 8 caracteres"
                      }
                      value={formData.newPassword || ""}
                      onChange={(e) => setFormData({ ...formData, newPassword: e.target.value })}
                      minLength={formData.newPassword ? 8 : undefined}
                      className="w-full bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] rounded-md pl-3 pr-9 py-2 text-sm font-mono text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowModalPass((v) => !v)}
                      aria-label={showModalPass ? "Ocultar senha" : "Mostrar senha"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 cursor-pointer"
                    >
                      {showModalPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {formData.newPassword && (
                    <button
                      type="button"
                      onClick={handleCopyModalPassword}
                      title="Copiar senha gerada"
                      className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-600 dark:text-zinc-300 transition-colors cursor-pointer shrink-0"
                    >
                      {copiedModalPass ? (
                        <Check className="w-4 h-4 text-emerald-500" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  )}
                </div>

                {editingUser && (
                  <p className="text-[11px] text-slate-400 dark:text-zinc-500 mt-1">
                    Redefinir a senha desconecta sessões anteriores e libera eventual bloqueio de login.
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 py-2.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-xs font-medium text-slate-700 dark:text-zinc-300 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="flex-1 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 font-medium text-xs py-2.5 rounded-md transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isPending ? "Salvando..." : editingUser ? "Salvar alterações" : "Criar usuário"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════
          MODAL: CONFIRMAR EXCLUSÃO
         ═══════════════════════════════════════════════════════════════════════ */}
      {deleteUserTarget && (
        <div
          onClick={() => {
            setDeleteUserTarget(null);
            setDeleteError("");
          }}
          className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4 z-50 animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl w-full max-w-sm p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 shadow-xl space-y-4 animate-in slide-in-from-bottom sm:zoom-in-95 duration-150"
          >
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto sm:hidden" />
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
                Excluir usuário?
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
              Esta ação removerá permanentemente{" "}
              <strong className="text-slate-900 dark:text-zinc-100">{deleteUserTarget.name}</strong> (
              {deleteUserTarget.email}) e todos os registros financeiros vinculados a esta conta.
            </p>

            {deleteError && (
              <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs font-medium p-3 rounded-md">
                {deleteError}
              </div>
            )}

            <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
              <button
                type="button"
                onClick={() => {
                  setDeleteUserTarget(null);
                  setDeleteError("");
                }}
                className="flex-1 py-2.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-xs font-medium text-slate-700 dark:text-zinc-300 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleDeleteConfirm}
                disabled={isPending}
                className="flex-1 bg-rose-600 hover:bg-rose-700 text-white font-medium text-xs py-2.5 rounded-md transition-colors cursor-pointer disabled:opacity-50"
              >
                {isPending ? "Excluindo..." : "Excluir"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════
          MODAL: CONFIRMAR GERENCIAR CONTA (IMPERSONATE)
         ═══════════════════════════════════════════════════════════════════════ */}
      {impersonatingTarget && (
        <div
          onClick={() => {
            if (!impersonatingLoading) {
              setImpersonatingTarget(null);
              setImpersonateError("");
            }
          }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] p-0 sm:p-4 animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl w-full max-w-md p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 shadow-xl space-y-4 animate-in slide-in-from-bottom sm:zoom-in-95 duration-150"
          >
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto sm:hidden" />
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
                Gerenciar conta de usuário
              </h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                Acesso administrativo Master direto
              </p>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-zinc-950/70 border border-slate-200/80 dark:border-white/[0.08] text-xs space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-zinc-400">Usuário:</span>
                <span className="font-semibold text-slate-900 dark:text-zinc-100">
                  {impersonatingTarget.name}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-zinc-400">E-mail:</span>
                <span className="text-slate-700 dark:text-zinc-300">{impersonatingTarget.email}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-zinc-400">Cargo:</span>
                <span className="font-medium text-slate-900 dark:text-zinc-100">
                  {impersonatingTarget.role === "MASTER" ? "Master" : "Membro"}
                </span>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
              Você entrará na visão completa deste usuário e poderá navegar pelo Dashboard, Cartões, Contas e realizar lançamentos sem precisar da senha.
            </p>

            {impersonateError && (
              <div className="p-3 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs font-medium">
                {impersonateError}
              </div>
            )}

            <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
              <button
                type="button"
                onClick={() => {
                  setImpersonatingTarget(null);
                  setImpersonateError("");
                }}
                disabled={impersonatingLoading}
                className="flex-1 py-2.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-xs font-medium text-slate-700 dark:text-zinc-300 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleExecuteImpersonate}
                disabled={impersonatingLoading}
                className="flex-1 py-2.5 rounded-md text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{impersonatingLoading ? "Entrando..." : "Acessar conta"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
