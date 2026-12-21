"use client";

import React, { useState, useEffect } from "react";
import { getGoals, getMetasBundleAction, createGoalAction, updateGoalAction, deleteGoalAction, addAporteAction, updateAporteAction, deleteAporteAction, getWalletsAction, toggleGoalStatusAction } from "@/lib/actions";
import { usePrivacyMode } from "@/components/privacy-context";
import { CurrencyValue } from "@/components/currency-value";
import { GoalCelebrationModal } from "@/components/goal-celebration-modal";
import { useModal } from "@/components/ui/custom-dialog-provider";
import { EmergencyFundCalculator } from "@/components/emergency-fund-calculator";
import { ReceivablesManager } from "@/components/receivables-manager";
import {
  Search, Plus, Plane, Car, Home, History, Sparkles, Target, X, Edit2, Trash2, Coins, Calendar, Wallet as WalletIcon, Clock, TrendingUp, CheckCircle2, AlertTriangle, ArrowUpRight, Trophy, RotateCcw, ShieldCheck, GraduationCap, Laptop, Heart, ShoppingBag, MoreHorizontal, HandCoins
} from "lucide-react";

import { parseCurrencyInput } from "@/lib/constants";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// Formata a data ISO (AAAA-MM-DD) para exibição em formato brasileiro (DD/MM/AAAA)
const formatDateDisplay = (dateStr: string) => {
  if (!dateStr) return "";
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  const [year, month, day] = parts;
  return `${day}/${month}/${year}`;
};

type GoalHistoryEntry = {
  id: string;
  date: string;
  amount: number;
  walletId?: string | null;
  walletTitle?: string | null;
  transactionId?: string | null;
};

type Goal = {
  id: string | number;
  title: string;
  dataInicio: string;
  dataFim: string;
  acumulado: number;
  objetivo: number;
  pct: number;
  iconName: string;
  tipo?: "VISUAL" | "COFRINHO";
  isRealSaving?: boolean;
  status?: string;
  completedAt?: string | null;
  walletId?: string | null;
  walletTitle?: string | null;
  walletBreakdown?: { walletId: string; walletTitle: string; totalAmount: number }[];
  mediaAporteMensal?: number;
  estimatedDateStr?: string;
  paceStatus?: "COMPLETED" | "ADVANCED" | "BEHIND" | "UNKNOWN";
  history: GoalHistoryEntry[];
};

export const AVAILABLE_ICONS = [
  { name: "Target", label: "Objetivo", icon: Target },
  { name: "TrendingUp", label: "Investimentos", icon: TrendingUp },
  { name: "ShieldCheck", label: "Reserva", icon: ShieldCheck },
  { name: "Plane", label: "Viagem", icon: Plane },
  { name: "Car", label: "Veículo", icon: Car },
  { name: "Home", label: "Imóvel", icon: Home },
  { name: "GraduationCap", label: "Educação", icon: GraduationCap },
  { name: "Laptop", label: "Tecnologia", icon: Laptop },
  { name: "Heart", label: "Saúde", icon: Heart },
  { name: "Sparkles", label: "Sonhos", icon: Sparkles },
  { name: "ShoppingBag", label: "Compras", icon: ShoppingBag },
  { name: "MoreHorizontal", label: "Outros", icon: MoreHorizontal },
];

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  Target,
  TrendingUp,
  ShieldCheck,
  Plane,
  Car,
  Home,
  GraduationCap,
  Laptop,
  Heart,
  Sparkles,
  ShoppingBag,
  MoreHorizontal,
};

// Helper de estilos circulares translúcidos por tipo de ícone/meta
function getIconBadgeStyle(iconName: string, title: string) {
  const t = title.toLowerCase();
  if (iconName === "TrendingUp" || t.includes("invest") || t.includes("ação") || t.includes("fundo") || t.includes("cdb")) {
    return "bg-emerald-500/20 text-emerald-400 border-emerald-400/40 shadow-[0_0_12px_rgba(16,185,129,0.25)]";
  }
  if (iconName === "ShieldCheck" || t.includes("reserva") || t.includes("emergên") || t.includes("emergenc")) {
    return "bg-amber-500/20 text-amber-400 border-amber-400/40 shadow-[0_0_12px_rgba(245,158,11,0.25)]";
  }
  if (iconName === "Plane" || t.includes("viagem") || t.includes("voo") || t.includes("férias")) {
    return "bg-sky-500/20 text-sky-400 border-sky-400/40 shadow-[0_0_12px_rgba(56,189,248,0.25)]";
  }
  if (iconName === "Home" || t.includes("casa") || t.includes("reforma") || t.includes("ap") || t.includes("imóvel")) {
    return "bg-teal-500/20 text-teal-400 border-teal-400/40 shadow-[0_0_12px_rgba(20,184,166,0.25)]";
  }
  if (iconName === "Car" || t.includes("carro") || t.includes("moto") || t.includes("veículo")) {
    return "bg-orange-500/20 text-orange-400 border-orange-400/40 shadow-[0_0_12px_rgba(249,115,22,0.25)]";
  }
  if (iconName === "GraduationCap" || t.includes("estudo") || t.includes("curso") || t.includes("faculdade") || t.includes("livro")) {
    return "bg-indigo-500/20 text-indigo-400 border-indigo-400/40 shadow-[0_0_12px_rgba(99,102,241,0.25)]";
  }
  if (iconName === "Laptop" || t.includes("computador") || t.includes("notebook") || t.includes("tech") || t.includes("celular")) {
    return "bg-blue-500/20 text-blue-400 border-blue-400/40 shadow-[0_0_12px_rgba(59,130,246,0.25)]";
  }
  if (iconName === "Heart" || t.includes("saúde") || t.includes("saude") || t.includes("família") || t.includes("vida")) {
    return "bg-rose-500/20 text-rose-400 border-rose-400/40 shadow-[0_0_12px_rgba(244,63,94,0.25)]";
  }
  if (iconName === "Sparkles" || t.includes("sonho") || t.includes("conquista")) {
    return "bg-fuchsia-500/20 text-fuchsia-400 border-fuchsia-400/40 shadow-[0_0_12px_rgba(217,70,239,0.25)]";
  }
  if (iconName === "ShoppingBag" || t.includes("compra") || t.includes("shopping")) {
    return "bg-pink-500/20 text-pink-400 border-pink-400/40 shadow-[0_0_12px_rgba(236,72,153,0.25)]";
  }
  if (iconName === "MoreHorizontal" || iconName === "Outros") {
    return "bg-slate-500/20 text-slate-300 border-slate-400/40 shadow-[0_0_12px_rgba(148,163,184,0.25)]";
  }
  return "bg-purple-500/20 text-purple-300 border-purple-400/40 shadow-[0_0_12px_rgba(192,132,252,0.2)]";
}

// Helper para calcular o status de tempo restante (sem emojis redundantes)
function getDaysRemainingBadge(dataFimStr: string, pct: number) {
  if (pct >= 100) {
    return {
      text: "Concluída",
      dotClass: "bg-emerald-500",
      diffDays: 0,
    };
  }

  if (!dataFimStr) {
    return { text: "Sem prazo", dotClass: "bg-slate-400 dark:bg-zinc-500", diffDays: null as number | null };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const parts = dataFimStr.split("-");
  if (parts.length !== 3) {
    return { text: dataFimStr, dotClass: "bg-slate-400 dark:bg-zinc-500", diffDays: null as number | null };
  }

  const endDate = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  endDate.setHours(0, 0, 0, 0);

  const diffTime = endDate.getTime() - today.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    const absDays = Math.abs(diffDays);
    return {
      text: `Vencida há ${absDays} ${absDays === 1 ? "dia" : "dias"}`,
      dotClass: "bg-rose-500",
      diffDays,
    };
  }

  if (diffDays === 0) {
    return {
      text: "Vence hoje",
      dotClass: "bg-amber-500",
      diffDays: 0,
    };
  }

  if (diffDays === 1) {
    return {
      text: "Falta 1 dia",
      dotClass: "bg-amber-500",
      diffDays: 1,
    };
  }

  return {
    text: `Faltam ${diffDays} dias`,
    dotClass: "bg-blue-500",
    diffDays,
  };
}

export default function MetasPage() {
  const { showAlert, showConfirm } = useModal();
  const { isPrivate } = usePrivacyMode();
  const brl = (v: number) =>
    isPrivate ? "R$ •••••" : (v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const [metas, setMetas] = useState<Goal[]>([]);
  const [wallets, setWallets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Controle de Celebração e Badges
  const [celebrationData, setCelebrationData] = useState<{ isOpen: boolean; goalTitle: string; milestonePct: number }>({
    isOpen: false,
    goalTitle: "",
    milestonePct: 100,
  });

  // Controle de Modais
  const [selectedGoal, setSelectedGoal] = useState<Goal | null>(null);
  const [modalType, setModalType] = useState<"create" | "edit" | "aporte" | "history" | "delete" | null>(null);

  // Edição Inline de Aporte no Modal de Histórico
  const [editingAporteId, setEditingAporteId] = useState<string | null>(null);
  const [editAporteVal, setEditAporteVal] = useState<string | number>("");
  const [editAporteDate, setEditAporteDate] = useState("");
  const [editAporteWalletId, setEditAporteWalletId] = useState("");

  // Form Fields State
  const [formTitle, setFormTitle] = useState("");
  const [formDataInicio, setFormDataInicio] = useState("");
  const [formDataFim, setFormDataFim] = useState("");
  const [formObjetivo, setFormObjetivo] = useState<string | number>("");
  const [formAcumuladoInicial, setFormAcumuladoInicial] = useState<string | number>("");
  const [formIconName, setFormIconName] = useState<string>("Target");
  const [formWalletId, setFormWalletId] = useState("");
  const [formTipo, setFormTipo] = useState<"VISUAL" | "COFRINHO">("VISUAL");
  const [formAporteVal, setFormAporteVal] = useState<string | number>("");
  const [formAporteDate, setFormAporteDate] = useState("");
  const [formAporteWalletId, setFormAporteWalletId] = useState("");
  const [formMoveRealBalance, setFormMoveRealBalance] = useState<boolean>(true);

  // Busca e ordenação de Metas
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<"deadline" | "progress" | "amount">("deadline");

  // --- CARREGAMENTO DO BANCO DE DADOS ---
  const loadAllData = async (active = true) => {
    try {
      const { goals: goalsData, wallets: walletsData } = await getMetasBundleAction();
      if (!active) return;
      setMetas(goalsData);
      setWallets(walletsData);
      try {
        sessionStorage.setItem("kamael_metas_cache", JSON.stringify({ goals: goalsData, wallets: walletsData }));
      } catch (e) {}

      // Atualiza selectedGoal em tempo real se o modal de histórico estiver aberto
      if (selectedGoal) {
        const updated = goalsData.find((g: any) => g.id.toString() === selectedGoal.id.toString());
        if (updated) {
          setSelectedGoal(updated as any);
        }
      }
    } catch (err) {
      console.error("Erro ao obter dados do banco:", err);
    } finally {
      if (active) setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    document.title = "Reservas & Metas Financeiras | Kamael Finance";

    try {
      const cachedStr = sessionStorage.getItem("kamael_metas_cache");
      if (cachedStr) {
        const cached = JSON.parse(cachedStr);
        if (cached?.goals) {
          setMetas(cached.goals);
          if (cached.wallets) setWallets(cached.wallets);
          setLoading(false);
        }
      }
    } catch (e) {}

    loadAllData(active);

    return () => {
      active = false;
    };
  }, []);

  // Seletor de Abas (Metas Ativas vs Conquistas Batidas vs Calculadora de Reserva vs Valores a Receber)
  const [activeTab, setActiveTab] = useState<"active" | "completed" | "reserva" | "receber">("active");

  // Separação entre metas ativas e concluídas
  const activeMetas = metas.filter(m => m.status !== "COMPLETED" && m.pct < 100);
  const completedMetas = metas.filter(m => m.status === "COMPLETED" || m.pct >= 100);

  const currentTabMetas = activeTab === "active" ? activeMetas : completedMetas;
  const filteredMetas = currentTabMetas
    .filter(m => m.title.toLowerCase().includes(searchQuery.toLowerCase()))
    .sort((a, b) => {
      if (sortBy === "progress") return b.pct - a.pct;
      if (sortBy === "amount") return b.objetivo - a.objetivo;
      // deadline (prazo mais próximo primeiro; sem prazo por último)
      if (!a.dataFim && !b.dataFim) return 0;
      if (!a.dataFim) return 1;
      if (!b.dataFim) return -1;
      return a.dataFim.localeCompare(b.dataFim);
    });

  // Valores Consolidados coerentes com a aba atual (Ativas vs Concluídas)
  const summarySource = activeTab === "completed" ? completedMetas : activeMetas;
  const totalAcumulado = summarySource.reduce((sum, m) => sum + m.acumulado, 0);
  const objetivoFinal  = summarySource.reduce((sum, m) => sum + m.objetivo, 0);
  const faltaAportar   = Math.max(0, objetivoFinal - totalAcumulado);
  const globalPct      = activeTab === "completed"
    ? (completedMetas.length > 0 ? 100 : 0)
    : (objetivoFinal > 0 ? Math.min(100, Math.round((totalAcumulado / objetivoFinal) * 100)) : 0);
  const activeMetasCount = activeMetas.length;

  // Círculo Radial Progresso Global
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (globalPct / 100) * circumference;

  // --- Handlers de Ações ---

  const openCreateModal = () => {
    setFormTitle("");
    const todayStr = new Date().toISOString().split("T")[0];
    setFormDataInicio(todayStr);
    setFormDataFim("");
    setFormObjetivo("");
    setFormAcumuladoInicial("");
    setFormIconName("Target");
    setFormWalletId("");
    setFormTipo("VISUAL");
    setModalType("create");
  };

  const handleApplyEmergencyFundAsGoal = (data: { title: string; targetAmount: number; currentAmount: number }) => {
    setFormTitle(data.title);
    const today = new Date();
    const todayStr = today.toISOString().split("T")[0];
    const targetDate = new Date();
    targetDate.setMonth(targetDate.getMonth() + 12);
    const targetDateStr = targetDate.toISOString().split("T")[0];

    setFormDataInicio(todayStr);
    setFormDataFim(targetDateStr);
    setFormObjetivo(data.targetAmount);
    setFormAcumuladoInicial(data.currentAmount > 0 ? data.currentAmount : "");
    setFormIconName("ShieldCheck");
    setFormWalletId("");
    setFormTipo("COFRINHO");
    setModalType("create");
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const objNum = parseCurrencyInput(formObjetivo);
    const acumNum = parseCurrencyInput(formAcumuladoInicial);
    if (!formTitle || !formDataInicio || !formDataFim || objNum <= 0) {
      showAlert("Por favor, informe um valor objetivo válido maior que zero.", { variant: "warning" });
      return;
    }

    if (formTipo === "COFRINHO" && !formWalletId) {
      showAlert("Por favor, selecione uma conta bancária vinculada para o Cofrinho Real.", { variant: "warning" });
      return;
    }

    try {
      await createGoalAction(
        formTitle,
        formDataInicio,
        formDataFim,
        objNum,
        acumNum,
        formIconName,
        formWalletId || undefined,
        formTipo,
        formTipo === "COFRINHO"
      );
      await loadAllData();
      setModalType(null);
    } catch (err) {
      console.error(err);
      showAlert("Erro ao criar meta no banco de dados.", { variant: "error" });
    }
  };

  const openEditModal = (goal: Goal) => {
    setSelectedGoal(goal);
    setFormTitle(goal.title);
    setFormDataInicio(goal.dataInicio);
    setFormDataFim(goal.dataFim);
    setFormObjetivo(goal.objetivo);
    setFormIconName(goal.iconName);
    setFormWalletId(goal.walletId || "");
    setFormTipo(goal.tipo || (goal.isRealSaving ? "COFRINHO" : "VISUAL"));
    setModalType("edit");
  };

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const objNum = parseCurrencyInput(formObjetivo);
    if (!selectedGoal || !formTitle || !formDataInicio || !formDataFim || objNum <= 0) {
      showAlert("Por favor, informe um valor objetivo válido maior que zero.", { variant: "warning" });
      return;
    }

    if (formTipo === "COFRINHO" && !formWalletId) {
      showAlert("Por favor, selecione uma conta bancária vinculada para o Cofrinho Real.", { variant: "warning" });
      return;
    }

    try {
      await updateGoalAction(
        selectedGoal.id.toString(),
        formTitle,
        formDataInicio,
        formDataFim,
        objNum,
        formIconName,
        formWalletId || undefined,
        formTipo,
        formTipo === "COFRINHO"
      );
      await loadAllData();
      setModalType(null);
    } catch (err) {
      console.error(err);
      showAlert("Erro ao editar meta no banco de dados.", { variant: "error" });
    }
  };

  const depositWallets = wallets.filter(
    (w) => w.walletType !== "CREDIT_CARD" && w.walletType !== "credit_card"
  );

  const openAporteModal = (goal: Goal) => {
    setSelectedGoal(goal);
    setFormAporteVal("");
    setFormAporteDate(new Date().toISOString().split("T")[0]);
    const validWallets = wallets.filter((w) => w.walletType !== "CREDIT_CARD" && w.walletType !== "credit_card");
    const isCofrinho = goal.tipo === "COFRINHO" || !!goal.isRealSaving;
    const defaultWId = (goal.walletId && validWallets.some(w => w.id === goal.walletId))
      ? goal.walletId
      : (isCofrinho && validWallets.length > 0 ? validWallets[0].id : "");
    setFormAporteWalletId(defaultWId);
    setFormMoveRealBalance(isCofrinho);
    setModalType("aporte");
  };

  const handleAporte = async (e: React.FormEvent) => {
    e.preventDefault();
    const aporteNum = parseCurrencyInput(formAporteVal);
    if (!selectedGoal || aporteNum <= 0) {
      showAlert("Por favor, informe um valor de aporte válido maior que zero.", { variant: "warning" });
      return;
    }

    const isCofrinho = selectedGoal.tipo === "COFRINHO" || !!selectedGoal.isRealSaving;
    if (isCofrinho && !formAporteWalletId) {
      showAlert("Por favor, selecione a conta/banco vinculada para o cofrinho.", { variant: "warning" });
      return;
    }

    const oldPct = selectedGoal.pct;
    const newAcumulado = selectedGoal.acumulado + aporteNum;
    const newPct = selectedGoal.objetivo > 0 ? Math.min(100, Math.round((newAcumulado / selectedGoal.objetivo) * 100)) : 0;

    // Marcos avaliados em ordem decrescente (100% -> 75% -> 50% -> 25%) para capturar o maior marco alcançado
    const milestones = [100, 75, 50, 25];
    const crossedMilestone = milestones.find(m => oldPct < m && newPct >= m);

    try {
      await addAporteAction(
        selectedGoal.id.toString(),
        aporteNum,
        formAporteWalletId || undefined,
        formMoveRealBalance,
        formAporteDate || undefined
      );
      await loadAllData();
      setModalType(null);

      if (crossedMilestone) {
        setCelebrationData({
          isOpen: true,
          goalTitle: selectedGoal.title,
          milestonePct: crossedMilestone,
        });
      }
    } catch (err) {
      console.error(err);
      showAlert("Erro ao registrar aporte no banco de dados.", { variant: "error" });
    }
  };

  const openHistoryModal = (goal: Goal) => {
    setSelectedGoal(goal);
    setEditingAporteId(null);
    setModalType("history");
  };

  const handleUpdateAporte = async (historyId: string) => {
    const amountNum = parseCurrencyInput(editAporteVal);
    if (amountNum <= 0) {
      showAlert("O valor do aporte deve ser maior que zero.", { variant: "warning" });
      return;
    }
    try {
      await updateAporteAction(historyId, amountNum, editAporteDate, editAporteWalletId);
      setEditingAporteId(null);
      await loadAllData();
      showAlert("Aporte atualizado com sucesso!", { variant: "success" });
    } catch (err) {
      console.error(err);
      showAlert("Erro ao atualizar aporte.", { variant: "error" });
    }
  };

  const handleDeleteAporte = async (historyId: string) => {
    const confirmed = await showConfirm(
      "Tem certeza de que deseja excluir este aporte? O total poupado e o progresso da meta serão recalculados automaticamente.",
      { title: "Excluir Aporte", variant: "warning" }
    );
    if (confirmed) {
      try {
        await deleteAporteAction(historyId);
        await loadAllData();
        showAlert("Aporte removido com sucesso!", { variant: "success" });
      } catch (err) {
        console.error(err);
        showAlert("Erro ao excluir aporte.", { variant: "error" });
      }
    }
  };

  const openDeleteModal = (goal: Goal) => {
    setSelectedGoal(goal);
    setModalType("delete");
  };

  const handleToggleGoalStatus = async (goalId: string, newStatus: "ACTIVE" | "COMPLETED") => {
    try {
      await toggleGoalStatusAction(goalId, newStatus);
      await loadAllData();
      showAlert(
        newStatus === "COMPLETED"
          ? "🏆 Parabéns! Meta movida para o seu Mural de Conquistas!"
          : "Meta reaberta com sucesso! Ela voltou para suas Metas Ativas.",
        { variant: "success" }
      );
    } catch (err) {
      console.error(err);
      showAlert("Erro ao alterar o status da meta.", { variant: "error" });
    }
  };

  const handleDelete = async () => {
    if (!selectedGoal) return;
    try {
      await deleteGoalAction(selectedGoal.id.toString());
      setModalType(null);
      await loadAllData();
      showAlert("Meta e movimentações estornadas com sucesso!", { variant: "success" });
    } catch (err) {
      console.error(err);
      showAlert("Erro ao excluir meta do banco de dados.", { variant: "error" });
    }
  };

  return (
    <div className="p-4 sm:p-6 md:p-10 max-w-6xl mx-auto flex flex-col gap-6 md:gap-8 relative">
      
      {/* ── 1. HEADER LIMPO DIRETO NO FUNDO ───────────────────────────────────── */}
      <div>
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-zinc-50">
          Reservas e metas
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 mt-0.5">
          Acompanhamento de metas de poupança, reserva de emergência e valores a receber.
        </p>
      </div>

      {/* ── 2. SELETOR DE ABAS PRINCIPAIS ──────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] p-1 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab("active")}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer ${
              activeTab === "active"
                ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                : "text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-zinc-100"
            }`}
          >
            <span>Metas ativas</span>
            <span className={`text-[11px] tabular-nums ${activeTab === "active" ? "opacity-75" : "text-slate-400 dark:text-zinc-500"}`}>
              {activeMetas.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("completed")}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer ${
              activeTab === "completed"
                ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                : "text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-zinc-100"
            }`}
          >
            <span>Concluídas</span>
            <span className={`text-[11px] tabular-nums ${activeTab === "completed" ? "opacity-75" : "text-slate-400 dark:text-zinc-500"}`}>
              {completedMetas.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("reserva")}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer ${
              activeTab === "reserva"
                ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                : "text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-zinc-100"
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 opacity-75" />
            <span>Reserva de emergência</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("receber")}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer ${
              activeTab === "receber"
                ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                : "text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-zinc-100"
            }`}
          >
            <HandCoins className="w-3.5 h-3.5 opacity-75" />
            <span>A receber</span>
          </button>
        </div>

        <span className="text-xs text-slate-400 dark:text-zinc-500 hidden sm:inline-block">
          {activeTab === "reserva"
            ? "Simulador de reserva e liquidez"
            : activeTab === "receber"
            ? "Parcelas e vendas a receber"
            : activeTab === "active"
            ? `${filteredMetas.length} ${filteredMetas.length === 1 ? "objetivo em andamento" : "objetivos em andamento"}`
            : `${filteredMetas.length} ${filteredMetas.length === 1 ? "meta concluída" : "metas concluídas"}`}
        </span>
      </div>

      {/* ── 3. CONTEÚDO PRINCIPAL ───────────────────────────────────────────────── */}
      {activeTab === "reserva" ? (
        <EmergencyFundCalculator onApplyAsGoal={handleApplyEmergencyFundAsGoal} />
      ) : activeTab === "receber" ? (
        <ReceivablesManager initialWallets={wallets} onBalanceUpdate={loadAllData} />
      ) : (
        <>
          {/* ── BUSCA LOCAL, ORDENAÇÃO E BOTÃO NOVA META ──────────────────────── */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
              {/* Busca por Palavra-chave */}
              <div className="relative flex items-center w-full sm:w-auto">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar metas..."
                  className="pl-8 pr-3 py-2 text-xs bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-md text-slate-800 dark:text-zinc-100 w-full sm:w-60 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors placeholder-slate-400"
                />
              </div>

              {/* Ordenação rápida */}
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as "deadline" | "progress" | "amount")}
                aria-label="Ordenar metas"
                className="px-3 py-2 text-xs font-medium bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-md text-slate-700 dark:text-zinc-200 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 cursor-pointer"
              >
                <option value="deadline">Prazo mais próximo</option>
                <option value="progress">Maior progresso</option>
                <option value="amount">Maior objetivo</option>
              </select>
            </div>

            <button 
              onClick={openCreateModal}
              className="bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 px-3.5 py-2 rounded-md transition-colors font-medium text-xs flex items-center justify-center gap-1.5 cursor-pointer w-full sm:w-auto"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nova meta</span>
            </button>
          </div>

          {/* ── RESUMO CONSOLIDADO ("Horizonte de conquistas") ── */}
          <div className="bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6 flex flex-col gap-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
                  {activeTab === "completed" ? "Conquistas alcançadas" : "Horizonte de conquistas"}
                </h2>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  {activeTab === "completed"
                    ? `${completedMetas.length} ${completedMetas.length === 1 ? "meta concluída" : "metas concluídas"}`
                    : (
                      <>
                        {activeMetasCount} {activeMetasCount === 1 ? "meta ativa" : "metas ativas"}
                        {completedMetas.length > 0 ? ` · ${completedMetas.length} ${completedMetas.length === 1 ? "concluída" : "concluídas"}` : ""}
                      </>
                    )}
                </p>
              </div>
              <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">
                {globalPct}% concluído
              </span>
            </div>

            {/* Linha de progresso global fina */}
            <div className="w-full h-1.5 bg-slate-100 dark:bg-zinc-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                style={{ width: `${Math.min(100, Math.max(0, globalPct))}%` }}
              />
            </div>

            {/* 3 KPIs: Total acumulado, Objetivo final e Falta aportar */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
              <div className="flex flex-col">
                <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                  {activeTab === "completed" ? "Total conquistado" : "Total acumulado"}
                </span>
                <span className="text-xl font-semibold text-emerald-600 dark:text-emerald-400 tracking-[-0.025em] tabular-nums mt-1 block">
                  <CurrencyValue value={totalAcumulado} />
                </span>
              </div>

              <div className="flex flex-col sm:border-l sm:border-slate-100 dark:sm:border-white/[0.06] sm:pl-4">
                <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                  {activeTab === "completed" ? "Soma dos objetivos" : "Objetivo final"}
                </span>
                <span className="text-xl font-semibold text-slate-900 dark:text-zinc-100 tracking-[-0.025em] tabular-nums mt-1 block">
                  <CurrencyValue value={objetivoFinal} />
                </span>
              </div>

              <div className="flex flex-col sm:border-l sm:border-slate-100 dark:sm:border-white/[0.06] sm:pl-4">
                <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                  {activeTab === "completed" ? "Metas batidas" : "Falta aportar"}
                </span>
                <span className="text-xl font-semibold text-slate-900 dark:text-zinc-100 tracking-[-0.025em] tabular-nums mt-1 block">
                  {activeTab === "completed" ? (
                    `${completedMetas.length}`
                  ) : (
                    <CurrencyValue value={faltaAportar} />
                  )}
                </span>
              </div>
            </div>
          </div>

          <section className="flex flex-col gap-4">
        
        {/* Lista de Metas */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {loading ? (
            <div className="col-span-1 md:col-span-3 text-center py-12 bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] text-slate-500 dark:text-zinc-400 font-medium animate-pulse text-xs">
              Carregando metas...
            </div>
          ) : filteredMetas.length === 0 ? (
            <div className="col-span-1 md:col-span-3 text-center py-12 bg-white dark:bg-zinc-900/70 rounded-lg border border-slate-200 dark:border-white/[0.08] text-slate-500 dark:text-zinc-400 text-xs">
              {activeTab === "active" ? "Nenhuma meta em andamento no momento." : "Nenhuma meta concluída registrada ainda."}
            </div>
          ) : (
            filteredMetas.map((meta) => {
              const daysBadge     = getDaysRemainingBadge(meta.dataFim, meta.pct);
              const isCompleted   = activeTab === "completed" || meta.status === "COMPLETED" || meta.pct >= 100;
              const breakdown     = meta.walletBreakdown || [];
              const primaryTitle  = breakdown.length > 0 ? breakdown[0].walletTitle : meta.walletTitle;
              const extraCount    = breakdown.length > 1 ? breakdown.length - 1 : 0;
              const GoalIcon      = ICON_MAP[meta.iconName] || Target;
              const restanteMeta  = Math.max(0, meta.objetivo - meta.acumulado);
              const mesesRestantes =
                daysBadge.diffDays !== null && daysBadge.diffDays > 0
                  ? Math.max(1, Math.ceil(daysBadge.diffDays / 30))
                  : null;
              const aporteMensalSugerido =
                !isCompleted && restanteMeta > 0 && mesesRestantes
                  ? restanteMeta / mesesRestantes
                  : null;
              
              return (
                <div 
                  key={meta.id} 
                  className="rounded-lg p-5 flex flex-col justify-between gap-4 bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/[0.16] transition-colors"
                >
                  
                  {/* Cabeçalho limpo do Card */}
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-md bg-slate-100 dark:bg-zinc-800/80 border border-slate-200/70 dark:border-white/[0.06] flex items-center justify-center text-slate-600 dark:text-zinc-300 shrink-0 mt-0.5">
                          <GoalIcon className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0">
                          <h3 
                            className="text-sm font-semibold text-slate-900 dark:text-zinc-100 leading-snug break-words" 
                            title={meta.title}
                          >
                            {meta.title}
                          </h3>
                          <p className="text-[11px] text-slate-400 dark:text-zinc-500 mt-0.5">
                            {meta.tipo === "COFRINHO" || meta.isRealSaving ? "Cofrinho" : "Planejamento"} · {formatDateDisplay(meta.dataInicio)} a {formatDateDisplay(meta.dataFim)}
                          </p>
                        </div>
                      </div>

                      {/* Ações discretas */}
                      <div className="flex items-center gap-0.5 text-slate-400 shrink-0">
                        {isCompleted ? (
                          <button
                            onClick={() => handleToggleGoalStatus(meta.id.toString(), "ACTIVE")}
                            className="p-1.5 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 transition-colors cursor-pointer"
                            title="Reabrir meta"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <button
                            onClick={() => handleToggleGoalStatus(meta.id.toString(), "COMPLETED")}
                            className="p-1.5 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-md text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors cursor-pointer"
                            title="Marcar como concluída"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button 
                          onClick={() => openEditModal(meta)}
                          className="p-1.5 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 transition-colors cursor-pointer"
                          title="Editar meta"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button 
                          onClick={() => openDeleteModal(meta)}
                          className="p-1.5 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                          title="Excluir meta"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Status discreto + Conta vinculada */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500 dark:text-zinc-400">
                      <span className="inline-flex items-center gap-1.5">
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${isCompleted ? "bg-emerald-500" : daysBadge.dotClass}`} />
                        <span>
                          {isCompleted
                            ? `Concluída ${meta.completedAt ? `em ${meta.completedAt}` : ""}`
                            : daysBadge.text}
                        </span>
                      </span>

                      {(breakdown.length > 0 || meta.walletTitle) && (
                        <div className="relative group/wallet inline-block">
                          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-zinc-400 cursor-default">
                            <span className="truncate max-w-[120px]">{primaryTitle}</span>
                            {extraCount > 0 && (
                              <span className="text-slate-400 dark:text-zinc-500">
                                +{extraCount}
                              </span>
                            )}
                          </span>

                          {extraCount > 0 && (
                            <div className="absolute bottom-full right-0 mb-2 hidden group-hover/wallet:flex flex-col gap-1.5 p-3 rounded-lg bg-zinc-900 text-white text-xs shadow-lg border border-zinc-700 z-50 w-56 pointer-events-none">
                              <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-400 border-b border-zinc-800 pb-1 flex justify-between">
                                <span>Banco</span>
                                <span>Valor</span>
                              </div>
                              {breakdown.map((wb, idx) => {
                                const wbPct = meta.acumulado > 0 ? Math.round((wb.totalAmount / meta.acumulado) * 100) : 0;
                                return (
                                  <div key={idx} className="flex justify-between items-center text-[11px]">
                                    <span className="truncate text-zinc-200">{wb.walletTitle}</span>
                                    <span className="font-medium text-zinc-100 tabular-nums shrink-0 ml-2">
                                      {brl(wb.totalAmount)} ({wbPct}%)
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Barra de Progresso Fina + Percentual */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500 dark:text-zinc-400 truncate pr-2">
                        {isCompleted
                          ? "Objetivo alcançado"
                          : meta.paceStatus === "ADVANCED"
                          ? `Previsão: ${meta.estimatedDateStr}`
                          : meta.paceStatus === "BEHIND"
                          ? `Ritmo atual: ${meta.estimatedDateStr}`
                          : meta.estimatedDateStr}
                      </span>
                      <span className={`font-semibold tabular-nums shrink-0 ${isCompleted ? "text-emerald-600 dark:text-emerald-400" : "text-slate-900 dark:text-zinc-100"}`}>
                        {isCompleted ? "100%" : `${meta.pct}%`}
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-slate-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                      <div 
                        className={`h-full rounded-full transition-all duration-500 ${
                          isCompleted
                            ? "bg-emerald-500"
                            : "bg-zinc-900 dark:bg-zinc-200"
                        }`} 
                        style={{ width: `${Math.min(100, isCompleted ? 100 : meta.pct)}%` }}
                      />
                    </div>
                  </div>

                  {/* Acumulado / Objetivo */}
                  <div className="border-t border-slate-100 dark:border-white/[0.06] pt-3 space-y-2">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <span className="text-[11px] font-medium text-slate-400 dark:text-zinc-500 block">Acumulado</span>
                        <span className="text-sm font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums tracking-[-0.02em] mt-0.5 block">
                          <CurrencyValue value={meta.acumulado} />
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] font-medium text-slate-400 dark:text-zinc-500 block">Objetivo</span>
                        <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100 tabular-nums tracking-[-0.02em] mt-0.5 block">
                          <CurrencyValue value={meta.objetivo} />
                        </span>
                      </div>
                    </div>

                    {!isCompleted && restanteMeta > 0 && (
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-zinc-400 tabular-nums pt-0.5">
                        <span>
                          Falta <strong className="font-medium text-slate-700 dark:text-zinc-300"><CurrencyValue value={restanteMeta} subtleCents={false} /></strong>
                        </span>
                        {aporteMensalSugerido !== null && (
                          <span className="text-slate-400 dark:text-zinc-500">
                            ~<CurrencyValue value={aporteMensalSugerido} subtleCents={false} />/mês
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Rodapé: Botões de Ação */}
                  <div className="flex items-center gap-2 pt-1">
                    {isCompleted ? (
                      <button 
                        onClick={() => handleToggleGoalStatus(meta.id.toString(), "ACTIVE")}
                        className="flex-1 py-2 text-xs font-medium rounded-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                        title="Reabrir meta para continuar aportando"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reabrir meta</span>
                      </button>
                    ) : (
                      <button 
                        onClick={() => openAporteModal(meta)}
                        className="flex-1 py-2 text-xs font-medium rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Fazer aporte</span>
                      </button>
                    )}
                    
                    <button 
                      onClick={() => openHistoryModal(meta)}
                      className="p-2 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-600 dark:text-zinc-300 transition-colors rounded-md cursor-pointer"
                      title="Histórico de aportes"
                    >
                      <History className="w-3.5 h-3.5" />
                    </button>
                  </div>

                </div>
              );
            })
          )}

        </div>

      </section>
    </>
  )}

      {/* ── MODAIS INTERATIVOS ───────────────────────────────────────────────── */}
      {modalType && (
        <div
          onClick={() => setModalType(null)}
          className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 rounded-t-2xl sm:rounded-xl shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto flex flex-col gap-5 text-slate-900 dark:text-zinc-100 animate-in slide-in-from-bottom sm:zoom-in-95 duration-150"
          >
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mb-2 sm:hidden shrink-0" />
            
            {/* Header do Modal */}
            <div className="flex justify-between items-center pb-3.5 border-b border-slate-100 dark:border-white/[0.06]">
              <div className="flex items-center gap-2">
                {modalType === "delete" && (
                  <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                )}
                <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
                  {modalType === "create" && "Nova meta financeira"}
                  {modalType === "edit" && "Editar meta"}
                  {modalType === "aporte" && "Fazer aporte"}
                  {modalType === "history" && "Histórico de aportes"}
                  {modalType === "delete" && "Excluir meta"}
                </h3>
              </div>
              <button 
                onClick={() => setModalType(null)}
                className="p-1.5 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal de Criação / Edição */}
            {(modalType === "create" || modalType === "edit") && (
              <form onSubmit={modalType === "create" ? handleCreate : handleEdit} className="flex flex-col gap-4">
                
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Título da meta</label>
                  <input
                    type="text"
                    required
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="Ex: Viagem, Reserva, Notebook..."
                    className="rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Data de início</label>
                    <input
                      type="date"
                      required
                      value={formDataInicio}
                      onChange={(e) => setFormDataInicio(e.target.value)}
                      className="rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Data final</label>
                    <input
                      type="date"
                      required
                      value={formDataFim}
                      onChange={(e) => setFormDataFim(e.target.value)}
                      className="rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Valor objetivo (R$)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    value={formObjetivo}
                    onChange={(e) => setFormObjetivo(e.target.value)}
                    placeholder="Ex: 15000 ou 15000,50"
                    className="rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                  />
                </div>

                {/* Tipo de Meta: Planejamento vs Cofrinho Real */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Tipo da meta</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setFormTipo("VISUAL")}
                      className={`p-3 rounded-lg border flex flex-col items-center gap-1 text-center transition-colors cursor-pointer ${
                        formTipo === "VISUAL"
                          ? "bg-slate-900/[0.04] dark:bg-white/[0.06] border-slate-900 dark:border-zinc-200 text-slate-900 dark:text-zinc-100"
                          : "bg-white dark:bg-zinc-950 border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-zinc-400 hover:bg-slate-50 dark:hover:bg-zinc-800/60"
                      }`}
                    >
                      <Target className="w-4 h-4" />
                      <span className="text-xs font-medium leading-tight">Planejamento</span>
                      <span className="text-[11px] text-slate-400 dark:text-zinc-500 leading-none">Marcador visual</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormTipo("COFRINHO")}
                      className={`p-3 rounded-lg border flex flex-col items-center gap-1 text-center transition-colors cursor-pointer ${
                        formTipo === "COFRINHO"
                          ? "bg-slate-900/[0.04] dark:bg-white/[0.06] border-slate-900 dark:border-zinc-200 text-slate-900 dark:text-zinc-100"
                          : "bg-white dark:bg-zinc-950 border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-zinc-400 hover:bg-slate-50 dark:hover:bg-zinc-800/60"
                      }`}
                    >
                      <Coins className="w-4 h-4" />
                      <span className="text-xs font-medium leading-tight">Cofrinho real</span>
                      <span className="text-[11px] text-slate-400 dark:text-zinc-500 leading-none">Movimenta saldo real</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400 flex items-center justify-between">
                    <span>{formTipo === "COFRINHO" ? "Conta bancária vinculada" : "Vincular a conta/cofre (opcional)"}</span>
                    {formTipo === "COFRINHO" && (
                      <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">Obrigatório</span>
                    )}
                  </label>
                  <select
                    required={formTipo === "COFRINHO"}
                    value={formWalletId}
                    onChange={(e) => setFormWalletId(e.target.value)}
                    className="w-full truncate rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors cursor-pointer"
                  >
                    <option value="">{formTipo === "COFRINHO" ? "Selecione a conta do cofrinho..." : "Nenhum cofre vinculado (aportes manuais)"}</option>
                    {depositWallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.bankName || w.title} • Saldo: {brl((w as any).saldoCalculado ?? w.currentTotal ?? (w as any).currentBalance ?? 0)}
                      </option>
                    ))}
                  </select>
                  {formTipo === "COFRINHO" && (
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                      Esta conta será debitada quando forem feitos aportes reais neste cofrinho.
                    </span>
                  )}
                </div>

                {modalType === "create" && (
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Aporte inicial (R$, opcional)</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={formAcumuladoInicial}
                      onChange={(e) => setFormAcumuladoInicial(e.target.value)}
                      placeholder="Ex: 1000 ou 1000,50"
                      className="rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                    />
                  </div>
                )}

                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                      Ícone
                    </label>
                    {AVAILABLE_ICONS.find(i => i.name === formIconName) && (
                      <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                        {AVAILABLE_ICONS.find(i => i.name === formIconName)?.label}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
                    {AVAILABLE_ICONS.map(ico => {
                      const SelectedIcon = ico.icon;
                      const isSelected = formIconName === ico.name;
                      return (
                        <button
                          key={ico.name}
                          type="button"
                          onClick={() => setFormIconName(ico.name)}
                          title={ico.label}
                          className={`group p-2 rounded-lg flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer border ${
                            isSelected 
                              ? "bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-50 dark:text-zinc-950 dark:border-zinc-50" 
                              : "bg-white dark:bg-zinc-950 border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-zinc-400 hover:bg-slate-50 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-zinc-100"
                          }`}
                        >
                          <SelectedIcon className="w-4 h-4 shrink-0" />
                          <span className={`text-[10px] font-medium tracking-tight text-center truncate max-w-full leading-none ${
                            isSelected ? "text-white dark:text-zinc-950" : "text-slate-500 dark:text-zinc-400"
                          }`}>
                            {ico.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06] mt-1">
                  <button
                    type="button"
                    onClick={() => setModalType(null)}
                    className="flex-1 py-2.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 font-medium text-xs transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-2.5 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 font-medium text-xs transition-colors cursor-pointer"
                  >
                    {modalType === "create" ? "Criar meta" : "Salvar alterações"}
                  </button>
                </div>

              </form>
            )}

            {/* Modal Fazer Aporte */}
            {modalType === "aporte" && selectedGoal && (
              <form onSubmit={handleAporte} className="flex flex-col gap-4">
                <div className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-zinc-950/70 border border-slate-200/80 dark:border-white/[0.08] rounded-lg px-3.5 py-2.5">
                  <div className="min-w-0">
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">Meta selecionada</p>
                    <strong className="text-sm font-semibold text-slate-900 dark:text-zinc-100 block truncate">{selectedGoal.title}</strong>
                  </div>
                  {selectedGoal.tipo === "COFRINHO" || selectedGoal.isRealSaving ? (
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      Cofrinho real
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-zinc-400 shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-400 dark:bg-zinc-500" />
                      Planejamento
                    </span>
                  )}
                </div>

                {(selectedGoal.tipo === "COFRINHO" || selectedGoal.isRealSaving) && (
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                      Conta bancária vinculada (entrada)
                    </label>
                    <select
                      required
                      value={formAporteWalletId}
                      onChange={(e) => setFormAporteWalletId(e.target.value)}
                      className="w-full truncate rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors cursor-pointer"
                    >
                      <option value="">Selecione a conta bancária do cofrinho...</option>
                      {depositWallets.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.bankName || w.title} • Saldo: {brl((w as any).saldoCalculado ?? w.currentTotal ?? (w as any).currentBalance ?? 0)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Data do aporte</label>
                    <input
                      type="date"
                      required
                      value={formAporteDate}
                      onChange={(e) => setFormAporteDate(e.target.value)}
                      className="rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Valor do aporte (R$)</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      required
                      value={formAporteVal}
                      onChange={(e) => setFormAporteVal(e.target.value)}
                      placeholder="Ex: 50,00"
                      className="rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors"
                    />
                  </div>
                </div>
                <div className="space-y-2 -mt-2">
                  {/* Atalhos rápidos de valor */}
                  {(() => {
                    const restante = Math.max(0, selectedGoal.objetivo - selectedGoal.acumulado);
                    const aporteAtual = parseCurrencyInput(formAporteVal);
                    const novoPct =
                      selectedGoal.objetivo > 0
                        ? Math.min(100, Math.round(((selectedGoal.acumulado + aporteAtual) / selectedGoal.objetivo) * 100))
                        : 0;
                    return (
                      <>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {[50, 100, 500].map((v) => (
                            <button
                              key={v}
                              type="button"
                              onClick={() =>
                                setFormAporteVal(
                                  (aporteAtual + v).toLocaleString("pt-BR", {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  })
                                )
                              }
                              className="px-2 py-1 rounded-md border border-slate-200 dark:border-white/[0.1] bg-slate-50 hover:bg-slate-100 dark:bg-zinc-950 dark:hover:bg-zinc-800 text-[11px] font-medium text-slate-700 dark:text-zinc-300 tabular-nums cursor-pointer transition-colors"
                            >
                              +R$ {v}
                            </button>
                          ))}
                          {restante > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setFormAporteVal(
                                  restante.toLocaleString("pt-BR", {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  })
                                )
                              }
                              className="px-2 py-1 rounded-md border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 hover:bg-emerald-100/70 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/20 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 cursor-pointer transition-colors"
                            >
                              Completar meta
                            </button>
                          )}
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400 tabular-nums">
                          <span>Restante: {brl(restante)}</span>
                          {aporteAtual > 0 && (
                            <span className="font-medium text-emerald-600 dark:text-emerald-400">
                              Progresso: {selectedGoal.pct}% → {novoPct}%
                            </span>
                          )}
                        </div>
                      </>
                    );
                  })()}
                </div>

                {/* Opção de Movimentação Financeira Real */}
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-zinc-950/70 border border-slate-200/80 dark:border-white/[0.08] flex items-start gap-2.5">
                  <input
                    id="chk-move-real-balance"
                    type="checkbox"
                    checked={formMoveRealBalance}
                    onChange={(e) => setFormMoveRealBalance(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-zinc-700 accent-zinc-900 dark:accent-zinc-100 cursor-pointer"
                  />
                  <label htmlFor="chk-move-real-balance" className="text-xs flex flex-col gap-0.5 cursor-pointer">
                    <span className="font-medium text-slate-900 dark:text-zinc-100 flex items-center gap-1.5">
                      Movimentar saldo real da conta
                      {formMoveRealBalance && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          Ativo
                        </span>
                      )}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400 leading-normal">
                      Registra uma entrada no extrato da conta selecionada e credita o saldo real com a categoria Cofrinho.
                    </span>
                  </label>
                </div>

                <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => setModalType(null)}
                    className="flex-1 py-2.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 font-medium text-xs transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-2.5 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 font-medium text-xs transition-colors cursor-pointer"
                  >
                    Confirmar aporte
                  </button>
                </div>
              </form>
            )}

            {/* Modal de Histórico */}
            {modalType === "history" && selectedGoal && (
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-white/[0.06] pb-3">
                  <div className="min-w-0 pr-2">
                    <p className="text-xs text-slate-600 dark:text-zinc-300 truncate">
                      Aportes de <strong className="text-slate-900 dark:text-zinc-100 font-semibold">{selectedGoal.title}</strong>
                    </p>
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400 tabular-nums">
                      Poupado: <span className="font-semibold text-emerald-600 dark:text-emerald-400">{brl(selectedGoal.acumulado)}</span> / Objetivo: {brl(selectedGoal.objetivo)}
                    </span>
                  </div>
                  <span className={`text-xs font-semibold tabular-nums shrink-0 ${selectedGoal.pct >= 100 ? "text-emerald-600 dark:text-emerald-400" : "text-slate-900 dark:text-zinc-100"}`}>
                    {selectedGoal.pct}%
                  </span>
                </div>

                <div className="max-h-64 overflow-y-auto pr-1 flex flex-col gap-2">
                  {selectedGoal.history.map((h) => {
                    const isEditing = editingAporteId === h.id;

                    if (isEditing) {
                      return (
                        <div key={h.id} className="bg-slate-50 dark:bg-zinc-950/70 border border-slate-200 dark:border-white/[0.1] rounded-lg p-3.5 flex flex-col gap-3">
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block mb-1">Data</label>
                              <input
                                type="date"
                                value={editAporteDate}
                                onChange={(e) => setEditAporteDate(e.target.value)}
                                className="w-full text-xs rounded-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] px-2.5 py-2 text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block mb-1">Valor (R$)</label>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={editAporteVal}
                                onChange={(e) => setEditAporteVal(e.target.value)}
                                className="w-full text-xs tabular-nums rounded-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] px-2.5 py-2 text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block mb-1">Conta bancária</label>
                            <select
                              value={editAporteWalletId}
                              onChange={(e) => setEditAporteWalletId(e.target.value)}
                              className="w-full truncate text-xs rounded-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] px-2.5 py-2 text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 cursor-pointer"
                            >
                              <option value="">Selecione a conta...</option>
                              {depositWallets.map((w) => (
                                <option key={w.id} value={w.id}>
                                  {w.bankName || w.title} • Saldo: {brl((w as any).saldoCalculado ?? w.currentTotal ?? (w as any).currentBalance ?? 0)}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200/70 dark:border-white/[0.06]">
                            <button
                              type="button"
                              onClick={() => setEditingAporteId(null)}
                              className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-zinc-400 hover:bg-slate-200/70 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateAporte(h.id)}
                              className="px-3.5 py-1.5 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md transition-colors cursor-pointer"
                            >
                              Salvar
                            </button>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div 
                        key={h.id} 
                        className="bg-slate-50/70 dark:bg-zinc-950/60 border border-slate-200/80 dark:border-white/[0.06] rounded-lg px-3 py-2.5 flex justify-between items-center group transition-colors hover:border-slate-300 dark:hover:border-white/[0.14]"
                      >
                        <div className="flex items-center gap-2 flex-wrap min-w-0">
                          <Calendar className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500 shrink-0" />
                          <span className="text-xs font-medium text-slate-700 dark:text-zinc-300 tabular-nums">{h.date}</span>
                          {h.walletTitle && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-zinc-400">
                              • <WalletIcon className="w-3 h-3 text-slate-400 dark:text-zinc-500" />
                              {h.walletTitle}
                            </span>
                          )}
                          {h.transactionId && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400" title="Movimentou saldo real da conta">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              Real
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">{brl(h.amount)}</span>
                          
                          {/* Ações por Linha: Editar & Excluir */}
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingAporteId(h.id);
                                setEditAporteVal(h.amount.toString());
                                setEditAporteDate((h as any).rawDate || "");
                                setEditAporteWalletId(h.walletId || "");
                              }}
                              className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-200/60 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                              title="Editar aporte"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteAporte(h.id)}
                              className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                              title="Excluir aporte"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {selectedGoal.history.length === 0 && (
                    <p className="text-xs text-slate-500 dark:text-zinc-400 text-center py-6">
                      Nenhum aporte registrado nesta meta.
                    </p>
                  )}
                </div>

                <div className="flex justify-end pt-3 border-t border-slate-100 dark:border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => setModalType(null)}
                    className="px-4 py-2 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 text-xs font-medium transition-colors cursor-pointer"
                  >
                    Fechar
                  </button>
                </div>
              </div>
            )}

            {/* Modal de Exclusão */}
            {modalType === "delete" && selectedGoal && (
              <div className="flex flex-col gap-4">
                <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
                  Tem certeza que deseja excluir a meta{" "}
                  <strong className="text-slate-900 dark:text-zinc-100 font-medium">"{selectedGoal.title}"</strong>?
                  Esta ação é irreversível e removerá todos os dados de aportes associados.
                </p>

                <div className="flex gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
                  <button
                    onClick={() => setModalType(null)}
                    className="flex-1 py-2.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 font-medium text-xs transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={handleDelete}
                    className="flex-1 py-2.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-medium text-xs transition-colors cursor-pointer"
                  >
                    Excluir meta
                  </button>
                </div>
              </div>
            )}

          </div>
        </div>
      )}

      {/* Modal Comemorativo de Conquista de Metas (Gamificação) */}
      <GoalCelebrationModal
        isOpen={celebrationData.isOpen}
        onClose={() => setCelebrationData(prev => ({ ...prev, isOpen: false }))}
        goalTitle={celebrationData.goalTitle}
        milestonePct={celebrationData.milestonePct}
      />

    </div>
  );
}
