"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  User,
  Settings,
  Tag,
  Download,
  CheckCircle2,
  Lock,
  Moon,
  Sun,
  Eye,
  EyeOff,
  Plus,
  Trash2,
  Edit2,
  FileSpreadsheet,
  FileText,
  FileJson,
  Save,
  X,
  Camera,
  Image as ImageIcon,
  Check,
  AlertTriangle,
  Search,
  LogOut,
  RotateCcw,
  Command,
  Loader2,
  ShieldCheck,
  MonitorSmartphone,
  RefreshCw,
  KeyRound,
  Copy,
  Sparkles,
} from "lucide-react";
import { useTheme } from "@/components/theme-context";
import { usePrivacyMode } from "@/components/privacy-context";
import { useModal } from "@/components/ui/custom-dialog-provider";
import { openCommandPalette } from "@/components/command-palette";
import {
  getAllCategoriesAction,
  createCategoryAction,
  updateCategoryAction,
  deleteCategoryAction,
  exportTransactionsCSVAction,
  getFinancialReportDataAction,
  exportFullBackupJSONAction,
  getUserProfile,
  updateUserProfile,
} from "@/lib/actions";
import {
  changeCurrentUserPasswordAction,
  logoutAction,
  revokeAllOtherSessionsAction,
  getRecentSecurityEventsAction,
  getMasterRecoveryKeyStatusAction,
  setMasterRecoveryKeyAction,
  exportMyPersonalDataAction,
  deleteMyAccountAction,
  type SecurityEventItem,
} from "@/lib/auth-actions";

type CategoryItem = {
  id: string;
  name: string;
  color: string;
};

type ExportPeriod = "month" | "year" | "all";

const PRESET_COLORS = [
  "#18181B",
  "#4F46E5",
  "#2563EB",
  "#0EA5E9",
  "#10B981",
  "#16A34A",
  "#84CC16",
  "#F59E0B",
  "#F97316",
  "#EF4444",
  "#EC4899",
  "#8B5CF6",
];

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatBRL(value: number): string {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatISODate(iso: string): string {
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function summarizeUserAgent(ua: string | null): string {
  if (!ua || ua === "Unknown" || ua === "unknown") return "Navegador não identificado";
  let browser = "Navegador";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/OPR\//i.test(ua)) browser = "Opera";
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = "Chrome";
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = "Safari";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";

  let os = "";
  if (/iPhone|iPad/i.test(ua)) os = "iOS";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/Windows/i.test(ua)) os = "Windows";
  else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
  else if (/Linux/i.test(ua)) os = "Linux";

  return os ? `${browser} · ${os}` : browser;
}

function describeSecurityEvent(action: string): {
  label: string;
  dotClass: string;
} {
  switch (action) {
    case "LOGIN_SUCCESS":
      return { label: "Login realizado", dotClass: "bg-emerald-500" };
    case "LOGIN_FAILED":
      return { label: "Tentativa de login com senha incorreta", dotClass: "bg-amber-500" };
    case "ACCOUNT_LOCKED":
      return { label: "Conta bloqueada temporariamente", dotClass: "bg-rose-500" };
    case "LOGOUT":
      return { label: "Sessão encerrada", dotClass: "bg-slate-400 dark:bg-zinc-500" };
    case "PASSWORD_CHANGED":
      return { label: "Senha alterada", dotClass: "bg-emerald-500" };
    case "PASSWORD_RECOVERED_MASTER":
      return { label: "Senha Master redefinida", dotClass: "bg-amber-500" };
    case "MASTER_RECOVERY_KEY_UPDATED":
      return { label: "Chave Mestra de recuperação atualizada", dotClass: "bg-emerald-500" };
    case "SESSIONS_REVOKED_ALL":
      return { label: "Outras sessões desconectadas", dotClass: "bg-emerald-500" };
    case "REGISTER_SUCCESS":
      return { label: "Conta criada", dotClass: "bg-emerald-500" };
    default:
      return { label: action, dotClass: "bg-slate-400 dark:bg-zinc-500" };
  }
}

function formatDateTimeBR(iso: string): string {
  try {
    return new Date(iso).toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export default function ConfiguracoesPage() {
  const { theme, setTheme } = useTheme();
  const { isPrivate, setPrivacy } = usePrivacyMode();
  const { showAlert, showConfirm } = useModal();
  const [activeTab, setActiveTab] = useState<"profile" | "preferences" | "categories" | "export">("profile");

  // ── ABA 1: Perfil & Conta State ──
  const [userName, setUserName] = useState("");
  const [userEmail, setUserEmail] = useState("");
  const [userRole, setUserRole] = useState("MEMBRO");
  const [userAvatar, setUserAvatar] = useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const [dataSaving, setDataSaving] = useState(false);
  const [dataSuccess, setDataSuccess] = useState(false);
  const [dataError, setDataError] = useState("");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPass, setShowCurrentPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);
  const [revokingSessions, setRevokingSessions] = useState(false);
  const [revokeFeedback, setRevokeFeedback] = useState("");
  const [securityEvents, setSecurityEvents] = useState<SecurityEventItem[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);

  // Chave Mestra de Recuperação (exclusivo MASTER, salva criptografada no banco)
  const [isMasterAccount, setIsMasterAccount] = useState(false);
  const [hasMasterKey, setHasMasterKey] = useState(false);
  const [masterKeyCurrentPass, setMasterKeyCurrentPass] = useState("");
  const [masterKeyValue, setMasterKeyValue] = useState("");
  const [showMasterKeyValue, setShowMasterKeyValue] = useState(false);
  const [masterKeySaving, setMasterKeySaving] = useState(false);
  const [masterKeySuccess, setMasterKeySuccess] = useState("");
  const [masterKeyError, setMasterKeyError] = useState("");
  const [copiedMasterKey, setCopiedMasterKey] = useState(false);

  // ── ABA 2: Preferências State ──
  const [prefFeedback, setPrefFeedback] = useState("");

  // ── ABA 3: Categorias State ──
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [catLoading, setCatLoading] = useState(true);
  const [catSearch, setCatSearch] = useState("");
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<CategoryItem | null>(null);
  const [catNameInput, setCatNameInput] = useState("");
  const [catColorInput, setCatColorInput] = useState("#4F46E5");
  const [catSaving, setCatSaving] = useState(false);

  // ── ABA 4: Exportação State ──
  const [exportPeriod, setExportPeriod] = useState<ExportPeriod>("month");
  const [exportingCSV, setExportingCSV] = useState(false);
  const [exportingPDF, setExportingPDF] = useState(false);
  const [exportingJSON, setExportingJSON] = useState(false);

  useEffect(() => {
    getUserProfile().then((u) => {
      if (u?.name) setUserName(u.name);
      if (u?.email) setUserEmail(u.email);
      if (u?.role) setUserRole(u.role);
    });

    try {
      const savedAvatar = localStorage.getItem("kamael-user-avatar");
      if (savedAvatar) {
        setUserAvatar(savedAvatar);
      }
    } catch {
      // Ignora erro de localStorage
    }
  }, []);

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

  const loadSecurityEvents = async () => {
    setEventsLoading(true);
    try {
      const list = await getRecentSecurityEventsAction(10);
      setSecurityEvents(list);
    } catch (err) {
      console.error("Erro ao carregar eventos de segurança:", err);
    } finally {
      setEventsLoading(false);
    }
  };

  useEffect(() => {
    loadCategories();
    getMasterRecoveryKeyStatusAction()
      .then((res) => {
        setIsMasterAccount(res.isMaster);
        setHasMasterKey(res.hasConfiguredKey);
        if (res.isMaster) {
          loadSecurityEvents();
        } else {
          setEventsLoading(false);
        }
      })
      .catch(() => {
        setEventsLoading(false);
      });
  }, []);

  const filteredCategories = useMemo(() => {
    const q = catSearch.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter((c) => c.name.toLowerCase().includes(q));
  }, [categories, catSearch]);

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

  const passwordsMatch = confirmPassword.length > 0 && newPassword === confirmPassword;
  const passwordsMismatch = confirmPassword.length > 0 && newPassword !== confirmPassword;

  const getStrengthLabel = () => {
    if (!newPassword) return { text: "Não preenchida", color: "text-slate-400", bg: "bg-slate-200" };
    if (passwordScore <= 1) return { text: "Fraca", color: "text-rose-500", bg: "bg-rose-500" };
    if (passwordScore === 2) return { text: "Média", color: "text-amber-500", bg: "bg-amber-500" };
    return { text: "Forte", color: "text-emerald-500", bg: "bg-emerald-500" };
  };

  // Comprime e redimensiona a imagem (máx 256px) antes de salvar no localStorage
  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 4 * 1024 * 1024) {
      showAlert("A imagem deve ter no máximo 4MB.", { variant: "warning" });
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new window.Image();
      img.onload = () => {
        const maxSide = 256;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL("image/jpeg", 0.85);
          setUserAvatar(compressed);
          try {
            localStorage.setItem("kamael-user-avatar", compressed);
            window.dispatchEvent(new Event("storage"));
          } catch {
            showAlert("Não foi possível salvar a foto localmente.", { variant: "warning" });
          }
        }
      };
      img.onerror = () => {
        showAlert("Formato de imagem inválido.", { variant: "error" });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleRemoveAvatar = () => {
    setUserAvatar(null);
    try {
      localStorage.removeItem("kamael-user-avatar");
      window.dispatchEvent(new Event("storage"));
    } catch {
      // Ignora erro
    }
  };

  // ── HANDLERS ──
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
      try {
        localStorage.setItem("kamael-user-name", userName.trim());
        window.dispatchEvent(new Event("storage"));
      } catch {
        // Ignora erro
      }
      setDataSuccess(true);
      setTimeout(() => setDataSuccess(false), 3500);
    } catch (err: any) {
      console.error(err);
      setDataError(err.message || "Erro ao salvar dados do perfil.");
    } finally {
      setDataSaving(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError("");
    setPasswordSuccess(false);

    if (!currentPassword.trim()) {
      setPasswordError("Informe sua senha atual para confirmar a alteração.");
      return;
    }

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

  const handleLogout = async () => {
    const confirmed = await showConfirm("Deseja encerrar sua sessão atual neste dispositivo?", {
      title: "Sair da conta",
      variant: "danger",
      confirmText: "Sair",
    });
    if (!confirmed) return;

    setLoggingOut(true);
    try {
      try {
        sessionStorage.clear();
      } catch {}
      await logoutAction();
    } catch (err) {
      console.error(err);
      setLoggingOut(false);
    }
  };

  // LGPD: Exportar meus dados + Exclusão definitiva da própria conta
  const [lgpdExporting, setLgpdExporting] = useState(false);
  const [showDeleteAccountForm, setShowDeleteAccountForm] = useState(false);
  const [deleteAccountPass, setDeleteAccountPass] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState("");

  const handleExportLgpdData = async () => {
    setLgpdExporting(true);
    try {
      const res = await exportMyPersonalDataAction();
      if (!res.success || !res.json) {
        showAlert(res.error || "Não foi possível exportar seus dados.", { variant: "error" });
        return;
      }
      const blob = new Blob([res.json], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = res.filename || "kamael-finance-meus-dados.json";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showAlert("Seus dados foram exportados com sucesso.", { variant: "success" });
    } catch {
      showAlert("Erro ao exportar dados.", { variant: "error" });
    } finally {
      setLgpdExporting(false);
    }
  };

  const handleDeleteOwnAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteAccountError("");
    if (!deleteAccountPass.trim()) {
      setDeleteAccountError("Informe sua senha atual para confirmar.");
      return;
    }

    const confirmed = await showConfirm(
      "Esta ação é irreversível: sua conta e todos os seus dados financeiros serão apagados permanentemente.",
      {
        title: "Excluir conta permanentemente",
        variant: "danger",
        confirmText: "Sim, excluir tudo",
      }
    );
    if (!confirmed) return;

    setDeletingAccount(true);
    try {
      const res = await deleteMyAccountAction(deleteAccountPass);
      if (!res.success) {
        setDeleteAccountError(res.error || "Não foi possível excluir a conta.");
        return;
      }
      try {
        sessionStorage.clear();
      } catch {}
      window.location.href = "/login";
    } catch {
      setDeleteAccountError("Erro inesperado ao excluir conta.");
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleRevokeOtherSessions = async () => {
    const confirmed = await showConfirm(
      "Todos os outros celulares e navegadores conectados na sua conta serão desconectados imediatamente. Este dispositivo permanecerá conectado.",
      {
        title: "Encerrar todas as outras sessões",
        variant: "danger",
        confirmText: "Encerrar outras sessões",
      }
    );
    if (!confirmed) return;

    setRevokingSessions(true);
    setRevokeFeedback("");
    try {
      const res = await revokeAllOtherSessionsAction();
      if (!res.success) {
        showAlert(res.error || "Não foi possível encerrar as outras sessões.", { variant: "error" });
        return;
      }
      setRevokeFeedback("Todas as outras sessões foram desconectadas com sucesso.");
      setTimeout(() => setRevokeFeedback(""), 4500);
      if (isMasterAccount) {
        await loadSecurityEvents();
      }
    } catch (err: any) {
      showAlert(err?.message || "Erro ao encerrar outras sessões.", { variant: "error" });
    } finally {
      setRevokingSessions(false);
    }
  };

  const generateStrongMasterKey = () => {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const bytes = new Uint8Array(12);
    if (typeof window !== "undefined" && window.crypto?.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    let raw = "";
    for (let i = 0; i < bytes.length; i++) {
      raw += alphabet[bytes[i] % alphabet.length];
    }
    const formatted = `KML-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
    setMasterKeyValue(formatted);
    setShowMasterKeyValue(true);
  };

  const handleCopyMasterKey = async () => {
    if (!masterKeyValue.trim()) return;
    try {
      await navigator.clipboard.writeText(masterKeyValue.trim());
      setCopiedMasterKey(true);
      setTimeout(() => setCopiedMasterKey(false), 2500);
    } catch {
      showAlert("Não foi possível copiar automaticamente. Selecione e copie a chave manualmente.", {
        variant: "warning",
      });
    }
  };

  const handleSaveMasterRecoveryKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setMasterKeyError("");
    setMasterKeySuccess("");

    if (!masterKeyCurrentPass.trim()) {
      setMasterKeyError("Informe sua senha atual para confirmar.");
      return;
    }
    if (masterKeyValue.trim().length < 10) {
      setMasterKeyError("A Chave Mestra deve ter no mínimo 10 caracteres.");
      return;
    }

    setMasterKeySaving(true);
    try {
      const res = await setMasterRecoveryKeyAction({
        currentPassword: masterKeyCurrentPass.trim(),
        newRecoveryKey: masterKeyValue.trim(),
      });
      if (!res.success) {
        setMasterKeyError(res.error || "Erro ao salvar Chave Mestra.");
        return;
      }
      setHasMasterKey(true);
      setMasterKeyCurrentPass("");
      setMasterKeySuccess(
        "Chave Mestra salva e criptografada no banco! Guarde-a em local seguro (ela não poderá ser exibida novamente)."
      );
      await loadSecurityEvents();
    } catch (err: any) {
      setMasterKeyError(err?.message || "Erro ao salvar Chave Mestra.");
    } finally {
      setMasterKeySaving(false);
    }
  };

  const showPrefToast = (msg: string) => {
    setPrefFeedback(msg);
    setTimeout(() => setPrefFeedback(""), 2500);
  };

  const handleResetLocalPreferences = async () => {
    const confirmed = await showConfirm(
      "Isso restaurará o tema para Claro e desativará o Modo Privacidade neste navegador. Seus dados financeiros não serão alterados.",
      {
        title: "Restaurar preferências visuais",
        confirmText: "Restaurar",
      }
    );
    if (!confirmed) return;

    setTheme("light");
    setPrivacy(false);
    showPrefToast("Preferências visuais restauradas para o padrão.");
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
      title: "Excluir categoria",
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
      const csvData = await exportTransactionsCSVAction(exportPeriod);
      const blob = new Blob([csvData], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.setAttribute("href", url);
      const suffix = exportPeriod === "month" ? "mes_atual" : exportPeriod === "year" ? "ano_atual" : "completo";
      link.setAttribute("download", `kamael_finance_extrato_${suffix}_${new Date().toISOString().split("T")[0]}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
      showAlert("Erro ao exportar arquivo CSV.", { variant: "error" });
    } finally {
      setExportingCSV(false);
    }
  };

  const handleExportPDF = async () => {
    setExportingPDF(true);
    try {
      const report = await getFinancialReportDataAction(exportPeriod);
      const printWindow = window.open("", "_blank", "width=960,height=720");
      if (!printWindow) {
        showAlert("Permita pop-ups no navegador para gerar o relatório em PDF.", { variant: "warning" });
        return;
      }

      const accountsHtml = report.accounts.length
        ? report.accounts
            .map(
              (acc) => `
              <tr>
                <td>${escapeHtml(acc.title)}</td>
                <td class="num">${escapeHtml(formatBRL(acc.balance))}</td>
              </tr>`
            )
            .join("")
        : `<tr><td colspan="2" class="muted">Nenhuma conta bancária cadastrada.</td></tr>`;

      const rowsHtml = report.items.length
        ? report.items
            .map(
              (item) => `
              <tr>
                <td class="num">${escapeHtml(formatISODate(item.date))}</td>
                <td>${escapeHtml(item.description)}</td>
                <td>${escapeHtml(item.category)}</td>
                <td>${escapeHtml(item.wallet)}</td>
                <td class="num ${item.type === "INCOME" ? "pos" : "neg"}">
                  ${item.type === "INCOME" ? "+" : "-"}${escapeHtml(formatBRL(item.amount))}
                </td>
              </tr>`
            )
            .join("")
        : `<tr><td colspan="5" class="muted">Nenhuma movimentação registrada neste período.</td></tr>`;

      const generatedLabel = new Date(report.generatedAt).toLocaleString("pt-BR");

      printWindow.document.open();
      printWindow.document.write(`<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Relatório Financeiro — Kamael Finance (${escapeHtml(report.periodLabel)})</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 32px; font-size: 12px; line-height: 1.5; }
    header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 1px solid #e2e8f0; padding-bottom: 14px; margin-bottom: 20px; }
    h1 { font-size: 20px; margin: 0; font-weight: 600; letter-spacing: -0.02em; }
    h2 { font-size: 13px; margin: 22px 0 10px; font-weight: 600; color: #334155; }
    .meta { color: #64748b; font-size: 11px; margin-top: 4px; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 18px; }
    .kpi { border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; }
    .kpi-label { font-size: 11px; color: #64748b; margin-bottom: 4px; }
    .kpi-value { font-size: 16px; font-weight: 600; font-variant-numeric: tabular-nums; }
    table { width: 100%; border-collapse: collapse; margin-top: 6px; }
    th, td { padding: 8px 10px; border-bottom: 1px solid #e2e8f0; text-align: left; }
    th { font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; background: #f8fafc; font-weight: 600; }
    .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .pos { color: #059669; font-weight: 600; }
    .neg { color: #e11d48; font-weight: 600; }
    .muted { color: #94a3b8; text-align: center; padding: 16px; }
    @media print { body { margin: 16px; } }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>Kamael Finance — Relatório financeiro</h1>
      <div class="meta">Titular: ${escapeHtml(report.userName)} • Período: ${escapeHtml(report.periodLabel)}</div>
    </div>
    <div class="meta">Gerado em ${escapeHtml(generatedLabel)}</div>
  </header>

  <section class="kpis">
    <div class="kpi">
      <div class="kpi-label">Saldo consolidado atual</div>
      <div class="kpi-value">${escapeHtml(formatBRL(report.summary.consolidatedBalance))}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Entradas no período</div>
      <div class="kpi-value pos">${escapeHtml(formatBRL(report.summary.totalIncome))}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Saídas no período</div>
      <div class="kpi-value neg">${escapeHtml(formatBRL(report.summary.totalExpense))}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Resultado líquido</div>
      <div class="kpi-value ${report.summary.netPeriod >= 0 ? "pos" : "neg"}">${escapeHtml(formatBRL(report.summary.netPeriod))}</div>
    </div>
  </section>

  <h2>Contas bancárias</h2>
  <table>
    <thead>
      <tr>
        <th>Conta</th>
        <th class="num">Saldo atual</th>
      </tr>
    </thead>
    <tbody>${accountsHtml}</tbody>
  </table>

  <h2>Movimentações (${report.summary.count})</h2>
  <table>
    <thead>
      <tr>
        <th class="num">Data</th>
        <th>Descrição</th>
        <th>Categoria</th>
        <th>Conta / Cartão</th>
        <th class="num">Valor</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>

  <script>
    window.onload = function() {
      setTimeout(function() { window.print(); }, 250);
    };
  </script>
</body>
</html>`);
      printWindow.document.close();
    } catch (err) {
      console.error(err);
      showAlert("Erro ao gerar relatório PDF.", { variant: "error" });
    } finally {
      setExportingPDF(false);
    }
  };

  const handleExportJSON = async () => {
    setExportingJSON(true);
    try {
      const jsonData = await exportFullBackupJSONAction();
      const blob = new Blob([jsonData], { type: "application/json;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.setAttribute("href", url);
      link.setAttribute("download", `kamael_finance_backup_${new Date().toISOString().split("T")[0]}.json`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
      showAlert("Erro ao gerar backup completo em JSON.", { variant: "error" });
    } finally {
      setExportingJSON(false);
    }
  };

  const getInitials = (name: string) => {
    if (!name) return "US";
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
            { id: "profile", label: "Perfil e conta", icon: User, desc: "Dados, senha e sessão" },
            { id: "preferences", label: "Preferências", icon: Settings, desc: "Tema e privacidade" },
            { id: "categories", label: "Categorias", icon: Tag, desc: "Gestão de despesas" },
            { id: "export", label: "Exportação", icon: Download, desc: "CSV, PDF e backup" },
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
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? "text-slate-900 dark:text-zinc-100" : "text-slate-400 dark:text-zinc-500"
                  }`}
                />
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
                    Informações de identidade e exibição na barra lateral.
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
                          JPG, PNG ou WebP (máximo 4MB). A imagem é otimizada e exibida também na barra lateral.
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
                          required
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
                          required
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
                          required
                          type={showConfirmPass ? "text" : "password"}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          className={`w-full rounded-md bg-white dark:bg-zinc-950 border pl-3 pr-9 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none transition-colors ${
                            passwordsMismatch
                              ? "border-rose-400 dark:border-rose-500/70"
                              : passwordsMatch
                              ? "border-emerald-400 dark:border-emerald-500/60"
                              : "border-slate-200 dark:border-white/[0.1] focus:border-slate-400 dark:focus:border-zinc-500"
                          }`}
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
                      {passwordsMismatch && (
                        <span className="text-[11px] font-medium text-rose-500">
                          As senhas não conferem.
                        </span>
                      )}
                      {passwordsMatch && (
                        <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                          Senhas conferem.
                        </span>
                      )}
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
                        <div
                          className={`flex items-center gap-1.5 font-medium ${
                            passwordCriteria.minLength
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-slate-400 dark:text-zinc-500"
                          }`}
                        >
                          <Check className="w-3.5 h-3.5 shrink-0" />
                          <span>Mínimo 8 caracteres</span>
                        </div>
                        <div
                          className={`flex items-center gap-1.5 font-medium ${
                            passwordCriteria.hasNumber
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-slate-400 dark:text-zinc-500"
                          }`}
                        >
                          <Check className="w-3.5 h-3.5 shrink-0" />
                          <span>Contém números (0-9)</span>
                        </div>
                        <div
                          className={`flex items-center gap-1.5 font-medium ${
                            passwordCriteria.hasSpecialOrUpper
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-slate-400 dark:text-zinc-500"
                          }`}
                        >
                          <Check className="w-3.5 h-3.5 shrink-0" />
                          <span>Símbolos ou maiúsculas</span>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="flex justify-end pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                    <button
                      type="submit"
                      disabled={passwordSaving || !currentPassword || !newPassword || passwordsMismatch}
                      className="flex items-center gap-1.5 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 px-4 py-2 rounded-md font-medium text-xs transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      {passwordSaving ? "Atualizando..." : "Atualizar senha"}
                    </button>
                  </div>
                </form>
              </div>

              {/* CARD 2.5: CHAVE MESTRA DE RECUPERAÇÃO (EXCLUSIVO MASTER — SEM VERCEL) */}
              {isMasterAccount && (
                <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-white/[0.06] pb-3.5">
                    <div>
                      <div className="flex items-center gap-2">
                        <KeyRound className="w-4 h-4 text-slate-700 dark:text-zinc-300" />
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                          Chave mestra de recuperação
                        </h3>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                        Usada em &quot;Esqueceu a senha?&quot; na tela de login. Salva criptografada direto no banco (sem precisar configurar na Vercel).
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-zinc-300 shrink-0">
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          hasMasterKey ? "bg-emerald-500" : "bg-amber-500"
                        }`}
                      />
                      {hasMasterKey ? "Configurada" : "Não configurada"}
                    </span>
                  </div>

                  {masterKeySuccess && (
                    <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 px-3.5 py-2.5 rounded-md text-xs font-medium flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <span>{masterKeySuccess}</span>
                    </div>
                  )}

                  {masterKeyError && (
                    <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 px-3.5 py-2.5 rounded-md text-xs font-medium flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>{masterKeyError}</span>
                    </div>
                  )}

                  <form onSubmit={handleSaveMasterRecoveryKey} className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="flex flex-col gap-1.5">
                        <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                          Sua senha atual de login
                        </label>
                        <input
                          type="password"
                          required
                          value={masterKeyCurrentPass}
                          onChange={(e) => setMasterKeyCurrentPass(e.target.value)}
                          placeholder="Confirme sua senha atual"
                          className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                        />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                            Nova chave mestra (mín. 10 caracteres)
                          </label>
                          <button
                            type="button"
                            onClick={generateStrongMasterKey}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors cursor-pointer"
                          >
                            <Sparkles className="w-3 h-3" />
                            <span>Gerar chave forte</span>
                          </button>
                        </div>
                        <div className="relative flex gap-1.5">
                          <div className="relative flex-1">
                            <input
                              type={showMasterKeyValue ? "text" : "password"}
                              required
                              minLength={10}
                              value={masterKeyValue}
                              onChange={(e) => setMasterKeyValue(e.target.value)}
                              placeholder="Ex: KML-9X4P-7M2Q-8R5T"
                              className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] pl-3 pr-9 py-2 text-sm font-mono text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                            />
                            <button
                              type="button"
                              onClick={() => setShowMasterKeyValue((v) => !v)}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 transition-colors cursor-pointer"
                            >
                              {showMasterKeyValue ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                          {masterKeyValue && (
                            <button
                              type="button"
                              onClick={handleCopyMasterKey}
                              title="Copiar chave mestra"
                              className="px-2.5 py-2 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-600 dark:text-zinc-300 text-xs font-medium transition-colors cursor-pointer inline-flex items-center gap-1 shrink-0"
                            >
                              {copiedMasterKey ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex justify-end pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                      <button
                        type="submit"
                        disabled={masterKeySaving || !masterKeyCurrentPass || masterKeyValue.trim().length < 10}
                        className="flex items-center gap-1.5 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 px-4 py-2 rounded-md font-medium text-xs transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        {masterKeySaving
                          ? "Salvando..."
                          : hasMasterKey
                          ? "Atualizar chave mestra"
                          : "Salvar chave mestra"}
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* CARD 3: SESSÕES E CONTROLE DE ACESSO */}
              <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                        Sessões e dispositivos
                      </h3>
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        {userRole === "MASTER" || userRole === "ADMIN" ? "Administrador Master" : "Membro"}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                      Desconecte outros navegadores/celulares com 1 clique ou encerre sua sessão atual.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleRevokeOtherSessions}
                      disabled={revokingSessions}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <MonitorSmartphone className="w-3.5 h-3.5" />
                      <span>{revokingSessions ? "Encerrando..." : "Encerrar outras sessões"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleLogout}
                      disabled={loggingOut}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-950/50 text-rose-600 dark:text-rose-400 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>{loggingOut ? "Saindo..." : "Sair da conta"}</span>
                    </button>
                  </div>
                </div>

                {revokeFeedback && (
                  <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 px-3.5 py-2.5 rounded-md text-xs font-medium flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>{revokeFeedback}</span>
                  </div>
                )}
              </div>

              {/* CARD 3.5: PRIVACIDADE E DADOS PESSOAIS (LGPD) */}
              <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-white/[0.06] pb-3.5">
                  <div>
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-slate-700 dark:text-zinc-300" />
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                        Privacidade e seus dados (LGPD)
                      </h3>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                      Baixe uma cópia completa dos seus registros ou solicite a exclusão definitiva da sua conta.
                    </p>
                  </div>

                  <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-zinc-400 shrink-0">
                    <Link
                      href="/privacidade"
                      className="underline underline-offset-2 hover:text-slate-900 dark:hover:text-zinc-100 transition-colors"
                    >
                      Privacidade
                    </Link>
                    <span>·</span>
                    <Link
                      href="/termos"
                      className="underline underline-offset-2 hover:text-slate-900 dark:hover:text-zinc-100 transition-colors"
                    >
                      Termos
                    </Link>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={handleExportLgpdData}
                    disabled={lgpdExporting}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{lgpdExporting ? "Exportando..." : "Exportar meus dados (JSON)"}</span>
                  </button>

                  {!isMasterAccount && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowDeleteAccountForm((v) => !v);
                        setDeleteAccountError("");
                        setDeleteAccountPass("");
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-medium transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{showDeleteAccountForm ? "Cancelar exclusão" : "Excluir minha conta"}</span>
                    </button>
                  )}
                </div>

                {!isMasterAccount && showDeleteAccountForm && (
                  <form
                    onSubmit={handleDeleteOwnAccount}
                    className="p-4 rounded-lg bg-rose-50/70 dark:bg-rose-950/25 border border-rose-200 dark:border-rose-500/30 space-y-3"
                  >
                    <p className="text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
                      Ao confirmar, sua conta e <strong>todos os seus lançamentos, cartões, metas e investimentos</strong>{" "}
                      serão apagados permanentemente, sem possibilidade de recuperação.
                    </p>

                    {deleteAccountError && (
                      <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                        {deleteAccountError}
                      </p>
                    )}

                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="password"
                        required
                        value={deleteAccountPass}
                        onChange={(e) => setDeleteAccountPass(e.target.value)}
                        placeholder="Digite sua senha atual para confirmar"
                        className="flex-1 rounded-md bg-white dark:bg-zinc-950 border border-rose-200 dark:border-rose-500/40 px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-rose-500"
                      />
                      <button
                        type="submit"
                        disabled={deletingAccount || !deleteAccountPass.trim()}
                        className="px-4 py-2 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                      >
                        {deletingAccount ? "Excluindo..." : "Confirmar exclusão"}
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {/* CARD 4: HISTÓRICO RECENTE DE ACESSOS E SEGURANÇA (EXCLUSIVO MASTER) */}
              {isMasterAccount && (
                <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-white/[0.06] pb-3.5">
                    <div>
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-slate-700 dark:text-zinc-300" />
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                          Histórico de acessos e segurança
                        </h3>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                        Últimos logins, alterações de senha e encerramentos de sessão registrados na conta Master.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={loadSecurityEvents}
                      disabled={eventsLoading}
                      title="Atualizar histórico"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-600 dark:text-zinc-300 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${eventsLoading ? "animate-spin" : ""}`} />
                      <span className="hidden sm:inline">Atualizar</span>
                    </button>
                  </div>

                  {eventsLoading ? (
                    <div className="py-6 text-center text-xs text-slate-400 dark:text-zinc-500 flex items-center justify-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Carregando histórico de segurança...</span>
                    </div>
                  ) : securityEvents.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-400 dark:text-zinc-500">
                      Nenhum evento recente registrado para esta conta.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                      {securityEvents.map((ev) => {
                        const meta = describeSecurityEvent(ev.action);
                        const deviceLabel = summarizeUserAgent(ev.userAgent);
                        return (
                          <div
                            key={ev.id}
                            className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs"
                          >
                            <div className="flex items-start gap-2.5 min-w-0">
                              <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${meta.dotClass}`} />
                              <div className="min-w-0">
                                <p className="font-medium text-slate-800 dark:text-zinc-200 truncate">
                                  {meta.label}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                                  {deviceLabel}
                                  {ev.ipAddress && ev.ipAddress !== "unknown" ? ` · IP ${ev.ipAddress}` : ""}
                                </p>
                              </div>
                            </div>
                            <span className="text-[11px] text-slate-400 dark:text-zinc-500 tabular-nums sm:text-right shrink-0 pl-4.5 sm:pl-0">
                              {formatDateTimeBR(ev.createdAt)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── ABA 2: PREFERÊNCIAS GLOBAIS ─────────────────────────────────── */}
          {activeTab === "preferences" && (
            <div className="space-y-4 animate-in fade-in duration-200">
              {prefFeedback && (
                <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 px-3.5 py-2.5 rounded-md text-xs font-medium flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>{prefFeedback}</span>
                </div>
              )}

              {/* Aparência (Claro / Escuro) */}
              <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
                    {theme === "dark" ? (
                      <Moon className="w-4 h-4 text-zinc-400" />
                    ) : (
                      <Sun className="w-4 h-4 text-slate-500" />
                    )}
                    Aparência da plataforma
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                    Escolha entre o Modo Claro ou o Modo Escuro grafite neutro.
                  </p>
                </div>

                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.08] rounded-md self-start sm:self-auto shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setTheme("light");
                      showPrefToast("Modo claro ativado.");
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer ${
                      theme === "light"
                        ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-50 border border-slate-200/80 dark:border-white/[0.08]"
                        : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100"
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5" />
                    <span>Claro</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTheme("dark");
                      showPrefToast("Modo escuro grafite ativado.");
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer ${
                      theme === "dark"
                        ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-50 border border-slate-200/80 dark:border-white/[0.08]"
                        : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100"
                    }`}
                  >
                    <Moon className="w-3.5 h-3.5" />
                    <span>Escuro</span>
                  </button>
                </div>
              </div>

              {/* Modo Privacidade Global */}
              <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6 flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
                    {isPrivate ? (
                      <EyeOff className="w-4 h-4 text-amber-500" />
                    ) : (
                      <Eye className="w-4 h-4 text-slate-500 dark:text-zinc-400" />
                    )}
                    Modo privacidade (ocultar valores)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                    Esconde saldos e valores monetários em todas as telas — ideal para abrir o sistema em público.
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={isPrivate}
                  onClick={() => {
                    const next = !isPrivate;
                    setPrivacy(next);
                    showPrefToast(next ? "Modo privacidade ativado." : "Valores visíveis novamente.");
                  }}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none cursor-pointer shrink-0 ${
                    isPrivate ? "bg-zinc-900 dark:bg-zinc-100" : "bg-slate-300 dark:bg-zinc-700"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                      isPrivate
                        ? "translate-x-6 bg-white dark:bg-zinc-950"
                        : "translate-x-1 bg-white dark:bg-zinc-300"
                    }`}
                  />
                </button>
              </div>

              {/* Atalhos rápidos e restauração */}
              <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
                      <Command className="w-4 h-4 text-slate-500 dark:text-zinc-400" />
                      Navegação rápida e preferências locais
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                      Use <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-white/[0.1] rounded">Ctrl</kbd> + <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-white/[0.1] rounded">K</kbd> para pular entre telas ou redefina as preferências deste navegador.
                    </p>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    <button
                      type="button"
                      onClick={() => openCommandPalette()}
                      className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 text-xs font-medium transition-colors cursor-pointer"
                    >
                      Abrir busca rápida
                    </button>
                    <button
                      type="button"
                      onClick={handleResetLocalPreferences}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 text-xs font-medium transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Restaurar padrão</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ── ABA 3: CATEGORIAS DE DESPESAS ──────────────────────────────── */}
          {activeTab === "categories" && (
            <div className="space-y-4 animate-in fade-in duration-200">
              <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                      Categorias de despesas ({categories.length})
                    </h3>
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

                {/* Busca de categorias */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={catSearch}
                    onChange={(e) => setCatSearch(e.target.value)}
                    placeholder="Buscar categoria pelo nome..."
                    className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] pl-8 pr-8 py-2 text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                  />
                  {catSearch && (
                    <button
                      type="button"
                      onClick={() => setCatSearch("")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 cursor-pointer"
                      aria-label="Limpar busca"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {catLoading ? (
                <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-12 text-center text-xs text-slate-400 dark:text-zinc-500">
                  Carregando categorias...
                </div>
              ) : filteredCategories.length === 0 ? (
                <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-10 text-center space-y-2.5">
                  <Tag className="w-6 h-6 text-slate-400 dark:text-zinc-500 mx-auto" />
                  <p className="text-xs font-medium text-slate-600 dark:text-zinc-300">
                    {catSearch
                      ? `Nenhuma categoria encontrada para "${catSearch}".`
                      : "Nenhuma categoria cadastrada ainda."}
                  </p>
                  {catSearch ? (
                    <button
                      type="button"
                      onClick={() => setCatSearch("")}
                      className="text-xs font-medium text-slate-900 dark:text-zinc-100 underline underline-offset-2 cursor-pointer"
                    >
                      Limpar busca
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={openCategoryCreate}
                      className="inline-flex items-center gap-1.5 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 px-3.5 py-2 rounded-md font-medium text-xs transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Criar primeira categoria</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {filteredCategories.map((cat) => (
                    <div
                      key={cat.id}
                      className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] px-4 py-3 flex items-center justify-between hover:border-slate-300 dark:hover:border-white/[0.16] transition-colors group"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: cat.color }}
                        />
                        <span className="text-xs font-medium text-slate-900 dark:text-zinc-100 truncate">
                          {cat.name}
                        </span>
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
              {/* Seletor de Período para CSV e PDF */}
              <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                    Período dos relatórios
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                    Escolha o intervalo usado nas exportações em CSV e PDF.
                  </p>
                </div>

                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.08] rounded-md self-start sm:self-auto shrink-0">
                  {(
                    [
                      { id: "month", label: "Mês atual" },
                      { id: "year", label: "Ano atual" },
                      { id: "all", label: "Tudo" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setExportPeriod(opt.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer ${
                        exportPeriod === opt.id
                          ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-50 border border-slate-200/80 dark:border-white/[0.08]"
                          : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Exportar CSV */}
              <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-slate-400 dark:text-zinc-400" />
                    Exportar relatório em CSV / Excel
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                    Planilha compatível com Excel (com acentuação UTF-8) contendo receitas e despesas do período selecionado.
                  </p>
                </div>

                <button
                  onClick={handleExportCSV}
                  disabled={exportingCSV}
                  className="flex items-center justify-center gap-1.5 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 px-3.5 py-2 rounded-md font-medium text-xs transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                >
                  {exportingCSV ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                  <span>{exportingCSV ? "Gerando..." : "Exportar CSV"}</span>
                </button>
              </div>

              {/* Exportar PDF Real */}
              <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-slate-400 dark:text-zinc-400" />
                    Gerar relatório financeiro em PDF
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                    Monta um documento limpo com saldo consolidado, resumo de entradas/saídas, contas e extrato pronto para salvar em PDF.
                  </p>
                </div>

                <button
                  onClick={handleExportPDF}
                  disabled={exportingPDF}
                  className="flex items-center justify-center gap-1.5 border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 px-3.5 py-2 rounded-md font-medium text-xs transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                >
                  {exportingPDF ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
                  <span>{exportingPDF ? "Preparando..." : "Gerar PDF"}</span>
                </button>
              </div>

              {/* Backup Completo em JSON */}
              <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-2">
                    <FileJson className="w-4 h-4 text-slate-400 dark:text-zinc-400" />
                    Backup completo da conta (JSON)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                    Baixe uma cópia de segurança com todas as suas contas, categorias, transações, metas e anotações.
                  </p>
                </div>

                <button
                  onClick={handleExportJSON}
                  disabled={exportingJSON}
                  className="flex items-center justify-center gap-1.5 border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 px-3.5 py-2 rounded-md font-medium text-xs transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                >
                  {exportingJSON ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                  <span>{exportingJSON ? "Gerando..." : "Baixar backup JSON"}</span>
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
                  autoFocus
                  type="text"
                  value={catNameInput}
                  onChange={(e) => setCatNameInput(e.target.value)}
                  placeholder="Ex: Investimentos, Lazer..."
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                />
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Cor de identificação</label>

                {/* Paleta de cores prontas */}
                <div className="grid grid-cols-6 gap-2">
                  {PRESET_COLORS.map((hex) => {
                    const selected = catColorInput.toUpperCase() === hex.toUpperCase();
                    return (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setCatColorInput(hex)}
                        title={hex}
                        className={`h-7 rounded-md flex items-center justify-center transition-transform cursor-pointer border ${
                          selected
                            ? "border-zinc-900 dark:border-zinc-100 scale-105 ring-2 ring-zinc-900/20 dark:ring-zinc-100/20"
                            : "border-black/10 dark:border-white/10 hover:scale-105"
                        }`}
                        style={{ backgroundColor: hex }}
                      >
                        {selected && <Check className="w-3.5 h-3.5 text-white drop-shadow-xs" />}
                      </button>
                    );
                  })}
                </div>

                {/* Seletor livre opcional */}
                <div className="flex items-center gap-2.5 pt-1">
                  <input
                    type="color"
                    value={catColorInput}
                    onChange={(e) => setCatColorInput(e.target.value)}
                    className="w-9 h-9 rounded-md cursor-pointer border border-slate-200 dark:border-white/[0.1] p-0.5 bg-white dark:bg-zinc-950"
                  />
                  <input
                    type="text"
                    value={catColorInput}
                    onChange={(e) => setCatColorInput(e.target.value)}
                    className="flex-1 rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-mono text-slate-900 dark:text-zinc-100 uppercase focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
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
