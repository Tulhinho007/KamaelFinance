"use client";

import React, { useState, useEffect } from "react";
import {
  Plane,
  Calendar,
  Plus,
  Trash2,
  Edit2,
  CheckCircle2,
  ExternalLink,
  TrendingUp,
  DollarSign,
  FileText,
  Save,
  Check,
  Loader2,
  ChevronDown,
  Clock,
  X,
  ListTodo,
  RotateCcw,
  Luggage,
  Compass,
  ArrowUpRight
} from "lucide-react";
import {
  getEventProjects,
  createEventProjectAction,
  updateEventProjectAction,
  updateEventProjectChecklistAction,
  deleteEventProjectAction,
  createEventItemAction,
  updateEventItemAction,
  deleteEventItemAction
} from "@/lib/planning-actions";
import { detectCategory } from "@/lib/planning-utils";
import { parseCurrencyInput } from "@/lib/constants";
import { ConvertToExpenseModal } from "@/components/convert-to-expense-modal";
import { useModal } from "@/components/ui/custom-dialog-provider";
import { CurrencyValue } from "@/components/currency-value";
import { usePrivacyMode } from "@/components/privacy-context";

interface EventItem {
  id: string;
  description: string;
  minAmount: number | null;
  maxAmount: number;
  paidAmount: number;
  isPaid: boolean;
  notes: string;
  category?: string;
  rawNotes?: string;
  transactionId: string | null;
}

interface EventProject {
  id: string;
  title: string;
  dateStr: string;
  startDate: string | null;
  endDate: string | null;
  status: string;
  notes: string;
  checklist?: ChecklistTask[] | any;
  items: EventItem[];
}

interface ChecklistTask {
  id: string;
  text: string;
  section?: "before" | "during";
  completed?: boolean;
  done?: boolean;
}

const CATEGORY_ORDER = [
  "Hospedagem",
  "Transporte",
  "Ingressos / Eventos",
  "Gastos no Local",
  "Outros Gastos"
];

const CATEGORY_META: Record<string, { dotClass: string; title: string; colorClass: string }> = {
  "Hospedagem": {
    dotClass: "bg-blue-500",
    title: "Hospedagem",
    colorClass: "text-slate-800 dark:text-zinc-200",
  },
  "Transporte": {
    dotClass: "bg-amber-500",
    title: "Transporte",
    colorClass: "text-slate-800 dark:text-zinc-200",
  },
  "Ingressos / Eventos": {
    dotClass: "bg-violet-500",
    title: "Ingressos / Eventos",
    colorClass: "text-slate-800 dark:text-zinc-200",
  },
  "Gastos no Local": {
    dotClass: "bg-rose-500",
    title: "Gastos no Local",
    colorClass: "text-slate-800 dark:text-zinc-200",
  },
  "Outros Gastos": {
    dotClass: "bg-slate-400 dark:bg-zinc-500",
    title: "Outros Gastos",
    colorClass: "text-slate-800 dark:text-zinc-200",
  }
};

const formatCurrency = (val: number | null | undefined): string => {
  if (val === null || val === undefined || isNaN(val)) return "R$ 0,00";
  return val.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
};

// Célula editável com formatação padronizada de moeda brasileira
function EditableCurrencyCell({
  value,
  onChange,
  colorClass = "text-slate-900 dark:text-white",
  placeholder = "0,00",
  disabled = false,
  emptyText = "—",
}: {
  value: number | null | undefined;
  onChange: (valStr: string) => void;
  colorClass?: string;
  placeholder?: string;
  disabled?: boolean;
  emptyText?: string;
}) {
  const { isPrivate } = usePrivacyMode();
  const [isEditing, setIsEditing] = useState(false);
  const [tempVal, setTempVal] = useState(value !== null && value !== undefined && value > 0 ? String(value) : "");

  useEffect(() => {
    setTempVal(value !== null && value !== undefined && value > 0 ? String(value) : "");
  }, [value]);

  if (disabled) {
    return (
      <span className="text-slate-400 font-bold text-xs select-none block text-right pr-2">
        {emptyText}
      </span>
    );
  }

  if (isEditing) {
    return (
      <div className="flex items-center justify-end gap-1">
        <span className="text-[11px] font-medium text-slate-400 dark:text-zinc-500 select-none">R$</span>
        <input
          autoFocus
          type="text"
          inputMode="decimal"
          value={tempVal}
          onChange={e => setTempVal(e.target.value.replace(/[^0-9.,]/g, ""))}
          onBlur={() => {
            setIsEditing(false);
            onChange(tempVal);
          }}
          onKeyDown={e => {
            if (e.key === "Enter") {
              setIsEditing(false);
              onChange(tempVal);
            } else if (e.key === "Escape") {
              setIsEditing(false);
              setTempVal(value !== null && value !== undefined && value > 0 ? String(value) : "");
            }
          }}
          placeholder={placeholder}
          className={`w-24 bg-white dark:bg-zinc-950 border border-zinc-900 dark:border-zinc-300 rounded-md px-2 py-1 text-xs text-right font-semibold tabular-nums ${colorClass} focus:outline-none`}
        />
      </div>
    );
  }

  const hasValue = value !== null && value !== undefined && value > 0;
  const displayStr = hasValue
    ? isPrivate
      ? "R$ •••••"
      : value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
    : emptyText;

  return (
    <button
      type="button"
      onClick={() => setIsEditing(true)}
      title="Clique para editar o valor"
      className={`group px-2 py-1 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors text-right font-semibold tabular-nums text-xs cursor-pointer inline-flex items-center justify-end gap-1 ${colorClass}`}
    >
      <span>{displayStr}</span>
      <Edit2 className="w-3 h-3 text-slate-400 dark:text-zinc-500 opacity-0 group-hover:opacity-100 transition-opacity" />
    </button>
  );
}

export default function PlanningPage() {
  const { showAlert, showConfirm } = useModal();
  const [projects, setProjects] = useState<EventProject[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [loading, setLoading] = useState(true);

  // Estados de edição do cabeçalho do projeto
  const [editTitle, setEditTitle]         = useState("");
  const [editStartDate, setEditStartDate] = useState<string>("");
  const [editEndDate, setEditEndDate]     = useState<string>("");
  const [editStatus, setEditStatus]       = useState("Em Planejamento");
  const [editNotes, setEditNotes]         = useState("");
  const [notesSaving, setNotesSaving]     = useState(false);
  const [notesSavedSuccess, setNotesSavedSuccess] = useState(false);

  // Filtro Rápido no Orçamento
  const [filterTab, setFilterTab] = useState<"todos" | "pendentes" | "pagos">("todos");

  // Estado do Checklist Interativo
  const [checklistTasks, setChecklistTasks] = useState<ChecklistTask[]>([]);
  const [newBeforeTaskText, setNewBeforeTaskText] = useState("");
  const [newDuringTaskText, setNewDuringTaskText] = useState("");
  const [statusToggling, setStatusToggling] = useState(false);

  // Modal de Novo Projeto
  const [isNewProjectModalOpen, setIsNewProjectModalOpen] = useState(false);
  const [newProjectTitle, setNewProjectTitle]             = useState("");
  const [newProjectStartDate, setNewProjectStartDate]     = useState("");
  const [newProjectEndDate, setNewProjectEndDate]         = useState("");
  const [newProjectStatus, setNewProjectStatus]           = useState("Em Planejamento");

  // Modal de Novo Item (Substitui o formulário aberto fixo)
  const [isNewItemModalOpen, setIsNewItemModalOpen]       = useState(false);
  const [newItemDesc, setNewItemDesc]                     = useState("");
  const [newItemEstimated, setNewItemEstimated]           = useState<string | number>("");
  const [newItemNotes, setNewItemNotes]                   = useState("");
  const [newItemCategory, setNewItemCategory]             = useState("Gastos no Local");
  const [isAddingItem, setIsAddingItem]                   = useState(false);

  // Modal de Edição de Item
  const [editingItem, setEditingItem]                     = useState<EventItem | null>(null);
  const [editItemDesc, setEditItemDesc]                   = useState("");
  const [editItemEstimated, setEditItemEstimated]         = useState<string | number>("");
  const [editItemPaid, setEditItemPaid]                   = useState(false);
  const [editItemPaidAmount, setEditItemPaidAmount]       = useState<string | number>("");
  const [editItemNotes, setEditItemNotes]                 = useState("");
  const [editItemCategory, setEditItemCategory]           = useState("Gastos no Local");

  // Modal de Conversão em Despesa (Lançar)
  const [convertModalItem, setConvertModalItem] = useState<EventItem | null>(null);

  // Função auxiliar para inferir coluna do checklist
  const inferSection = (text: string): "before" | "during" => {
    if (/(check-in|checkin|horário|horario|saída|saida|chegada|dia \d|dia|evento|show|festa|roteiro|programação|programacao|ônibus|onibus|voo|embarque|retorno|transfer)/i.test(text)) {
      return "during";
    }
    return "before";
  };

  // Extrai tarefas do checklist salvas nas notas ou da coluna JSON
  const parseNotesAndChecklist = (rawNotes: string, dbChecklist?: any) => {
    if (dbChecklist && Array.isArray(dbChecklist) && dbChecklist.length > 0) {
      setChecklistTasks(
        dbChecklist.map((t: any, idx: number) => ({
          id: t.id || `task-${idx}-${Date.now()}`,
          text: t.text || "",
          section: t.section || inferSection(t.text || ""),
          done: Boolean(t.completed ?? t.done),
          completed: Boolean(t.completed ?? t.done),
        }))
      );
      setEditNotes(rawNotes || "");
      return;
    }

    if (!rawNotes) {
      setChecklistTasks([]);
      setEditNotes("");
      return;
    }

    const lines = rawNotes.split("\n");
    const tasks: ChecklistTask[] = [];
    const textLines: string[] = [];

    lines.forEach((line, idx) => {
      const trimmed = line.trim();
      const mdMatch = trimmed.match(/^[-*]\s*\[([ xX])\]\s*(.*)$/);
      if (mdMatch) {
        const text = mdMatch[2].trim();
        tasks.push({
          id: `task-${idx}-${Date.now()}`,
          text,
          section: inferSection(text),
          done: mdMatch[1].toLowerCase() === "x",
          completed: mdMatch[1].toLowerCase() === "x",
        });
      } else if (trimmed.startsWith("[x] ") || trimmed.startsWith("[X] ")) {
        const text = trimmed.slice(4);
        tasks.push({
          id: `task-${idx}-${Date.now()}`,
          text,
          section: inferSection(text),
          done: true,
          completed: true,
        });
      } else if (trimmed.startsWith("[ ] ")) {
        const text = trimmed.slice(4);
        tasks.push({
          id: `task-${idx}-${Date.now()}`,
          text,
          section: inferSection(text),
          done: false,
          completed: false,
        });
      } else {
        textLines.push(line);
      }
    });

    setChecklistTasks(tasks);
    setEditNotes(textLines.join("\n").trim());
  };

  // Carrega projetos
  const loadData = async (targetId?: string) => {
    try {
      setLoading(true);
      const data = await getEventProjects();
      setProjects(data);
      const requestedId = targetId !== undefined ? targetId : selectedProjectId;
      let current = requestedId
        ? data.find((p: EventProject) => p.id === requestedId)
        : undefined;

      // Ao abrir a página sem seleção, abre automaticamente a viagem mais relevante (em andamento/planejada primeiro)
      if (!current && data.length > 0 && targetId !== "") {
        current =
          data.find(
            (p: EventProject) =>
              p.status !== "COMPLETED" && p.status !== "Concluído"
          ) || data[0];
      }

      if (current) {
        setSelectedProjectId(current.id);
        setEditTitle(current.title);
        setEditStartDate(current.startDate || "");
        setEditEndDate(current.endDate || "");
        setEditStatus(current.status);
        parseNotesAndChecklist(current.notes || "", current.checklist);
      }
    } catch (error) {
      console.error("Erro ao carregar projetos de planejamento:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const activeProject = selectedProjectId ? projects.find((p: EventProject) => p.id === selectedProjectId) || null : null;
  const isCompleted = activeProject ? activeProject.status === "COMPLETED" || activeProject.status === "Concluído" : false;

  // Cálculo da Duração da Viagem em Dias
  const calculateDurationInDays = (startStr?: string | null, endStr?: string | null) => {
    if (!startStr || !endStr) return null;
    const s = new Date(startStr);
    const e = new Date(endStr);
    const diffTime = e.getTime() - s.getTime();
    if (isNaN(diffTime) || diffTime < 0) return null;
    const days = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
    return days;
  };

  const tripDays = calculateDurationInDays(editStartDate, editEndDate);

  // Contagem regressiva para viagens futuras ou em andamento
  const tripCountdownLabel = (() => {
    if (!editStartDate || isCompleted) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const start = new Date(`${editStartDate}T00:00:00`);
    if (isNaN(start.getTime())) return null;
    const diffStart = Math.round((start.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    if (diffStart > 0) return `Faltam ${diffStart} ${diffStart === 1 ? "dia" : "dias"}`;
    if (diffStart === 0) return "Começa hoje";
    if (editEndDate) {
      const end = new Date(`${editEndDate}T00:00:00`);
      if (!isNaN(end.getTime()) && today.getTime() <= end.getTime()) {
        return "Em andamento";
      }
    }
    return null;
  })();

  // Troca de projeto selecionado
  const handleSelectProject = (projId: string) => {
    setSelectedProjectId(projId);
    if (!projId) {
      setEditTitle("");
      setEditStartDate("");
      setEditEndDate("");
      setEditStatus("Em Planejamento");
      setChecklistTasks([]);
      setEditNotes("");
      return;
    }
    const proj = projects.find((p: EventProject) => p.id === projId);
    if (proj) {
      setEditTitle(proj.title);
      setEditStartDate(proj.startDate || "");
      setEditEndDate(proj.endDate || "");
      setEditStatus(proj.status);
      parseNotesAndChecklist(proj.notes || "", proj.checklist);
    }
  };

  // Criar Projeto
  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectTitle.trim()) return;

    try {
      let dateRangeStr = "";
      if (newProjectStartDate && newProjectEndDate) {
        const sParts = newProjectStartDate.split("-");
        const eParts = newProjectEndDate.split("-");
        dateRangeStr = `${sParts[2]}/${sParts[1]}/${sParts[0]} a ${eParts[2]}/${eParts[1]}/${eParts[0]}`;
      }

      const created = await createEventProjectAction({
        title: newProjectTitle.trim(),
        startDate: newProjectStartDate || null,
        endDate: newProjectEndDate || null,
        dateStr: dateRangeStr,
        status: newProjectStatus,
      });

      setNewProjectTitle("");
      setNewProjectStartDate("");
      setNewProjectEndDate("");
      setIsNewProjectModalOpen(false);
      await loadData(created.id);
      handleSelectProject(created.id);
    } catch (err) {
      console.error(err);
      showAlert("Erro ao criar projeto.", { variant: "error" });
    }
  };

  // Atualizar cabeçalho do projeto
  const handleUpdateProjectHeader = async (
    field: "title" | "startDate" | "endDate" | "status",
    value: string | null
  ) => {
    if (!activeProject) return;
    try {
      let updatedFields: any = { [field]: value };
      
      const nextStart = field === "startDate" ? value : editStartDate;
      const nextEnd = field === "endDate" ? value : editEndDate;

      if (nextStart && nextEnd) {
        const sParts = nextStart.split("-");
        const eParts = nextEnd.split("-");
        updatedFields.dateStr = `${sParts[2]}/${sParts[1]}/${sParts[0]} a ${eParts[2]}/${eParts[1]}/${eParts[0]}`;
      }

      await updateEventProjectAction(activeProject.id, updatedFields);
      setProjects(prev =>
        prev.map(p => (p.id === activeProject.id ? { ...p, ...updatedFields } : p))
      );
    } catch (err) {
      console.error(err);
    }
  };

  // Excluir Projeto
  const handleDeleteProject = async () => {
    if (!activeProject) return;
    const confirmed = await showConfirm(`Tem certeza que deseja excluir a viagem "${activeProject.title}"?`, {
      title: "Excluir Viagem",
      variant: "danger",
      confirmText: "Excluir",
    });
    if (!confirmed) return;

    try {
      await deleteEventProjectAction(activeProject.id);
      setSelectedProjectId("");
      await loadData();
    } catch (err) {
      console.error(err);
      showAlert("Erro ao excluir viagem.", { variant: "error" });
    }
  };

  // Adicionar Item ao Orçamento via Modal
  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const estVal = parseCurrencyInput(newItemEstimated);
    if (!activeProject || !newItemDesc.trim() || estVal <= 0) {
      showAlert("Informe uma descrição e um valor estimado válido.", { variant: "warning" });
      return;
    }

    setIsAddingItem(true);
    try {
      await createEventItemAction(activeProject.id, {
        description: newItemDesc.trim(),
        minAmount: null,
        maxAmount: estVal,
        notes: newItemNotes.trim(),
        category: newItemCategory,
      });

      setNewItemDesc("");
      setNewItemEstimated("");
      setNewItemNotes("");
      setNewItemCategory("Gastos no Local");
      setIsNewItemModalOpen(false);
      await loadData();
    } catch (err) {
      console.error(err);
      showAlert("Erro ao adicionar despesa.", { variant: "error" });
    } finally {
      setIsAddingItem(false);
    }
  };

  // Alternar Status de Pago diretamente no Checkbox
  const handleTogglePaid = async (item: EventItem) => {
    const newIsPaid = !item.isPaid;
    // Se marcou como pago e não tinha valor, adota o valor estimado automaticamente
    const newPaidAmount = newIsPaid
      ? (Number(item.paidAmount) > 0 ? Number(item.paidAmount) : Number(item.maxAmount))
      : 0;

    setProjects(prev =>
      prev.map((p: EventProject) => {
        if (p.id !== activeProject?.id) return p;
        return {
          ...p,
          items: p.items.map((i: EventItem) =>
            i.id === item.id ? { ...i, isPaid: newIsPaid, paidAmount: newPaidAmount } : i
          )
        };
      })
    );
    try {
      await updateEventItemAction(item.id, { isPaid: newIsPaid, paidAmount: newPaidAmount });
    } catch (err) {
      console.error(err);
      await loadData();
    }
  };

  // Atualização direta de valores numéricos na tabela
  const handleItemValueChange = async (
    itemId: string,
    field: "maxAmount" | "paidAmount",
    valueStr: string
  ) => {
    const numericVal = parseCurrencyInput(valueStr);

    setProjects(prev =>
      prev.map((p: EventProject) => {
        if (p.id !== activeProject?.id) return p;
        return {
          ...p,
          items: p.items.map((i: EventItem) => {
            if (i.id !== itemId) return i;
            const updated = { ...i, [field]: numericVal };
            if (field === "paidAmount") {
              updated.isPaid = numericVal > 0;
            }
            return updated;
          })
        };
      })
    );

    try {
      const payload: any = { [field]: numericVal };
      if (field === "paidAmount") {
        payload.isPaid = numericVal > 0;
      }
      await updateEventItemAction(itemId, payload);
    } catch (err) {
      console.error("Erro ao atualizar valor do item:", err);
      await loadData();
    }
  };

  // Abrir Modal de Edição do Item
  const openEditItemModal = (item: EventItem) => {
    setEditingItem(item);
    setEditItemDesc(item.description);
    setEditItemEstimated(String(item.maxAmount || ""));
    setEditItemPaid(item.isPaid);
    const pAmt = Number(item.paidAmount || 0);
    if (pAmt > 0) {
      setEditItemPaidAmount(String(pAmt));
    } else if (item.isPaid) {
      setEditItemPaidAmount(String(item.maxAmount || ""));
    } else {
      setEditItemPaidAmount("");
    }
    setEditItemNotes(item.notes);
    setEditItemCategory(item.category || detectCategory(item.description, item.notes));
  };

  // Salvar Edição do Item
  const handleSaveItemEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem || !editItemDesc.trim()) return;

    const estimatedVal = parseCurrencyInput(editItemEstimated);
    if (estimatedVal <= 0) {
      showAlert("Informe um valor estimado válido.", { variant: "warning" });
      return;
    }

    const parsedPaid = parseCurrencyInput(editItemPaidAmount);
    // Se o usuário digitou valor pago > 0 OU se marcou o checkbox como pago
    const isPaid = editItemPaid || parsedPaid > 0;
    // Se digitou valor pago, USA EXATAMENTE O VALOR PAGO DIGITADO!
    const finalPaidAmount = isPaid
      ? (parsedPaid > 0 ? parsedPaid : estimatedVal)
      : 0;

    try {
      await updateEventItemAction(editingItem.id, {
        description: editItemDesc.trim(),
        maxAmount: estimatedVal,
        minAmount: null,
        paidAmount: finalPaidAmount,
        isPaid: isPaid,
        notes: editItemNotes.trim(),
        category: editItemCategory,
      });

      // Atualização otimista imediata no estado local
      setProjects(prev =>
        prev.map(p => {
          if (p.id !== activeProject?.id) return p;
          return {
            ...p,
            items: p.items.map(i =>
              i.id === editingItem.id
                ? {
                    ...i,
                    description: editItemDesc.trim(),
                    maxAmount: estimatedVal,
                    paidAmount: finalPaidAmount,
                    isPaid: isPaid,
                    notes: editItemNotes.trim(),
                    category: editItemCategory,
                  }
                : i
            ),
          };
        })
      );

      setEditingItem(null);
      await loadData();
      showAlert("Despesa atualizada com sucesso!", { variant: "success" });
    } catch (err) {
      console.error(err);
      showAlert("Erro ao salvar alterações no item.", { variant: "error" });
    }
  };

  // Excluir Item
  const handleDeleteItem = async (itemId: string) => {
    const confirmed = await showConfirm("Deseja remover este item do planejamento?", {
      title: "Remover Item",
      variant: "danger",
      confirmText: "Remover",
    });
    if (!confirmed) return;
    try {
      await deleteEventItemAction(itemId);
      await loadData();
    } catch (err) {
      console.error(err);
    }
  };

  // Handlers para Conclusão / Reabertura da Viagem
  const handleToggleProjectCompletion = async () => {
    if (!activeProject) return;
    setStatusToggling(true);
    try {
      const isCurrentlyCompleted = activeProject.status === "COMPLETED" || activeProject.status === "Concluído";
      const nextStatus = isCurrentlyCompleted ? "Em Planejamento" : "COMPLETED";
      await updateEventProjectAction(activeProject.id, { status: nextStatus });
      setEditStatus(nextStatus);
      setProjects(prev =>
        prev.map(p => (p.id === activeProject.id ? { ...p, status: nextStatus } : p))
      );
    } catch (err) {
      console.error("Erro ao alternar conclusão da viagem:", err);
      showAlert("Não foi possível alterar o status da viagem.", { variant: "error" });
    } finally {
      setStatusToggling(false);
    }
  };

  // Handlers para Checklist Interativo
  const handleAddChecklistTask = async (e: React.FormEvent, section: "before" | "during") => {
    e.preventDefault();
    const taskText = section === "before" ? newBeforeTaskText : newDuringTaskText;
    if (!taskText.trim() || !activeProject) return;

    const newTask: ChecklistTask = {
      id: `task-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      text: taskText.trim(),
      section,
      completed: false,
      done: false,
    };
    const updatedTasks = [...checklistTasks, newTask];
    setChecklistTasks(updatedTasks);

    if (section === "before") setNewBeforeTaskText("");
    else setNewDuringTaskText("");

    try {
      await updateEventProjectChecklistAction(activeProject.id, updatedTasks);
      setProjects(prev =>
        prev.map(p => (p.id === activeProject.id ? { ...p, checklist: updatedTasks } : p))
      );
    } catch (err) {
      console.error("Erro ao salvar item no checklist:", err);
    }
  };

  const handleToggleChecklistTask = async (taskId: string) => {
    if (!activeProject) return;
    const updatedTasks = checklistTasks.map(t => {
      if (t.id === taskId) {
        const nextState = !(t.completed ?? t.done);
        return { ...t, done: nextState, completed: nextState };
      }
      return t;
    });
    setChecklistTasks(updatedTasks);

    try {
      await updateEventProjectChecklistAction(activeProject.id, updatedTasks);
      setProjects(prev =>
        prev.map(p => (p.id === activeProject.id ? { ...p, checklist: updatedTasks } : p))
      );
    } catch (err) {
      console.error("Erro ao alternar item do checklist:", err);
    }
  };

  const handleDeleteChecklistTask = async (taskId: string) => {
    if (!activeProject) return;
    const updatedTasks = checklistTasks.filter(t => t.id !== taskId);
    setChecklistTasks(updatedTasks);

    try {
      await updateEventProjectChecklistAction(activeProject.id, updatedTasks);
      setProjects(prev =>
        prev.map(p => (p.id === activeProject.id ? { ...p, checklist: updatedTasks } : p))
      );
    } catch (err) {
      console.error("Erro ao remover item do checklist:", err);
    }
  };

  const handleSaveNotes = async () => {
    if (!activeProject) return;
    setNotesSaving(true);
    try {
      await updateEventProjectAction(activeProject.id, {
        notes: editNotes,
        checklist: checklistTasks,
      });
      setProjects(prev =>
        prev.map(p =>
          p.id === activeProject.id
            ? { ...p, notes: editNotes, checklist: checklistTasks }
            : p
        )
      );
      setNotesSavedSuccess(true);
      setTimeout(() => setNotesSavedSuccess(false), 2500);
    } catch (err) {
      console.error("Erro ao salvar anotações:", err);
      showAlert("Não foi possível salvar as anotações.", { variant: "error" });
    } finally {
      setNotesSaving(false);
    }
  };

  // ── REGRAS DE NEGÓCIO E CÁLCULOS FINANCEIROS CORRETOS ──────────
  const items = activeProject?.items || [];
  
  // 1. Total Já Pago: soma estritamente dos valores que foram pagos até agora
  const totalJaPago = items
    .filter((i: EventItem) => i.isPaid)
    .reduce((sum, i) => sum + Number(i.paidAmount !== undefined && i.paidAmount !== null && Number(i.paidAmount) > 0 ? i.paidAmount : (i.maxAmount || 0)), 0);

  // 2. Restante a Pagar: soma dos itens que AINDA NÃO foram pagos (pendentes)
  const itensPendentes = items.filter((i: EventItem) => !i.isPaid);
  const restanteAPagar = itensPendentes.reduce((sum, i) => sum + Number(i.maxAmount || 0), 0);

  // 3. Custo Total Real da Viagem (O Total Real Mesmo):
  // O que já foi gasto de fato com os pagos + o que ainda falta pagar com os pendentes
  const custoTotalReal = totalJaPago + restanteAPagar;

  // 4. Previsão Inicial (Orçamento planejado original): soma de todas as estimativas
  const custoTotalPrevisto = items.reduce((sum, i) => sum + Number(i.maxAmount || 0), 0);

  // 5. Diferença em relação à previsão (Positivo = Economia, Negativo = Acima do planejado)
  const diferencaPrevisto = custoTotalPrevisto - custoTotalReal;

  const totalItens = items.length;
  const itensPagos = items.filter(i => i.isPaid).length;
  const totalFaltaQuitar = totalItens - itensPagos;

  // Percentual Pago: baseado no custo total real da viagem
  const percentualPago = totalItens === 0
    ? 0
    : totalFaltaQuitar === 0
    ? 100
    : custoTotalReal > 0
    ? Math.min(100, Math.round((totalJaPago / custoTotalReal) * 100))
    : 0;

  // Filtros de Itens da Tabela
  const filteredItems = items.filter(item => {
    if (filterTab === "pendentes") return !item.isPaid;
    if (filterTab === "pagos") return item.isPaid;
    return true;
  });

  // Agrupamento por Categoria
  const itemsByCategory = CATEGORY_ORDER.map(cat => ({
    category: cat,
    meta: CATEGORY_META[cat] || CATEGORY_META["Outros Gastos"],
    items: filteredItems.filter(i => {
      const itemCat = i.category || detectCategory(i.description, i.notes);
      return itemCat === cat;
    })
  })).filter(group => group.items.length > 0);

  // Tarefas do Checklist divididas por coluna
  const beforeTasks = checklistTasks.filter(t => (t.section || inferSection(t.text)) === "before");
  const duringTasks = checklistTasks.filter(t => (t.section || inferSection(t.text)) === "during");

  if (loading && projects.length === 0) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-6 h-6 text-slate-400 dark:text-zinc-500 animate-spin" />
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Carregando planejamento de viagens...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen p-4 sm:p-6 lg:p-8 space-y-6 text-slate-900 dark:text-zinc-100">
      
      {/* ── 1. HEADER DA PÁGINA & SELEÇÃO DE VIAGEM ─────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-zinc-50">
            Planejamento de viagens e eventos
          </h1>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
            Controle direto de custos previstos, pagamentos realizados e pendências.
          </p>
        </div>

        {/* Seleção de Projetos e Ações */}
        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <div className="relative min-w-[200px] sm:min-w-[220px] flex-1 sm:flex-initial">
            <select
              value={selectedProjectId}
              onChange={e => handleSelectProject(e.target.value)}
              className="w-full appearance-none rounded-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] px-3 py-2 pr-8 text-xs font-medium text-slate-800 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 cursor-pointer"
            >
              <option value="" className="bg-white dark:bg-zinc-900 text-slate-500">Selecione uma viagem...</option>
              {projects.map(p => (
                <option key={p.id} value={p.id} className="bg-white dark:bg-zinc-900 text-slate-800 dark:text-zinc-100">
                  {p.title} ({p.status === "COMPLETED" || p.status === "Concluído" ? "Concluído" : p.status})
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500 absolute right-2.5 top-2.5 pointer-events-none" />
          </div>

          <button
            onClick={() => setIsNewProjectModalOpen(true)}
            className="px-3 py-2 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 shrink-0"
            title="Cadastrar nova viagem"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nova viagem</span>
          </button>
        </div>
      </div>

      {/* ── ESTADO VAZIO (NENHUM PROJETO SELECIONADO) ────────────────────── */}
      {!activeProject && (
        <div className="p-12 text-center flex flex-col items-center justify-center gap-3 bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg my-6">
          <Plane className="w-7 h-7 text-slate-400 dark:text-zinc-500" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Selecione ou crie uma viagem</h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 max-w-md">
              Escolha uma viagem no menu acima para gerenciar os custos ou clique no botão abaixo para planejar um novo destino.
            </p>
          </div>
          <button
            onClick={() => setIsNewProjectModalOpen(true)}
            className="inline-flex items-center gap-1.5 py-2 px-4 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-medium mt-1 cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nova viagem</span>
          </button>
        </div>
      )}

      {/* ── 2. DADOS DO PROJETO ATIVO ────────────────────────────────────────── */}
      {activeProject && (
        <div className="space-y-6">
          
          {/* Header Unificado do Projeto Selecionado */}
          <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 space-y-5">
            
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-white/[0.08]">
              
              {/* Título, Status e Datas */}
              <div className="flex-1 space-y-2.5">
                <div className="flex items-center gap-3 flex-wrap">
                  <input
                    type="text"
                    value={editTitle}
                    onChange={e => setEditTitle(e.target.value)}
                    onBlur={e => handleUpdateProjectHeader("title", e.target.value)}
                    placeholder="Nome da viagem"
                    className="text-lg font-semibold bg-transparent text-slate-900 dark:text-zinc-50 border-b border-transparent hover:border-slate-300 dark:hover:border-zinc-700 focus:border-zinc-900 dark:focus:border-zinc-300 focus:outline-none transition-colors px-1 py-0.5"
                  />

                  {/* Status */}
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-zinc-950">
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        editStatus === "Confirmado" || editStatus === "Concluído" || editStatus === "COMPLETED"
                          ? "bg-emerald-500"
                          : "bg-blue-500"
                      }`}
                    />
                    <select
                      value={editStatus === "COMPLETED" || editStatus === "Concluído" ? "COMPLETED" : editStatus}
                      onChange={e => {
                        setEditStatus(e.target.value);
                        handleUpdateProjectHeader("status", e.target.value);
                      }}
                      className="text-xs font-medium bg-transparent text-slate-700 dark:text-zinc-200 cursor-pointer focus:outline-none"
                    >
                      <option value="Em Planejamento" className="bg-white dark:bg-zinc-900 text-slate-800 dark:text-zinc-100">Em planejamento</option>
                      <option value="Confirmado" className="bg-white dark:bg-zinc-900 text-slate-800 dark:text-zinc-100">Confirmado</option>
                      <option value="COMPLETED" className="bg-white dark:bg-zinc-900 text-slate-800 dark:text-zinc-100">Concluído</option>
                    </select>
                  </div>
                </div>

                {/* Período e Duração */}
                <div className="flex items-center gap-2 flex-wrap text-xs">
                  <div className="flex items-center gap-2 text-slate-600 dark:text-zinc-300 bg-slate-50 dark:bg-zinc-950 px-3 py-1.5 rounded-md border border-slate-200 dark:border-white/[0.08] font-medium flex-wrap">
                    <Calendar className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500 shrink-0" />
                    <span className="text-slate-500 dark:text-zinc-400">Início:</span>
                    <input
                      type="date"
                      value={editStartDate}
                      onChange={e => {
                        setEditStartDate(e.target.value);
                        handleUpdateProjectHeader("startDate", e.target.value);
                      }}
                      className="bg-transparent border-none text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none [color-scheme:light] dark:[color-scheme:dark]"
                    />
                    <span className="text-slate-400 dark:text-zinc-500">até</span>
                    <span className="text-slate-500 dark:text-zinc-400">Fim:</span>
                    <input
                      type="date"
                      value={editEndDate}
                      onChange={e => {
                        setEditEndDate(e.target.value);
                        handleUpdateProjectHeader("endDate", e.target.value);
                      }}
                      className="bg-transparent border-none text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none [color-scheme:light] dark:[color-scheme:dark]"
                    />
                  </div>

                  {tripDays !== null && tripDays > 0 && (
                    <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-50 dark:bg-zinc-950 text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-white/[0.08] rounded-md font-medium tabular-nums">
                      <Clock className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500" />
                      <span>{tripDays} {tripDays === 1 ? "dia" : "dias"}</span>
                    </div>
                  )}

                  {tripCountdownLabel && (
                    <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-50 dark:bg-zinc-950 text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-white/[0.08] rounded-md font-medium tabular-nums">
                      <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                      <span>{tripCountdownLabel}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Ações da Viagem */}
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setIsNewItemModalOpen(true)}
                  className="px-3.5 py-2 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Nova despesa</span>
                </button>
                <button
                  onClick={handleDeleteProject}
                  className="p-2 text-slate-400 dark:text-zinc-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-md border border-slate-200 dark:border-white/[0.1] transition-colors cursor-pointer"
                  title="Excluir viagem"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* ── 3 CARDS RESUMO ALINHADOS PELA MESMA LINHA DE BASE ───────── */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              
              {/* Card 1: CUSTO TOTAL DA VIAGEM */}
              <div className="p-4 bg-slate-50/70 dark:bg-zinc-950/60 border border-slate-200 dark:border-white/[0.08] rounded-lg flex flex-col">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                    Custo total da viagem
                  </span>
                  {tripDays !== null && tripDays > 0 && custoTotalReal > 0 && (
                    <span className="text-[11px] font-medium text-slate-400 dark:text-zinc-500 tabular-nums">
                      <CurrencyValue value={custoTotalReal / tripDays} subtleCents={false} />/dia
                    </span>
                  )}
                </div>
                <p className="text-2xl font-semibold text-slate-900 dark:text-zinc-50 tracking-tight mt-2">
                  <CurrencyValue value={custoTotalReal} />
                </p>
                <div className="mt-auto pt-3">
                  <p className="text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                    {diferencaPrevisto > 0 ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                        Economia de <CurrencyValue value={diferencaPrevisto} subtleCents={false} />
                      </span>
                    ) : diferencaPrevisto < 0 ? (
                      <span className="text-amber-600 dark:text-amber-400 font-medium">
                        +<CurrencyValue value={Math.abs(diferencaPrevisto)} subtleCents={false} /> acima do previsto
                      </span>
                    ) : (
                      <span>Dentro da estimativa</span>
                    )}
                    <span className="text-slate-400 dark:text-zinc-500">
                      {" "}(previsto: <CurrencyValue value={custoTotalPrevisto} subtleCents={false} />)
                    </span>
                  </p>
                </div>
              </div>

              {/* Card 2: TOTAL JÁ PAGO */}
              <div className="p-4 bg-slate-50/70 dark:bg-zinc-950/60 border border-slate-200 dark:border-white/[0.08] rounded-lg flex flex-col">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                    Total já pago
                  </span>
                  <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {percentualPago}% pago
                  </span>
                </div>
                <p className="text-2xl font-semibold text-emerald-600 dark:text-emerald-400 tracking-tight mt-2">
                  <CurrencyValue value={totalJaPago} />
                </p>
                <div className="mt-auto pt-3 space-y-1.5">
                  <div className="w-full bg-slate-200/80 dark:bg-zinc-800 rounded-full h-1.5 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500 bg-emerald-500"
                      style={{ width: `${percentualPago}%` }}
                    />
                  </div>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                    {itensPagos} de {totalItens} {totalItens === 1 ? "item quitado" : "itens quitados"}
                  </p>
                </div>
              </div>

              {/* Card 3: RESTANTE A PAGAR */}
              <div className="p-4 bg-slate-50/70 dark:bg-zinc-950/60 border border-slate-200 dark:border-white/[0.08] rounded-lg flex flex-col">
                <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                  Restante a pagar
                </span>
                <p className={`text-2xl font-semibold tracking-tight mt-2 ${
                  restanteAPagar === 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                }`}>
                  <CurrencyValue value={restanteAPagar} />
                </p>
                <div className="mt-auto pt-3">
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    {restanteAPagar === 0 ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                        Tudo quitado — nenhuma despesa pendente
                      </span>
                    ) : (
                      <span>
                        Falta quitar {totalFaltaQuitar} {totalFaltaQuitar === 1 ? "despesa" : "despesas"} até a viagem
                      </span>
                    )}
                  </p>
                </div>
              </div>

            </div>

          </div>

          {/* ── 3. TABELA DE ORÇAMENTO ENXUTA E OBJETIVA ─────────────────────────── */}
          <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 space-y-4">
            
            {/* Header da Tabela */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/80 dark:border-white/[0.08]">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-50">
                  Despesas da viagem
                </h2>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  Marque o status para registrar como pago ou clique nos valores para editar
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {/* Abas Rápidas: Todos / Pendentes / Pagos */}
                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-zinc-950 rounded-md border border-slate-200 dark:border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setFilterTab("todos")}
                    className={`px-2.5 py-1 text-xs font-medium rounded-sm transition-colors cursor-pointer tabular-nums ${
                      filterTab === "todos"
                        ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-50 border border-slate-200/80 dark:border-white/[0.08]"
                        : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100"
                    }`}
                  >
                    Todos ({items.length})
                  </button>

                  <button
                    type="button"
                    onClick={() => setFilterTab("pendentes")}
                    className={`px-2.5 py-1 text-xs font-medium rounded-sm transition-colors cursor-pointer tabular-nums ${
                      filterTab === "pendentes"
                        ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-50 border border-slate-200/80 dark:border-white/[0.08]"
                        : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100"
                    }`}
                  >
                    Pendentes ({items.filter(i => !i.isPaid).length})
                  </button>

                  <button
                    type="button"
                    onClick={() => setFilterTab("pagos")}
                    className={`px-2.5 py-1 text-xs font-medium rounded-sm transition-colors cursor-pointer tabular-nums ${
                      filterTab === "pagos"
                        ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-50 border border-slate-200/80 dark:border-white/[0.08]"
                        : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100"
                    }`}
                  >
                    Pagos ({items.filter(i => i.isPaid).length})
                  </button>
                </div>

                <button
                  onClick={() => setIsNewItemModalOpen(true)}
                  className="px-3 py-1.5 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-medium flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Novo item</span>
                </button>
              </div>
            </div>

            {/* Lista Mobile em Cards (md:hidden) */}
            <div className="md:hidden space-y-3">
              {filteredItems.length === 0 ? (
                <div className="py-10 text-center text-slate-400 dark:text-zinc-500 text-xs rounded-lg border border-dashed border-slate-200 dark:border-white/[0.08]">
                  <p>Nenhuma despesa encontrada no filtro &quot;{filterTab}&quot;.</p>
                  <button
                    onClick={() => setIsNewItemModalOpen(true)}
                    className="mt-2 text-slate-900 dark:text-zinc-100 font-medium underline underline-offset-2 cursor-pointer"
                  >
                    Adicionar primeira despesa
                  </button>
                </div>
              ) : (
                itemsByCategory.map(group => (
                  <div key={group.category} className="space-y-2">
                    <div className="flex items-center justify-between px-1 text-xs">
                      <div className="flex items-center gap-1.5">
                        <span className={`w-2 h-2 rounded-full ${group.meta.dotClass}`} />
                        <span className={`font-semibold ${group.meta.colorClass}`}>{group.meta.title}</span>
                        <span className="text-[11px] text-slate-400 dark:text-zinc-500">({group.items.length})</span>
                      </div>
                      <span className="font-semibold text-slate-700 dark:text-zinc-300 tabular-nums">
                        <CurrencyValue value={group.items.reduce((s, i) => s + i.maxAmount, 0)} subtleCents={false} />
                      </span>
                    </div>

                    {group.items.map((item: EventItem) => {
                      const paidVal = item.isPaid
                        ? Number(item.paidAmount > 0 ? item.paidAmount : item.maxAmount)
                        : Number(item.paidAmount || 0);
                      return (
                        <div
                          key={item.id}
                          className="p-3.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-zinc-950/40 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-medium text-slate-900 dark:text-zinc-100 text-xs">
                                  {item.description}
                                </span>
                                {item.transactionId && (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                    Extrato
                                  </span>
                                )}
                              </div>
                              {item.notes && (
                                <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate mt-0.5">
                                  {item.notes}
                                </p>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => handleTogglePaid(item)}
                              className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                                item.isPaid
                                  ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-500/30"
                                  : "bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-300 border border-dashed border-slate-300 dark:border-zinc-700"
                              }`}
                            >
                              {item.isPaid ? (
                                <>
                                  <Check className="w-3 h-3" />
                                  <span>Pago</span>
                                </>
                              ) : (
                                <span>Pagar</span>
                              )}
                            </button>
                          </div>

                          <div className="flex items-center justify-between pt-2 border-t border-slate-200/70 dark:border-white/[0.06] text-xs">
                            <div className="flex items-center gap-3 tabular-nums">
                              <div>
                                <span className="text-[10px] text-slate-400 dark:text-zinc-500 block">Estimado</span>
                                <span className="font-semibold text-slate-800 dark:text-zinc-200">
                                  <CurrencyValue value={item.maxAmount} subtleCents={false} />
                                </span>
                              </div>
                              <div>
                                <span className="text-[10px] text-slate-400 dark:text-zinc-500 block">Pago</span>
                                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                                  {paidVal > 0 ? <CurrencyValue value={paidVal} subtleCents={false} /> : "—"}
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-1">
                              {!item.transactionId && (
                                <button
                                  onClick={() => setConvertModalItem(item)}
                                  className="px-2 py-1 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 text-[11px] font-medium inline-flex items-center gap-1"
                                >
                                  <ArrowUpRight className="w-3 h-3" />
                                  <span>Lançar</span>
                                </button>
                              )}
                              <button
                                onClick={() => openEditItemModal(item)}
                                className="p-1.5 text-slate-400 dark:text-zinc-500 hover:text-slate-700 dark:hover:text-zinc-200 rounded-md"
                                title="Editar despesa"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleDeleteItem(item.id)}
                                className="p-1.5 text-slate-400 dark:text-zinc-500 hover:text-rose-600 dark:hover:text-rose-400 rounded-md"
                                title="Excluir despesa"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))
              )}
            </div>

            {/* Tabela Direta e Limpa (Desktop: hidden md:block) */}
            <div className="hidden md:block overflow-x-auto rounded-lg border border-slate-200 dark:border-white/[0.08]">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-zinc-950/60 text-slate-500 dark:text-zinc-400 uppercase font-medium tracking-wider text-[11px] border-b border-slate-200 dark:border-white/[0.08]">
                    <th className="py-2.5 px-3 w-24 text-center">Status</th>
                    <th className="py-2.5 px-4">Item / Descrição</th>
                    <th className="py-2.5 px-4 text-right w-36">Estimado</th>
                    <th className="py-2.5 px-4 text-right w-36">Valor pago</th>
                    <th className="py-2.5 px-4 text-center w-36">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {filteredItems.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-slate-400 dark:text-zinc-500 text-xs">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <p>Nenhuma despesa encontrada no filtro &quot;{filterTab}&quot;.</p>
                          <button
                            onClick={() => setIsNewItemModalOpen(true)}
                            className="text-slate-900 dark:text-zinc-100 font-medium underline underline-offset-2 cursor-pointer"
                          >
                            Adicionar primeira despesa
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    itemsByCategory.map(group => (
                      <React.Fragment key={group.category}>
                        {/* Subtítulo da Categoria */}
                        <tr className="bg-slate-50/90 dark:bg-zinc-950/50 border-t border-b border-slate-200 dark:border-white/[0.08]">
                          <td colSpan={5} className="py-2 px-4">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className={`w-2 h-2 rounded-full ${group.meta.dotClass}`} />
                                <span className={`text-xs font-semibold ${group.meta.colorClass}`}>
                                  {group.meta.title}
                                </span>
                                <span className="text-[11px] text-slate-500 dark:text-zinc-400 tabular-nums">
                                  ({group.items.length})
                                </span>
                              </div>
                              <div className="text-xs text-slate-500 dark:text-zinc-400">
                                Subtotal previsto:{" "}
                                <span className="font-semibold text-slate-800 dark:text-zinc-200 tabular-nums">
                                  <CurrencyValue value={group.items.reduce((s, i) => s + i.maxAmount, 0)} subtleCents={false} />
                                </span>
                              </div>
                            </div>
                          </td>
                        </tr>

                        {/* Linhas dos Itens */}
                        {group.items.map((item: EventItem) => (
                          <tr
                            key={item.id}
                            className="transition-colors hover:bg-slate-50/70 dark:hover:bg-zinc-800/30"
                          >
                            {/* Status de Pagamento */}
                            <td className="py-3 px-3 text-center">
                              <button
                                type="button"
                                onClick={() => handleTogglePaid(item)}
                                className={`inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                                  item.isPaid
                                    ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-500/30"
                                    : "bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 border border-dashed border-slate-300 dark:border-zinc-700 hover:border-slate-400 dark:hover:border-zinc-500"
                                }`}
                                title={item.isPaid ? "Desmarcar pago (voltar para pendente)" : "Marcar como pago"}
                              >
                                {item.isPaid ? (
                                  <>
                                    <Check className="w-3 h-3" />
                                    <span>Pago</span>
                                  </>
                                ) : (
                                  <span>Pagar</span>
                                )}
                              </button>
                            </td>

                            {/* Item / Descrição com notas */}
                            <td className="py-3 px-4">
                              <div className="flex flex-col gap-0.5">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-medium text-slate-900 dark:text-zinc-100 text-xs">
                                    {item.description}
                                  </span>

                                  {item.transactionId && (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                      No extrato
                                    </span>
                                  )}
                                </div>

                                {item.notes && (
                                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-zinc-400 max-w-md truncate">
                                    <span className="truncate">{item.notes}</span>
                                    {item.notes.startsWith("http") && (
                                      <a
                                        href={item.notes}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-zinc-100 inline-flex items-center gap-0.5 shrink-0"
                                        title="Abrir link"
                                      >
                                        <ExternalLink className="w-3 h-3" />
                                      </a>
                                    )}
                                  </div>
                                )}
                              </div>
                            </td>

                            {/* VALOR ESTIMADO */}
                            <td className="py-3 px-4 text-right">
                              <EditableCurrencyCell
                                value={item.maxAmount}
                                onChange={valStr => handleItemValueChange(item.id, "maxAmount", valStr)}
                                colorClass="text-slate-800 dark:text-zinc-200"
                                placeholder="0,00"
                              />
                            </td>

                            {/* VALOR PAGO */}
                            <td className="py-3 px-4 text-right">
                              <EditableCurrencyCell
                                value={item.isPaid ? Number(item.paidAmount > 0 ? item.paidAmount : item.maxAmount) : (Number(item.paidAmount) > 0 ? Number(item.paidAmount) : null)}
                                onChange={valStr => handleItemValueChange(item.id, "paidAmount", valStr)}
                                colorClass="text-emerald-600 dark:text-emerald-400"
                                placeholder="0,00"
                                disabled={false}
                                emptyText="—"
                              />
                            </td>

                            {/* AÇÕES */}
                            <td className="py-3 px-4 text-center whitespace-nowrap">
                              <div className="flex items-center justify-center gap-1">
                                {!item.transactionId && (
                                  <button
                                    onClick={() => setConvertModalItem(item)}
                                    className="px-2 py-1 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 transition-colors text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                                    title="Lançar com débito automático no extrato ou cartão"
                                  >
                                    <ArrowUpRight className="w-3 h-3" />
                                    <span>Lançar</span>
                                  </button>
                                )}

                                <button
                                  onClick={() => openEditItemModal(item)}
                                  className="p-1.5 text-slate-400 dark:text-zinc-500 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer"
                                  title="Editar despesa"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>

                                <button
                                  onClick={() => handleDeleteItem(item.id)}
                                  className="p-1.5 text-slate-400 dark:text-zinc-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-md transition-colors cursor-pointer"
                                  title="Excluir despesa"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </React.Fragment>
                    ))
                  )}
                </tbody>

                {items.length > 0 && (
                  <tfoot>
                    <tr className="bg-slate-50 dark:bg-zinc-950/60 font-semibold text-slate-900 dark:text-zinc-100 border-t border-slate-200 dark:border-white/[0.08]">
                      <td colSpan={2} className="py-3 px-4 text-xs text-slate-700 dark:text-zinc-300">
                        Totais ({items.length} {items.length === 1 ? "item" : "itens"})
                        <span className="block text-[11px] font-normal text-slate-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                          Custo real consolidado: <strong className="font-semibold text-slate-900 dark:text-zinc-100"><CurrencyValue value={custoTotalReal} subtleCents={false} /></strong>
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right text-slate-900 dark:text-zinc-100 font-semibold tabular-nums text-xs">
                        <CurrencyValue value={custoTotalPrevisto} subtleCents={false} />
                        <span className="block text-[10px] font-normal text-slate-500 dark:text-zinc-400">Previsto</span>
                      </td>
                      <td className="py-3 px-4 text-right text-emerald-600 dark:text-emerald-400 font-semibold tabular-nums text-xs">
                        <CurrencyValue value={totalJaPago} subtleCents={false} />
                        <span className="block text-[10px] font-normal text-slate-500 dark:text-zinc-400">Total pago</span>
                      </td>
                      <td className="py-3 px-4 text-center">
                        {restanteAPagar === 0 ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 tabular-nums">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            <span>{diferencaPrevisto > 0 ? <>Economia: <CurrencyValue value={diferencaPrevisto} subtleCents={false} /></> : "Tudo quitado"}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs text-rose-600 dark:text-rose-400 font-medium tabular-nums">
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                            Falta: <CurrencyValue value={restanteAPagar} subtleCents={false} />
                          </span>
                        )}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          {/* ── 4. CHECKLIST INTERATIVO (ANTES DE SAIR VS ROTEIRO) ───────────── */}
          <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 space-y-5">
            
            {/* Cabeçalho da Seção de Notas & Status */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200/80 dark:border-white/[0.08] pb-4">
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-50">
                    Checklist e roteiro da viagem
                  </h3>
                  {isCompleted && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      Viagem concluída
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  Organize mala, documentos e programação horária de forma categorizada
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {/* Botão Concluir / Reabrir Viagem */}
                <button
                  type="button"
                  onClick={handleToggleProjectCompletion}
                  disabled={statusToggling}
                  className="px-3 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 transition-colors cursor-pointer flex items-center gap-1.5"
                  title={isCompleted ? "Reabrir projeto de viagem para planejamento" : "Marcar viagem como concluída"}
                >
                  {statusToggling ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : isCompleted ? (
                    <>
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reabrir viagem</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Concluir viagem</span>
                    </>
                  )}
                </button>

                {/* Botão Salvar Alterações */}
                <button
                  onClick={handleSaveNotes}
                  disabled={notesSaving}
                  className="px-3.5 py-2 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-medium disabled:opacity-60 flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  {notesSaving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : notesSavedSuccess ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-600" />
                      <span>Salvo</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-3.5 h-3.5" />
                      <span>Salvar alterações</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Checklist Dividido em 2 Colunas */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              
              {/* Coluna 1: Antes de Sair / Mala & Documentos */}
              <div className="p-4 rounded-lg bg-slate-50/70 dark:bg-zinc-950/50 border border-slate-200 dark:border-white/[0.08] space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-200/80 dark:border-white/[0.08]">
                  <div className="flex items-center gap-2">
                    <Luggage className="w-4 h-4 text-slate-500 dark:text-zinc-400" />
                    <div>
                      <h4 className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                        Antes de sair — mala e documentos
                      </h4>
                      <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                        Documentos, passagens, remédios, carregador, roupas
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-medium text-slate-600 dark:text-zinc-400 tabular-nums">
                    {beforeTasks.filter(t => Boolean(t.completed ?? t.done)).length}/{beforeTasks.length}
                  </span>
                </div>

                {/* Form Adicionar na Coluna 1 */}
                <form onSubmit={e => handleAddChecklistTask(e, "before")} className="flex gap-2">
                  <input
                    type="text"
                    value={newBeforeTaskText}
                    onChange={e => setNewBeforeTaskText(e.target.value)}
                    placeholder="Adicionar item (ex: RG/CNH, carregador portátil)..."
                    className="flex-1 rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300"
                  />
                  <button
                    type="submit"
                    className="px-3 py-2 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 font-medium text-xs rounded-md cursor-pointer flex items-center gap-1 shrink-0 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </form>

                {/* Lista da Coluna 1 */}
                <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                  {beforeTasks.length === 0 ? (
                    <div className="py-6 text-center border border-dashed border-slate-200 dark:border-white/[0.08] rounded-md bg-white/60 dark:bg-zinc-950/30">
                      <p className="text-xs text-slate-400 dark:text-zinc-500">
                        Nenhum item adicionado à mala ou documentos ainda.
                      </p>
                    </div>
                  ) : (
                    beforeTasks.map(task => {
                      const isTaskDone = Boolean(task.completed ?? task.done);
                      return (
                        <div
                          key={task.id}
                          className={`group flex items-center justify-between p-2.5 rounded-md border transition-colors ${
                            isTaskDone
                              ? "border-emerald-200/80 dark:border-emerald-500/20 bg-emerald-50/40 dark:bg-emerald-500/5"
                              : "bg-white dark:bg-zinc-900/80 border-slate-200 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/[0.14]"
                          }`}
                        >
                          <label
                            className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer select-none"
                            onClick={e => {
                              e.preventDefault();
                              handleToggleChecklistTask(task.id);
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={isTaskDone}
                              onChange={() => {}}
                              className="sr-only"
                            />
                            <div
                              className={`w-4 h-4 rounded-sm flex items-center justify-center transition-colors shrink-0 ${
                                isTaskDone
                                  ? "bg-emerald-600 text-white"
                                  : "border border-slate-300 dark:border-zinc-600 bg-white dark:bg-zinc-950"
                              }`}
                            >
                              {isTaskDone && <Check className="w-3 h-3 stroke-[3]" />}
                            </div>
                            <span
                              className={`text-xs font-medium break-words ${
                                isTaskDone
                                  ? "line-through text-emerald-700 dark:text-emerald-400"
                                  : "text-slate-800 dark:text-zinc-100"
                              }`}
                            >
                              {task.text}
                            </span>
                          </label>

                          <button
                            type="button"
                            onClick={() => handleDeleteChecklistTask(task.id)}
                            className="text-slate-400 dark:text-zinc-500 hover:text-rose-600 dark:hover:text-rose-400 p-1 rounded-md hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer shrink-0 ml-2"
                            title="Excluir item"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Coluna 2: Roteiro / Programação & Horários */}
              <div className="p-4 rounded-lg bg-slate-50/70 dark:bg-zinc-950/50 border border-slate-200 dark:border-white/[0.08] space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-200/80 dark:border-white/[0.08]">
                  <div className="flex items-center gap-2">
                    <Compass className="w-4 h-4 text-slate-500 dark:text-zinc-400" />
                    <div>
                      <h4 className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                        Roteiro — programação e horários
                      </h4>
                      <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                        Check-in, saída do ônibus, eventos e passeios
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-medium text-slate-600 dark:text-zinc-400 tabular-nums">
                    {duringTasks.filter(t => Boolean(t.completed ?? t.done)).length}/{duringTasks.length}
                  </span>
                </div>

                {/* Form Adicionar na Coluna 2 */}
                <form onSubmit={e => handleAddChecklistTask(e, "during")} className="flex gap-2">
                  <input
                    type="text"
                    value={newDuringTaskText}
                    onChange={e => setNewDuringTaskText(e.target.value)}
                    placeholder="Adicionar programação (ex: Check-in hotel 14h)..."
                    className="flex-1 rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300"
                  />
                  <button
                    type="submit"
                    className="px-3 py-2 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 font-medium text-xs rounded-md cursor-pointer flex items-center gap-1 shrink-0 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </form>

                {/* Lista da Coluna 2 */}
                <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                  {duringTasks.length === 0 ? (
                    <div className="py-6 text-center border border-dashed border-slate-200 dark:border-white/[0.08] rounded-md bg-white/60 dark:bg-zinc-950/30">
                      <p className="text-xs text-slate-400 dark:text-zinc-500">
                        Nenhum horário ou evento programado ainda.
                      </p>
                    </div>
                  ) : (
                    duringTasks.map(task => {
                      const isTaskDone = Boolean(task.completed ?? task.done);
                      return (
                        <div
                          key={task.id}
                          className={`group flex items-center justify-between p-2.5 rounded-md border transition-colors ${
                            isTaskDone
                              ? "border-emerald-200/80 dark:border-emerald-500/20 bg-emerald-50/40 dark:bg-emerald-500/5"
                              : "bg-white dark:bg-zinc-900/80 border-slate-200 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/[0.14]"
                          }`}
                        >
                          <label
                            className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer select-none"
                            onClick={e => {
                              e.preventDefault();
                              handleToggleChecklistTask(task.id);
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={isTaskDone}
                              onChange={() => {}}
                              className="sr-only"
                            />
                            <div
                              className={`w-4 h-4 rounded-sm flex items-center justify-center transition-colors shrink-0 ${
                                isTaskDone
                                  ? "bg-emerald-600 text-white"
                                  : "border border-slate-300 dark:border-zinc-600 bg-white dark:bg-zinc-950"
                              }`}
                            >
                              {isTaskDone && <Check className="w-3 h-3 stroke-[3]" />}
                            </div>
                            <span
                              className={`text-xs font-medium break-words ${
                                isTaskDone
                                  ? "line-through text-emerald-700 dark:text-emerald-400"
                                  : "text-slate-800 dark:text-zinc-100"
                              }`}
                            >
                              {task.text}
                            </span>
                          </label>

                          <button
                            type="button"
                            onClick={() => handleDeleteChecklistTask(task.id)}
                            className="text-slate-400 dark:text-zinc-500 hover:text-rose-600 dark:hover:text-rose-400 p-1 rounded-md hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer shrink-0 ml-2"
                            title="Excluir item"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

            </div>

            {/* Linha Divisória */}
            <div className="border-t border-slate-200/80 dark:border-white/[0.08]" />

            {/* Área de Roteiro e Observações Gerais */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-900 dark:text-zinc-100 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500" />
                Observações do roteiro e vouchers
              </label>
              <textarea
                rows={4}
                value={editNotes}
                onChange={e => setEditNotes(e.target.value)}
                placeholder="Digite aqui observações do roteiro, horários de voo, códigos de reserva, dicas de passeios ou lembretes importantes..."
                className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] p-3.5 text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 transition-colors leading-relaxed"
              />
            </div>

          </div>

        </div>
      )}

      {/* ── MODAL ADICIONAR DESPESA ─────────────────────────────────────────── */}
      {isNewItemModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-zinc-900 rounded-t-2xl sm:rounded-xl border border-slate-200 dark:border-white/[0.1] w-full max-w-md p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 space-y-5 text-slate-900 dark:text-zinc-100 max-h-[92vh] overflow-y-auto">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mt-1 sm:hidden" />
            <div className="flex justify-between items-center pb-3 border-b border-slate-200 dark:border-white/[0.08]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-50">Adicionar despesa</h3>
              <button 
                onClick={() => setIsNewItemModalOpen(false)} 
                className="text-slate-400 dark:text-zinc-500 hover:text-slate-700 dark:hover:text-zinc-200 p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddItem} className="space-y-4">
              {/* Categoria */}
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                  Categoria
                </label>
                <select
                  value={newItemCategory}
                  onChange={e => setNewItemCategory(e.target.value)}
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 cursor-pointer"
                >
                  <option value="Hospedagem">Hospedagem</option>
                  <option value="Transporte">Transporte</option>
                  <option value="Ingressos / Eventos">Ingressos / Eventos</option>
                  <option value="Gastos no Local">Gastos no Local</option>
                  <option value="Outros Gastos">Outros Gastos</option>
                </select>
              </div>

              {/* Descrição */}
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                  Descrição do item
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={newItemDesc}
                  onChange={e => setNewItemDesc(e.target.value)}
                  placeholder="Ex: Hotel Ibis, Passagem aérea, Ingresso VIP..."
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300"
                />
              </div>

              {/* Valor Estimado */}
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                  Valor estimado (R$)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={newItemEstimated}
                  onChange={e => setNewItemEstimated(e.target.value.replace(/[^0-9.,]/g, ""))}
                  placeholder="0,00"
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300"
                />
              </div>

              {/* Anotações / Link */}
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                  Anotações / link (opcional)
                </label>
                <input
                  type="text"
                  value={newItemNotes}
                  onChange={e => setNewItemNotes(e.target.value)}
                  placeholder="Link da reserva, observação ou código..."
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300"
                />
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsNewItemModalOpen(false)}
                  className="flex-1 py-2.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 text-xs font-medium transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isAddingItem}
                  className="flex-1 py-2.5 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-medium disabled:opacity-60 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  {isAddingItem ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5" />
                      <span>Adicionar despesa</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL EDITAR DESPESA ───────────────────────────────────────────── */}
      {editingItem && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-zinc-900 rounded-t-2xl sm:rounded-xl border border-slate-200 dark:border-white/[0.1] w-full max-w-md p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 space-y-5 text-slate-900 dark:text-zinc-100 max-h-[92vh] overflow-y-auto">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mt-1 sm:hidden" />
            <div className="flex justify-between items-center pb-3 border-b border-slate-200 dark:border-white/[0.08]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-50">Editar despesa</h3>
              <button 
                onClick={() => setEditingItem(null)} 
                className="text-slate-400 dark:text-zinc-500 hover:text-slate-700 dark:hover:text-zinc-200 p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveItemEdit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                  Categoria
                </label>
                <select
                  value={editItemCategory}
                  onChange={e => setEditItemCategory(e.target.value)}
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 cursor-pointer"
                >
                  <option value="Hospedagem">Hospedagem</option>
                  <option value="Transporte">Transporte</option>
                  <option value="Ingressos / Eventos">Ingressos / Eventos</option>
                  <option value="Gastos no Local">Gastos no Local</option>
                  <option value="Outros Gastos">Outros Gastos</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                  Descrição
                </label>
                <input
                  type="text"
                  required
                  value={editItemDesc}
                  onChange={e => setEditItemDesc(e.target.value)}
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                    Valor estimado (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    value={editItemEstimated}
                    onChange={e => setEditItemEstimated(e.target.value.replace(/[^0-9.,]/g, ""))}
                    placeholder="0,00"
                    className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-semibold tabular-nums text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                    Valor pago (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={editItemPaidAmount}
                    onChange={e => {
                      const valStr = e.target.value.replace(/[^0-9.,]/g, "");
                      setEditItemPaidAmount(valStr);
                      const parsed = parseCurrencyInput(valStr);
                      if (parsed > 0) {
                        setEditItemPaid(true);
                      }
                    }}
                    placeholder="0,00"
                    className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-semibold tabular-nums text-emerald-600 dark:text-emerald-400 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300"
                  />
                </div>
              </div>

              {/* Status de Pago */}
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="editItemPaidCheckbox"
                  checked={editItemPaid}
                  onChange={e => {
                    const checked = e.target.checked;
                    setEditItemPaid(checked);
                    if (checked) {
                      const parsed = parseCurrencyInput(editItemPaidAmount);
                      if (parsed <= 0) {
                        setEditItemPaidAmount(String(editItemEstimated));
                      }
                    } else {
                      setEditItemPaidAmount("");
                    }
                  }}
                  className="rounded border-slate-300 dark:border-zinc-700 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                />
                <label htmlFor="editItemPaidCheckbox" className="text-xs font-medium text-slate-700 dark:text-zinc-300 cursor-pointer select-none">
                  Marcar como pago (quitado)
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                  Anotações / link
                </label>
                <input
                  type="text"
                  value={editItemNotes}
                  onChange={e => setEditItemNotes(e.target.value)}
                  placeholder="Link da reserva ou observação..."
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300"
                />
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="flex-1 py-2.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 text-xs font-medium transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Salvar alterações</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL NOVO PROJETO ─────────────────────────────────────────────── */}
      {isNewProjectModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-zinc-900 rounded-t-2xl sm:rounded-xl border border-slate-200 dark:border-white/[0.1] w-full max-w-md p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 space-y-5 text-slate-900 dark:text-zinc-100 max-h-[92vh] overflow-y-auto">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mt-1 sm:hidden" />
            <div className="flex justify-between items-center pb-3 border-b border-slate-200 dark:border-white/[0.08]">
              <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-50">Novo projeto de viagem</h3>
              <button
                onClick={() => setIsNewProjectModalOpen(false)}
                className="text-slate-400 dark:text-zinc-500 hover:text-slate-700 dark:hover:text-zinc-200 p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateProject} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                  Nome do projeto / viagem
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={newProjectTitle}
                  onChange={e => setNewProjectTitle(e.target.value)}
                  placeholder="Ex: Viagem Imagine Legend, Férias de Verão"
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                    Data de início
                  </label>
                  <input
                    type="date"
                    value={newProjectStartDate}
                    onChange={e => setNewProjectStartDate(e.target.value)}
                    className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 [color-scheme:light] dark:[color-scheme:dark]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                    Data de fim
                  </label>
                  <input
                    type="date"
                    value={newProjectEndDate}
                    onChange={e => setNewProjectEndDate(e.target.value)}
                    className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 [color-scheme:light] dark:[color-scheme:dark]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                  Status inicial
                </label>
                <select
                  value={newProjectStatus}
                  onChange={e => setNewProjectStatus(e.target.value)}
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-300 cursor-pointer"
                >
                  <option value="Em Planejamento">Em planejamento</option>
                  <option value="Confirmado">Confirmado</option>
                  <option value="Concluído">Concluído</option>
                </select>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsNewProjectModalOpen(false)}
                  className="flex-1 py-2.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 text-xs font-medium transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-medium cursor-pointer transition-colors"
                >
                  Criar projeto
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL DE CONVERSÃO EM DESPESA (LANÇAR COM DÉBITO AUTOMÁTICO) ─── */}
      <ConvertToExpenseModal
        isOpen={!!convertModalItem}
        onClose={() => setConvertModalItem(null)}
        onSuccess={() => loadData()}
        item={convertModalItem}
      />

    </div>
  );
}
