"use client";

import React, { useState, useEffect } from "react";
import {
  User,
  Shield,
  Settings,
  Tag,
  Download,
  CheckCircle2,
  Lock,
  Moon,
  Sun,
  Eye,
  EyeOff,
  Calendar,
  Plus,
  Trash2,
  Edit2,
  FileSpreadsheet,
  FileText,
  Save,
  X,
  Sparkles
} from "lucide-react";
import { useTheme } from "@/components/theme-context";
import { useModal } from "@/components/ui/custom-dialog-provider";
import {
  getAllCategoriesAction,
  createCategoryAction,
  updateCategoryAction,
  deleteCategoryAction,
  exportTransactionsCSVAction,
  getUserProfile,
  updateUserProfile
} from "@/lib/actions";

import { changeCurrentUserPasswordAction } from "@/lib/auth-actions";
import { Camera, Image as ImageIcon, Check, AlertTriangle } from "lucide-react";

type CategoryItem = {
  id: string;
  name: string;
  color: string;
};

export default function ConfiguracoesPage() {
  const { theme, toggleTheme } = useTheme();
  const { showAlert, showConfirm } = useModal();
  const [activeTab, setActiveTab] = useState<"profile" | "preferences" | "categories" | "export">("profile");

  // ── ABA 1: Perfil & Conta State ──
  const [userName, setUserName] = useState("");
  const [userEmail, setUserEmail] = useState("");
  const [userAvatar, setUserAvatar] = useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  // Estados de Dados Pessoais
  const [dataSaving, setDataSaving] = useState(false);
  const [dataSuccess, setDataSuccess] = useState(false);
  const [dataError, setDataError] = useState("");

  // Estados de Senha & Segurança
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPass, setShowCurrentPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState(false);
  const [passwordError, setPasswordError] = useState("");

  useEffect(() => {
    getUserProfile().then((u) => {
      if (u?.name) setUserName(u.name);
      if (u?.email) setUserEmail(u.email);
    });

    const savedAvatar = localStorage.getItem("kamael-user-avatar");
    if (savedAvatar) {
      setUserAvatar(savedAvatar);
    }
  }, []);

  // ── Validação de Força da Nova Senha em Tempo Real ──
  const passwordCriteria = {
    minLength: newPassword.length >= 8,
    hasNumber: /\d/.test(newPassword),
    hasSpecialOrUpper: /[^a-z0-9]/i.test(newPassword) || /[A-Z]/.test(newPassword),
  };

  const passwordScore =
    (passwordCriteria.minLength ? 1 : 0) +
    (passwordCriteria.hasNumber ? 1 : 0) +
    (passwordCriteria.hasSpecialOrUpper ? 1 : 0);

  const getStrengthLabel = () => {
    if (!newPassword) return { text: "Não preenchida", color: "text-slate-400", bg: "bg-slate-200" };
    if (passwordScore <= 1) return { text: "Fraca", color: "text-rose-500", bg: "bg-rose-500" };
    if (passwordScore === 2) return { text: "Média", color: "text-amber-500", bg: "bg-amber-500" };
    return { text: "Forte", color: "text-emerald-500", bg: "bg-emerald-500" };
  };

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      showAlert("A imagem deve ter no máximo 2MB.", { variant: "warning" });
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const base64 = reader.result as string;
      setUserAvatar(base64);
      localStorage.setItem("kamael-user-avatar", base64);
      window.dispatchEvent(new Event("storage"));
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveAvatar = () => {
    setUserAvatar(null);
    localStorage.removeItem("kamael-user-avatar");
    window.dispatchEvent(new Event("storage"));
  };

  // ── ABA 2: Preferências State ──
  const [hideBalances, setHideBalances] = useState(false);
  const [startDay, setStartDay] = useState(1);
  const [prefSuccess, setPrefSuccess] = useState(false);

  useEffect(() => {
    const hidePref = localStorage.getItem("kamael-hide-balances");
    if (hidePref === "true") setHideBalances(true);

    const dayPref = localStorage.getItem("kamael-start-day");
    if (dayPref) setStartDay(Number(dayPref));
  }, []);

  // ── ABA 3: Categorias State ──
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [catLoading, setCatLoading] = useState(true);
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<CategoryItem | null>(null);
  const [catNameInput, setCatNameInput] = useState("");
  const [catColorInput, setCatColorInput] = useState("#4F46E5");
  const [catSaving, setCatSaving] = useState(false);

  const loadCategories = async () => {
    setCatLoading(true);
    try {
      const data = await getAllCategoriesAction();
      setCategories(data);
    } catch (err) {
      console.error("Erro ao carregar categorias:", err);
    } finally {
      setCatLoading(false);
    }
  };

  useEffect(() => {
    loadCategories();
  }, []);

  // ── ABA 4: Exportação State ──
  const [exportingCSV, setExportingCSV] = useState(false);

  // ── HANDLERS INDEPENDENTES ──

  // 1. Salvar Apenas Dados Pessoais
  const handleSaveUserData = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userName.trim()) {
      setDataError("O nome completo é obrigatório.");
      return;
    }
    setDataSaving(true);
    setDataError("");
    setDataSuccess(false);
    try {
      await updateUserProfile(userName.trim(), userEmail.trim());
      localStorage.setItem("kamael-user-name", userName.trim());
      window.dispatchEvent(new Event("storage"));
      setDataSuccess(true);
      setTimeout(() => setDataSuccess(false), 3500);
    } catch (err: any) {
      console.error(err);
      setDataError(err.message || "Erro ao salvar dados do perfil.");
    } finally {
      setDataSaving(false);
    }
  };

  // 2. Atualizar Apenas Senha
  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError("");
    setPasswordSuccess(false);

    if (!newPassword) {
      setPasswordError("Informe a nova senha.");
      return;
    }

    if (newPassword.length < 8) {
      setPasswordError("A nova senha deve ter no mínimo 8 caracteres.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError("A nova senha e a confirmação não conferem.");
      return;
    }

    setPasswordSaving(true);
    try {
      const res = await changeCurrentUserPasswordAction({
        currentPassword: currentPassword.trim(),
        newPassword: newPassword.trim(),
      });

      if (!res.success) {
        setPasswordError(res.error || "Erro ao atualizar senha.");
        return;
      }

      setPasswordSuccess(true);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setTimeout(() => setPasswordSuccess(false), 3500);
    } catch (err: any) {
      console.error(err);
      setPasswordError(err.message || "Erro ao atualizar senha.");
    } finally {
      setPasswordSaving(false);
    }
  };

  const handleTogglePrivacy = (checked: boolean) => {
    setHideBalances(checked);
    localStorage.setItem("kamael-hide-balances", String(checked));
    setPrefSuccess(true);
    setTimeout(() => setPrefSuccess(false), 2000);
  };

  const handleChangeStartDay = (day: number) => {
    setStartDay(day);
    localStorage.setItem("kamael-start-day", String(day));
    setPrefSuccess(true);
    setTimeout(() => setPrefSuccess(false), 2000);
  };

  const openCategoryCreate = () => {
    setEditingCat(null);
    setCatNameInput("");
    setCatColorInput("#4F46E5");
    setCatModalOpen(true);
  };

  const openCategoryEdit = (cat: CategoryItem) => {
    setEditingCat(cat);
    setCatNameInput(cat.name);
    setCatColorInput(cat.color || "#4F46E5");
    setCatModalOpen(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catNameInput.trim()) return;
    setCatSaving(true);
    try {
      if (editingCat) {
        await updateCategoryAction(editingCat.id, catNameInput.trim(), catColorInput);
      } else {
        await createCategoryAction(catNameInput.trim(), catColorInput);
      }
      await loadCategories();
      setCatModalOpen(false);
    } catch (err) {
      console.error(err);
      showAlert("Erro ao salvar categoria.", { variant: "error" });
    } finally {
      setCatSaving(false);
    }
  };

  const handleDeleteCategory = async (id: string) => {
    const confirmed = await showConfirm("Tem certeza que deseja excluir esta categoria?", {
      title: "Excluir Categoria",
      variant: "danger",
      confirmText: "Excluir",
    });
    if (!confirmed) return;
    try {
      await deleteCategoryAction(id);
      await loadCategories();
    } catch (err) {
      console.error(err);
      showAlert("Erro ao excluir categoria.", { variant: "error" });
    }
  };

  const handleExportCSV = async () => {
    setExportingCSV(true);
    try {
      const csvData = await exportTransactionsCSVAction();
      const blob = new Blob([csvData], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.setAttribute("href", url);
      link.setAttribute("download", `kamael_finance_extrato_${new Date().toISOString().split("T")[0]}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      console.error(err);
      showAlert("Erro ao exportar arquivo CSV.", { variant: "error" });
    } finally {
      setExportingCSV(false);
    }
  };

  const handleExportPDF = () => {
    window.print();
  };

  const getInitials = (name: string) => {
    if (!name) return "TC";
    const parts = name.trim().split(" ");
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-7xl mx-auto space-y-6 animate-in fade-in duration-300">
      
      {/* ── HEADER ───────────────────────────────────────────────────────────── */}
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-white/[0.08] pb-5">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
            Configurações do sistema
          </h1>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
            Gerencie seu perfil, preferências de exibição, categorias e exportação de dados.
          </p>
        </div>
      </header>

      {/* ── CONTEÚDO COM NAVEGAÇÃO LATERAL DE ABAS ──────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* Sidebar Interna de Abas (3 colunas) */}
        <nav className="lg:col-span-3 bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-1.5 flex flex-row lg:flex-col gap-1 overflow-x-auto">
          {[
            { id: "profile", label: "Perfil e conta", icon: User, desc: "Dados e senha" },
            { id: "preferences", label: "Preferências", icon: Settings, desc: "Tema e aparência" },
            { id: "categories", label: "Categorias", icon: Tag, desc: "Gestão de despesas" },
            { id: "export", label: "Exportação", icon: Download, desc: "CSV e PDF" },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`shrink-0 lg:w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-left transition-colors cursor-pointer ${
                  active
                    ? "bg-slate-100 dark:bg-zinc-800 text-slate-950 dark:text-zinc-100 font-medium"
                    : "text-slate-600 dark:text-zinc-400 hover:bg-slate-50 dark:hover:bg-zinc-800/50 hover:text-slate-900 dark:hover:text-zinc-200"
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? "text-slate-900 dark:text-zinc-100" : "text-slate-400 dark:text-zinc-500"}`} />
                <div className="min-w-0">
                  <p className="text-xs font-medium leading-tight whitespace-nowrap">{tab.label}</p>
                  <p className="hidden lg:block text-[11px] text-slate-400 dark:text-zinc-500 mt-0.5">
                    {tab.desc}
                  </p>
                </div>
              </button>
            );
          })}
        </nav>

        {/* Área Principal de Conteúdo da Aba (9 colunas) */}
        <main className="lg:col-span-9">
          
          {/* ── ABA 1: PERFIL & CONTA ──────────────── */}
          {activeTab === "profile" && (
            <div className="space-y-5 animate-in fade-in duration-200">
              
              {/* CARD 1: DADOS DO USUÁRIO & FOTO DE PERFIL */}
              <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6 space-y-5">
                <div className="border-b border-slate-100 dark:border-white/[0.06] pb-3.5">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                    Dados do usuário
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                    Informações de identidade e exibição no sistema.
                  </p>
                </div>

                {dataSuccess && (
                  <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 px-3.5 py-2.5 rounded-md text-xs font-medium flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Dados do usuário atualizados com sucesso.</span>
                  </div>
                )}

                {dataError && (
                  <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 px-3.5 py-2.5 rounded-md text-xs font-medium flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{dataError}</span>
                  </div>
                )}

                <form onSubmit={handleSaveUserData} className="space-y-5">
                  {/* Seção de Avatar */}
                  <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4 p-4 rounded-lg border border-slate-200/80 bg-slate-50/70 dark:border-white/[0.08] dark:bg-zinc-950/50">
                    <div className="relative group shrink-0">
                      {userAvatar ? (
                        <img
                          src={userAvatar}
                          alt="Foto de perfil"
                          className="w-16 h-16 rounded-full object-cover border border-slate-200 dark:border-white/[0.14]"
                        />
                      ) : (
                        <div className="w-16 h-16 rounded-full bg-slate-200 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 font-semibold text-lg flex items-center justify-center border border-slate-300/60 dark:border-white/[0.1]">
                          {getInitials(userName)}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        title="Alterar imagem"
                        className="absolute -bottom-0.5 -right-0.5 p-1.5 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-full transition-colors cursor-pointer"
                      >
                        <Camera className="w-3 h-3" />
                      </button>
                    </div>

                    <div className="flex-1 text-center sm:text-left space-y-2">
                      <div>
                        <h4 className="text-xs font-semibold text-slate-900 dark:text-zinc-100">Foto de perfil</h4>
                        <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                          Formatos aceitos: JPG, PNG ou GIF (máximo 2MB).
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-0.5">
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/*"
                          onChange={handleAvatarChange}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="px-3 py-1.5 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5"
                        >
                          <ImageIcon className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-400" />
                          <span>Alterar foto</span>
                        </button>
                        {userAvatar && (
                          <button
                            type="button"
                            onClick={handleRemoveAvatar}
                            className="px-3 py-1.5 border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-950/50 text-rose-600 dark:text-rose-400 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Remover</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Inputs Nome e E-mail */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                        Nome completo
                      </label>
                      <input
                        type="text"
                        required
                        value={userName}
                        onChange={(e) => setUserName(e.target.value)}
                        className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                        placeholder="Seu nome"
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                        Endereço de e-mail
                      </label>
                      <input
                        type="email"
                        required
                        value={userEmail}
                        onChange={(e) => setUserEmail(e.target.value)}
                        className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                        placeholder="seu.email@dominio.com"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                    <button
                      type="submit"
                      disabled={dataSaving}
                      className="flex items-center gap-1.5 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 px-4 py-2 rounded-md font-medium text-xs transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {dataSaving ? "Salvando..." : "Salvar dados"}
                    </button>
                  </div>
                </form>
              </div>

              {/* CARD 2: SEGURANÇA & SENHA */}
              <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6 space-y-5">
                <div className="border-b border-slate-100 dark:border-white/[0.06] pb-3.5">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                    Segurança e senha
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                    Atualize suas credenciais de acesso de forma independente.
                  </p>
                </div>

                {passwordSuccess && (
                  <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 px-3.5 py-2.5 rounded-md text-xs font-medium flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Senha atualizada com sucesso.</span>
                  </div>
                )}

                {passwordError && (
                  <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 px-3.5 py-2.5 rounded-md text-xs font-medium flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{passwordError}</span>
                  </div>
                )}

                <form onSubmit={handleUpdatePassword} className="space-y-5">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                        Senha atual
                      </label>
                      <div className="relative">
                        <input
                          type={showCurrentPass ? "text" : "password"}
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] pl-3 pr-9 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                          placeholder="••••••••"
                        />
                        <button
                          type="button"
                          onClick={() => setShowCurrentPass(!showCurrentPass)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 transition-colors cursor-pointer"
                        >
                          {showCurrentPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                        Nova senha
                      </label>
                      <div className="relative">
                        <input
                          type={showNewPass ? "text" : "password"}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] pl-3 pr-9 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                          placeholder="Mínimo 8 caracteres"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPass(!showNewPass)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 transition-colors cursor-pointer"
                        >
                          {showNewPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                        Confirmar nova senha
                      </label>
                      <div className="relative">
                        <input
                          type={showConfirmPass ? "text" : "password"}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] pl-3 pr-9 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                          placeholder="••••••••"
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPass(!showConfirmPass)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 transition-colors cursor-pointer"
                        >
                          {showConfirmPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Validador de Força da Nova Senha */}
                  {newPassword && (
                    <div className="p-4 rounded-lg bg-slate-50 dark:bg-zinc-950/70 border border-slate-200/80 dark:border-white/[0.08] space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700 dark:text-zinc-300">Força da senha:</span>
                        <span className={`font-semibold ${getStrengthLabel().color}`}>
                          {getStrengthLabel().text}
                        </span>
                      </div>

                      <div className="w-full bg-slate-200 dark:bg-zinc-800 rounded-full h-1.5 overflow-hidden flex gap-1">
                        <div
                          className={`h-full transition-all duration-300 ${
                            passwordScore >= 1 ? getStrengthLabel().bg : "bg-transparent"
                          }`}
                          style={{ width: "33.3%" }}
                        />
                        <div
                          className={`h-full transition-all duration-300 ${
                            passwordScore >= 2 ? getStrengthLabel().bg : "bg-transparent"
                          }`}
                          style={{ width: "33.3%" }}
                        />
                        <div
                          className={`h-full transition-all duration-300 ${
                            passwordScore >= 3 ? getStrengthLabel().bg : "bg-transparent"
                          }`}
                          style={{ width: "33.4%" }}
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-[11px]">
                        <div className={`flex items-center gap-1.5 font-medium ${passwordCriteria.minLength ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400 dark:text-zinc-500"}`}>
                          <Check className="w-3.5 h-3.5 shrink-0" />
                          <span>Mínimo 8 caracteres</span>
                        </div>
                        <div className={`flex items-center gap-1.5 font-medium ${passwordCriteria.hasNumber ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400 dark:text-zinc-500"}`}>
                          <Check className="w-3.5 h-3.5 shrink-0" />
                          <span>Contém números (0-9)</span>
                        </div>
                        <div className={`flex items-center gap-1.5 font-medium ${passwordCriteria.hasSpecialOrUpper ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400 dark:text-zinc-500"}`}>
                          <Check className="w-3.5 h-3.5 shrink-0" />
                          <span>Símbolos ou maiúsculas</span>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="flex justify-end pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                    <button
                      type="submit"
                      disabled={passwordSaving || !newPassword}
                      className="flex items-center gap-1.5 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 px-4 py-2 rounded-md font-medium text-xs transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      {passwordSaving ? "Atualizando..." : "Atualizar senha"}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* ── ABA 2: PREFERÊNCIAS GLOBAIS ─────────────────────────────────── */}
          {activeTab === "preferences" && (
            <div className="space-y-4 animate-in fade-in duration-200">
              <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6 flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
                    {theme === "dark" ? <Moon className="w-4 h-4 text-zinc-400" /> : <Sun className="w-4 h-4 text-slate-500" />}
                    Aparência da plataforma
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                    Alternar entre Modo Escuro grafite neutro e Modo Claro.
                  </p>
                </div>

                <button
                  onClick={toggleTheme}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none cursor-pointer shrink-0 ${
                    theme === "dark" ? "bg-zinc-100" : "bg-slate-300"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                      theme === "dark" ? "translate-x-6 bg-zinc-950" : "translate-x-1 bg-white"
                    }`}
                  />
                </button>
              </div>
            </div>
          )}

          {/* ── ABA 3: CATEGORIAS DE DESPESAS ──────────────────────────────── */}
          {activeTab === "categories" && (
            <div className="space-y-4 animate-in fade-in duration-200">
              
              <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Categorias de despesas</h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                    Gerencie a lista de categorias e suas cores de identificação.
                  </p>
                </div>
                <button
                  onClick={openCategoryCreate}
                  className="flex items-center gap-1.5 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 px-3.5 py-2 rounded-md font-medium text-xs transition-colors cursor-pointer self-start sm:self-auto"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Nova categoria</span>
                </button>
              </div>

              {catLoading ? (
                <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-12 text-center text-xs text-slate-400 dark:text-zinc-500">
                  Carregando categorias...
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {categories.map((cat) => (
                    <div
                      key={cat.id}
                      className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] px-4 py-3 flex items-center justify-between hover:border-slate-300 dark:hover:border-white/[0.16] transition-colors group"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: cat.color }}
                        />
                        <span className="text-xs font-medium text-slate-900 dark:text-zinc-100 truncate">{cat.name}</span>
                      </div>

                      <div className="flex items-center gap-0.5 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity shrink-0">
                        <button
                          onClick={() => openCategoryEdit(cat)}
                          className="p-1.5 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 transition-colors cursor-pointer"
                          title="Editar"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteCategory(cat.id)}
                          className="p-1.5 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                          title="Excluir"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

            </div>
          )}

          {/* ── ABA 4: DADOS & EXPORTAÇÃO ────────────────────────────────────── */}
          {activeTab === "export" && (
            <div className="space-y-4 animate-in fade-in duration-200">
              
              {/* Exportar CSV */}
              <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-slate-400 dark:text-zinc-400" />
                    Exportar relatório em CSV / Excel
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                    Gere um arquivo estruturado com todas as transações, receitas e despesas registradas.
                  </p>
                </div>

                <button
                  onClick={handleExportCSV}
                  disabled={exportingCSV}
                  className="flex items-center justify-center gap-1.5 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 px-3.5 py-2 rounded-md font-medium text-xs transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{exportingCSV ? "Gerando..." : "Exportar CSV"}</span>
                </button>
              </div>

              {/* Exportar PDF */}
              <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-slate-400 dark:text-zinc-400" />
                    Exportar extrato em PDF
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                    Imprima ou salve em formato PDF a visualização completa do relatório.
                  </p>
                </div>

                <button
                  onClick={handleExportPDF}
                  className="flex items-center justify-center gap-1.5 border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 px-3.5 py-2 rounded-md font-medium text-xs transition-colors cursor-pointer shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Exportar PDF</span>
                </button>
              </div>

            </div>
          )}

        </main>
      </div>

      {/* ── MODAL CRIAR / EDITAR CATEGORIA ───────────────────────────────── */}
      {catModalOpen && (
        <div
          onClick={() => setCatModalOpen(false)}
          className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-zinc-900 rounded-t-2xl sm:rounded-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 w-full max-w-sm flex flex-col gap-5 shadow-xl border border-slate-200 dark:border-white/[0.1] animate-in slide-in-from-bottom sm:zoom-in-95 duration-150"
          >
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mb-2 sm:hidden" />
            <div className="flex justify-between items-center border-b border-slate-100 dark:border-white/[0.06] pb-3.5">
              <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
                {editingCat ? "Editar categoria" : "Nova categoria"}
              </h3>
              <button
                onClick={() => setCatModalOpen(false)}
                className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCategory} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Nome da categoria</label>
                <input
                  required
                  type="text"
                  value={catNameInput}
                  onChange={e => setCatNameInput(e.target.value)}
                  placeholder="Ex: Investimentos, Lazer..."
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Cor de identificação</label>
                <div className="flex items-center gap-2.5">
                  <input
                    type="color"
                    value={catColorInput}
                    onChange={e => setCatColorInput(e.target.value)}
                    className="w-9 h-9 rounded-md cursor-pointer border border-slate-200 dark:border-white/[0.1] p-0.5 bg-white dark:bg-zinc-950"
                  />
                  <input
                    type="text"
                    value={catColorInput}
                    onChange={e => setCatColorInput(e.target.value)}
                    className="flex-1 rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm font-mono text-slate-900 dark:text-zinc-100 uppercase focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setCatModalOpen(false)}
                  className="flex-1 py-2.5 text-xs font-medium text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={catSaving}
                  className="flex-1 py-2.5 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {catSaving ? "Salvando..." : "Salvar"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
