"use client";

import React, { useState, useEffect, useTransition, useRef } from "react";
import {
  Search,
  Filter,
  UserPlus,
  Pencil,
  Trash2,
  X,
  Mail,
  ShieldCheck,
  Clock,
  CheckCircle2,
  RotateCcw,
  Archive,
  User,
  ShieldAlert,
  Send,
  LogIn,
  Ticket,
  Copy,
  Check,
  Plus,
  Power,
  Globe,
  UserCheck,
  Lock
} from "lucide-react";
import { startImpersonationAction } from "@/lib/auth-actions";
import {
  getUsers,
  createUserAction,
  updateUserAction,
  deleteUserAction,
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
  UserInput
} from "@/lib/user-actions";
import { getUserProfile } from "@/lib/actions";

interface UserItem {
  id: string;
  name: string;
  email: string;
  phone: string;
  status: string;
  role: "MASTER" | "MEMBRO";
  createdAt: string;
}

// ── Máscara e Formatação de Telefone Brasileiro ──
function formatPhoneNumber(phoneStr?: string | null): { formatted: string; isPlaceholder: boolean } {
  if (!phoneStr || phoneStr.trim() === "") {
    return { formatted: "— Sem telefone", isPlaceholder: true };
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

export default function UsuariosPage() {
  const [users, setUsers] = useState<UserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("TODOS");

  // Sessão do Usuário Conectado
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [currentUserEmail, setCurrentUserEmail] = useState<string | null>(null);
  const [isMaster, setIsMaster] = useState(false);

  // Impersonation State
  const [impersonatingTarget, setImpersonatingTarget] = useState<UserItem | null>(null);
  const [impersonatingLoading, setImpersonatingLoading] = useState(false);
  const [impersonateError, setImpersonateError] = useState("");

  const [isPending, startTransition] = useTransition();

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserItem | null>(null);
  const [deleteUserId, setDeleteUserId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState("");

  // Form State
  const [formData, setFormData] = useState<UserInput>({
    name: "",
    email: "",
    phone: "",
    status: "ATIVO",
    role: "MEMBRO",
    newPassword: "",
  });
  const [formError, setFormError] = useState("");

  // Invite/Whitelist State
  const [invites, setInvites] = useState<{ id: string; email: string; used: boolean; createdAt: string }[]>([]);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteError, setInviteError] = useState("");
  const [inviteSuccess, setInviteSuccess] = useState("");
  const [inviteLoading, setInviteLoading] = useState(false);
  const inviteInputRef = useRef<HTMLInputElement | null>(null);

  // Registration Mode & Invite Codes State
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
  const [approvingUserId, setApprovingUserId] = useState<string | null>(null);

  const loadRegistrationAccess = async () => {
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
  };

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
      setCodeFeedback({ type: "success", text: `Código ${res.invite.code} criado! Clique em "Copiar link" para compartilhar.` });
      await loadRegistrationAccess();
    } else {
      setCodeFeedback({ type: "error", text: res.error || "Erro ao criar código de convite." });
    }
    setCreatingCode(false);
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

  const handleApproveUser = async (userId: string) => {
    setApprovingUserId(userId);
    const res = await approvePendingUserAction(userId);
    if (res.success) {
      await loadUsers();
    }
    setApprovingUserId(null);
  };

  const loadUsers = async () => {
    setLoading(true);
    try {
      const data = await getUsers({
        search,
        status: statusFilter,
      });
      setUsers(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const loadInvites = async () => {
    try {
      const data = await getAllowedEmails();
      setInvites(data);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    getUserProfile().then((u: any) => {
      if (u?.id) setCurrentUserId(u.id);
      if (u?.email) setCurrentUserEmail(u.email);
      const master = u?.role === "MASTER" || u?.impersonatedBy?.role === "MASTER";
      setIsMaster(Boolean(master));
    });
  }, []);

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

  useEffect(() => {
    const timer = setTimeout(() => {
      loadUsers();
    }, 200);
    loadInvites();
    loadRegistrationAccess();
    return () => clearTimeout(timer);
  }, [search, statusFilter]);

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
    setIsModalOpen(true);
  };

  const handleScrollToInvites = () => {
    const el = document.getElementById("secao-convites");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setTimeout(() => {
        inviteInputRef.current?.focus();
      }, 400);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || !formData.email) {
      setFormError("Nome e e-mail são obrigatórios.");
      return;
    }

    startTransition(async () => {
      if (editingUser) {
        const res = await updateUserAction(editingUser.id, formData);
        if (res.success) {
          setIsModalOpen(false);
          loadUsers();
        } else {
          setFormError(res.error || "Erro ao atualizar usuário.");
        }
      } else {
        const res = await createUserAction(formData);
        if (res.success) {
          setIsModalOpen(false);
          loadUsers();
        } else {
          setFormError(res.error || "Erro ao criar usuário.");
        }
      }
    });
  };

  const handleDeleteConfirm = () => {
    if (!deleteUserId) return;
    setDeleteError("");
    startTransition(async () => {
      const res = await deleteUserAction(deleteUserId);
      if (res.success) {
        setDeleteUserId(null);
        setDeleteError("");
        loadUsers();
      } else {
        setDeleteError(res.error || "Falha ao excluir o usuário.");
      }
    });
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

  const getInitial = (name: string) => {
    if (!name) return "U";
    return name.trim().charAt(0).toUpperCase();
  };

  const isUserProtected = (u: UserItem) => {
    return (
      u.role === "MASTER" ||
      (currentUserId && u.id === currentUserId) ||
      (currentUserEmail && u.email.toLowerCase() === currentUserEmail.toLowerCase())
    );
  };

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-7xl mx-auto space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
            Usuários e permissões
          </h1>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 tabular-nums">
            {users.length} {users.length === 1 ? "usuário encontrado" : "usuários encontrados"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleScrollToInvites}
            className="bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 font-medium text-xs px-3.5 py-2 rounded-md flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Mail className="w-3.5 h-3.5" />
            <span>Convidar / códigos</span>
          </button>

          <button
            onClick={handleOpenAdd}
            className="border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 font-medium text-xs px-3.5 py-2 rounded-md transition-colors cursor-pointer flex items-center gap-1.5"
            title="Cadastrar usuário manualmente sem convite"
          >
            <UserPlus className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-400" />
            <span>Cadastro direto</span>
          </button>
        </div>
      </div>

      {/* Barra de Busca e Filtro de Status */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-8 relative">
          <Search className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Pesquisar por nome ou e-mail..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-md pl-9 pr-3 py-2 text-xs text-slate-800 dark:text-zinc-200 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
          />
        </div>

        <div className="md:col-span-4">
          <div className="flex items-center bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-md px-3 py-2 text-xs text-slate-500 dark:text-zinc-400">
            <Filter className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500 mr-2 shrink-0" />
            <span className="mr-1.5 shrink-0">Status:</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-transparent text-slate-800 dark:text-zinc-100 font-medium focus:outline-none cursor-pointer w-full text-xs"
            >
              <option value="TODOS" className="bg-white dark:bg-zinc-900">Todos</option>
              <option value="ATIVO" className="bg-white dark:bg-zinc-900">Ativo</option>
              <option value="PENDENTE" className="bg-white dark:bg-zinc-900">Pendente</option>
              <option value="INATIVO" className="bg-white dark:bg-zinc-900">Inativo</option>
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
                <th className="py-3 px-4">Telefone</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Cargo</th>
                <th className="py-3 px-4">Cadastro</th>
                <th className="py-3 px-5 text-right">Ações</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400 dark:text-zinc-500">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <div className="w-5 h-5 border-2 border-slate-400 border-t-transparent rounded-full animate-spin" />
                      <p className="text-xs">Carregando usuários...</p>
                    </div>
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400 dark:text-zinc-500">
                    Nenhum usuário encontrado.
                  </td>
                </tr>
              ) : (
                users.map((user) => {
                  const phoneInfo = formatPhoneNumber(user.phone);
                  const protectedUser = isUserProtected(user);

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
                            <p className="text-[11px] text-slate-400 dark:text-zinc-500 lowercase truncate">
                              {user.email}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* TELEFONE */}
                      <td className="py-3.5 px-4">
                        <span
                          className={
                            phoneInfo.isPlaceholder
                              ? "text-slate-400 dark:text-zinc-500 italic text-[11px]"
                              : "text-slate-700 dark:text-zinc-300 font-medium text-xs tabular-nums"
                          }
                        >
                          {phoneInfo.formatted}
                        </span>
                      </td>

                      {/* STATUS */}
                      <td className="py-3.5 px-4">
                        {user.status === "ATIVO" ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-zinc-200">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            Ativo
                          </span>
                        ) : user.status === "PENDENTE" ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                            Pendente
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                            Inativo
                          </span>
                        )}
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

                      {/* CADASTRO */}
                      <td className="py-3.5 px-4 text-slate-600 dark:text-zinc-400 tabular-nums">
                        {formatDate(user.createdAt)}
                      </td>

                      {/* AÇÕES */}
                      <td className="py-3.5 px-5">
                        <div className="flex items-center justify-end gap-1.5">
                          {isMaster && user.status === "PENDENTE" && (
                            <button
                              onClick={() => handleApproveUser(user.id)}
                              disabled={approvingUserId === user.id}
                              className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-[11px] transition-colors cursor-pointer disabled:opacity-50"
                              title="Aprovar acesso deste usuário"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              <span>{approvingUserId === user.id ? "Aprovando..." : "Aprovar"}</span>
                            </button>
                          )}

                          {isMaster && user.id !== currentUserId && user.status === "ATIVO" && (
                            <button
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

                          <button
                            onClick={() => handleOpenEdit(user)}
                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 font-medium text-[11px] transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3 h-3 text-slate-400 dark:text-zinc-400" />
                            <span>Editar</span>
                          </button>

                          {protectedUser ? (
                            <button
                              disabled
                              title="Usuário MASTER ou conta logada protegida contra autoexclusão"
                              className="p-1.5 rounded-md text-slate-300 dark:text-zinc-700 opacity-50 cursor-not-allowed"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <button
                              onClick={() => setDeleteUserId(user.id)}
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
              <div className="w-5 h-5 border-2 border-slate-400 border-t-transparent rounded-full animate-spin" />
              <p className="text-xs">Carregando usuários...</p>
            </div>
          </div>
        ) : users.length === 0 ? (
          <div className="bg-white dark:bg-zinc-900/70 p-8 rounded-lg border border-slate-200 dark:border-white/[0.08] text-center text-slate-400 dark:text-zinc-500 text-xs">
            Nenhum usuário encontrado.
          </div>
        ) : (
          users.map((user) => {
            const phoneInfo = formatPhoneNumber(user.phone);
            const protectedUser = isUserProtected(user);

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

                  {user.status === "ATIVO" ? (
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
                    <span className="text-[11px] text-slate-400 dark:text-zinc-500 block">Telefone</span>
                    <span className={phoneInfo.isPlaceholder ? "text-slate-400 dark:text-zinc-500 italic text-[11px]" : "font-medium text-slate-700 dark:text-zinc-300 tabular-nums"}>
                      {phoneInfo.formatted}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400 dark:text-zinc-500 block">Cargo</span>
                    {user.role === "MASTER" ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-900 dark:text-zinc-100">
                        <ShieldCheck className="w-3 h-3 text-slate-500 dark:text-zinc-400" />
                        Master
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-zinc-400">
                        <User className="w-3 h-3 text-slate-400 dark:text-zinc-500" />
                        Membro
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                  <span className="text-[11px] text-slate-400 dark:text-zinc-500 tabular-nums">
                    {formatDate(user.createdAt)}
                  </span>

                  <div className="flex items-center gap-1.5 flex-wrap justify-end">
                    {isMaster && user.status === "PENDENTE" && (
                      <button
                        onClick={() => handleApproveUser(user.id)}
                        disabled={approvingUserId === user.id}
                        className="min-h-[36px] px-3 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>{approvingUserId === user.id ? "Aprovando..." : "Aprovar"}</span>
                      </button>
                    )}

                    {isMaster && user.id !== currentUserId && user.status === "ATIVO" && (
                      <button
                        onClick={() => {
                          setImpersonatingTarget(user);
                          setImpersonateError("");
                        }}
                        title={`Gerenciar conta de ${user.name}`}
                        className="min-h-[36px] px-3 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 font-medium text-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                      >
                        <LogIn className="w-3.5 h-3.5 text-slate-400" />
                        <span>Gerenciar</span>
                      </button>
                    )}

                    <button
                      onClick={() => handleOpenEdit(user)}
                      className="min-h-[36px] px-3 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 font-medium text-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <Pencil className="w-3 h-3 text-slate-400" />
                      <span>Editar</span>
                    </button>

                    {!protectedUser && (
                      <button
                        onClick={() => setDeleteUserId(user.id)}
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

      {/* Modal Adicionar/Editar Usuário */}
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
                onClick={() => setIsModalOpen(false)}
                aria-label="Fechar"
                className="text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5 space-y-4">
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
                    onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                    className="w-full bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] rounded-md px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none cursor-pointer"
                  >
                    <option value="ATIVO">Ativo</option>
                    <option value="INATIVO">Inativo</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                    Cargo
                  </label>
                  <select
                    value={formData.role}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        role: e.target.value as "MASTER" | "MEMBRO",
                      })
                    }
                    className="w-full bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] rounded-md px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none cursor-pointer"
                  >
                    <option value="MEMBRO">Membro</option>
                    <option value="MASTER">Master</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1.5">
                  {editingUser ? "Nova senha" : "Senha inicial"}
                  {editingUser && (
                    <span className="text-slate-400 dark:text-zinc-500 font-normal ml-1">
                      (deixe em branco para manter)
                    </span>
                  )}
                </label>
                <input
                  type="password"
                  placeholder={editingUser ? "••••••••  (opcional)" : "Mínimo 6 caracteres"}
                  value={formData.newPassword || ""}
                  onChange={(e) => setFormData({ ...formData, newPassword: e.target.value })}
                  minLength={formData.newPassword ? 6 : undefined}
                  className="w-full bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] rounded-md px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                />
                {editingUser && (
                  <p className="text-[11px] text-slate-400 dark:text-zinc-500 mt-1">
                    Redefinir a senha atualizará o acesso do usuário imediatamente.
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

      {/* Modal Confirmar Exclusão */}
      {deleteUserId && (
        <div
          onClick={() => { setDeleteUserId(null); setDeleteError(""); }}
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
              Esta ação removerá permanentemente o usuário e seus vínculos de acesso do sistema.
            </p>

            {deleteError && (
              <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs font-medium p-3 rounded-md">
                {deleteError}
              </div>
            )}

            <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
              <button
                onClick={() => {
                  setDeleteUserId(null);
                  setDeleteError("");
                }}
                className="flex-1 py-2.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-xs font-medium text-slate-700 dark:text-zinc-300 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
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

      {/* Modal de Confirmação para Gerenciar Conta (Exclusivo MASTER) */}
      {impersonatingTarget && (
        <div
          onClick={() => { if (!impersonatingLoading) { setImpersonatingTarget(null); setImpersonateError(""); } }}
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
                <span className="font-semibold text-slate-900 dark:text-zinc-100">{impersonatingTarget.name}</span>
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

      {/* ── CONTROLE DE CADASTRO, CÓDIGOS DE CONVITE & WHITELIST ─────────── */}
      <div id="secao-convites" className="space-y-5">
        {/* 1. MODO DE CADASTRO & PROTEÇÃO ANTI-BOT */}
        <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                Modo de cadastro e proteção contra bots
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                Escolha como novos usuários podem criar conta. Rate limit por IP, honeypot e bloqueio de e-mails temporários ficam sempre ativos.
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
                desc: "Qualquer pessoa cria conta imediatamente (com rate limit por IP e teto diário).",
                icon: Globe,
              },
            ].map((opt) => {
              const Icon = opt.icon;
              const isSelected = regMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={!isMaster || savingMode}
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
                disabled={!isMaster || savingMode}
                onChange={(e) => setDailySignupLimit(e.target.value.replace(/\D/g, "").slice(0, 3))}
                onBlur={() => {
                  const clamped = Math.max(1, Math.min(500, Number(dailySignupLimit) || 20));
                  setDailySignupLimit(String(clamped));
                }}
                className="w-20 px-2.5 py-1 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-md text-xs font-medium text-slate-800 dark:text-zinc-100 tabular-nums focus:outline-none focus:border-slate-400"
              />
              {isMaster && (
                <button
                  type="button"
                  disabled={savingMode}
                  onClick={() => handleSaveRegMode(regMode, dailySignupLimit)}
                  className="px-2.5 py-1 text-xs font-medium bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-zinc-200 rounded-md transition-colors cursor-pointer"
                >
                  Salvar limite
                </button>
              )}
            </div>

            {modeFeedback && (
              <span
                className={`text-xs font-medium ${
                  modeFeedback.type === "success" ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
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

          {isMaster && (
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
          )}

          {codeFeedback && (
            <p
              className={`text-xs font-medium ${
                codeFeedback.type === "success" ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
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

                      {isMaster && (
                        <>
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
                            onClick={async () => {
                              await deleteInviteCodeAction(ic.id);
                              await loadRegistrationAccess();
                            }}
                            className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                            title="Excluir código de convite"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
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
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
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
                      <p className="text-xs font-medium text-slate-800 dark:text-zinc-200 truncate">{inv.email}</p>
                      <p className="text-[11px] text-slate-400 dark:text-zinc-500">
                        {inv.used ? "Convite utilizado (conta criada)" : "Aguardando cadastro"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!inv.used && (
                      <button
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
    </div>
  );
}
