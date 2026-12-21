"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  LayoutDashboard, Landmark, TrendingUp, Coins, Dice5, Plus, Pencil, Trash2,
  RefreshCw, Sparkles, ArrowUpRight, ArrowDownRight, Wallet, LineChart, ShieldCheck,
  X, DollarSign, PieChart, Layers, ArrowRightLeft, History, FileText, CheckCircle2, AlertCircle,
  ChevronDown, ChevronRight, ChevronUp, Tag, CornerDownRight, GitCommit, Briefcase,
  Search, Check, ArrowUpDown
} from "lucide-react";
import { PeriodHeader } from "@/components/period-header";
import { usePeriod } from "@/components/period-context";
import { usePrivacyMode } from "@/components/privacy-context";
import { useTheme } from "@/components/theme-context";
import { useModal } from "@/components/ui/custom-dialog-provider";
import { MetricKpiCard } from "@/components/metric-kpi-card";
import { CurrencyValue } from "@/components/currency-value";
import {
  PieChart as RechartsPieChart, Pie, Cell, Tooltip as RechartsTooltip, Legend as RechartsLegend, ResponsiveContainer,
  BarChart, Bar, XAxis, YAxis, CartesianGrid, AreaChart, Area, Line, ReferenceLine
} from "recharts";
import {
  getInvestmentsData, createInvestmentAction, updateInvestmentAction, updateInvestmentBrutoAction, deleteInvestmentAction, toggleInvestmentStatusAction, InvestmentItem,
  getVariableAssetsData, createVariableAssetAction, addVariableTransactionAction, updateVariableAssetCotacaoAction, updateFullVariableAssetAction, updateVariableTransactionAction, deleteVariableTransactionAction, deleteVariableAssetAction, toggleVariableAssetStatusAction, VariableAssetItem,
  getCryptoAssetsData, createCryptoAssetAction, addCryptoTransactionAction, updateCryptoAssetCotacaoAction, refreshCryptoQuotesBrlAction, updateFullCryptoAssetAction, updateCryptoTransactionAction, deleteCryptoTransactionAction, deleteCryptoAssetAction, CryptoAssetItem,
  getBettingAccountsData, createBettingAccountAction, addBettingTransactionAction, updateBettingAccountDetailsAction, deleteBettingAccountAction, deleteBettingTransactionAction, updateBettingTransactionAction, BettingAccountItem, BettingMovementTipo,
  getOtherInvestmentsData, createOtherInvestmentAction, updateOtherInvestmentAction, deleteOtherInvestmentAction, OtherInvestmentItem,
  getConsolidatedInvestmentsOverview, getMonthlyNetWorthEvolution,
  createQuickInvestmentAporteAction, getWalletsAction
} from "@/lib/actions";

// ── Parsers decimais PT-BR (aceita "1.250,50", "1250,50", "1250.50", "-50,25") ──
function parsePtBrNumber(raw: string | number | null | undefined): number {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : NaN;
  if (!raw) return NaN;
  const cleaned = String(raw).trim().replace(/\s+/g, "").replace(/[R$]/g, "");
  if (!cleaned || cleaned === "-") return NaN;
  if (cleaned.includes(",") && cleaned.includes(".")) {
    return Number(cleaned.replace(/\./g, "").replace(",", "."));
  }
  if (cleaned.includes(",")) {
    return Number(cleaned.replace(",", "."));
  }
  return Number(cleaned);
}

function sanitizeDecimalInput(raw: string, allowNegative = false): string {
  return allowNegative ? raw.replace(/[^0-9,.\-]/g, "") : raw.replace(/[^0-9,.]/g, "");
}

function numToInputStr(v: number | string | null | undefined): string {
  if (v === "" || v === null || v === undefined) return "";
  if (typeof v === "number") return Number.isFinite(v) ? String(v).replace(".", ",") : "";
  return v;
}

export default function InvestimentosPage() {
  const { showAlert, showConfirm } = useModal();
  const { selectedMonth, selectedYear } = usePeriod();
  const { isPrivate } = usePrivacyMode();
  const { theme } = useTheme();
  const [currentTab, setCurrentTab] = useState<"visao-geral" | "renda-fixa" | "renda-variavel" | "cripto" | "apostas" | "outros">("visao-geral");

  const brl = (v: number) => {
    if (isPrivate) return "R$ •••••";
    if (v === undefined || v === null || isNaN(v)) return "R$ 0,00";
    const absStr = Math.abs(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    return v < 0 ? `-${absStr}` : absStr;
  };

  // Formata quantidade de cripto: remove zeros desnecessários, máx 8 casas decimais
  const formatCryptoQty = (v: number): string => {
    if (isPrivate) return "•••••";
    if (v === 0) return "0";
    // Usa até 8 casas, remove zeros à direita
    const s = v.toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 8 });
    return s;
  };

  // Loaders & Data States
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<any>(null);
  const [netWorthEvolution, setNetWorthEvolution] = useState<any[]>([]);
  const [wallets, setWallets] = useState<any[]>([]);
  const [rendaFixaData, setRendaFixaData] = useState<{ investimentos: InvestmentItem[]; resumo: any; destaques: any } | null>(null);
  const [rendaVariavelData, setRendaVariavelData] = useState<VariableAssetItem[]>([]);
  const [criptoData, setCriptoData] = useState<CryptoAssetItem[]>([]);
  const [apostasData, setApostasData] = useState<BettingAccountItem[]>([]);
  const [outrosData, setOutrosData] = useState<OtherInvestmentItem[]>([]);

  // Filtro de Status, Busca e Ordenação por aba
  const [filterRvStatus, setFilterRvStatus] = useState<"ABERTO" | "ENCERRADO" | "TODOS">("ABERTO");
  const [filterCryptoStatus, setFilterCryptoStatus] = useState<"ABERTO" | "ENCERRADO" | "TODOS">("ABERTO");
  const [tabSearch, setTabSearch] = useState("");
  const [tabSort, setTabSort] = useState<"alpha" | "value-desc" | "profit-desc" | "profit-asc">("value-desc");

  // Edição rápida inline de Bruto Atual (RF) / Cotação Atual (RV & Cripto)
  const [inlineEdit, setInlineEdit] = useState<{ kind: "rf" | "rv" | "crypto"; id: string; value: string } | null>(null);
  const [inlineSaving, setInlineSaving] = useState(false);
  const [refreshingCrypto, setRefreshingCrypto] = useState(false);

  // Estado de Acordeão / Submenu Expansível
  const [expandedAssetIds, setExpandedAssetIds] = useState<string[]>([]);
  const [expandedCryptoIds, setExpandedCryptoIds] = useState<string[]>([]);
  const [expandedBetIds, setExpandedBetIds] = useState<string[]>([]);

  const toggleAssetExpand = (id: string) => {
    setExpandedAssetIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const toggleCryptoExpand = (id: string) => {
    setExpandedCryptoIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const toggleBetExpand = (id: string) => {
    setExpandedBetIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  // Modais State
  const [activeModal, setActiveModal] = useState<
    "rf-create" | "rf-edit" | "rf-delete" |
    "rv-create" | "rv-tx" | "rv-edit-asset" | "rv-tx-edit" | "rv-delete" |
    "crypto-create" | "crypto-tx" | "crypto-edit-asset" | "crypto-tx-edit" | "crypto-delete" |
    "bet-create" | "bet-tx" | "bet-tx-edit" | "bet-edit" | "bet-delete" |
    "outro-create" | "outro-edit" | "outro-delete" | "quick-aporte" | null
  >(null);

  // Estados do Modal de Novo Aporte Rápido / Investimento
  const [quickClasse, setQuickClasse] = useState<"RENDA_FIXA" | "RENDA_VARIAVEL" | "CRIPTO" | "APOSTAS" | "OUTROS">("RENDA_FIXA");
  const [quickTitulo, setQuickTitulo] = useState("");
  const [quickValor, setQuickValor] = useState<string>("");
  const [quickData, setQuickData] = useState("");
  const [quickWalletId, setQuickWalletId] = useState("");
  const [quickRfCategoria, setQuickRfCategoria] = useState("CDB");
  const [quickRvCategoria, setQuickRvCategoria] = useState("Ação");
  const [quickRvQuantidade, setQuickRvQuantidade] = useState<string>("");
  const [quickCryptoToken, setQuickCryptoToken] = useState("");

  const [saving, setSaving] = useState(false);

  // Selected item states
  const [selectedRf, setSelectedRf] = useState<InvestmentItem | null>(null);
  const [selectedRv, setSelectedRv] = useState<VariableAssetItem | null>(null);
  const [selectedCrypto, setSelectedCrypto] = useState<CryptoAssetItem | null>(null);
  const [selectedTx, setSelectedTx] = useState<any | null>(null);
  const [selectedBet, setSelectedBet] = useState<BettingAccountItem | null>(null);
  const [selectedOutro, setSelectedOutro] = useState<OtherInvestmentItem | null>(null);

  // Form Fields - Renda Fixa
  const [rfTitulo, setRfTitulo] = useState("");
  const [rfCategoria, setRfCategoria] = useState("CDB");
  const [rfDataInicial, setRfDataInicial] = useState("");
  const [rfValorInvestido, setRfValorInvestido] = useState<string>("");
  const [rfValorBruto, setRfValorBruto] = useState<string>("");
  const [rfTaxas, setRfTaxas] = useState<string>("");
  const [rfImposto, setRfImposto] = useState<string>("");

  // Form Fields - Renda Variável (Ativo / Ciclo)
  const [rvTitulo, setRvTitulo] = useState("");
  const [rvCategoria, setRvCategoria] = useState("Ação");
  const [rvCotacaoAtual, setRvCotacaoAtual] = useState<string>("");
  const [rvQtdInicial, setRvQtdInicial] = useState<string>("");
  const [rvPrecoInicial, setRvPrecoInicial] = useState<string>("");
  const [rvDividendos, setRvDividendos] = useState<string>("");
  const [rvStatus, setRvStatus] = useState<"ABERTO" | "ENCERRADO">("ABERTO");
  const [rvDestinoMode, setRvDestinoMode] = useState<"NOVO_CICLO" | "ADICIONAR_EXISTENTE">("NOVO_CICLO");

  // Form Fields - RV Transação
  const [rvTxTipo, setRvTxTipo] = useState<"COMPRA" | "VENDA">("COMPRA");
  const [rvTxData, setRvTxData] = useState("");
  const [rvTxQtd, setRvTxQtd] = useState<string>("");
  const [rvTxPreco, setRvTxPreco] = useState<string>("");
  const [rvTxTaxas, setRvTxTaxas] = useState<string>("");
  const [rvTxLoteOrigemId, setRvTxLoteOrigemId] = useState<string>("");

  // Form Fields - Cripto (Ciclo & Transações)
  const [cryptoToken, setCryptoToken] = useState("");
  const [cryptoNome, setCryptoNome] = useState("");
  const [cryptoCotacao, setCryptoCotacao] = useState<string>("");
  const [cryptoQtdInicial, setCryptoQtdInicial] = useState<string>("");
  const [cryptoPrecoInicial, setCryptoPrecoInicial] = useState<string>("");
  const [cryptoStatus, setCryptoStatus] = useState<"ABERTO" | "ENCERRADO">("ABERTO");
  const [cryptoDestinoMode, setCryptoDestinoMode] = useState<"NOVO_CICLO" | "ADICIONAR_EXISTENTE">("NOVO_CICLO");
  // Edit-only states (override para qtd e custo total do ciclo cripto)
  const [cryptoQtdEdit, setCryptoQtdEdit] = useState<string>("");
  const [cryptoCustoTotalEdit, setCryptoCustoTotalEdit] = useState<string>("");

  // Form Fields - Cripto Transação
  const [cryptoTxTipo, setCryptoTxTipo] = useState<"COMPRA" | "VENDA">("COMPRA");
  const [cryptoTxData, setCryptoTxData] = useState("");
  const [cryptoTxQtd, setCryptoTxQtd] = useState<string>("");
  const [cryptoTxPreco, setCryptoTxPreco] = useState<string>("");
  const [cryptoTxTaxas, setCryptoTxTaxas] = useState<string>("");
  const [cryptoTxLoteOrigemId, setCryptoTxLoteOrigemId] = useState<string>("");

  // Form Fields - Apostas / Bancas
  const [betPlataforma, setBetPlataforma] = useState("");
  const [betBancaInicial, setBetBancaInicial] = useState<string>("");
  const [betLucroAtual, setBetLucroAtual] = useState<string>("");
  const [betDataInicial, setBetDataInicial] = useState("");

  // Form Fields - Apostas Movimentação
  const [betTxTipo, setBetTxTipo] = useState<BettingMovementTipo>("LUCRO");
  const [betTxValor, setBetTxValor] = useState<string>("");
  const [betTxData, setBetTxData] = useState("");
  // Edit state for individual bet transactions
  const [selectedBetTx, setSelectedBetTx] = useState<any | null>(null);
  const [betTxEditTipo, setBetTxEditTipo] = useState<BettingMovementTipo>("LUCRO");
  const [betTxEditValor, setBetTxEditValor] = useState<string>("");
  const [betTxEditData, setBetTxEditData] = useState("");

  // Form Fields - Outros Investimentos
  const [outroNome, setOutroNome] = useState("");
  const [outroData, setOutroData] = useState("");
  const [outroTotalInvestido, setOutroTotalInvestido] = useState<string>("");
  const [outroTaxaImposto, setOutroTaxaImposto] = useState<string>("");
  const [outroTotalSaque, setOutroTotalSaque] = useState<string>("");

  // Load All Data Reativo ao Período
  const loadAllData = async (m?: number, y?: number) => {
    const monthToUse = m ?? selectedMonth;
    const yearToUse = y ?? selectedYear;
    setLoading(true);
    try {
      const [ov, nw, rf, rv, cr, bet, out, wl] = await Promise.all([
        getConsolidatedInvestmentsOverview(monthToUse, yearToUse),
        getMonthlyNetWorthEvolution(yearToUse),
        getInvestmentsData(monthToUse, yearToUse),
        getVariableAssetsData(monthToUse, yearToUse),
        getCryptoAssetsData(monthToUse, yearToUse),
        getBettingAccountsData(monthToUse, yearToUse),
        getOtherInvestmentsData(monthToUse, yearToUse),
        getWalletsAction()
      ]);
      setOverview(ov);
      setNetWorthEvolution(nw);
      setRendaFixaData(rf);
      setRendaVariavelData(rv);
      setCriptoData(cr);
      setApostasData(bet);
      setOutrosData(out);
      setWallets(wl || []);

      if (selectedRv) {
        const updated = rv.find(a => a.id === selectedRv.id);
        if (updated) setSelectedRv(updated);
      }
      if (selectedCrypto) {
        const updatedC = cr.find(c => c.id === selectedCrypto.id);
        if (updatedC) setSelectedCrypto(updatedC);
      }
      if (selectedOutro) {
        const updatedO = out.find(o => o.id === selectedOutro.id);
        if (updatedO) setSelectedOutro(updatedO);
      }
    } catch (err) {
      console.error("Erro ao carregar módulo de investimentos:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAllData(selectedMonth, selectedYear);
  }, [selectedMonth, selectedYear]);

  const formatDateDisplay = (dateStr: string) => {
    const parts = dateStr.split("-");
    if (parts.length !== 3) return dateStr;
    const [year, month, day] = parts;
    return `${day}/${month}/${year}`;
  };

  // Tickers já existentes na carteira para autocompletar
  const existingTickers = Array.from(new Set(rendaVariavelData.map(a => a.titulo.toUpperCase())));
  const existingOpenCycle = rendaVariavelData.find(
    a => a.titulo.toUpperCase() === rvTitulo.trim().toUpperCase() && a.status === "ABERTO"
  );

  const existingCryptoTokens = Array.from(new Set(criptoData.map(c => c.token.toUpperCase())));
  const existingCryptoOpenCycle = criptoData.find(
    c => c.token.toUpperCase() === cryptoToken.trim().toUpperCase() && c.status === "ABERTO"
  );

  // Handlers de Edição Rápida Inline & Cotações Cripto
  const handleSaveInlineEdit = async () => {
    if (!inlineEdit) return;
    const parsed = parsePtBrNumber(inlineEdit.value);
    if (!Number.isFinite(parsed) || parsed < 0 || (inlineEdit.kind !== "rf" && parsed <= 0)) {
      showAlert("Informe um valor numérico válido.", { variant: "warning" });
      return;
    }
    setInlineSaving(true);
    try {
      if (inlineEdit.kind === "rf") {
        await updateInvestmentBrutoAction(inlineEdit.id, parsed);
      } else if (inlineEdit.kind === "rv") {
        await updateVariableAssetCotacaoAction(inlineEdit.id, parsed);
      } else if (inlineEdit.kind === "crypto") {
        await updateCryptoAssetCotacaoAction(inlineEdit.id, parsed);
      }
      setInlineEdit(null);
      await loadAllData();
    } catch (err: any) {
      showAlert(err?.message || "Erro ao atualizar valor.", { variant: "error" });
    } finally {
      setInlineSaving(false);
    }
  };

  const handleRefreshCryptoQuotes = async () => {
    setRefreshingCrypto(true);
    try {
      const res = await refreshCryptoQuotesBrlAction();
      if (!res.success) {
        showAlert(res.error || "Não foi possível atualizar cotações.", { variant: "error" });
        return;
      }
      await loadAllData();
      if (res.updatedCount === 0 && res.skippedTokens.length === 0) {
        showAlert("Nenhum ciclo cripto aberto para atualizar.", { variant: "info" });
      } else if (res.skippedTokens.length > 0) {
        showAlert(
          `${res.updatedCount} ciclo(s) atualizado(s) em BRL. Não encontrados automaticamente: ${res.skippedTokens.join(", ")}.`,
          { variant: res.updatedCount > 0 ? "success" : "warning" }
        );
      } else {
        showAlert(`${res.updatedCount} ciclo(s) cripto atualizado(s) com a cotação atual em BRL!`, {
          variant: "success",
        });
      }
    } catch (err: any) {
      showAlert(err?.message || "Erro ao consultar cotações.", { variant: "error" });
    } finally {
      setRefreshingCrypto(false);
    }
  };

  // Helpers limpos para abrir modais de criação com campos sempre zerados
  const openCreateRfModal = () => {
    setRfTitulo("");
    setRfCategoria("CDB");
    setRfDataInicial(new Date().toISOString().split("T")[0]);
    setRfValorInvestido("");
    setRfValorBruto("");
    setRfTaxas("");
    setRfImposto("");
    setSelectedRf(null);
    setActiveModal("rf-create");
  };

  const openCreateRvModal = () => {
    setRvTitulo("");
    setRvCategoria("Ação");
    setRvCotacaoAtual("");
    setRvQtdInicial("");
    setRvPrecoInicial("");
    setRvDestinoMode("NOVO_CICLO");
    setSelectedRv(null);
    setActiveModal("rv-create");
  };

  const openCreateCryptoModal = () => {
    setCryptoToken("");
    setCryptoNome("");
    setCryptoCotacao("");
    setCryptoQtdInicial("");
    setCryptoPrecoInicial("");
    setCryptoDestinoMode("NOVO_CICLO");
    setSelectedCrypto(null);
    setActiveModal("crypto-create");
  };

  const openCreateBetModal = () => {
    setBetPlataforma("");
    setBetBancaInicial("");
    setBetLucroAtual("0");
    setBetDataInicial(new Date().toISOString().split("T")[0]);
    setSelectedBet(null);
    setActiveModal("bet-create");
  };

  // Handlers - Renda Fixa
  const handleSaveRf = async (e: React.FormEvent) => {
    e.preventDefault();
    const invNum = parsePtBrNumber(rfValorInvestido);
    const brutoNum = parsePtBrNumber(rfValorBruto);
    const taxasNum = rfTaxas.trim() === "" ? 0 : parsePtBrNumber(rfTaxas);
    const impostoNum = rfImposto.trim() === "" ? 0 : parsePtBrNumber(rfImposto);
    if (!rfTitulo || !Number.isFinite(invNum) || !Number.isFinite(brutoNum) || !rfDataInicial) {
      showAlert("Preencha título, data e valores válidos.", { variant: "warning" });
      return;
    }
    setSaving(true);
    try {
      const payload = {
        titulo: rfTitulo,
        categoria: rfCategoria,
        data_inicial: rfDataInicial,
        valor_investido: invNum,
        valor_atual_bruto: brutoNum,
        taxas_acumuladas: Number.isFinite(taxasNum) ? taxasNum : 0,
        imposto_estimado: Number.isFinite(impostoNum) ? impostoNum : 0
      };

      if (activeModal === "rf-create") {
        await createInvestmentAction(payload);
      } else if (activeModal === "rf-edit" && selectedRf) {
        await updateInvestmentAction(selectedRf.id, { ...payload, status: selectedRf.status });
      }

      await loadAllData();
      setActiveModal(null);
    } catch (err) {
      console.error(err);
      showAlert("Erro ao salvar Renda Fixa.", { variant: "error" });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRf = async () => {
    if (!selectedRf) return;
    const rfId = selectedRf.id;
    setSaving(true);
    try {
      setRendaFixaData(prev => prev ? { ...prev, investimentos: prev.investimentos.filter(rf => rf.id !== rfId) } : null);
      setActiveModal(null);
      await deleteInvestmentAction(rfId);
      await loadAllData();
      showAlert("Investimento excluído com sucesso!", { variant: "success" });
    } catch (err: any) {
      console.error(err);
      showAlert(err?.message || "Erro ao excluir investimento.", { variant: "error" });
      await loadAllData();
    } finally {
      setSaving(false);
      setSelectedRf(null);
    }
  };

  // Handlers - Renda Variável
  const handleSaveRvAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    const cotNum = parsePtBrNumber(rvCotacaoAtual);
    const qtdNum = parsePtBrNumber(rvQtdInicial);
    const precoNum = parsePtBrNumber(rvPrecoInicial);
    if (!rvTitulo || !Number.isFinite(cotNum) || cotNum <= 0) {
      showAlert("Informe o ticker e uma cotação válida.", { variant: "warning" });
      return;
    }
    if (!Number.isFinite(qtdNum) || qtdNum <= 0 || !Number.isFinite(precoNum) || precoNum <= 0) {
      showAlert("Por favor, informe a quantidade e o preço pago por cota do lote inicial.", { variant: "warning" });
      return;
    }

    setSaving(true);
    try {
      const cleanTicker = rvTitulo.trim().toUpperCase();
      const existingOpen = rendaVariavelData.find(a => a.titulo.toUpperCase() === cleanTicker && a.status === "ABERTO");

      if (existingOpen && rvDestinoMode === "ADICIONAR_EXISTENTE") {
        await addVariableTransactionAction(existingOpen.id, {
          tipo: "COMPRA",
          data: new Date().toISOString().split("T")[0],
          quantidade: qtdNum,
          precoUnitario: precoNum,
          taxas: 0
        });
        await updateVariableAssetCotacaoAction(existingOpen.id, cotNum);
      } else {
        await createVariableAssetAction({
          titulo: cleanTicker,
          categoria: rvCategoria,
          cotacaoAtual: cotNum,
          quantidadeInicial: qtdNum,
          precoInicial: precoNum,
          dataInicial: new Date().toISOString().split("T")[0]
        });
      }

      await loadAllData();
      setActiveModal(null);
    } catch (err) {
      console.error(err);
      showAlert("Erro ao salvar operação.", { variant: "error" });
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateFullRvAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    const cotNum = parsePtBrNumber(rvCotacaoAtual);
    const divNum = rvDividendos.trim() === "" ? 0 : parsePtBrNumber(rvDividendos);
    if (!selectedRv || !rvTitulo || !Number.isFinite(cotNum) || cotNum <= 0) return;
    setSaving(true);
    try {
      await updateFullVariableAssetAction(selectedRv.id, {
        titulo: rvTitulo,
        categoria: rvCategoria,
        cotacaoAtual: cotNum,
        dividendosRecebidos: Number.isFinite(divNum) ? divNum : 0,
        status: rvStatus
      });
      await loadAllData();
      setActiveModal(null);
    } catch (err) {
      console.error(err);
      showAlert("Erro ao atualizar ciclo.", { variant: "error" });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRvTx = async (e: React.FormEvent) => {
    e.preventDefault();
    const qtdNum = parsePtBrNumber(rvTxQtd);
    const precoNum = parsePtBrNumber(rvTxPreco);
    const taxasNum = rvTxTaxas.trim() === "" ? 0 : parsePtBrNumber(rvTxTaxas);
    if (!selectedRv || !Number.isFinite(qtdNum) || qtdNum <= 0 || !Number.isFinite(precoNum) || precoNum <= 0 || !rvTxData) {
      showAlert("Informe quantidade, preço unitário e data válidos.", { variant: "warning" });
      return;
    }

    if (rvTxTipo === "VENDA" && qtdNum > selectedRv.quantidadeCotas) {
      showAlert(`Atenção: Você está tentando vender ${qtdNum} cotas, mas o ciclo selecionado (${selectedRv.titulo}) possui apenas ${selectedRv.quantidadeCotas} cotas disponíveis.`, { variant: "warning" });
      return;
    }

    setSaving(true);
    try {
      const payloadData = {
        tipo: rvTxTipo,
        data: rvTxData,
        quantidade: qtdNum,
        precoUnitario: precoNum,
        taxas: Number.isFinite(taxasNum) ? taxasNum : 0,
        loteOrigemId: rvTxTipo === "VENDA" && rvTxLoteOrigemId ? rvTxLoteOrigemId : undefined
      };

      if (activeModal === "rv-tx-edit" && selectedTx) {
        await updateVariableTransactionAction(selectedTx.id, payloadData);
      } else {
        await addVariableTransactionAction(selectedRv.id, payloadData);
      }

      await loadAllData();

      if (rvTxTipo === "VENDA" && qtdNum >= selectedRv.quantidadeCotas) {
        showAlert(`Venda registrada com sucesso! Como a quantidade vendida (${qtdNum}) zerou a posição do ciclo ${selectedRv.titulo}, o ciclo foi automaticamente ENCERRADO.`, { variant: "success", title: "Ciclo Encerrado" });
      }

      setActiveModal(null);
    } catch (err) {
      console.error(err);
      showAlert("Erro ao salvar ordem.", { variant: "error" });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRvTx = async (txId: string) => {
    const confirmed = await showConfirm("Tem certeza que deseja apagar esta ordem do histórico?", {
      title: "Apagar Ordem",
      variant: "danger",
      confirmText: "Apagar",
    });
    if (!confirmed) return;
    try {
      await deleteVariableTransactionAction(txId);
      await loadAllData();
    } catch (err) {
      console.error(err);
      showAlert("Erro ao apagar ordem.", { variant: "error" });
    }
  };

  const handleToggleRvStatus = async (asset: VariableAssetItem) => {
    try {
      await toggleVariableAssetStatusAction(asset.id, asset.status);
      await loadAllData();
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteRv = async () => {
    if (!selectedRv) return;
    const rvId = selectedRv.id;
    setSaving(true);
    try {
      setRendaVariavelData(prev => prev.filter(rv => rv.id !== rvId));
      setActiveModal(null);
      await deleteVariableAssetAction(rvId);
      await loadAllData();
      showAlert("Ciclo de renda variável excluído com sucesso!", { variant: "success" });
    } catch (err: any) {
      console.error(err);
      showAlert(err?.message || "Erro ao excluir ciclo.", { variant: "error" });
      await loadAllData();
    } finally {
      setSaving(false);
      setSelectedRv(null);
    }
  };

  // Handlers - Criptomoedas (Ciclos & Ordens)
  const handleSaveCryptoAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    const cotNum = parsePtBrNumber(cryptoCotacao);
    const qtdNum = parsePtBrNumber(cryptoQtdInicial);
    const precoNum = parsePtBrNumber(cryptoPrecoInicial);
    if (!cryptoToken || !cryptoNome || !Number.isFinite(cotNum) || cotNum <= 0) {
      showAlert("Informe o token, nome e cotação válida.", { variant: "warning" });
      return;
    }
    if (!Number.isFinite(qtdNum) || qtdNum <= 0 || !Number.isFinite(precoNum) || precoNum <= 0) {
      showAlert("Por favor, informe a quantidade de moedas e o preço unitário pago no aporte inicial.", { variant: "warning" });
      return;
    }

    setSaving(true);
    try {
      const cleanToken = cryptoToken.trim().toUpperCase();
      const existingOpen = criptoData.find(c => c.token.toUpperCase() === cleanToken && c.status === "ABERTO");

      if (existingOpen && cryptoDestinoMode === "ADICIONAR_EXISTENTE") {
        await addCryptoTransactionAction(existingOpen.id, {
          tipo: "COMPRA",
          data: new Date().toISOString().split("T")[0],
          quantidade: qtdNum,
          precoUnitario: precoNum,
          taxas: 0
        });
        await updateCryptoAssetCotacaoAction(existingOpen.id, cotNum);
      } else {
        await createCryptoAssetAction({
          token: cleanToken,
          nome: cryptoNome,
          cotacaoAtual: cotNum,
          quantidadeInicial: qtdNum,
          precoInicial: precoNum,
          dataInicial: new Date().toISOString().split("T")[0]
        });
      }

      await loadAllData();
      setActiveModal(null);
    } catch (err) {
      console.error(err);
      showAlert("Erro ao salvar operação cripto.", { variant: "error" });
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateFullCryptoAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    const cotNum = parsePtBrNumber(cryptoCotacao);
    const qtdEditNum = parsePtBrNumber(cryptoQtdEdit);
    const custoEditNum = parsePtBrNumber(cryptoCustoTotalEdit);
    if (!selectedCrypto || !cryptoToken || !cryptoNome || !Number.isFinite(cotNum) || cotNum <= 0) return;
    setSaving(true);
    try {
      await updateFullCryptoAssetAction(selectedCrypto.id, {
        token: cryptoToken,
        nome: cryptoNome,
        cotacaoAtual: cotNum,
        status: cryptoStatus,
        quantidadeAjustada: Number.isFinite(qtdEditNum) && qtdEditNum > 0 ? qtdEditNum : undefined,
        custoTotalAjustado: Number.isFinite(custoEditNum) && custoEditNum >= 0 ? custoEditNum : undefined
      });
      await loadAllData();
      setActiveModal(null);
    } catch (err) {
      console.error(err);
      showAlert("Erro ao atualizar ciclo cripto.", { variant: "error" });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCryptoTx = async (e: React.FormEvent) => {
    e.preventDefault();
    const qtdNum = parsePtBrNumber(cryptoTxQtd);
    const precoNum = parsePtBrNumber(cryptoTxPreco);
    const taxasNum = cryptoTxTaxas.trim() === "" ? 0 : parsePtBrNumber(cryptoTxTaxas);
    if (!selectedCrypto || !Number.isFinite(qtdNum) || qtdNum <= 0 || !Number.isFinite(precoNum) || precoNum <= 0 || !cryptoTxData) {
      showAlert("Informe quantidade, preço unitário e data válidos.", { variant: "warning" });
      return;
    }

    if (cryptoTxTipo === "VENDA" && qtdNum > selectedCrypto.quantidadeMoedas) {
      showAlert(`Atenção: Você está tentando vender ${qtdNum} moedas, mas o ciclo selecionado possui apenas ${selectedCrypto.quantidadeMoedas} moedas disponíveis.`, { variant: "warning" });
      return;
    }

    setSaving(true);
    try {
      const payloadData = {
        tipo: cryptoTxTipo,
        data: cryptoTxData,
        quantidade: qtdNum,
        precoUnitario: precoNum,
        taxas: Number.isFinite(taxasNum) ? taxasNum : 0,
        loteOrigemId: cryptoTxTipo === "VENDA" && cryptoTxLoteOrigemId ? cryptoTxLoteOrigemId : undefined
      };

      if (activeModal === "crypto-tx-edit" && selectedTx) {
        await updateCryptoTransactionAction(selectedTx.id, payloadData);
      } else {
        await addCryptoTransactionAction(selectedCrypto.id, payloadData);
      }

      await loadAllData();

      if (cryptoTxTipo === "VENDA" && qtdNum >= selectedCrypto.quantidadeMoedas) {
        showAlert(`Venda registrada com sucesso! Como a quantidade zerou a posição do ciclo ${selectedCrypto.token}, o ciclo foi automaticamente ENCERRADO.`, { variant: "success", title: "Ciclo Encerrado" });
      }

      setActiveModal(null);
    } catch (err) {
      console.error(err);
      showAlert("Erro ao salvar ordem de cripto.", { variant: "error" });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCryptoTx = async (txId: string) => {
    const confirmed = await showConfirm("Tem certeza que deseja apagar esta ordem cripto do histórico?", {
      title: "Apagar Ordem Cripto",
      variant: "danger",
      confirmText: "Apagar",
    });
    if (!confirmed) return;
    try {
      await deleteCryptoTransactionAction(txId);
      await loadAllData();
    } catch (err) {
      console.error(err);
      showAlert("Erro ao apagar ordem.", { variant: "error" });
    }
  };

  const handleDeleteCrypto = async () => {
    if (!selectedCrypto) return;
    const cryptoId = selectedCrypto.id;
    setSaving(true);
    try {
      setCriptoData(prev => prev.filter(c => c.id !== cryptoId));
      setActiveModal(null);
      await deleteCryptoAssetAction(cryptoId);
      await loadAllData();
      showAlert("Ciclo cripto excluído com sucesso!", { variant: "success" });
    } catch (err: any) {
      console.error(err);
      showAlert(err?.message || "Erro ao excluir ciclo cripto.", { variant: "error" });
      await loadAllData();
    } finally {
      setSaving(false);
      setSelectedCrypto(null);
    }
  };

  // Handlers - Apostas / Bancas
  const handleSaveBetAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const bancaNum = parsePtBrNumber(betBancaInicial);
    const lucroNum = betLucroAtual.trim() === "" ? 0 : parsePtBrNumber(betLucroAtual);
    if (!betPlataforma || !Number.isFinite(bancaNum) || bancaNum < 0) {
      showAlert("Informe o nome da plataforma e a banca inicial válida.", { variant: "warning" });
      return;
    }
    setSaving(true);
    try {
      await createBettingAccountAction({
        nomePlataforma: betPlataforma,
        bancaInicial: bancaNum,
        lucroInicial: Number.isFinite(lucroNum) ? lucroNum : 0,
        dataInicial: betDataInicial || new Date().toISOString().split("T")[0],
      });
      await loadAllData();
      setActiveModal(null);
      showAlert("Plataforma criada com sucesso!", { variant: "success" });
    } catch (err: any) {
      console.error(err);
      showAlert(err?.message || "Erro ao criar plataforma.", { variant: "error" });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveBetTx = async (e: React.FormEvent) => {
    e.preventDefault();
    const valNum = parsePtBrNumber(betTxValor);
    if (!selectedBet || !Number.isFinite(valNum) || valNum <= 0 || !betTxData) {
      showAlert("Informe valor e data válidos.", { variant: "warning" });
      return;
    }
    setSaving(true);
    try {
      await addBettingTransactionAction(selectedBet.id, {
        tipo: betTxTipo,
        valor: valNum,
        data: betTxData,
        atualizarSaldoBanca: true,
      });
      await loadAllData();
      setActiveModal(null);
    } catch (err: any) {
      console.error(err);
      showAlert(err?.message || "Erro ao registrar movimentação.", { variant: "error" });
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateBetDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    const bancaNum = parsePtBrNumber(betBancaInicial);
    const lucroNum = parsePtBrNumber(betLucroAtual);
    if (!selectedBet || !Number.isFinite(bancaNum) || !Number.isFinite(lucroNum)) {
      showAlert("Informe valores numéricos válidos.", { variant: "warning" });
      return;
    }
    setSaving(true);
    try {
      await updateBettingAccountDetailsAction(selectedBet.id, {
        bancaInicial: bancaNum,
        lucroAcumulado: lucroNum,
        dataInicial: betDataInicial || undefined,
      });
      await loadAllData();
      setActiveModal(null);
      showAlert("Valores da banca atualizados com sucesso!", { variant: "success" });
    } catch (err: any) {
      console.error(err);
      showAlert(err?.message || "Erro ao atualizar banca.", { variant: "error" });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBetPlatform = async (b: BettingAccountItem) => {
    const confirmed = await showConfirm(
      `Tem certeza que deseja excluir a plataforma "${b.nomePlataforma}" e todo o seu histórico de movimentações?`,
      {
        title: "Excluir Plataforma",
        variant: "danger",
        confirmText: "Excluir Plataforma",
        cancelText: "Cancelar",
      }
    );
    if (!confirmed) return;

    setSaving(true);
    try {
      setApostasData(prev => prev.filter(account => account.id !== b.id));
      await deleteBettingAccountAction(b.id);
      await loadAllData();
      setActiveModal(null);
      showAlert("Plataforma excluída com sucesso!", { variant: "success" });
    } catch (err: any) {
      console.error(err);
      showAlert(err?.message || "Erro ao excluir plataforma.", { variant: "error" });
      await loadAllData();
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBetTx = async (txId: string) => {
    const confirmed = await showConfirm("Tem certeza que deseja excluir esta movimentação?", {
      title: "Excluir Movimentação",
      variant: "danger",
      confirmText: "Excluir",
    });
    if (!confirmed) return;
    try {
      await deleteBettingTransactionAction(txId);
      await loadAllData();
    } catch (err) {
      console.error(err);
      showAlert("Erro ao excluir movimentação.", { variant: "error" });
    }
  };

  const handleSaveBetTxEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const valNum = parsePtBrNumber(betTxEditValor);
    if (!selectedBetTx || !Number.isFinite(valNum) || valNum <= 0 || !betTxEditData) return;
    setSaving(true);
    try {
      await updateBettingTransactionAction(selectedBetTx.id, {
        tipo: betTxEditTipo,
        valor: valNum,
        data: betTxEditData
      });
      await loadAllData();
      setActiveModal(null);
    } catch (err) {
      console.error(err);
      showAlert("Erro ao atualizar movimentação.", { variant: "error" });
    } finally {
      setSaving(false);
    }
  };

  // Handlers - Outros Investimentos
  const openCreateOutroModal = () => {
    setOutroNome("");
    setOutroData(new Date().toISOString().split("T")[0]);
    setOutroTotalInvestido("");
    setOutroTaxaImposto("");
    setOutroTotalSaque("");
    setActiveModal("outro-create");
  };

  const openEditOutroModal = (item: OtherInvestmentItem) => {
    setSelectedOutro(item);
    setOutroNome(item.nome);
    setOutroData(item.data);
    setOutroTotalInvestido(item.totalInvestido ? numToInputStr(item.totalInvestido) : "");
    setOutroTaxaImposto(item.taxaImposto ? numToInputStr(item.taxaImposto) : "");
    setOutroTotalSaque(item.totalSaque ? numToInputStr(item.totalSaque) : "");
    setActiveModal("outro-edit");
  };

  const handleSaveOutro = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const invNum = outroTotalInvestido.trim() === "" ? 0 : parsePtBrNumber(outroTotalInvestido);
      const taxNum = outroTaxaImposto.trim() === "" ? 0 : parsePtBrNumber(outroTaxaImposto);
      const saqNum = outroTotalSaque.trim() === "" ? 0 : parsePtBrNumber(outroTotalSaque);
      const payload = {
        nome: outroNome || "Novo Investimento",
        data: outroData,
        totalInvestido: Number.isFinite(invNum) ? invNum : 0,
        taxaImposto: Number.isFinite(taxNum) ? taxNum : 0,
        totalSaque: Number.isFinite(saqNum) ? saqNum : 0
      };

      if (activeModal === "outro-create") {
        await createOtherInvestmentAction(payload);
      } else if (activeModal === "outro-edit" && selectedOutro) {
        await updateOtherInvestmentAction(selectedOutro.id, payload);
      }

      await loadAllData();
      setActiveModal(null);
    } catch (err) {
      console.error(err);
      showAlert("Erro ao salvar investimento.", { variant: "error" });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteOutro = async () => {
    if (!selectedOutro) return;
    setSaving(true);
    try {
      await deleteOtherInvestmentAction(selectedOutro.id);
      await loadAllData();
      setActiveModal(null);
    } catch (err) {
      console.error(err);
      showAlert("Erro ao excluir investimento.", { variant: "error" });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveQuickAporte = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTitulo.trim()) {
      showAlert("Informe o nome ou título do ativo/aplicação.", { variant: "warning" });
      return;
    }
    const val = parsePtBrNumber(quickValor);
    if (!Number.isFinite(val) || val <= 0) {
      showAlert("Informe um valor válido maior que zero.", { variant: "warning" });
      return;
    }
    const rvQtdNum = parsePtBrNumber(quickRvQuantidade);

    setSaving(true);
    try {
      await createQuickInvestmentAporteAction({
        classe: quickClasse,
        titulo: quickTitulo.trim(),
        valor: val,
        data: quickData || new Date().toISOString().split("T")[0],
        debitedWalletId: quickWalletId || undefined,
        rfCategoria: quickRfCategoria,
        rvCategoria: quickRvCategoria,
        rvQuantidade: Number.isFinite(rvQtdNum) && rvQtdNum > 0 ? rvQtdNum : undefined,
        cryptoToken: quickCryptoToken || undefined,
      });

      const debitedWallet = wallets.find(w => w.id === quickWalletId);
      const debitMsg = debitedWallet ? ` Valor debitado de ${debitedWallet.bankName || debitedWallet.title}.` : "";

      showAlert(`Aporte registrado com sucesso!${debitMsg}`, { variant: "success" });
      setActiveModal(null);
      await loadAllData();
    } catch (err: any) {
      console.error(err);
      showAlert(err.message || "Erro ao salvar aporte de investimento.", { variant: "error" });
    } finally {
      setSaving(false);
    }
  };

  // Listas Filtradas e Ordenadas (Busca + Ordenação unificadas por aba)
  const searchTerm = tabSearch.trim().toLowerCase();

  const filteredRendaFixa = useMemo(() => {
    const list = [...(rendaFixaData?.investimentos || [])].filter((inv) => {
      if (!searchTerm) return true;
      return (
        inv.titulo.toLowerCase().includes(searchTerm) ||
        inv.categoria.toLowerCase().includes(searchTerm)
      );
    });
    return list.sort((a, b) => {
      if (tabSort === "alpha") return a.titulo.localeCompare(b.titulo);
      if (tabSort === "value-desc") return b.valor_atual_bruto - a.valor_atual_bruto;
      const rentA = a.valor_investido > 0 ? ((a.valor_atual_bruto - a.valor_investido) / a.valor_investido) * 100 : 0;
      const rentB = b.valor_investido > 0 ? ((b.valor_atual_bruto - b.valor_investido) / b.valor_investido) * 100 : 0;
      return tabSort === "profit-desc" ? rentB - rentA : rentA - rentB;
    });
  }, [rendaFixaData, searchTerm, tabSort]);

  const filteredRendaVariavel = useMemo(() => {
    const list = [...rendaVariavelData].filter((asset) => {
      if (filterRvStatus !== "TODOS" && asset.status !== filterRvStatus) return false;
      if (!searchTerm) return true;
      return (
        asset.titulo.toLowerCase().includes(searchTerm) ||
        asset.categoria.toLowerCase().includes(searchTerm)
      );
    });
    return list.sort((a, b) => {
      if (tabSort === "alpha") return a.titulo.localeCompare(b.titulo);
      if (tabSort === "value-desc") return b.valorAtualBruto - a.valorAtualBruto;
      return tabSort === "profit-desc" ? b.rentabilidade - a.rentabilidade : a.rentabilidade - b.rentabilidade;
    });
  }, [rendaVariavelData, filterRvStatus, searchTerm, tabSort]);

  const filteredCripto = useMemo(() => {
    const list = [...criptoData].filter((c) => {
      if (filterCryptoStatus !== "TODOS" && c.status !== filterCryptoStatus) return false;
      if (!searchTerm) return true;
      return (
        c.token.toLowerCase().includes(searchTerm) ||
        c.nome.toLowerCase().includes(searchTerm)
      );
    });
    return list.sort((a, b) => {
      if (tabSort === "alpha") return a.token.localeCompare(b.token);
      if (tabSort === "value-desc") return b.valorAtualBruto - a.valorAtualBruto;
      return tabSort === "profit-desc" ? b.rentabilidade - a.rentabilidade : a.rentabilidade - b.rentabilidade;
    });
  }, [criptoData, filterCryptoStatus, searchTerm, tabSort]);

  const filteredApostas = useMemo(() => {
    const list = [...apostasData].filter((b) => {
      if (!searchTerm) return true;
      return b.nomePlataforma.toLowerCase().includes(searchTerm);
    });
    return list.sort((a, b) => {
      if (tabSort === "alpha") return a.nomePlataforma.localeCompare(b.nomePlataforma);
      if (tabSort === "value-desc") return b.saldoAtualBruto - a.saldoAtualBruto;
      const rA = a.totalDepositado > 0 ? (a.lucroAcumulado / a.totalDepositado) * 100 : 0;
      const rB = b.totalDepositado > 0 ? (b.lucroAcumulado / b.totalDepositado) * 100 : 0;
      return tabSort === "profit-desc" ? rB - rA : rA - rB;
    });
  }, [apostasData, searchTerm, tabSort]);

  const filteredOutros = useMemo(() => {
    const list = [...outrosData].filter((item) => {
      if (!searchTerm) return true;
      return item.nome.toLowerCase().includes(searchTerm);
    });
    return list.sort((a, b) => {
      if (tabSort === "alpha") return a.nome.localeCompare(b.nome);
      if (tabSort === "value-desc") return b.totalInvestido - a.totalInvestido;
      return tabSort === "profit-desc"
        ? b.lucroPorcentagem - a.lucroPorcentagem
        : a.lucroPorcentagem - b.lucroPorcentagem;
    });
  }, [outrosData, searchTerm, tabSort]);

  // Destaques consolidados para a Visão Geral (Maiores posições e Maiores altas/baixas)
  const portfolioHighlights = useMemo(() => {
    type HoldingSummary = {
      id: string;
      name: string;
      classLabel: string;
      tab: "renda-fixa" | "renda-variavel" | "cripto" | "apostas" | "outros";
      value: number;
      profit: number;
      pct: number;
    };
    const items: HoldingSummary[] = [];

    (rendaFixaData?.investimentos || []).forEach((rf) => {
      const lucro = rf.valor_atual_bruto - rf.valor_investido;
      const pct = rf.valor_investido > 0 ? (lucro / rf.valor_investido) * 100 : 0;
      items.push({ id: `rf-${rf.id}`, name: rf.titulo, classLabel: rf.categoria || "Renda Fixa", tab: "renda-fixa", value: rf.valor_atual_bruto, profit: lucro, pct });
    });

    rendaVariavelData.filter((a) => a.status === "ABERTO").forEach((rv) => {
      items.push({ id: `rv-${rv.id}`, name: rv.titulo, classLabel: rv.categoria, tab: "renda-variavel", value: rv.valorAtualBruto, profit: rv.lucroBruto, pct: rv.rentabilidade });
    });

    criptoData.filter((c) => c.status === "ABERTO").forEach((cr) => {
      items.push({ id: `cr-${cr.id}`, name: `${cr.token} · ${cr.nome}`, classLabel: "Cripto", tab: "cripto", value: cr.valorAtualBruto, profit: cr.lucroReal, pct: cr.rentabilidade });
    });

    apostasData.forEach((b) => {
      const pct = b.totalDepositado > 0 ? (b.lucroAcumulado / b.totalDepositado) * 100 : 0;
      items.push({ id: `bet-${b.id}`, name: b.nomePlataforma, classLabel: "Banca", tab: "apostas", value: b.saldoAtualBruto, profit: b.lucroAcumulado, pct });
    });

    outrosData.forEach((o) => {
      items.push({ id: `out-${o.id}`, name: o.nome, classLabel: "Outros", tab: "outros", value: o.totalInvestido + o.lucroReal, profit: o.lucroReal, pct: o.lucroPorcentagem });
    });

    const totalBruto = items.reduce((acc, i) => acc + Math.max(0, i.value), 0);
    const topPositions = [...items]
      .filter((i) => i.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 4)
      .map((i) => ({ ...i, sharePct: totalBruto > 0 ? (i.value / totalBruto) * 100 : 0 }));

    const withReturn = items.filter((i) => i.profit !== 0);
    const bestPerformers = [...withReturn].sort((a, b) => b.pct - a.pct).slice(0, 2);
    const worstPerformers = [...withReturn]
      .filter((i) => i.profit < 0)
      .sort((a, b) => a.pct - b.pct)
      .slice(0, 2);

    return { topPositions, bestPerformers, worstPerformers };
  }, [rendaFixaData, rendaVariavelData, criptoData, apostasData, outrosData]);

  // Estilo de Tooltip do Recharts compatível com Light e Dark Mode
  const chartTooltipStyle = useMemo(
    () => ({
      backgroundColor: theme === "dark" ? "#18181b" : "#ffffff",
      borderColor: theme === "dark" ? "rgba(255,255,255,0.12)" : "#e2e8f0",
      borderRadius: "8px",
      fontSize: "12px",
      color: theme === "dark" ? "#fafafa" : "#0f172a",
      boxShadow: theme === "dark" ? "0 8px 24px rgba(0,0,0,0.45)" : "0 8px 20px rgba(15,23,42,0.08)",
    }),
    [theme]
  );

  const renderSearchAndSortBar = (placeholder: string) => (
    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
      <div className="relative flex-1">
        <Search className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={tabSearch}
          onChange={(e) => setTabSearch(e.target.value)}
          placeholder={placeholder}
          className="w-full bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-md pl-8 pr-7 py-1.5 text-xs text-slate-800 dark:text-zinc-200 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500"
        />
        {tabSearch && (
          <button
            type="button"
            onClick={() => setTabSearch("")}
            aria-label="Limpar busca"
            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      <div className="flex items-center bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-md px-2.5 py-1.5 text-xs text-slate-500 dark:text-zinc-400 shrink-0">
        <ArrowUpDown className="w-3.5 h-3.5 mr-1.5 text-slate-400 dark:text-zinc-500 shrink-0" />
        <select
          value={tabSort}
          onChange={(e) => setTabSort(e.target.value as any)}
          className="bg-transparent text-slate-800 dark:text-zinc-100 font-medium focus:outline-none cursor-pointer text-xs"
        >
          <option value="value-desc" className="bg-white dark:bg-zinc-900">Maior valor</option>
          <option value="profit-desc" className="bg-white dark:bg-zinc-900">Maior rentabilidade %</option>
          <option value="profit-asc" className="bg-white dark:bg-zinc-900">Menor rentabilidade %</option>
          <option value="alpha" className="bg-white dark:bg-zinc-900">Ordem alfabética (A–Z)</option>
        </select>
      </div>
    </div>
  );

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-6xl mx-auto flex flex-col gap-6 sm:gap-8 select-none relative">
      
      {/* 1. HEADER COM BOTÃO DE NOVO APORTE */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <PeriodHeader 
          title="Investimentos"
          tagline="Gestão patrimonial integrada: renda fixa, ações, cripto e bancas."
        />
        <button
          type="button"
          onClick={() => {
            setQuickClasse("RENDA_FIXA");
            setQuickTitulo("");
            setQuickValor("");
            setQuickData(new Date().toISOString().split("T")[0]);
            setQuickWalletId("");
            setQuickRfCategoria("CDB");
            setQuickRvCategoria("Ação");
            setQuickRvQuantidade("");
            setQuickCryptoToken("");
            setActiveModal("quick-aporte");
          }}
          className="h-9 px-3.5 rounded-md bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 font-medium text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer shrink-0 self-start sm:self-center"
        >
          <Plus className="w-3.5 h-3.5" />
          Novo aporte
        </button>
      </div>

      {/* 2. SUB-MENU DE NAVEGAÇÃO DE ABAS */}
      <div className="flex flex-wrap items-center bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] p-1 rounded-lg gap-1 -mt-3">
        {(
          [
            { id: "visao-geral", label: "Visão geral", icon: LayoutDashboard },
            { id: "renda-fixa", label: "Renda fixa", icon: Landmark },
            { id: "renda-variavel", label: "Ações e FIIs", icon: TrendingUp },
            { id: "cripto", label: "Criptomoedas", icon: Coins },
            { id: "apostas", label: "Apostas / Bancas", icon: Dice5 },
            { id: "outros", label: "Outros", icon: Briefcase },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = currentTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => {
                setCurrentTab(tab.id);
                setTabSearch("");
                setInlineEdit(null);
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                  : "text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-zinc-100"
              }`}
            >
              <Icon className="w-3.5 h-3.5 opacity-75" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* 3. KPIS DE ALTO NÍVEL (REATIVOS À ABA E AO FILTRO DE CATEGORIA) */}
      {(() => {
        const activeKpis = (() => {
          if (currentTab === "renda-fixa") {
            const rf = overview?.categorias?.rendaFixa;
            return {
              title: "Renda Fixa",
              bruto: rf?.bruto || 0,
              liquido: rf?.liquido || 0,
              lucro: rf?.lucro || 0,
              rentabilidade: (rf?.investido || 0) > 0 ? ((rf?.lucro || 0) / rf!.investido) * 100 : 0,
              proventosMes: rf?.proventosMes || 0,
              isConsolidated: false,
              icon: Landmark,
              proventosLabel: "Cupons / Juros do Mês",
              proventosSubtext: "Rendimentos creditados em conta",
            };
          }
          if (currentTab === "renda-variavel") {
            const rv = overview?.categorias?.rendaVariavel;
            return {
              title: "Ações & FIIs",
              bruto: rv?.bruto || 0,
              liquido: rv?.bruto || 0,
              lucro: rv?.lucro || 0,
              rentabilidade: (rv?.investido || 0) > 0 ? ((rv?.lucro || 0) / rv!.investido) * 100 : 0,
              proventosMes: rv?.proventosMes || 0,
              isConsolidated: false,
              icon: TrendingUp,
              proventosLabel: "Dividendos do Mês",
              proventosSubtext: "Dividendos e JCP no período",
            };
          }
          if (currentTab === "cripto") {
            const cr = overview?.categorias?.cripto;
            return {
              title: "Criptomoedas",
              bruto: cr?.bruto || 0,
              liquido: cr?.bruto || 0,
              lucro: cr?.lucro || 0,
              rentabilidade: (cr?.investido || 0) > 0 ? ((cr?.lucro || 0) / cr!.investido) * 100 : 0,
              proventosMes: cr?.proventosMes || 0,
              isConsolidated: false,
              icon: Coins,
              proventosLabel: "Staking / Yield do Mês",
              proventosSubtext: "Rendimentos passivos em cripto",
            };
          }
          if (currentTab === "apostas") {
            const ap = overview?.categorias?.apostas;
            return {
              title: "Apostas / Bancas",
              bruto: ap?.saldoBruto || 0,
              liquido: ap?.saldoBruto || 0,
              lucro: ap?.lucro || 0,
              rentabilidade: (ap?.depositado || 0) > 0 ? ((ap?.lucro || 0) / ap!.depositado) * 100 : 0,
              proventosMes: 0,
              isConsolidated: false,
              icon: Dice5,
              proventosLabel: "Proventos do Mês",
              proventosSubtext: "Bancas operam por resultado / saque",
            };
          }
          if (currentTab === "outros") {
            const ot = overview?.categorias?.outros;
            const bruto = (ot?.investido || 0) + (ot?.lucro || 0);
            return {
              title: "Outros Investimentos",
              bruto,
              liquido: bruto,
              lucro: ot?.lucro || 0,
              rentabilidade: (ot?.investido || 0) > 0 ? ((ot?.lucro || 0) / ot!.investido) * 100 : 0,
              proventosMes: ot?.proventosMes || 0,
              isConsolidated: false,
              icon: Briefcase,
              proventosLabel: "Proventos do Mês",
              proventosSubtext: "Renda passiva direta cadastrada",
            };
          }
          return {
            title: "Carteira Consolidada",
            bruto: overview?.patrimonioBruto || 0,
            liquido: overview?.patrimonioLiquido || 0,
            lucro: overview?.lucroTotal || 0,
            rentabilidade: overview?.rentabilidadeGeral || 0,
            proventosMes: overview?.proventosMes || 0,
            isConsolidated: true,
            icon: LayoutDashboard,
            proventosLabel: "Proventos do Mês",
            proventosSubtext: "Fluxo de caixa livre sem venda de ativos",
          };
        })();

        return (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
            <MetricKpiCard
              label="Patrimônio bruto"
              value={brl(activeKpis.bruto)}
              subtext={activeKpis.isConsolidated ? "Total acumulado na carteira" : `Total alocado em ${activeKpis.title}`}
              variant="neutral"
              icon={Wallet}
            />

            <MetricKpiCard
              label="Patrimônio líquido"
              value={brl(activeKpis.liquido)}
              subtext={activeKpis.isConsolidated ? "Após impostos e taxas estimadas" : `Líquido estimado de ${activeKpis.title}`}
              variant="success"
              icon={Landmark}
            />

            <MetricKpiCard
              label={activeKpis.isConsolidated ? "Lucro acumulado" : `Resultado (${activeKpis.title})`}
              value={`${activeKpis.lucro >= 0 ? "+" : ""}${brl(activeKpis.lucro)}`}
              subtext={`Rentabilidade: ${activeKpis.rentabilidade >= 0 ? "+" : ""}${activeKpis.rentabilidade.toFixed(2)}%`}
              variant={activeKpis.lucro >= 0 ? "success" : "danger"}
              icon={Sparkles}
            />

            <MetricKpiCard
              label={activeKpis.proventosLabel}
              value={`+${brl(activeKpis.proventosMes)}`}
              subtext={activeKpis.proventosSubtext}
              variant={activeKpis.proventosMes > 0 ? "success" : "neutral"}
              icon={Coins}
            />
          </div>
        );
      })()}

      {/* ── ABA 1: VISÃO GERAL ────────────────────────────────────────────────── */}
      {currentTab === "visao-geral" && (
        <section className="space-y-6 animate-in fade-in">

          {/* Cards de Resumo por Categoria */}
          {overview?.categorias && (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 items-stretch">
              {[
                {
                  key: "renda-fixa",
                  title: "Renda fixa",
                  countLabel: `${overview.categorias.rendaFixa?.qtd || 0} ativo(s)`,
                  amount: overview.categorias.rendaFixa?.bruto || 0,
                  profit: overview.categorias.rendaFixa?.lucro || 0,
                  onSelect: () => setCurrentTab("renda-fixa"),
                  onAdd: () => { setCurrentTab("renda-fixa"); openCreateRfModal(); },
                },
                {
                  key: "renda-variavel",
                  title: "Ações e FIIs",
                  countLabel: `${overview.categorias.rendaVariavel?.qtd || 0} ciclo(s)`,
                  amount: overview.categorias.rendaVariavel?.bruto || 0,
                  profit: overview.categorias.rendaVariavel?.lucro || 0,
                  onSelect: () => setCurrentTab("renda-variavel"),
                  onAdd: () => { setCurrentTab("renda-variavel"); openCreateRvModal(); },
                },
                {
                  key: "cripto",
                  title: "Criptomoedas",
                  countLabel: `${overview.categorias.cripto?.qtd || 0} ciclo(s)`,
                  amount: overview.categorias.cripto?.bruto || 0,
                  profit: overview.categorias.cripto?.lucro || 0,
                  onSelect: () => setCurrentTab("cripto"),
                  onAdd: () => { setCurrentTab("cripto"); openCreateCryptoModal(); },
                },
                {
                  key: "apostas",
                  title: "Bancas e apostas",
                  countLabel: `${overview.categorias.apostas?.qtd || 0} banca(s)`,
                  amount: overview.categorias.apostas?.saldoBruto || 0,
                  profit: overview.categorias.apostas?.lucro || 0,
                  onSelect: () => setCurrentTab("apostas"),
                  onAdd: () => { setCurrentTab("apostas"); openCreateBetModal(); },
                },
                {
                  key: "outros",
                  title: "Outros",
                  countLabel: `${overview.categorias.outros?.qtd || 0} ativo(s)`,
                  amount: overview.categorias.outros?.investido || 0,
                  profit: overview.categorias.outros?.lucro || 0,
                  onSelect: () => setCurrentTab("outros"),
                  onAdd: () => { setCurrentTab("outros"); openCreateOutroModal(); },
                },
              ].map((cat) => {
                const hasBalance = cat.amount > 0;
                return (
                  <div
                    key={cat.key}
                    onClick={cat.onSelect}
                    className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/[0.16] rounded-lg p-4 transition-colors cursor-pointer group flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-500 dark:text-zinc-400 truncate">
                        {cat.title}
                      </span>
                      <span className="text-[11px] text-slate-400 dark:text-zinc-500 shrink-0 tabular-nums">
                        {cat.countLabel}
                      </span>
                    </div>
                    <p
                      className={`text-lg font-semibold tracking-[-0.025em] tabular-nums truncate ${
                        hasBalance ? "text-slate-900 dark:text-zinc-100" : "text-slate-400 dark:text-zinc-500"
                      }`}
                    >
                      <CurrencyValue value={cat.amount} />
                    </p>
                    <div className="flex items-center justify-between gap-2">
                      <p
                        className={`text-[11px] font-medium truncate tabular-nums ${
                          hasBalance
                            ? cat.profit >= 0
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-rose-600 dark:text-rose-400"
                            : "text-slate-400 dark:text-zinc-500"
                        }`}
                      >
                        {cat.profit >= 0 ? "+" : ""}
                        {brl(cat.profit)}
                      </p>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          cat.onAdd();
                        }}
                        className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity text-[11px] font-medium text-slate-600 dark:text-zinc-300 hover:text-slate-950 dark:hover:text-white cursor-pointer shrink-0"
                      >
                        + Aportar
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* ── 2. SEÇÃO DE GRÁFICOS: ALOCAÇÃO DE ATIVOS & EVOLUÇÃO PATRIMONIAL ── */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            
            {/* Gráfico 1: Alocação de Ativos (Donut / Pizza) */}
            <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 flex flex-col justify-between">
              <div className="flex justify-between items-center pb-3 mb-4 border-b border-slate-100 dark:border-white/[0.06]">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 tracking-[-0.015em]">
                    Alocação da carteira
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                    Divisão proporcional do patrimônio bruto investido por classe.
                  </p>
                </div>
              </div>

              {overview?.allocationDonutData && overview.allocationDonutData.length > 0 ? (
                <div className="flex flex-col sm:flex-row items-center gap-4 h-64">
                  <div className="w-full sm:w-5/12 h-full relative flex items-center justify-center">
                    <ResponsiveContainer width="100%" height="100%">
                      <RechartsPieChart>
                        <Pie
                          data={overview.allocationDonutData}
                          cx="50%"
                          cy="50%"
                          innerRadius={56}
                          outerRadius={80}
                          paddingAngle={overview.allocationDonutData.length > 1 ? 3 : 0}
                          minAngle={8}
                          dataKey="value"
                        >
                          {overview.allocationDonutData.map((entry: any, index: number) => (
                            <Cell key={`cell-${index}`} fill={entry.color} stroke="transparent" />
                          ))}
                        </Pie>
                        <RechartsTooltip
                          formatter={(val: any) => [brl(Number(val)), "Valor Atual"]}
                          contentStyle={chartTooltipStyle}
                          itemStyle={{ color: theme === "dark" ? "#fafafa" : "#0f172a" }}
                          labelStyle={{ color: theme === "dark" ? "#a1a1aa" : "#64748b", marginBottom: 4 }}
                        />
                      </RechartsPieChart>
                    </ResponsiveContainer>
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center">
                      <span className="text-[11px] font-medium text-slate-400 dark:text-zinc-500">Total</span>
                      <span className="text-sm font-semibold tabular-nums text-slate-900 dark:text-zinc-100">
                        {isPrivate ? "•••••" : (overview?.patrimonioBruto >= 1000 ? `R$ ${(overview.patrimonioBruto / 1000).toFixed(1)}k` : brl(overview.patrimonioBruto))}
                      </span>
                    </div>
                  </div>

                  <div className="w-full sm:w-7/12 flex flex-col gap-2 pl-0 sm:pl-2">
                    {overview.allocationDonutData.map((item: any) => (
                      <div key={item.name} className="flex justify-between items-center text-xs gap-2 py-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                          <span className="font-medium text-slate-700 dark:text-zinc-300 truncate" title={item.name}>
                            {item.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 font-tnum tabular-nums shrink-0 ml-auto">
                          <span className="font-semibold text-slate-900 dark:text-zinc-100">{brl(item.value)}</span>
                          <span className="text-slate-400 dark:text-zinc-500 text-[11px] w-10 text-right">
                            {item.pct}%
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="h-64 flex items-center justify-center text-xs text-slate-400 dark:text-zinc-500">
                  Nenhum ativo cadastrado para exibir alocação.
                </div>
              )}
            </div>

            {/* Gráfico 2: Evolução Patrimonial Mensal */}
            {(() => {
              const hasInvestmentsHistory = Boolean(
                ((overview?.patrimonioBruto || 0) > 0) ||
                ((overview?.patrimonioLiquido || 0) > 0) ||
                ((overview?.totalInvestido || 0) > 0) ||
                (netWorthEvolution && netWorthEvolution.some((d: any) => (d.realizado && d.realizado > 0) || (d.patrimonioLiquido && d.patrimonioLiquido > 0) || (d.patrimonioBruto && d.patrimonioBruto > 0)))
              );

              return (
                <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 flex flex-col justify-between">
                  <div className="flex justify-between items-start pb-3 mb-4 border-b border-slate-100 dark:border-white/[0.06] flex-wrap gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 tracking-[-0.015em]">
                        Evolução patrimonial ({selectedYear})
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                        Histórico consolidado e projeção futura.
                      </p>
                    </div>
                    {hasInvestmentsHistory && (
                      <div className="flex items-center gap-3 text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                        <span className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" /> Realizado
                        </span>
                        <span className="flex items-center gap-1.5">
                          <span className="w-3 border-t-2 border-dashed border-slate-400 dark:border-zinc-400 inline-block" /> Projeção
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="w-full h-64">
                    {loading ? (
                      <div className="h-full flex items-center justify-center text-xs text-slate-400 dark:text-zinc-500 animate-pulse">
                        Carregando evolução patrimonial...
                      </div>
                    ) : hasInvestmentsHistory ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={netWorthEvolution} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                          <defs>
                            <linearGradient id="colorRealizado" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#10b981" stopOpacity={0.22} />
                              <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.18} vertical={false} />
                          <XAxis dataKey="monthLabel" tick={{ fontSize: 11, fill: "#71717a", fontWeight: 500 }} axisLine={false} tickLine={false} />
                          <YAxis
                            tick={{ fontSize: 11, fill: "#71717a", fontWeight: 500 }}
                            axisLine={false}
                            tickLine={false}
                            tickFormatter={(v) => isPrivate ? "••••" : (Math.abs(v) >= 1000 ? `R$ ${(v / 1000).toFixed(0)}k` : `R$ ${v}`)}
                          />
                          <RechartsTooltip
                            formatter={(val: any, name: any) => [
                              brl(Number(val)),
                              name === "realizado" ? "Patrimônio Consolidado" : "Projeção Futura (CDI)"
                            ]}
                            contentStyle={chartTooltipStyle}
                            itemStyle={{ color: theme === "dark" ? "#fafafa" : "#0f172a" }}
                            labelStyle={{ color: theme === "dark" ? "#a1a1aa" : "#64748b", marginBottom: 4 }}
                          />
                          <ReferenceLine
                            x={["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"][selectedMonth - 1]}
                            stroke="#71717a"
                            strokeDasharray="3 3"
                            strokeWidth={1.25}
                            label={{
                              value: selectedMonth === (new Date().getMonth() + 1) && selectedYear === new Date().getFullYear() ? "Hoje" : `${["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"][selectedMonth - 1]}/${selectedYear}`,
                              position: "top",
                              fill: "#71717a",
                              fontSize: 10,
                              fontWeight: 600,
                            }}
                          />
                          <Area
                            type="monotone"
                            dataKey="realizado"
                            name="realizado"
                            stroke="#10b981"
                            strokeWidth={2}
                            fillOpacity={1}
                            fill="url(#colorRealizado)"
                            connectNulls={false}
                          />
                          <Line
                            type="monotone"
                            dataKey="projetado"
                            name="projetado"
                            stroke="#71717a"
                            strokeWidth={1.75}
                            strokeDasharray="4 4"
                            dot={{ r: 2.5, fill: "#71717a" }}
                            connectNulls={false}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-full flex items-center justify-center text-xs text-slate-400 dark:text-zinc-500">
                        Nenhum histórico registrado para exibir a evolução patrimonial.
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

          </div>

          {/* ── 3. DESTAQUES DA CARTEIRA (MAIORES POSIÇÕES & ALTAS/BAIXAS) ── */}
          {portfolioHighlights.topPositions.length > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Maiores posições */}
              <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 space-y-3">
                <div className="border-b border-slate-100 dark:border-white/[0.06] pb-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 tracking-[-0.015em]">
                    Maiores posições
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                    Ativos com maior peso no patrimônio investido.
                  </p>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {portfolioHighlights.topPositions.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setCurrentTab(item.tab)}
                      className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-zinc-800/40 rounded-md px-1.5 -mx-1.5 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-zinc-100 truncate">
                          {item.name}
                        </p>
                        <p className="text-[11px] text-slate-400 dark:text-zinc-500">
                          {item.classLabel} · {item.sharePct.toFixed(1)}% da carteira
                        </p>
                      </div>
                      <div className="text-right tabular-nums shrink-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                          {brl(item.value)}
                        </p>
                        <p
                          className={`text-[11px] font-medium ${
                            item.profit >= 0
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-rose-600 dark:text-rose-400"
                          }`}
                        >
                          {item.profit >= 0 ? "+" : ""}
                          {item.pct.toFixed(2)}%
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Maiores altas e baixas */}
              <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg p-5 space-y-3">
                <div className="border-b border-slate-100 dark:border-white/[0.06] pb-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 tracking-[-0.015em]">
                    Destaques de rentabilidade
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                    Ativos que mais puxaram o resultado para cima ou para baixo.
                  </p>
                </div>
                {portfolioHighlights.bestPerformers.length === 0 && portfolioHighlights.worstPerformers.length === 0 ? (
                  <p className="text-xs text-slate-400 dark:text-zinc-500 py-6 text-center">
                    Atualize cotações ou rendimentos para visualizar os destaques.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                    {[...portfolioHighlights.bestPerformers, ...portfolioHighlights.worstPerformers].map((item) => (
                      <button
                        key={`perf-${item.id}`}
                        type="button"
                        onClick={() => setCurrentTab(item.tab)}
                        className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-zinc-800/40 rounded-md px-1.5 -mx-1.5 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                              item.profit >= 0 ? "bg-emerald-500" : "bg-rose-500"
                            }`}
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 dark:text-zinc-100 truncate">
                              {item.name}
                            </p>
                            <p className="text-[11px] text-slate-400 dark:text-zinc-500">
                              {item.classLabel}
                            </p>
                          </div>
                        </div>
                        <div className="text-right tabular-nums shrink-0">
                          <p
                            className={`text-xs font-semibold ${
                              item.profit >= 0
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-rose-600 dark:text-rose-400"
                            }`}
                          >
                            {item.profit >= 0 ? "+" : ""}
                            {brl(item.profit)}
                          </p>
                          <p className="text-[11px] text-slate-400 dark:text-zinc-500">
                            {item.pct >= 0 ? "+" : ""}
                            {item.pct.toFixed(2)}%
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

        </section>
      )}

      {/* ── ABA 2: RENDA FIXA ─────────────────────────────────────────────────── */}
      {currentTab === "renda-fixa" && (
        <section className="space-y-4 animate-in fade-in">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">Carteira de renda fixa</h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">CDBs, Tesouro Direto, LCIs e LCAs. Clique no valor bruto para atualizar rápido.</p>
            </div>
            <button
              onClick={openCreateRfModal}
              className="bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs px-3.5 py-2 rounded-md font-medium transition-colors flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
            >
              <Plus className="w-3.5 h-3.5" /> Novo investimento
            </button>
          </div>

          {renderSearchAndSortBar("Buscar título ou tipo (ex: CDB, Tesouro, LCI)...")}

          <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg overflow-hidden">
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-white/[0.06] text-[11px] font-medium text-slate-400 dark:text-zinc-500 uppercase tracking-wider bg-slate-50/70 dark:bg-zinc-950/50">
                    <th className="px-4 py-3">Título e tipo</th>
                    <th className="px-4 py-3 text-center">Data inicial</th>
                    <th className="px-4 py-3 text-right">Investido</th>
                    <th className="px-4 py-3 text-right">Bruto atual</th>
                    <th className="px-4 py-3 text-right">Rendimento</th>
                    <th className="px-4 py-3 text-right">Impostos / Taxas</th>
                    <th className="px-4 py-3 text-right">Valor líquido</th>
                    <th className="px-4 py-3 text-center whitespace-nowrap min-w-[100px]">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs text-slate-700 dark:text-zinc-300">
                  {filteredRendaFixa.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-8 text-center text-slate-400 dark:text-zinc-500">Nenhum investimento de renda fixa encontrado.</td>
                    </tr>
                  ) : (
                    filteredRendaFixa.map(inv => {
                      const lucro = inv.valor_atual_bruto - inv.valor_investido;
                      const rent = inv.valor_investido > 0 ? (lucro / inv.valor_investido) * 100 : 0;
                      const liquido = inv.valor_atual_bruto - inv.imposto_estimado - inv.taxas_acumuladas;
                      const isInlineEditing = inlineEdit?.kind === "rf" && inlineEdit.id === inv.id;

                      return (
                        <tr key={inv.id} className="hover:bg-slate-50/70 dark:hover:bg-zinc-800/40 transition-colors">
                          <td className="px-4 py-3.5">
                            <p className="font-semibold text-slate-900 dark:text-zinc-100">{inv.titulo}</p>
                            <span className="text-[11px] text-slate-400 dark:text-zinc-500 block mt-0.5">
                              {inv.categoria}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-center text-slate-500 dark:text-zinc-400 tabular-nums">
                            {formatDateDisplay(inv.data_inicial)}
                          </td>
                          <td className="px-4 py-3.5 text-right font-medium text-slate-700 dark:text-zinc-300 tabular-nums">{brl(inv.valor_investido)}</td>
                          <td className="px-4 py-3.5 text-right tabular-nums">
                            {isInlineEditing ? (
                              <div className="inline-flex items-center justify-end gap-1">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  autoFocus
                                  value={inlineEdit.value}
                                  onChange={(e) => setInlineEdit({ ...inlineEdit, value: sanitizeDecimalInput(e.target.value) })}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") handleSaveInlineEdit();
                                    if (e.key === "Escape") setInlineEdit(null);
                                  }}
                                  className="w-24 px-2 py-1 rounded bg-white dark:bg-zinc-950 border border-slate-300 dark:border-zinc-600 text-xs text-right tabular-nums text-slate-900 dark:text-zinc-100 focus:outline-none"
                                />
                                <button type="button" disabled={inlineSaving} onClick={handleSaveInlineEdit} className="p-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer disabled:opacity-50" title="Salvar"><Check className="w-3 h-3" /></button>
                                <button type="button" onClick={() => setInlineEdit(null)} className="p-1 rounded text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 cursor-pointer" title="Cancelar"><X className="w-3 h-3" /></button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setInlineEdit({ kind: "rf", id: inv.id, value: numToInputStr(inv.valor_atual_bruto) })}
                                title="Clique para atualizar o valor bruto rapidamente"
                                className="font-semibold text-slate-900 dark:text-zinc-100 hover:underline decoration-dotted underline-offset-4 cursor-pointer"
                              >
                                {brl(inv.valor_atual_bruto)}
                              </button>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-right whitespace-nowrap tabular-nums">
                            <p className={`font-semibold whitespace-nowrap ${lucro >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                              {lucro >= 0 ? "+" : ""}{brl(lucro)}
                            </p>
                            <p className={`text-[11px] whitespace-nowrap ${rent >= 0 ? "text-emerald-600/80 dark:text-emerald-400/80" : "text-rose-600/80 dark:text-rose-400/80"}`}>
                              {rent >= 0 ? "+" : ""}{rent.toFixed(2)}%
                            </p>
                          </td>
                          <td className="px-4 py-3.5 text-right text-slate-500 dark:text-zinc-400 tabular-nums">
                            {brl(inv.imposto_estimado + inv.taxas_acumuladas)}
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            <strong className="text-slate-900 dark:text-zinc-100 font-semibold text-sm tabular-nums">{brl(liquido)}</strong>
                          </td>
                          <td className="px-4 py-3.5 text-center whitespace-nowrap min-w-[100px]">
                            <div className="flex items-center justify-center gap-1 flex-nowrap whitespace-nowrap">
                              <button
                                onClick={() => {
                                  setSelectedRf(inv);
                                  setRfTitulo(inv.titulo); setRfCategoria(inv.categoria);
                                  setRfDataInicial(inv.data_inicial); setRfValorInvestido(numToInputStr(inv.valor_investido));
                                  setRfValorBruto(numToInputStr(inv.valor_atual_bruto)); setRfTaxas(numToInputStr(inv.taxas_acumuladas)); setRfImposto(numToInputStr(inv.imposto_estimado));
                                  setActiveModal("rf-edit");
                                }}
                                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer"
                                title="Editar investimento"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => { setSelectedRf(inv); setActiveModal("rf-delete"); }}
                                className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-md transition-colors cursor-pointer"
                                title="Excluir investimento"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards - Renda Fixa */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-white/[0.06]">
              {filteredRendaFixa.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400 dark:text-zinc-500">
                  Nenhum investimento de renda fixa encontrado.
                </div>
              ) : (
                filteredRendaFixa.map((inv) => {
                  const lucro = inv.valor_atual_bruto - inv.valor_investido;
                  const rent = inv.valor_investido > 0 ? (lucro / inv.valor_investido) * 100 : 0;
                  const liquido = inv.valor_atual_bruto - inv.imposto_estimado - inv.taxas_acumuladas;
                  const isInlineEditing = inlineEdit?.kind === "rf" && inlineEdit.id === inv.id;

                  return (
                    <div key={`mob-rf-${inv.id}`} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-sm text-slate-900 dark:text-zinc-100 truncate">{inv.titulo}</p>
                          <p className="text-[11px] text-slate-400 dark:text-zinc-500">
                            {inv.categoria} · Desde {formatDateDisplay(inv.data_inicial)}
                          </p>
                        </div>
                        <div className="text-right tabular-nums shrink-0">
                          <p className={`text-xs font-semibold ${lucro >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                            {lucro >= 0 ? "+" : ""}{brl(lucro)}
                          </p>
                          <p className="text-[11px] text-slate-400 dark:text-zinc-500">
                            {rent >= 0 ? "+" : ""}{rent.toFixed(2)}%
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 bg-slate-50 dark:bg-zinc-950/60 p-2.5 rounded-md border border-slate-200/80 dark:border-white/[0.06] text-xs tabular-nums">
                        <div>
                          <span className="text-[10px] text-slate-400 dark:text-zinc-500 block">Investido</span>
                          <span className="font-medium text-slate-700 dark:text-zinc-300">{brl(inv.valor_investido)}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 dark:text-zinc-500 block">Bruto atual</span>
                          {isInlineEditing ? (
                            <div className="flex items-center gap-1 mt-0.5">
                              <input
                                type="text"
                                inputMode="decimal"
                                autoFocus
                                value={inlineEdit.value}
                                onChange={(e) => setInlineEdit({ ...inlineEdit, value: sanitizeDecimalInput(e.target.value) })}
                                className="w-full px-1.5 py-0.5 rounded bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-600 text-xs text-slate-900 dark:text-zinc-100"
                              />
                              <button type="button" disabled={inlineSaving} onClick={handleSaveInlineEdit} className="p-1 rounded bg-emerald-600 text-white"><Check className="w-3 h-3" /></button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setInlineEdit({ kind: "rf", id: inv.id, value: numToInputStr(inv.valor_atual_bruto) })}
                              className="font-semibold text-slate-900 dark:text-zinc-100 underline decoration-dotted underline-offset-2 cursor-pointer"
                            >
                              {brl(inv.valor_atual_bruto)}
                            </button>
                          )}
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] text-slate-400 dark:text-zinc-500 block">Líquido</span>
                          <span className="font-semibold text-slate-900 dark:text-zinc-100">{brl(liquido)}</span>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedRf(inv);
                            setRfTitulo(inv.titulo); setRfCategoria(inv.categoria);
                            setRfDataInicial(inv.data_inicial); setRfValorInvestido(numToInputStr(inv.valor_investido));
                            setRfValorBruto(numToInputStr(inv.valor_atual_bruto)); setRfTaxas(numToInputStr(inv.taxas_acumuladas)); setRfImposto(numToInputStr(inv.imposto_estimado));
                            setActiveModal("rf-edit");
                          }}
                          className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-zinc-200 flex items-center gap-1.5 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" /> Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => { setSelectedRf(inv); setActiveModal("rf-delete"); }}
                          className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-md cursor-pointer"
                          title="Excluir"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </section>
      )}

      {/* ── ABA 3: RENDA VARIÁVEL (AÇÕES & FIIs) ── */}
      {currentTab === "renda-variavel" && (
        <section className="space-y-4 animate-in fade-in">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">Ações e FIIs (ciclos de operação)</h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">Clique na cotação para atualizar rápido ou expanda o ciclo para ver os lotes.</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center bg-slate-100 dark:bg-zinc-900 p-0.5 rounded-md border border-slate-200 dark:border-white/[0.08] gap-0.5 text-xs font-medium">
                {(["ABERTO", "ENCERRADO", "TODOS"] as const).map(st => (
                  <button
                    key={st}
                    onClick={() => setFilterRvStatus(st)}
                    className={`px-2.5 py-1 rounded-sm transition-colors cursor-pointer ${
                      filterRvStatus === st
                        ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-100 shadow-2xs"
                        : "hover:text-slate-900 dark:hover:text-zinc-200 text-slate-500 dark:text-zinc-400"
                    }`}
                  >
                    {st === "ABERTO" ? "Abertos" : st === "ENCERRADO" ? "Encerrados" : "Todos"}
                  </button>
                ))}
              </div>

              <button
                onClick={openCreateRvModal}
                className="bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs px-3.5 py-2 rounded-md font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Novo ativo / ciclo
              </button>
            </div>
          </div>

          {renderSearchAndSortBar("Buscar ticker ou categoria (ex: PETR4, FII, ETF)...")}

          <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg overflow-hidden">
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-white/[0.06] text-[11px] font-medium text-slate-400 dark:text-zinc-500 uppercase tracking-wider bg-slate-50/70 dark:bg-zinc-950/50">
                    <th className="px-4 py-3">Ativo e categoria</th>
                    <th className="px-4 py-3 text-center">Cotas</th>
                    <th className="px-4 py-3 text-right">Preço médio</th>
                    <th className="px-4 py-3 text-right">Cotação</th>
                    <th className="px-4 py-3 text-right">Investido</th>
                    <th className="px-4 py-3 text-right">Bruto</th>
                    <th className="px-4 py-3 text-right">Dividendos</th>
                    <th className="px-4 py-3 text-right">Lucro total</th>
                    <th className="px-4 py-3 text-center">Status</th>
                    <th className="px-4 py-3 text-center">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs text-slate-700 dark:text-zinc-300">
                  {filteredRendaVariavel.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="p-8 text-center text-slate-400 dark:text-zinc-500">
                        Nenhum ciclo de renda variável encontrado neste filtro.
                      </td>
                    </tr>
                  ) : (
                    filteredRendaVariavel.map(asset => {
                      const isExpanded = expandedAssetIds.includes(asset.id);
                      const compras = asset.transacoes.filter(t => t.tipo === "COMPRA");
                      const vendas = asset.transacoes.filter(t => t.tipo === "VENDA");

                      const getVendasDoLote = (buyTx: any) => {
                        return vendas.filter(s => {
                          if (s.loteOrigemId === buyTx.id) return true;
                          if (!s.loteOrigemId && s.lotesOrigemInfo?.includes(`Lote #${buyTx.loteNumero}`)) return true;
                          return false;
                        });
                      };

                      const vendasVinculadasIds = new Set(compras.flatMap(b => getVendasDoLote(b).map(s => s.id)));
                      const vendasAvulsas = vendas.filter(s => !vendasVinculadasIds.has(s.id));

                      return (
                        <React.Fragment key={asset.id}>
                          <tr 
                            className={`hover:bg-slate-50/70 dark:hover:bg-zinc-800/40 transition-colors cursor-pointer ${
                              asset.status === "ENCERRADO" ? "opacity-75" : ""
                            } ${isExpanded ? "bg-slate-50/80 dark:bg-zinc-800/50" : ""}`}
                            onClick={() => toggleAssetExpand(asset.id)}
                          >
                            <td className="px-4 py-3.5">
                              <div className="flex items-center gap-2">
                                <button type="button" onClick={(e) => { e.stopPropagation(); toggleAssetExpand(asset.id); }} className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 rounded-md cursor-pointer">
                                  {isExpanded ? <ChevronDown className="w-4 h-4 text-slate-700 dark:text-zinc-200" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
                                </button>
                                <div>
                                  <p className="font-semibold text-slate-900 dark:text-zinc-100">{asset.titulo}</p>
                                  <span className="text-[11px] text-slate-400 dark:text-zinc-500 block">{asset.categoria}</span>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-center font-medium text-slate-800 dark:text-zinc-200 tabular-nums">{asset.quantidadeCotas}</td>
                            <td className="px-4 py-3.5 text-right text-slate-600 dark:text-zinc-400 tabular-nums">{brl(asset.precoMedio)}</td>
                            <td className="px-4 py-3.5 text-right font-medium text-slate-900 dark:text-zinc-100 tabular-nums" onClick={(e) => e.stopPropagation()}>
                              {inlineEdit?.kind === "rv" && inlineEdit.id === asset.id ? (
                                <div className="inline-flex items-center justify-end gap-1">
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    autoFocus
                                    value={inlineEdit.value}
                                    onChange={(e) => setInlineEdit({ ...inlineEdit, value: sanitizeDecimalInput(e.target.value) })}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") handleSaveInlineEdit();
                                      if (e.key === "Escape") setInlineEdit(null);
                                    }}
                                    className="w-20 px-2 py-1 rounded bg-white dark:bg-zinc-950 border border-slate-300 dark:border-zinc-600 text-xs text-right tabular-nums text-slate-900 dark:text-zinc-100 focus:outline-none"
                                  />
                                  <button type="button" disabled={inlineSaving} onClick={handleSaveInlineEdit} className="p-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer disabled:opacity-50" title="Salvar"><Check className="w-3 h-3" /></button>
                                  <button type="button" onClick={() => setInlineEdit(null)} className="p-1 rounded text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 cursor-pointer" title="Cancelar"><X className="w-3 h-3" /></button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setInlineEdit({ kind: "rv", id: asset.id, value: numToInputStr(asset.cotacaoAtual) })}
                                  title="Clique para atualizar a cotação rapidamente"
                                  className="hover:underline decoration-dotted underline-offset-4 cursor-pointer"
                                >
                                  {brl(asset.cotacaoAtual)}
                                </button>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-right font-medium text-slate-700 dark:text-zinc-300 tabular-nums">{brl(asset.valorInvestidoLiquido)}</td>
                            <td className="px-4 py-3.5 text-right font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">{brl(asset.valorAtualBruto)}</td>
                            <td className="px-4 py-3.5 text-right text-emerald-600 dark:text-emerald-400 font-medium tabular-nums">+{brl(asset.dividendosRecebidos)}</td>
                            <td className="px-4 py-3.5 text-right whitespace-nowrap tabular-nums">
                              <p className={`font-semibold whitespace-nowrap ${asset.lucroBruto >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>{asset.lucroBruto >= 0 ? "+" : ""}{brl(asset.lucroBruto)}</p>
                              <p className={`text-[11px] whitespace-nowrap ${asset.rentabilidade >= 0 ? "text-emerald-600/80 dark:text-emerald-400/80" : "text-rose-600/80 dark:text-rose-400/80"}`}>{asset.rentabilidade >= 0 ? "+" : ""}{asset.rentabilidade.toFixed(2)}%</p>
                            </td>
                            <td className="px-4 py-3.5 text-center">
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-zinc-300">
                                <span className={`w-1.5 h-1.5 rounded-full ${asset.status === "ABERTO" ? "bg-emerald-500" : "bg-slate-400 dark:bg-zinc-600"}`} />
                                {asset.status === "ABERTO" ? "Aberto" : "Encerrado"}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-center whitespace-nowrap min-w-[150px]" onClick={e => e.stopPropagation()}>
                              <div className="flex items-center justify-center gap-1 flex-nowrap whitespace-nowrap">
                                <button onClick={() => toggleAssetExpand(asset.id)} title="Expandir histórico" className={`p-1.5 rounded-md flex items-center gap-1 transition-colors cursor-pointer ${isExpanded ? "bg-slate-200/80 dark:bg-zinc-800 text-slate-900 dark:text-zinc-100 font-medium" : "text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800"}`}>
                                  <History className="w-3.5 h-3.5" /><span className="text-[11px] tabular-nums">{asset.transacoes.length}</span>
                                </button>
                                <button onClick={() => { setSelectedRv(asset); setRvTxTipo("COMPRA"); setRvTxData(new Date().toISOString().split("T")[0]); setRvTxQtd(""); setRvTxPreco(numToInputStr(asset.cotacaoAtual)); setRvTxTaxas(""); setRvTxLoteOrigemId(""); setSelectedTx(null); setActiveModal("rv-tx"); }} title="Lançar ordem" className="p-1.5 text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer"><ArrowRightLeft className="w-3.5 h-3.5" /></button>
                                <button onClick={() => { setSelectedRv(asset); setRvTitulo(asset.titulo); setRvCategoria(asset.categoria); setRvCotacaoAtual(numToInputStr(asset.cotacaoAtual)); setRvDividendos(numToInputStr(asset.dividendosRecebidos)); setRvStatus(asset.status); setActiveModal("rv-edit-asset"); }} title="Editar ciclo" className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer"><Pencil className="w-3.5 h-3.5" /></button>
                                <button onClick={() => handleToggleRvStatus(asset)} title="Alternar status" className="p-1.5 text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer"><CheckCircle2 className="w-3.5 h-3.5" /></button>
                                <button onClick={() => { setSelectedRv(asset); setActiveModal("rv-delete"); }} title="Excluir ciclo" className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-md transition-colors cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                              </div>
                            </td>
                          </tr>

                          {/* Submenu Árvore Ações */}
                          {isExpanded && (
                            <tr>
                              <td colSpan={10} className="p-0 bg-slate-50/70 dark:bg-zinc-950/60 border-b border-slate-200/80 dark:border-white/[0.06]">
                                <div className="p-4 flex flex-col gap-3">
                                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                    <div>
                                      <h4 className="text-xs font-semibold text-slate-900 dark:text-zinc-100">Lotes e vendas ({asset.titulo})</h4>
                                      <p className="text-[11px] text-slate-500 dark:text-zinc-400">Vendas aninhadas abaixo do lote de compra de origem.</p>
                                    </div>
                                    <button onClick={() => { setSelectedRv(asset); setRvTxTipo("COMPRA"); setRvTxData(new Date().toISOString().split("T")[0]); setRvTxQtd(""); setRvTxPreco(numToInputStr(asset.cotacaoAtual)); setRvTxTaxas(""); setRvTxLoteOrigemId(""); setSelectedTx(null); setActiveModal("rv-tx"); }} className="px-3 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer self-start sm:self-auto"><Plus className="w-3.5 h-3.5" /> Nova ordem</button>
                                  </div>

                                  <div className="bg-white dark:bg-zinc-900 rounded-lg border border-slate-200 dark:border-white/[0.08] overflow-hidden">
                                    <div className="overflow-x-auto">
                                      <table className="w-full text-left border-collapse text-xs">
                                        <thead>
                                          <tr className="bg-slate-50/70 dark:bg-zinc-950/50 border-b border-slate-200/80 dark:border-white/[0.06] text-[11px] font-medium text-slate-400 dark:text-zinc-500 uppercase tracking-wider">
                                            <th className="p-3">Lote / Venda</th><th className="p-3 text-center">Tipo</th><th className="p-3 text-center">Cotas</th><th className="p-3 text-right">Preço unit.</th><th className="p-3 text-right">Taxas</th><th className="p-3 text-right">Total ordem</th><th className="p-3 text-right">Lucro realizado</th><th className="p-3 text-center">Ações</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06] text-slate-700 dark:text-zinc-300">
                                          {compras.map(buyTx => (
                                            <React.Fragment key={buyTx.id}>
                                              <tr className="bg-slate-50/50 dark:bg-zinc-950/30 hover:bg-slate-100/60 dark:hover:bg-zinc-800/40 transition-colors">
                                                <td className="p-3"><div className="flex items-center gap-2"><span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-200/80 dark:bg-zinc-800 text-slate-800 dark:text-zinc-200 tabular-nums">Lote #{buyTx.loteNumero}</span><span className="text-slate-700 dark:text-zinc-300 font-medium tabular-nums">{formatDateDisplay(buyTx.data)}</span></div></td>
                                                <td className="p-3 text-center"><span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />Compra</span></td>
                                                <td className="p-3 text-center font-medium text-slate-900 dark:text-zinc-100 tabular-nums">{buyTx.quantidade}</td>
                                                <td className="p-3 text-right tabular-nums">{brl(buyTx.precoUnitario)}</td>
                                                <td className="p-3 text-right text-slate-500 dark:text-zinc-400 tabular-nums">{brl(buyTx.taxas)}</td>
                                                <td className="p-3 text-right font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">{brl((buyTx.quantidade * buyTx.precoUnitario) + buyTx.taxas)}</td>
                                                <td className="p-3 text-right text-[11px] text-slate-500 dark:text-zinc-400">Aporte do lote</td>
                                                <td className="p-3 text-center whitespace-nowrap"><div className="flex items-center justify-center gap-1"><button onClick={() => { setSelectedRv(asset); setSelectedTx(buyTx); setRvTxTipo(buyTx.tipo); setRvTxData(buyTx.data); setRvTxQtd(numToInputStr(buyTx.quantidade)); setRvTxPreco(numToInputStr(buyTx.precoUnitario)); setRvTxTaxas(numToInputStr(buyTx.taxas)); setRvTxLoteOrigemId(""); setActiveModal("rv-tx-edit"); }} className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 rounded-md cursor-pointer"><Pencil className="w-3.5 h-3.5" /></button><button onClick={() => handleDeleteRvTx(buyTx.id)} className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-md cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button></div></td>
                                              </tr>
                                              {getVendasDoLote(buyTx).map(saleTx => (
                                                <tr key={saleTx.id} className="hover:bg-slate-50/70 dark:hover:bg-zinc-800/40 transition-colors">
                                                  <td className="p-3 pl-8"><div className="flex items-center gap-2"><CornerDownRight className="w-3.5 h-3.5 text-slate-400 shrink-0" /><span className="text-slate-700 dark:text-zinc-300 font-medium">Venda abatida</span><span className="text-[11px] text-slate-400 dark:text-zinc-500 tabular-nums">({formatDateDisplay(saleTx.data)})</span></div></td>
                                                  <td className="p-3 text-center"><span className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 dark:text-rose-400"><span className="w-1.5 h-1.5 rounded-full bg-rose-500" />Venda</span></td>
                                                  <td className="p-3 text-center font-medium text-rose-600 dark:text-rose-400 tabular-nums">-{saleTx.quantidade}</td>
                                                  <td className="p-3 text-right tabular-nums">{brl(saleTx.precoUnitario)}</td>
                                                  <td className="p-3 text-right text-slate-500 dark:text-zinc-400 tabular-nums">{brl(saleTx.taxas)}</td>
                                                  <td className="p-3 text-right font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">{brl((saleTx.quantidade * saleTx.precoUnitario) + saleTx.taxas)}</td>
                                                  <td className="p-3 text-right tabular-nums"><p className={`font-semibold ${(saleTx.lucroRealizadoVenda || 0) >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>{(saleTx.lucroRealizadoVenda || 0) >= 0 ? "+" : ""}{brl(saleTx.lucroRealizadoVenda || 0)}</p><p className="text-[10px] text-slate-400 dark:text-zinc-500 truncate max-w-[180px]" title={saleTx.lotesOrigemInfo}>Lote #{buyTx.loteNumero}</p></td>
                                                  <td className="p-3 text-center whitespace-nowrap"><div className="flex items-center justify-center gap-1"><button onClick={() => { setSelectedRv(asset); setSelectedTx(saleTx); setRvTxTipo(saleTx.tipo); setRvTxData(saleTx.data); setRvTxQtd(numToInputStr(saleTx.quantidade)); setRvTxPreco(numToInputStr(saleTx.precoUnitario)); setRvTxTaxas(numToInputStr(saleTx.taxas)); setRvTxLoteOrigemId(saleTx.loteOrigemId || buyTx.id); setActiveModal("rv-tx-edit"); }} className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 rounded-md cursor-pointer"><Pencil className="w-3.5 h-3.5" /></button><button onClick={() => handleDeleteRvTx(saleTx.id)} className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-md cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button></div></td>
                                                </tr>
                                              ))}
                                            </React.Fragment>
                                          ))}
                                          {vendasAvulsas.map(saleTx => (
                                            <tr key={saleTx.id} className="hover:bg-slate-50/70 dark:hover:bg-zinc-800/40 transition-colors">
                                              <td className="p-3"><div className="flex items-center gap-2"><span className="text-slate-700 dark:text-zinc-300 font-medium tabular-nums">{formatDateDisplay(saleTx.data)}</span><span className="text-[11px] text-slate-400 dark:text-zinc-500">FIFO geral</span></div></td>
                                              <td className="p-3 text-center"><span className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 dark:text-rose-400"><span className="w-1.5 h-1.5 rounded-full bg-rose-500" />Venda</span></td>
                                              <td className="p-3 text-center font-medium text-rose-600 dark:text-rose-400 tabular-nums">-{saleTx.quantidade}</td>
                                              <td className="p-3 text-right tabular-nums">{brl(saleTx.precoUnitario)}</td>
                                              <td className="p-3 text-right text-slate-500 dark:text-zinc-400 tabular-nums">{brl(saleTx.taxas)}</td>
                                              <td className="p-3 text-right font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">{brl((saleTx.quantidade * saleTx.precoUnitario) + saleTx.taxas)}</td>
                                              <td className="p-3 text-right tabular-nums"><p className={`font-semibold ${(saleTx.lucroRealizadoVenda || 0) >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>{(saleTx.lucroRealizadoVenda || 0) >= 0 ? "+" : ""}{brl(saleTx.lucroRealizadoVenda || 0)}</p></td>
                                              <td className="p-3 text-center whitespace-nowrap"><div className="flex items-center justify-center gap-1"><button onClick={() => { setSelectedRv(asset); setSelectedTx(saleTx); setRvTxTipo(saleTx.tipo); setRvTxData(saleTx.data); setRvTxQtd(numToInputStr(saleTx.quantidade)); setRvTxPreco(numToInputStr(saleTx.precoUnitario)); setRvTxTaxas(numToInputStr(saleTx.taxas)); setRvTxLoteOrigemId(""); setActiveModal("rv-tx-edit"); }} className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 rounded-md cursor-pointer"><Pencil className="w-3.5 h-3.5" /></button><button onClick={() => handleDeleteRvTx(saleTx.id)} className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-md cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button></div></td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards - Ações e FIIs */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-white/[0.06]">
              {filteredRendaVariavel.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400 dark:text-zinc-500">
                  Nenhum ciclo de renda variável encontrado neste filtro.
                </div>
              ) : (
                filteredRendaVariavel.map((asset) => {
                  const isExpanded = expandedAssetIds.includes(asset.id);
                  const isInlineEditing = inlineEdit?.kind === "rv" && inlineEdit.id === asset.id;

                  return (
                    <div key={`mob-rv-${asset.id}`} className={`p-4 space-y-3 ${asset.status === "ENCERRADO" ? "opacity-80" : ""}`}>
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => toggleAssetExpand(asset.id)}
                          className="flex items-center gap-2 text-left min-w-0 cursor-pointer"
                        >
                          {isExpanded ? <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" /> : <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />}
                          <div className="min-w-0">
                            <p className="font-semibold text-sm text-slate-900 dark:text-zinc-100 truncate">
                              {asset.titulo}
                              <span className="ml-1.5 text-[11px] font-normal text-slate-400 dark:text-zinc-500">· {asset.categoria}</span>
                            </p>
                            <p className="text-[11px] text-slate-400 dark:text-zinc-500 tabular-nums">
                              {asset.quantidadeCotas} cotas · PM {brl(asset.precoMedio)}
                            </p>
                          </div>
                        </button>
                        <div className="text-right tabular-nums shrink-0">
                          <p className={`text-xs font-semibold ${asset.lucroBruto >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                            {asset.lucroBruto >= 0 ? "+" : ""}{brl(asset.lucroBruto)}
                          </p>
                          <p className="text-[11px] text-slate-400 dark:text-zinc-500">
                            {asset.rentabilidade >= 0 ? "+" : ""}{asset.rentabilidade.toFixed(2)}%
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 bg-slate-50 dark:bg-zinc-950/60 p-2.5 rounded-md border border-slate-200/80 dark:border-white/[0.06] text-xs tabular-nums">
                        <div>
                          <span className="text-[10px] text-slate-400 dark:text-zinc-500 block">Cotação</span>
                          {isInlineEditing ? (
                            <div className="flex items-center gap-1 mt-0.5">
                              <input
                                type="text"
                                inputMode="decimal"
                                autoFocus
                                value={inlineEdit.value}
                                onChange={(e) => setInlineEdit({ ...inlineEdit, value: sanitizeDecimalInput(e.target.value) })}
                                className="w-full px-1.5 py-0.5 rounded bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-600 text-xs text-slate-900 dark:text-zinc-100"
                              />
                              <button type="button" disabled={inlineSaving} onClick={handleSaveInlineEdit} className="p-1 rounded bg-emerald-600 text-white"><Check className="w-3 h-3" /></button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setInlineEdit({ kind: "rv", id: asset.id, value: numToInputStr(asset.cotacaoAtual) })}
                              className="font-semibold text-slate-900 dark:text-zinc-100 underline decoration-dotted underline-offset-2 cursor-pointer"
                            >
                              {brl(asset.cotacaoAtual)}
                            </button>
                          )}
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 dark:text-zinc-500 block">Bruto</span>
                          <span className="font-semibold text-slate-900 dark:text-zinc-100">{brl(asset.valorAtualBruto)}</span>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] text-slate-400 dark:text-zinc-500 block">Dividendos</span>
                          <span className="font-medium text-emerald-600 dark:text-emerald-400">+{brl(asset.dividendosRecebidos)}</span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => toggleAssetExpand(asset.id)}
                          className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 flex items-center gap-1 cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5" />
                          {asset.transacoes.length} ordem(ns)
                        </button>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => { setSelectedRv(asset); setRvTxTipo("COMPRA"); setRvTxData(new Date().toISOString().split("T")[0]); setRvTxQtd(""); setRvTxPreco(numToInputStr(asset.cotacaoAtual)); setRvTxTaxas(""); setRvTxLoteOrigemId(""); setSelectedTx(null); setActiveModal("rv-tx"); }}
                            className="px-2.5 py-1.5 text-xs font-medium rounded-md bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 flex items-center gap-1 cursor-pointer"
                          >
                            <ArrowRightLeft className="w-3 h-3" /> Ordem
                          </button>
                          <button
                            type="button"
                            onClick={() => { setSelectedRv(asset); setRvTitulo(asset.titulo); setRvCategoria(asset.categoria); setRvCotacaoAtual(numToInputStr(asset.cotacaoAtual)); setRvDividendos(numToInputStr(asset.dividendosRecebidos)); setRvStatus(asset.status); setActiveModal("rv-edit-asset"); }}
                            className="p-1.5 rounded-md border border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-zinc-300 cursor-pointer"
                            title="Editar ciclo"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => { setSelectedRv(asset); setActiveModal("rv-delete"); }}
                            className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 cursor-pointer"
                            title="Excluir ciclo"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="pt-2 border-t border-slate-100 dark:border-white/[0.06] space-y-2">
                          {asset.transacoes.map((tx) => (
                            <div key={`mob-rv-tx-${tx.id}`} className="p-2.5 rounded-md bg-slate-50/80 dark:bg-zinc-950/50 border border-slate-200/70 dark:border-white/[0.06] flex items-center justify-between gap-2 text-xs">
                              <div className="min-w-0">
                                <p className="font-medium text-slate-800 dark:text-zinc-200">
                                  <span className={tx.tipo === "COMPRA" ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}>{tx.tipo === "COMPRA" ? "Compra" : "Venda"}</span>
                                  {" · "}{tx.quantidade}x @ {brl(tx.precoUnitario)}
                                </p>
                                <p className="text-[11px] text-slate-400 dark:text-zinc-500 tabular-nums">{formatDateDisplay(tx.data)}</p>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button type="button" onClick={() => { setSelectedRv(asset); setSelectedTx(tx); setRvTxTipo(tx.tipo); setRvTxData(tx.data); setRvTxQtd(numToInputStr(tx.quantidade)); setRvTxPreco(numToInputStr(tx.precoUnitario)); setRvTxTaxas(numToInputStr(tx.taxas)); setRvTxLoteOrigemId(tx.loteOrigemId || ""); setActiveModal("rv-tx-edit"); }} className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 cursor-pointer"><Pencil className="w-3.5 h-3.5" /></button>
                                <button type="button" onClick={() => handleDeleteRvTx(tx.id)} className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </section>
      )}

      {/* ── ABA 4: CRIPTOMOEDAS (REPLICANDO CICLOS, SUBMENU DE LOTES E PREÇO MÉDIO) ── */}
      {currentTab === "cripto" && (
        <section className="space-y-4 animate-in fade-in">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">Criptomoedas e staking</h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">Controle por ciclos independentes, preço médio e lotes com vendas abatidas.</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center bg-slate-100 dark:bg-zinc-900 p-0.5 rounded-md border border-slate-200 dark:border-white/[0.08] gap-0.5 text-xs font-medium">
                {(["ABERTO", "ENCERRADO", "TODOS"] as const).map(st => (
                  <button
                    key={st}
                    onClick={() => setFilterCryptoStatus(st)}
                    className={`px-2.5 py-1 rounded-sm transition-colors cursor-pointer ${
                      filterCryptoStatus === st
                        ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-100 shadow-2xs"
                        : "hover:text-slate-900 dark:hover:text-zinc-200 text-slate-500 dark:text-zinc-400"
                    }`}
                  >
                    {st === "ABERTO" ? "Abertos" : st === "ENCERRADO" ? "Encerrados" : "Todos"}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleRefreshCryptoQuotes}
                disabled={refreshingCrypto}
                title="Buscar cotações atuais em Reais (BRL) para ciclos abertos"
                className="border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 text-xs px-3 py-2 rounded-md font-medium transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshingCrypto ? "animate-spin" : ""}`} />
                <span>{refreshingCrypto ? "Atualizando..." : "Atualizar cotações (BRL)"}</span>
              </button>

              <button
                onClick={openCreateCryptoModal}
                className="bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs px-3.5 py-2 rounded-md font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Novo ativo cripto
              </button>
            </div>
          </div>

          {renderSearchAndSortBar("Buscar token ou nome (ex: BTC, ETH, Solana)...")}

          <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg overflow-hidden">
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-white/[0.06] text-[11px] font-medium text-slate-400 dark:text-zinc-500 uppercase tracking-wider bg-slate-50/70 dark:bg-zinc-950/50">
                    <th className="px-4 py-3">Token e nome</th>
                    <th className="px-4 py-3 text-center">Moedas</th>
                    <th className="px-4 py-3 text-right">Preço médio</th>
                    <th className="px-4 py-3 text-right">Cotação</th>
                    <th className="px-4 py-3 text-right">Investido</th>
                    <th className="px-4 py-3 text-right">Bruto</th>
                    <th className="px-4 py-3 text-right">Lucro total</th>
                    <th className="px-4 py-3 text-center">Status</th>
                    <th className="px-4 py-3 text-center whitespace-nowrap min-w-[150px]">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs text-slate-700 dark:text-zinc-300">

                  {filteredCripto.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="p-8 text-center text-slate-400 dark:text-zinc-500">Nenhum ciclo cripto encontrado neste filtro.</td>
                    </tr>
                  ) : (
                    filteredCripto.map(crypto => {
                      const isExpanded = expandedCryptoIds.includes(crypto.id);
                      const compras = crypto.transacoes.filter(t => t.tipo === "COMPRA");
                      const vendas = crypto.transacoes.filter(t => t.tipo === "VENDA");

                      const getVendasDoLote = (buyTx: any) => {
                        return vendas.filter(s => {
                          if (s.loteOrigemId === buyTx.id) return true;
                          if (!s.loteOrigemId && s.lotesOrigemInfo?.includes(`Lote #${buyTx.loteNumero}`)) return true;
                          return false;
                        });
                      };

                      const vendasVinculadasIds = new Set(compras.flatMap(b => getVendasDoLote(b).map(s => s.id)));
                      const vendasAvulsas = vendas.filter(s => !vendasVinculadasIds.has(s.id));

                      return (
                        <React.Fragment key={crypto.id}>
                          {/* LINHA PRINCIPAL DO CICLO CRIPTO */}
                          <tr 
                            className={`hover:bg-slate-50/70 dark:hover:bg-zinc-800/40 transition-colors cursor-pointer ${
                              crypto.status === "ENCERRADO" ? "opacity-75" : ""
                            } ${isExpanded ? "bg-slate-50/80 dark:bg-zinc-800/50" : ""}`}
                            onClick={() => toggleCryptoExpand(crypto.id)}
                          >
                            <td className="px-4 py-3.5">
                              <div className="flex items-center gap-2">
                                <button type="button" onClick={(e) => { e.stopPropagation(); toggleCryptoExpand(crypto.id); }} className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 rounded-md cursor-pointer">
                                  {isExpanded ? <ChevronDown className="w-4 h-4 text-slate-700 dark:text-zinc-200" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
                                </button>
                                <div>
                                  <p className="font-semibold text-slate-900 dark:text-zinc-100">{crypto.token}</p>
                                  <span className="text-[11px] text-slate-400 dark:text-zinc-500">{crypto.nome}</span>
                                </div>
                              </div>
                            </td>

                            <td className="px-4 py-3.5 text-center font-medium text-slate-800 dark:text-zinc-200 tabular-nums truncate">{formatCryptoQty(crypto.quantidadeMoedas)}</td>
                            <td className="px-4 py-3.5 text-right text-slate-600 dark:text-zinc-400 tabular-nums truncate">{brl(crypto.precoMedio)}</td>
                            <td className="px-4 py-3.5 text-right font-medium text-slate-900 dark:text-zinc-100 tabular-nums" onClick={(e) => e.stopPropagation()}>
                              {inlineEdit?.kind === "crypto" && inlineEdit.id === crypto.id ? (
                                <div className="inline-flex items-center justify-end gap-1">
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    autoFocus
                                    value={inlineEdit.value}
                                    onChange={(e) => setInlineEdit({ ...inlineEdit, value: sanitizeDecimalInput(e.target.value) })}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") handleSaveInlineEdit();
                                      if (e.key === "Escape") setInlineEdit(null);
                                    }}
                                    className="w-24 px-2 py-1 rounded bg-white dark:bg-zinc-950 border border-slate-300 dark:border-zinc-600 text-xs text-right tabular-nums text-slate-900 dark:text-zinc-100 focus:outline-none"
                                  />
                                  <button type="button" disabled={inlineSaving} onClick={handleSaveInlineEdit} className="p-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer disabled:opacity-50" title="Salvar"><Check className="w-3 h-3" /></button>
                                  <button type="button" onClick={() => setInlineEdit(null)} className="p-1 rounded text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 cursor-pointer" title="Cancelar"><X className="w-3 h-3" /></button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setInlineEdit({ kind: "crypto", id: crypto.id, value: numToInputStr(crypto.cotacaoAtual) })}
                                  title="Clique para atualizar a cotação rapidamente"
                                  className="hover:underline decoration-dotted underline-offset-4 cursor-pointer"
                                >
                                  {brl(crypto.cotacaoAtual)}
                                </button>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-right font-medium text-slate-700 dark:text-zinc-300 tabular-nums truncate">{brl(crypto.custoTotalInvestido)}</td>
                            <td className="px-4 py-3.5 text-right font-semibold text-slate-900 dark:text-zinc-100 tabular-nums truncate">{brl(crypto.valorAtualBruto)}</td>

                            <td className="px-4 py-3.5 text-right whitespace-nowrap tabular-nums">
                              <p className={`font-semibold whitespace-nowrap ${crypto.lucroReal >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                                {crypto.lucroReal >= 0 ? "+" : ""}{brl(crypto.lucroReal)}
                              </p>
                              <p className={`text-[11px] whitespace-nowrap ${crypto.rentabilidade >= 0 ? "text-emerald-600/80 dark:text-emerald-400/80" : "text-rose-600/80 dark:text-rose-400/80"}`}>
                                {crypto.rentabilidade >= 0 ? "+" : ""}{crypto.rentabilidade.toFixed(2)}%
                              </p>
                            </td>

                            <td className="px-4 py-3.5 text-center">
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-zinc-300">
                                <span className={`w-1.5 h-1.5 rounded-full ${crypto.status === "ABERTO" ? "bg-emerald-500" : "bg-slate-400 dark:bg-zinc-600"}`} />
                                {crypto.status === "ABERTO" ? "Aberto" : "Encerrado"}
                              </span>
                            </td>

                            <td className="px-4 py-3.5 text-center whitespace-nowrap min-w-[150px]" onClick={e => e.stopPropagation()}>
                              <div className="flex items-center justify-center gap-1 flex-nowrap whitespace-nowrap">
                                <button onClick={() => toggleCryptoExpand(crypto.id)} title="Expandir lotes" className={`p-1.5 rounded-md flex items-center gap-1 transition-colors cursor-pointer ${isExpanded ? "bg-slate-200/80 dark:bg-zinc-800 text-slate-900 dark:text-zinc-100 font-medium" : "text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800"}`}>
                                  <History className="w-3.5 h-3.5" /><span className="text-[11px] tabular-nums">{crypto.transacoes.length}</span>
                                </button>

                                <button onClick={() => { setSelectedCrypto(crypto); setCryptoTxTipo("COMPRA"); setCryptoTxData(new Date().toISOString().split("T")[0]); setCryptoTxQtd(""); setCryptoTxPreco(numToInputStr(crypto.cotacaoAtual)); setCryptoTxTaxas(""); setCryptoTxLoteOrigemId(""); setSelectedTx(null); setActiveModal("crypto-tx"); }} title="Lançar ordem cripto" className="p-1.5 text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer">
                                  <ArrowRightLeft className="w-3.5 h-3.5" />
                                </button>

                                <button onClick={() => { setSelectedCrypto(crypto); setCryptoToken(crypto.token); setCryptoNome(crypto.nome); setCryptoCotacao(numToInputStr(crypto.cotacaoAtual)); setCryptoStatus(crypto.status); setCryptoQtdEdit(numToInputStr(crypto.quantidadeMoedas)); setCryptoCustoTotalEdit(numToInputStr(crypto.custoTotalInvestido)); setActiveModal("crypto-edit-asset"); }} title="Editar ciclo cripto" className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer">
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>

                                <button onClick={() => { setSelectedCrypto(crypto); setActiveModal("crypto-delete"); }} title="Excluir ciclo" className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-md transition-colors cursor-pointer">
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>

                          {/* Submenu Árvore Hierárquica Cripto */}
                          {isExpanded && (
                            <tr>
                              <td colSpan={9} className="p-0 bg-slate-50/70 dark:bg-zinc-950/60 border-b border-slate-200/80 dark:border-white/[0.06]">
                                <div className="p-4 flex flex-col gap-3">
                                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                    <div>
                                      <h4 className="text-xs font-semibold text-slate-900 dark:text-zinc-100">Lotes cripto e vendas ({crypto.token})</h4>
                                      <p className="text-[11px] text-slate-500 dark:text-zinc-400">Lotes de compra e vendas abatidas.</p>
                                    </div>
                                    <button onClick={() => { setSelectedCrypto(crypto); setCryptoTxTipo("COMPRA"); setCryptoTxData(new Date().toISOString().split("T")[0]); setCryptoTxQtd(""); setCryptoTxPreco(numToInputStr(crypto.cotacaoAtual)); setCryptoTxTaxas(""); setCryptoTxLoteOrigemId(""); setSelectedTx(null); setActiveModal("crypto-tx"); }} className="px-3 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer self-start sm:self-auto"><Plus className="w-3.5 h-3.5" /> Nova ordem cripto</button>
                                  </div>

                                  <div className="bg-white dark:bg-zinc-900 rounded-lg border border-slate-200 dark:border-white/[0.08] overflow-hidden">
                                    <div className="overflow-x-auto">
                                      <table className="w-full text-left border-collapse text-xs">
                                        <thead>
                                          <tr className="bg-slate-50/70 dark:bg-zinc-950/50 border-b border-slate-200/80 dark:border-white/[0.06] text-[11px] font-medium text-slate-400 dark:text-zinc-500 uppercase tracking-wider">
                                            <th className="p-3">Lote / Venda</th><th className="p-3 text-center">Tipo</th><th className="p-3 text-center">Moedas</th><th className="p-3 text-right">Preço unit.</th><th className="p-3 text-right">Taxas</th><th className="p-3 text-right">Total ordem</th><th className="p-3 text-right">Lucro realizado</th><th className="p-3 text-center whitespace-nowrap">Ações</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06] text-slate-700 dark:text-zinc-300">
                                          {compras.map(buyTx => (
                                            <React.Fragment key={buyTx.id}>
                                              <tr className="bg-slate-50/50 dark:bg-zinc-950/30 hover:bg-slate-100/60 dark:hover:bg-zinc-800/40 transition-colors">
                                                <td className="p-3"><div className="flex items-center gap-2"><span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-200/80 dark:bg-zinc-800 text-slate-800 dark:text-zinc-200 tabular-nums">Lote #{buyTx.loteNumero}</span><span className="text-slate-700 dark:text-zinc-300 font-medium tabular-nums">{formatDateDisplay(buyTx.data)}</span></div></td>
                                                <td className="p-3 text-center"><span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />Compra</span></td>
                                                <td className="p-3 text-center font-medium text-slate-900 dark:text-zinc-100 tabular-nums">{formatCryptoQty(buyTx.quantidade)}</td>
                                                <td className="p-3 text-right tabular-nums">{brl(buyTx.precoUnitario)}</td>
                                                <td className="p-3 text-right text-slate-500 dark:text-zinc-400 tabular-nums">{brl(buyTx.taxas)}</td>
                                                <td className="p-3 text-right font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">{brl((buyTx.quantidade * buyTx.precoUnitario) + buyTx.taxas)}</td>
                                                <td className="p-3 text-right text-[11px] text-slate-500 dark:text-zinc-400">Aporte do lote</td>
                                                <td className="p-3 text-center whitespace-nowrap"><div className="flex items-center justify-center gap-1"><button onClick={() => { setSelectedCrypto(crypto); setSelectedTx(buyTx); setCryptoTxTipo(buyTx.tipo); setCryptoTxData(buyTx.data); setCryptoTxQtd(numToInputStr(buyTx.quantidade)); setCryptoTxPreco(numToInputStr(buyTx.precoUnitario)); setCryptoTxTaxas(numToInputStr(buyTx.taxas)); setCryptoTxLoteOrigemId(""); setActiveModal("crypto-tx-edit"); }} className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 rounded-md cursor-pointer"><Pencil className="w-3.5 h-3.5" /></button><button onClick={() => handleDeleteCryptoTx(buyTx.id)} className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-md cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button></div></td>
                                              </tr>
                                              {getVendasDoLote(buyTx).map(saleTx => (
                                                <tr key={saleTx.id} className="hover:bg-slate-50/70 dark:hover:bg-zinc-800/40 transition-colors">
                                                  <td className="p-3 pl-8"><div className="flex items-center gap-2"><CornerDownRight className="w-3.5 h-3.5 text-slate-400 shrink-0" /><span className="text-slate-700 dark:text-zinc-300 font-medium">Venda abatida</span><span className="text-[11px] text-slate-400 dark:text-zinc-500 tabular-nums">({formatDateDisplay(saleTx.data)})</span></div></td>
                                                  <td className="p-3 text-center"><span className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 dark:text-rose-400"><span className="w-1.5 h-1.5 rounded-full bg-rose-500" />Venda</span></td>
                                                  <td className="p-3 text-center font-medium text-rose-600 dark:text-rose-400 tabular-nums">-{formatCryptoQty(saleTx.quantidade)}</td>
                                                  <td className="p-3 text-right tabular-nums">{brl(saleTx.precoUnitario)}</td>
                                                  <td className="p-3 text-right text-slate-500 dark:text-zinc-400 tabular-nums">{brl(saleTx.taxas)}</td>
                                                  <td className="p-3 text-right font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">{brl((saleTx.quantidade * saleTx.precoUnitario) + saleTx.taxas)}</td>
                                                  <td className="p-3 text-right tabular-nums"><p className={`font-semibold ${(saleTx.lucroRealizadoVenda || 0) >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>{(saleTx.lucroRealizadoVenda || 0) >= 0 ? "+" : ""}{brl(saleTx.lucroRealizadoVenda || 0)}</p><p className="text-[10px] text-slate-400 dark:text-zinc-500 truncate max-w-[180px]" title={saleTx.lotesOrigemInfo}>Lote #{buyTx.loteNumero}</p></td>
                                                  <td className="p-3 text-center whitespace-nowrap"><div className="flex items-center justify-center gap-1"><button onClick={() => { setSelectedCrypto(crypto); setSelectedTx(saleTx); setCryptoTxTipo(saleTx.tipo); setCryptoTxData(saleTx.data); setCryptoTxQtd(numToInputStr(saleTx.quantidade)); setCryptoTxPreco(numToInputStr(saleTx.precoUnitario)); setCryptoTxTaxas(numToInputStr(saleTx.taxas)); setCryptoTxLoteOrigemId(saleTx.loteOrigemId || buyTx.id); setActiveModal("crypto-tx-edit"); }} className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 rounded-md cursor-pointer"><Pencil className="w-3.5 h-3.5" /></button><button onClick={() => handleDeleteCryptoTx(saleTx.id)} className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-md cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button></div></td>
                                                </tr>
                                              ))}
                                            </React.Fragment>
                                          ))}
                                          {vendasAvulsas.map(saleTx => (
                                            <tr key={saleTx.id} className="hover:bg-slate-50/70 dark:hover:bg-zinc-800/40 transition-colors">
                                              <td className="p-3"><div className="flex items-center gap-2"><span className="text-slate-700 dark:text-zinc-300 font-medium tabular-nums">{formatDateDisplay(saleTx.data)}</span><span className="text-[11px] text-slate-400 dark:text-zinc-500">FIFO geral</span></div></td>
                                              <td className="p-3 text-center"><span className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 dark:text-rose-400"><span className="w-1.5 h-1.5 rounded-full bg-rose-500" />Venda</span></td>
                                              <td className="p-3 text-center font-medium text-rose-600 dark:text-rose-400 tabular-nums">-{formatCryptoQty(saleTx.quantidade)}</td>
                                              <td className="p-3 text-right tabular-nums">{brl(saleTx.precoUnitario)}</td>
                                              <td className="p-3 text-right text-slate-500 dark:text-zinc-400 tabular-nums">{brl(saleTx.taxas)}</td>
                                              <td className="p-3 text-right font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">{brl((saleTx.quantidade * saleTx.precoUnitario) + saleTx.taxas)}</td>
                                              <td className="p-3 text-right tabular-nums"><p className={`font-semibold ${(saleTx.lucroRealizadoVenda || 0) >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>{(saleTx.lucroRealizadoVenda || 0) >= 0 ? "+" : ""}{brl(saleTx.lucroRealizadoVenda || 0)}</p></td>
                                              <td className="p-3 text-center whitespace-nowrap"><div className="flex items-center justify-center gap-1"><button onClick={() => { setSelectedCrypto(crypto); setSelectedTx(saleTx); setCryptoTxTipo(saleTx.tipo); setCryptoTxData(saleTx.data); setCryptoTxQtd(numToInputStr(saleTx.quantidade)); setCryptoTxPreco(numToInputStr(saleTx.precoUnitario)); setCryptoTxTaxas(numToInputStr(saleTx.taxas)); setCryptoTxLoteOrigemId(""); setActiveModal("crypto-tx-edit"); }} className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 rounded-md cursor-pointer"><Pencil className="w-3.5 h-3.5" /></button><button onClick={() => handleDeleteCryptoTx(saleTx.id)} className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-md cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button></div></td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards - Criptomoedas */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-white/[0.06]">
              {filteredCripto.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400 dark:text-zinc-500">
                  Nenhum ciclo cripto encontrado neste filtro.
                </div>
              ) : (
                filteredCripto.map((crypto) => {
                  const isExpanded = expandedCryptoIds.includes(crypto.id);
                  const isInlineEditing = inlineEdit?.kind === "crypto" && inlineEdit.id === crypto.id;

                  return (
                    <div key={`mob-cr-${crypto.id}`} className={`p-4 space-y-3 ${crypto.status === "ENCERRADO" ? "opacity-80" : ""}`}>
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => toggleCryptoExpand(crypto.id)}
                          className="flex items-center gap-2 text-left min-w-0 cursor-pointer"
                        >
                          {isExpanded ? <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" /> : <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />}
                          <div className="min-w-0">
                            <p className="font-semibold text-sm text-slate-900 dark:text-zinc-100 truncate">
                              {crypto.token}
                              <span className="ml-1.5 text-[11px] font-normal text-slate-400 dark:text-zinc-500">· {crypto.nome}</span>
                            </p>
                            <p className="text-[11px] text-slate-400 dark:text-zinc-500 tabular-nums">
                              {formatCryptoQty(crypto.quantidadeMoedas)} un · PM {brl(crypto.precoMedio)}
                            </p>
                          </div>
                        </button>
                        <div className="text-right tabular-nums shrink-0">
                          <p className={`text-xs font-semibold ${crypto.lucroReal >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                            {crypto.lucroReal >= 0 ? "+" : ""}{brl(crypto.lucroReal)}
                          </p>
                          <p className="text-[11px] text-slate-400 dark:text-zinc-500">
                            {crypto.rentabilidade >= 0 ? "+" : ""}{crypto.rentabilidade.toFixed(2)}%
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 bg-slate-50 dark:bg-zinc-950/60 p-2.5 rounded-md border border-slate-200/80 dark:border-white/[0.06] text-xs tabular-nums">
                        <div>
                          <span className="text-[10px] text-slate-400 dark:text-zinc-500 block">Cotação</span>
                          {isInlineEditing ? (
                            <div className="flex items-center gap-1 mt-0.5">
                              <input
                                type="text"
                                inputMode="decimal"
                                autoFocus
                                value={inlineEdit.value}
                                onChange={(e) => setInlineEdit({ ...inlineEdit, value: sanitizeDecimalInput(e.target.value) })}
                                className="w-full px-1.5 py-0.5 rounded bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-600 text-xs text-slate-900 dark:text-zinc-100"
                              />
                              <button type="button" disabled={inlineSaving} onClick={handleSaveInlineEdit} className="p-1 rounded bg-emerald-600 text-white"><Check className="w-3 h-3" /></button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setInlineEdit({ kind: "crypto", id: crypto.id, value: numToInputStr(crypto.cotacaoAtual) })}
                              className="font-semibold text-slate-900 dark:text-zinc-100 underline decoration-dotted underline-offset-2 cursor-pointer"
                            >
                              {brl(crypto.cotacaoAtual)}
                            </button>
                          )}
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 dark:text-zinc-500 block">Investido</span>
                          <span className="font-medium text-slate-700 dark:text-zinc-300">{brl(crypto.custoTotalInvestido)}</span>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] text-slate-400 dark:text-zinc-500 block">Bruto</span>
                          <span className="font-semibold text-slate-900 dark:text-zinc-100">{brl(crypto.valorAtualBruto)}</span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => toggleCryptoExpand(crypto.id)}
                          className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 flex items-center gap-1 cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5" />
                          {crypto.transacoes.length} ordem(ns)
                        </button>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => { setSelectedCrypto(crypto); setCryptoTxTipo("COMPRA"); setCryptoTxData(new Date().toISOString().split("T")[0]); setCryptoTxQtd(""); setCryptoTxPreco(numToInputStr(crypto.cotacaoAtual)); setCryptoTxTaxas(""); setCryptoTxLoteOrigemId(""); setSelectedTx(null); setActiveModal("crypto-tx"); }}
                            className="px-2.5 py-1.5 text-xs font-medium rounded-md bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 flex items-center gap-1 cursor-pointer"
                          >
                            <ArrowRightLeft className="w-3 h-3" /> Ordem
                          </button>
                          <button
                            type="button"
                            onClick={() => { setSelectedCrypto(crypto); setCryptoToken(crypto.token); setCryptoNome(crypto.nome); setCryptoCotacao(numToInputStr(crypto.cotacaoAtual)); setCryptoStatus(crypto.status); setCryptoQtdEdit(numToInputStr(crypto.quantidadeMoedas)); setCryptoCustoTotalEdit(numToInputStr(crypto.custoTotalInvestido)); setActiveModal("crypto-edit-asset"); }}
                            className="p-1.5 rounded-md border border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-zinc-300 cursor-pointer"
                            title="Editar ciclo cripto"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => { setSelectedCrypto(crypto); setActiveModal("crypto-delete"); }}
                            className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 cursor-pointer"
                            title="Excluir ciclo"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="pt-2 border-t border-slate-100 dark:border-white/[0.06] space-y-2">
                          {crypto.transacoes.map((tx) => (
                            <div key={`mob-cr-tx-${tx.id}`} className="p-2.5 rounded-md bg-slate-50/80 dark:bg-zinc-950/50 border border-slate-200/70 dark:border-white/[0.06] flex items-center justify-between gap-2 text-xs">
                              <div className="min-w-0">
                                <p className="font-medium text-slate-800 dark:text-zinc-200">
                                  <span className={tx.tipo === "COMPRA" ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}>{tx.tipo === "COMPRA" ? "Compra" : "Venda"}</span>
                                  {" · "}{formatCryptoQty(tx.quantidade)} @ {brl(tx.precoUnitario)}
                                </p>
                                <p className="text-[11px] text-slate-400 dark:text-zinc-500 tabular-nums">{formatDateDisplay(tx.data)}</p>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button type="button" onClick={() => { setSelectedCrypto(crypto); setSelectedTx(tx); setCryptoTxTipo(tx.tipo); setCryptoTxData(tx.data); setCryptoTxQtd(numToInputStr(tx.quantidade)); setCryptoTxPreco(numToInputStr(tx.precoUnitario)); setCryptoTxTaxas(numToInputStr(tx.taxas)); setCryptoTxLoteOrigemId(tx.loteOrigemId || ""); setActiveModal("crypto-tx-edit"); }} className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 cursor-pointer"><Pencil className="w-3.5 h-3.5" /></button>
                                <button type="button" onClick={() => handleDeleteCryptoTx(tx.id)} className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </section>
      )}

      {/* ── ABA 5: APOSTAS / BANCAS ───────────────────────────────────────────── */}
      {currentTab === "apostas" && (
        <section className="space-y-4 animate-in fade-in">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">Gestão de bancas e apostas</h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                Saldo atual = Banca inicial + Lucro acumulado + Depósitos − Saques
              </p>
            </div>
            <button
              onClick={openCreateBetModal}
              className="bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs px-3.5 py-2 rounded-md font-medium transition-colors flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
            >
              <Plus className="w-3.5 h-3.5" /> Nova plataforma
            </button>
          </div>

          {renderSearchAndSortBar("Buscar plataforma (ex: Stake, Betano)...")}

          <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg overflow-hidden">
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-white/[0.06] text-[11px] font-medium text-slate-400 dark:text-zinc-500 uppercase tracking-wider bg-slate-50/70 dark:bg-zinc-950/50">
                    <th className="px-4 py-3">Plataforma</th>
                    <th className="px-4 py-3 text-right">Banca inicial</th>
                    <th className="px-4 py-3 text-right">Lucro acumulado</th>
                    <th className="px-4 py-3 text-right">Total sacado</th>
                    <th className="px-4 py-3 text-right">Saldo em banca</th>
                    <th className="px-4 py-3 text-center whitespace-nowrap min-w-[210px]">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06] text-xs text-slate-700 dark:text-zinc-300">
                  {filteredApostas.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-slate-400 dark:text-zinc-500">Nenhuma banca encontrada.</td>
                    </tr>
                  ) : (
                    filteredApostas.map(b => {
                      const isExpanded = expandedBetIds.includes(b.id);
                      const movsOrdenadas = b.movimentacoes;

                      const openEditBancaModal = () => {
                        setSelectedBet(b);
                        setBetBancaInicial(numToInputStr(b.bancaInicial));
                        setBetLucroAtual(numToInputStr(b.lucroAcumulado));
                        setBetDataInicial(b.dataInicial);
                        setActiveModal("bet-edit");
                      };

                      const openNewMovModal = () => {
                        setSelectedBet(b);
                        setBetTxTipo("LUCRO");
                        setBetTxValor("");
                        setBetTxData(new Date().toISOString().split("T")[0]);
                        setActiveModal("bet-tx");
                      };

                      return (
                        <React.Fragment key={b.id}>
                          {/* LINHA PRINCIPAL DA PLATAFORMA */}
                          <tr
                            className={`hover:bg-slate-50/70 dark:hover:bg-zinc-800/40 transition-colors cursor-pointer ${isExpanded ? "bg-slate-50/80 dark:bg-zinc-800/50" : ""}`}
                            onClick={() => toggleBetExpand(b.id)}
                          >
                            <td className="px-4 py-3.5">
                              <div className="flex items-center gap-2">
                                <button type="button" onClick={e => { e.stopPropagation(); toggleBetExpand(b.id); }} className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 rounded-md cursor-pointer">
                                  {isExpanded ? <ChevronDown className="w-4 h-4 text-slate-700 dark:text-zinc-200" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
                                </button>
                                <div>
                                  <p className="font-semibold text-slate-900 dark:text-zinc-100 text-sm">{b.nomePlataforma}</p>
                                  <span className="text-[11px] text-slate-400 dark:text-zinc-500">{b.movimentacoes.length} movimentação(ões)</span>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-right font-medium text-slate-700 dark:text-zinc-300 font-tnum tabular-nums">
                              <div>{brl(b.totalDepositado)}</div>
                              {b.depositosExtras > 0 && (
                                <span className="text-[11px] text-slate-400 dark:text-zinc-500 block">
                                  Ini {brl(b.bancaInicial)} + Dep {brl(b.depositosExtras)}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-right whitespace-nowrap font-tnum tabular-nums">
                              <strong className={`font-semibold text-sm whitespace-nowrap ${b.lucroAcumulado >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                                {b.lucroAcumulado >= 0 ? "+" : ""}{brl(b.lucroAcumulado)}
                              </strong>
                            </td>
                            <td className="px-4 py-3.5 text-right text-slate-700 dark:text-zinc-300 font-medium font-tnum tabular-nums">{brl(b.totalSacado)}</td>
                            <td className={`px-4 py-3.5 text-right font-semibold text-sm font-tnum tabular-nums ${b.saldoAtualBruto < 0 ? "text-rose-600 dark:text-rose-400" : "text-slate-900 dark:text-zinc-100"}`}>
                              {brl(b.saldoAtualBruto)}
                            </td>
                            <td className="px-4 py-3.5 text-center whitespace-nowrap min-w-[210px]" onClick={e => e.stopPropagation()}>
                              <div className="flex items-center justify-center gap-1.5 flex-nowrap whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); toggleBetExpand(b.id); }}
                                  title="Ver histórico cronológico"
                                  className={`p-1.5 rounded-md flex items-center gap-1 transition-colors cursor-pointer ${isExpanded ? "bg-slate-200/80 dark:bg-zinc-800 text-slate-900 dark:text-zinc-100 font-medium" : "text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800"}`}
                                >
                                  <History className="w-3.5 h-3.5 pointer-events-none" /><span className="text-[11px] tabular-nums pointer-events-none">{b.movimentacoes.length}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); openNewMovModal(); }}
                                  title="Nova movimentação / lucro"
                                  className="px-2.5 py-1 text-[11px] font-medium bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md transition-colors cursor-pointer"
                                >
                                  + Mov / Lucro
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); openEditBancaModal(); }}
                                  title="Editar banca / lucro"
                                  className="px-2.5 py-1 text-[11px] font-medium border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 text-slate-700 dark:bg-zinc-900 dark:hover:bg-zinc-800 dark:text-zinc-200 rounded-md transition-colors cursor-pointer"
                                >
                                  Editar
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); handleDeleteBetPlatform(b); }}
                                  title="Excluir plataforma"
                                  className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-md transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5 pointer-events-none" />
                                </button>
                              </div>
                            </td>
                          </tr>

                          {/* SUBMENU EXPANDIDO — HISTÓRICO CRONOLÓGICO */}
                          {isExpanded && (
                            <tr>
                              <td colSpan={6} className="p-0 bg-slate-50/70 dark:bg-zinc-950/60 border-b border-slate-200/80 dark:border-white/[0.06]">
                                <div className="p-4 flex flex-col gap-3">
                                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                    <div>
                                      <h4 className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                                        Histórico cronológico — {b.nomePlataforma}
                                      </h4>
                                      <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                                        Banca inicial, lucros/prejuízos, depósitos extras e saques.
                                      </p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={openEditBancaModal}
                                        className="px-3 py-1.5 border border-slate-200 dark:border-white/[0.1] bg-white hover:bg-slate-50 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 rounded-md text-xs font-medium transition-colors cursor-pointer"
                                      >
                                        Editar banca
                                      </button>
                                      <button
                                        type="button"
                                        onClick={openNewMovModal}
                                        className="px-3 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                                      >
                                        <Plus className="w-3.5 h-3.5" /> Nova movimentação
                                      </button>
                                    </div>
                                  </div>

                                  <div className="bg-white dark:bg-zinc-900 rounded-lg border border-slate-200 dark:border-white/[0.08] overflow-hidden">
                                    <div className="overflow-x-auto">
                                      <table className="w-full text-left border-collapse text-xs">
                                        <thead>
                                          <tr className="bg-slate-50/70 dark:bg-zinc-950/50 border-b border-slate-200/80 dark:border-white/[0.06] text-[11px] font-medium text-slate-400 dark:text-zinc-500 uppercase tracking-wider">
                                            <th className="p-3">ID / Data</th>
                                            <th className="p-3 text-center">Tipo</th>
                                            <th className="p-3 text-right">Valor (R$)</th>
                                            <th className="p-3 text-right">Saldo parcial</th>
                                            <th className="p-3 text-center whitespace-nowrap min-w-[90px]">Ações</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06] text-slate-700 dark:text-zinc-300">
                                          {/* LINHA 0: BANCA INICIAL */}
                                          <tr className="bg-slate-50/50 dark:bg-zinc-950/30">
                                            <td className="p-3">
                                              <div className="flex items-center gap-2">
                                                <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-200/80 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200">
                                                  Início
                                                </span>
                                                <span className="text-slate-600 dark:text-zinc-300 tabular-nums">{formatDateDisplay(b.dataInicial)}</span>
                                              </div>
                                            </td>
                                            <td className="p-3 text-center">
                                              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-zinc-300">
                                                <span className="w-1.5 h-1.5 rounded-full bg-slate-400 dark:bg-zinc-500" />
                                                Banca inicial
                                              </span>
                                            </td>
                                            <td className="p-3 text-right font-medium text-slate-700 dark:text-zinc-200 font-tnum tabular-nums">
                                              {brl(b.bancaInicial)}
                                            </td>
                                            <td className="p-3 text-right font-semibold text-slate-900 dark:text-zinc-100 font-tnum tabular-nums">
                                              {brl(b.bancaInicial)}
                                            </td>
                                            <td className="p-3 text-center">
                                              <button
                                                type="button"
                                                onClick={openEditBancaModal}
                                                className="text-xs font-medium text-slate-600 dark:text-zinc-300 hover:text-slate-950 dark:hover:text-white underline underline-offset-2 cursor-pointer"
                                              >
                                                Editar
                                              </button>
                                            </td>
                                          </tr>

                                          {/* MOVIMENTAÇÕES CRONOLÓGICAS */}
                                          {(() => {
                                            let saldoParcial = b.bancaInicial;
                                            return movsOrdenadas.map((mov, idx) => {
                                              let dotClass = "";
                                              let sinal = "";
                                              let corValor = "";
                                              let labelTipo: string = mov.tipo;

                                              if (mov.tipo === "LUCRO") {
                                                saldoParcial = Math.round((saldoParcial + mov.valor) * 100) / 100;
                                                dotClass = "bg-emerald-500";
                                                sinal = "+";
                                                corValor = "text-emerald-600 dark:text-emerald-400";
                                                labelTipo = "Lucro";
                                              } else if (mov.tipo === "PREJUIZO") {
                                                saldoParcial = Math.round((saldoParcial - mov.valor) * 100) / 100;
                                                dotClass = "bg-amber-500";
                                                sinal = "-";
                                                corValor = "text-amber-600 dark:text-amber-400";
                                                labelTipo = "Prejuízo";
                                              } else if (mov.tipo === "DEPOSITO") {
                                                saldoParcial = Math.round((saldoParcial + mov.valor) * 100) / 100;
                                                dotClass = "bg-teal-500";
                                                sinal = "+";
                                                corValor = "text-teal-600 dark:text-teal-400";
                                                labelTipo = "Depósito";
                                              } else {
                                                saldoParcial = Math.round((saldoParcial - mov.valor) * 100) / 100;
                                                dotClass = "bg-rose-500";
                                                sinal = "-";
                                                corValor = "text-rose-600 dark:text-rose-400";
                                                labelTipo = "Saque";
                                              }

                                              return (
                                                <tr key={mov.id} className="hover:bg-slate-50/70 dark:hover:bg-zinc-800/40 transition-colors">
                                                  <td className="p-3">
                                                    <div className="flex items-center gap-2">
                                                      <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 tabular-nums">
                                                        #{idx + 1}
                                                      </span>
                                                      <span className="text-slate-600 dark:text-zinc-300 tabular-nums">{formatDateDisplay(mov.data)}</span>
                                                    </div>
                                                  </td>
                                                  <td className="p-3 text-center">
                                                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 dark:text-zinc-300">
                                                      <span className={`w-1.5 h-1.5 rounded-full ${dotClass}`} />
                                                      {labelTipo}
                                                    </span>
                                                  </td>
                                                  <td className="p-3 text-right font-tnum tabular-nums">
                                                    <span className={`font-semibold ${corValor}`}>
                                                      {sinal}{brl(mov.valor)}
                                                    </span>
                                                  </td>
                                                  <td className="p-3 text-right font-tnum tabular-nums">
                                                    <span className={`font-semibold ${saldoParcial < 0 ? "text-rose-600 dark:text-rose-400" : "text-slate-900 dark:text-zinc-100"}`}>
                                                      {brl(saldoParcial)}
                                                    </span>
                                                  </td>
                                                  <td className="p-3 text-center">
                                                    <div className="flex items-center justify-center gap-1">
                                                      <button
                                                        type="button"
                                                        onClick={() => {
                                                          setSelectedBet(b);
                                                          setSelectedBetTx(mov);
                                                          setBetTxEditTipo(mov.tipo);
                                                          setBetTxEditValor(numToInputStr(mov.valor));
                                                          setBetTxEditData(mov.data);
                                                          setActiveModal("bet-tx-edit" as any);
                                                        }}
                                                        className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 rounded-md cursor-pointer"
                                                        title="Editar movimentação"
                                                      >
                                                        <Pencil className="w-3.5 h-3.5" />
                                                      </button>
                                                      <button
                                                        type="button"
                                                        onClick={() => handleDeleteBetTx(mov.id)}
                                                        className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-md cursor-pointer"
                                                        title="Excluir movimentação"
                                                      >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                      </button>
                                                    </div>
                                                  </td>
                                                </tr>
                                              );
                                            });
                                          })()}
                                        </tbody>
                                      </table>
                                    </div>
                                  </div>

                                  {/* Resumo de caixa */}
                                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                                    <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.08] rounded-lg p-3 flex flex-col gap-0.5">
                                      <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">Banca inicial + depósitos</span>
                                      <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100 font-tnum tabular-nums">{brl(b.totalDepositado)}</span>
                                    </div>
                                    <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.08] rounded-lg p-3 flex flex-col gap-0.5">
                                      <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">Total sacado</span>
                                      <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100 font-tnum tabular-nums">{brl(b.totalSacado)}</span>
                                    </div>
                                    <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.08] rounded-lg p-3 flex flex-col gap-0.5">
                                      <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">Saldo em banca</span>
                                      <span className={`text-sm font-semibold font-tnum tabular-nums ${b.saldoAtualBruto < 0 ? "text-rose-600 dark:text-rose-400" : "text-slate-900 dark:text-zinc-100"}`}>{brl(b.saldoAtualBruto)}</span>
                                    </div>
                                    <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.08] rounded-lg p-3 flex flex-col gap-0.5">
                                      <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">Lucro real (líquido)</span>
                                      <span className={`text-sm font-semibold font-tnum tabular-nums ${b.lucroReal >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                                        {b.lucroReal >= 0 ? "+" : ""}{brl(b.lucroReal)}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}

                </tbody>
              </table>
            </div>

            {/* VISÃO MOBILE NATIVA: CARDS EMPILHADOS DE BANCAS & MOVIMENTAÇÕES */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-white/[0.06]">
              {filteredApostas.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400 dark:text-zinc-500">
                  Nenhuma banca encontrada.
                </div>
              ) : (
                filteredApostas.map((b) => {
                  const isExpanded = expandedBetIds.includes(b.id);
                  const openEditBancaModal = () => {
                    setSelectedBet(b);
                    setBetBancaInicial(numToInputStr(b.bancaInicial));
                    setBetLucroAtual(numToInputStr(b.lucroAcumulado));
                    setBetDataInicial(b.dataInicial);
                    setActiveModal("bet-edit");
                  };
                  const openNewMovModal = () => {
                    setSelectedBet(b);
                    setBetTxTipo("LUCRO");
                    setBetTxValor("");
                    setBetTxData(new Date().toISOString().split("T")[0]);
                    setActiveModal("bet-tx");
                  };

                  return (
                    <div key={`mob-bet-${b.id}`} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-zinc-100 truncate">
                            {b.nomePlataforma}
                          </p>
                          <p className="text-[11px] text-slate-400 dark:text-zinc-500">
                            {b.movimentacoes.length} movimentação(ões) · Início {formatDateDisplay(b.dataInicial)}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-[11px] text-slate-400 dark:text-zinc-500 block">
                            Saldo em banca
                          </span>
                          <span className={`text-base font-semibold font-tnum tabular-nums ${b.saldoAtualBruto < 0 ? "text-rose-600 dark:text-rose-400" : "text-slate-900 dark:text-zinc-100"}`}>
                            {brl(b.saldoAtualBruto)}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 p-2.5 rounded-md bg-slate-50 dark:bg-zinc-950/60 border border-slate-200/80 dark:border-white/[0.06] text-xs">
                        <div>
                          <span className="text-[11px] text-slate-400 dark:text-zinc-500 block">
                            Inicial
                          </span>
                          <span className="font-semibold text-slate-800 dark:text-zinc-200 tabular-nums">
                            {brl(b.totalDepositado)}
                          </span>
                        </div>
                        <div>
                          <span className="text-[11px] text-slate-400 dark:text-zinc-500 block">
                            Lucro
                          </span>
                          <span className={`font-semibold tabular-nums ${b.lucroAcumulado >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                            {b.lucroAcumulado >= 0 ? "+" : ""}{brl(b.lucroAcumulado)}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-[11px] text-slate-400 dark:text-zinc-500 block">
                            Sacado
                          </span>
                          <span className="font-semibold text-slate-800 dark:text-zinc-200 tabular-nums">
                            {brl(b.totalSacado)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={openNewMovModal}
                          className="flex-1 py-2 px-3 rounded-md text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 transition-colors cursor-pointer text-center"
                        >
                          + Mov / Lucro
                        </button>
                        <button
                          type="button"
                          onClick={openEditBancaModal}
                          className="py-2 px-3 rounded-md text-xs font-medium border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-200 transition-colors cursor-pointer"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleBetExpand(b.id)}
                          className={`py-2 px-3 rounded-md text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer border ${
                            isExpanded
                              ? "bg-slate-100 dark:bg-zinc-800 border-slate-300 dark:border-white/[0.14] text-slate-900 dark:text-zinc-100"
                              : "bg-white dark:bg-zinc-900 border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-zinc-300"
                          }`}
                        >
                          <History className="w-3.5 h-3.5" />
                          <span>{b.movimentacoes.length}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBetPlatform(b)}
                          className="p-2 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                          title="Excluir plataforma"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      {isExpanded && (
                        <div className="pt-2 space-y-2 border-t border-slate-100 dark:border-white/[0.06]">
                          <div className="p-3 rounded-md bg-slate-50 dark:bg-zinc-950/60 border border-slate-200/80 dark:border-white/[0.06] flex items-center justify-between text-xs">
                            <div>
                              <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">
                                Banca inicial · {formatDateDisplay(b.dataInicial)}
                              </span>
                              <span className="font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">
                                {brl(b.bancaInicial)}
                              </span>
                            </div>
                            <span className="text-[11px] text-slate-500 dark:text-zinc-400 tabular-nums">
                              Parcial: {brl(b.bancaInicial)}
                            </span>
                          </div>

                          {(() => {
                            let saldoParcial = b.bancaInicial;
                            return b.movimentacoes.map((mov, idx) => {
                              let sinal = "+";
                              let colorCls = "text-emerald-600 dark:text-emerald-400";
                              let badgeLabel: string = "Lucro";
                              if (mov.tipo === "LUCRO") {
                                saldoParcial = Math.round((saldoParcial + mov.valor) * 100) / 100;
                              } else if (mov.tipo === "PREJUIZO") {
                                saldoParcial = Math.round((saldoParcial - mov.valor) * 100) / 100;
                                sinal = "-";
                                colorCls = "text-amber-600 dark:text-amber-400";
                                badgeLabel = "Prejuízo";
                              } else if (mov.tipo === "DEPOSITO") {
                                saldoParcial = Math.round((saldoParcial + mov.valor) * 100) / 100;
                                colorCls = "text-teal-600 dark:text-teal-400";
                                badgeLabel = "Depósito";
                              } else {
                                saldoParcial = Math.round((saldoParcial - mov.valor) * 100) / 100;
                                sinal = "-";
                                colorCls = "text-rose-600 dark:text-rose-400";
                                badgeLabel = "Saque";
                              }

                              return (
                                <div
                                  key={`mob-mov-${mov.id}`}
                                  className="p-3 rounded-md bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-white/[0.06] flex items-center justify-between gap-2 text-xs"
                                >
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 tabular-nums">
                                        #{idx + 1}
                                      </span>
                                      <span className="text-xs font-medium text-slate-800 dark:text-zinc-200">
                                        {badgeLabel}
                                      </span>
                                      <span className="text-[11px] text-slate-400 dark:text-zinc-500 tabular-nums">
                                        · {formatDateDisplay(mov.data)}
                                      </span>
                                    </div>
                                    <div className="mt-1 flex items-center gap-2 tabular-nums">
                                      <span className={`font-semibold ${colorCls}`}>
                                        {sinal}{brl(mov.valor)}
                                      </span>
                                      <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                                        → {brl(saldoParcial)}
                                      </span>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedBet(b);
                                        setSelectedBetTx(mov);
                                        setBetTxEditTipo(mov.tipo);
                                        setBetTxEditValor(numToInputStr(mov.valor));
                                        setBetTxEditData(mov.data);
                                        setActiveModal("bet-tx-edit" as any);
                                      }}
                                      className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 rounded-md cursor-pointer"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteBetTx(mov.id)}
                                      className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-md cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              );
                            });
                          })()}

                          <div className="p-3 rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-50 dark:bg-zinc-950/60 flex items-center justify-between text-xs">
                            <span className="font-medium text-slate-600 dark:text-zinc-400">Lucro real líquido</span>
                            <span className={`font-semibold tabular-nums ${b.lucroReal >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                              {b.lucroReal >= 0 ? "+" : ""}{brl(b.lucroReal)}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </section>
      )}

      {/* ── MODAIS DINÂMICOS DA PÁGINA ────────────────────────────────────────── */}

      {/* Modal Renda Fixa (Criar / Editar) */}
      {(activeModal === "rf-create" || activeModal === "rf-edit") && (
        <div onClick={() => setActiveModal(null)} className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div onClick={e => e.stopPropagation()} className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 w-full max-w-md max-h-[90vh] overflow-y-auto flex flex-col gap-5 shadow-xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mb-2 sm:hidden shrink-0" />
            <div className="flex justify-between items-start border-b border-slate-100 dark:border-white/[0.06] pb-3.5">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">{activeModal === "rf-create" ? "Novo investimento – Renda fixa" : "Editar renda fixa"}</h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">Preencha os dados do título.</p>
              </div>
              <button onClick={() => setActiveModal(null)} className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleSaveRf} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Título</label>
                <input required type="text" value={rfTitulo} onChange={e => setRfTitulo(e.target.value)} placeholder="Ex: CDB Banco Master 120%" className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Tipo</label>
                  <select value={rfCategoria} onChange={e => setRfCategoria(e.target.value)} className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 cursor-pointer">
                    <option value="CDB">CDB</option><option value="Tesouro">Tesouro Direto</option><option value="LCI">LCI</option><option value="LCA">LCA</option><option value="CRI">CRI / CRA</option><option value="Outros">Outros</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Data inicial</label>
                  <input required type="date" value={rfDataInicial} onChange={e => setRfDataInicial(e.target.value)} className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Investido (R$)</label>
                  <input required type="text" inputMode="decimal" value={rfValorInvestido} onChange={e => setRfValorInvestido(sanitizeDecimalInput(e.target.value))} placeholder="0,00" className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Bruto atual (R$)</label>
                  <input required type="text" inputMode="decimal" value={rfValorBruto} onChange={e => setRfValorBruto(sanitizeDecimalInput(e.target.value))} placeholder="0,00" className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Imposto estimado (R$)</label>
                  <input type="text" inputMode="decimal" value={rfImposto} onChange={e => setRfImposto(sanitizeDecimalInput(e.target.value))} placeholder="0,00" className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Taxas acumuladas (R$)</label>
                  <input type="text" inputMode="decimal" value={rfTaxas} onChange={e => setRfTaxas(sanitizeDecimalInput(e.target.value))} placeholder="0,00" className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500" />
                </div>
              </div>
              {(() => {
                const inv = parsePtBrNumber(rfValorInvestido);
                const bru = parsePtBrNumber(rfValorBruto);
                const imp = parsePtBrNumber(rfImposto) || 0;
                const tax = parsePtBrNumber(rfTaxas) || 0;
                if (!Number.isFinite(inv) || !Number.isFinite(bru)) return null;
                const liq = bru - imp - tax;
                const luc = bru - inv;
                return (
                  <div className="p-3 bg-slate-50 dark:bg-zinc-950/70 border border-slate-200/80 dark:border-white/[0.08] rounded-lg flex items-center justify-between text-xs tabular-nums">
                    <div>
                      <span className="text-slate-500 dark:text-zinc-400 block">Valor líquido estimado</span>
                      <span className={`text-[11px] font-medium ${luc >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                        Rendimento bruto: {luc >= 0 ? "+" : ""}{brl(luc)}
                      </span>
                    </div>
                    <span className="font-semibold text-sm text-slate-900 dark:text-zinc-100">{brl(liq)}</span>
                  </div>
                );
              })()}
              <div className="flex gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
                <button type="button" onClick={() => setActiveModal(null)} className="flex-1 py-2.5 text-xs font-medium text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer">Cancelar</button>
                <button type="submit" disabled={saving} className="flex-1 py-2.5 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md transition-colors disabled:opacity-50 cursor-pointer">{saving ? "Salvando..." : "Salvar"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Renda Variável (Novo Ciclo) */}
      {activeModal === "rv-create" && (
        <div onClick={() => setActiveModal(null)} className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div onClick={e => e.stopPropagation()} className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 w-full max-w-md max-h-[90vh] overflow-y-auto flex flex-col gap-5 shadow-xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mb-2 sm:hidden shrink-0" />
            <div className="flex justify-between items-start border-b border-slate-100 dark:border-white/[0.06] pb-3.5">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">Novo ativo / ciclo – Ações e FIIs</h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">Selecione ou digite um ticker para lançar um ciclo ou lote.</p>
              </div>
              <button onClick={() => setActiveModal(null)} className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            
            <form onSubmit={handleSaveRvAsset} className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Código / Ticker</label>
                  <input list="tickers-list" required type="text" value={rvTitulo} onChange={e => setRvTitulo(e.target.value.toUpperCase())} placeholder="Ex: PETR4" className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500" />
                  <datalist id="tickers-list">{existingTickers.map(t => <option key={t} value={t} />)}</datalist>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Categoria</label>
                  <select value={rvCategoria} onChange={e => setRvCategoria(e.target.value)} className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 cursor-pointer"><option value="Ação">Ação</option><option value="FII">FII</option><option value="ETF">ETF</option><option value="BDR">BDR</option></select>
                </div>
              </div>

              {existingOpenCycle && (
                <div className="p-3.5 bg-slate-50 dark:bg-zinc-950/70 border border-slate-200/80 dark:border-white/[0.08] rounded-lg flex flex-col gap-2">
                  <p className="text-xs font-medium text-slate-900 dark:text-zinc-100 flex items-center gap-1.5"><AlertCircle className="w-3.5 h-3.5 text-slate-500 dark:text-zinc-400" />Já existe um ciclo ativo para {rvTitulo.trim().toUpperCase()}.</p>
                  <div className="flex flex-col gap-1.5 text-xs text-slate-700 dark:text-zinc-300">
                    <label className="flex items-center gap-2 cursor-pointer"><input type="radio" name="destino-mode" value="NOVO_CICLO" checked={rvDestinoMode === "NOVO_CICLO"} onChange={() => setRvDestinoMode("NOVO_CICLO")} /><span>Criar um <strong>novo ciclo</strong></span></label>
                    <label className="flex items-center gap-2 cursor-pointer"><input type="radio" name="destino-mode" value="ADICIONAR_EXISTENTE" checked={rvDestinoMode === "ADICIONAR_EXISTENTE"} onChange={() => setRvDestinoMode("ADICIONAR_EXISTENTE")} /><span>Adicionar ao <strong>ciclo ativo existente</strong></span></label>
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Cotação atual de mercado (R$)</label>
                <input required type="text" inputMode="decimal" value={rvCotacaoAtual} onChange={e => setRvCotacaoAtual(sanitizeDecimalInput(e.target.value))} placeholder="0,00" className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500" />
              </div>

              <div className="border-t border-slate-100 dark:border-white/[0.06] pt-3">
                <p className="text-xs font-medium text-slate-500 dark:text-zinc-400 mb-2">Primeiro aporte / lote do ciclo</p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5"><label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Qtd. cotas</label><input required type="text" inputMode="numeric" value={rvQtdInicial} onChange={e => setRvQtdInicial(e.target.value.replace(/\D/g, ""))} placeholder="100" className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100" /></div>
                  <div className="flex flex-col gap-1.5"><label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Preço pago / cota (R$)</label><input required type="text" inputMode="decimal" value={rvPrecoInicial} onChange={e => setRvPrecoInicial(sanitizeDecimalInput(e.target.value))} placeholder="30,00" className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100" /></div>
                </div>
              </div>

              <div className="flex gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
                <button type="button" onClick={() => setActiveModal(null)} className="flex-1 py-2.5 text-xs font-medium text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer">Cancelar</button>
                <button type="submit" disabled={saving} className="flex-1 py-2.5 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md transition-colors disabled:opacity-50 cursor-pointer">{saving ? "Salvando..." : "Salvar operação"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Ordem RV (Transação) */}
      {(activeModal === "rv-tx" || activeModal === "rv-tx-edit") && selectedRv && (
        <div onClick={() => setActiveModal(null)} className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div onClick={e => e.stopPropagation()} className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 w-full max-w-md max-h-[90vh] overflow-y-auto flex flex-col gap-5 shadow-xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mb-2 sm:hidden shrink-0" />
            <div className="flex justify-between items-start border-b border-slate-100 dark:border-white/[0.06] pb-3.5">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">{activeModal === "rv-tx-edit" ? `Editar ordem em ${selectedRv.titulo}` : `Lançar ordem de compra / venda`}</h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">As vendas abatem os lotes do ciclo de forma direcionada ou via FIFO.</p>
              </div>
              <button onClick={() => setActiveModal(null)} className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"><X className="w-4 h-4" /></button>
            </div>

            <form onSubmit={handleSaveRvTx} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Ciclo de origem</label>
                <select value={selectedRv.id} onChange={e => { const found = rendaVariavelData.find(a => a.id === e.target.value); if (found) { setSelectedRv(found); setRvTxPreco(numToInputStr(found.cotacaoAtual)); setRvTxLoteOrigemId(""); } }} className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-medium text-slate-900 dark:text-zinc-100 cursor-pointer">
                  {rendaVariavelData.filter(a => a.status === "ABERTO").map(a => <option key={a.id} value={a.id}>{a.titulo} ({a.categoria}) — {a.quantidadeCotas} cotas abertas (PM: {brl(a.precoMedio)})</option>)}
                </select>
              </div>

              <div className="p-3 bg-slate-50 dark:bg-zinc-950/70 border border-slate-200/80 dark:border-white/[0.08] rounded-lg flex items-center justify-between text-xs">
                <span className="text-slate-600 dark:text-zinc-400">Cotas disponíveis neste ciclo:</span>
                <span className="font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">{selectedRv.quantidadeCotas} cotas</span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5"><label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Tipo da ordem</label><select value={rvTxTipo} onChange={e => setRvTxTipo(e.target.value as any)} className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 cursor-pointer"><option value="COMPRA">Compra (Aporte)</option><option value="VENDA">Venda (Abate)</option></select></div>
                <div className="flex flex-col gap-1.5"><label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Data da ordem</label><input required type="date" value={rvTxData} onChange={e => setRvTxData(e.target.value)} className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100" /></div>
              </div>

              {rvTxTipo === "VENDA" && (
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Vincular ao lote de origem</label>
                  <select value={rvTxLoteOrigemId} onChange={e => setRvTxLoteOrigemId(e.target.value)} className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-medium text-slate-900 dark:text-zinc-100 cursor-pointer">
                    <option value="">Baixa automática por FIFO (ordem cronológica)</option>
                    {selectedRv.lotesAbertos?.map(lot => <option key={lot.id} value={lot.id}>Lote #{lot.loteNumero} — {formatDateDisplay(lot.data)} ({lot.quantidadeRestante} cotas disp. @ {brl(lot.custoUnitarioComTaxas)})</option>)}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5"><label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Qtd. cotas</label><input required type="text" inputMode="numeric" value={rvTxQtd} onChange={e => setRvTxQtd(e.target.value.replace(/\D/g, ""))} placeholder="50" className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100" /></div>
                <div className="flex flex-col gap-1.5"><label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Preço unitário (R$)</label><input required type="text" inputMode="decimal" value={rvTxPreco} onChange={e => setRvTxPreco(sanitizeDecimalInput(e.target.value))} placeholder="34,00" className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100" /></div>
              </div>

              <div className="flex flex-col gap-1.5"><label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Taxas / corretagem (R$)</label><input type="text" inputMode="decimal" value={rvTxTaxas} onChange={e => setRvTxTaxas(sanitizeDecimalInput(e.target.value))} placeholder="0,00" className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100" /></div>

              {(() => {
                const q = parsePtBrNumber(rvTxQtd);
                const p = parsePtBrNumber(rvTxPreco);
                const t = parsePtBrNumber(rvTxTaxas) || 0;
                if (!Number.isFinite(q) || q <= 0 || !Number.isFinite(p) || p <= 0) return null;
                const total = q * p + (rvTxTipo === "COMPRA" ? t : -t);
                const estProfit = rvTxTipo === "VENDA" ? (p - selectedRv.precoMedio) * q - t : null;
                return (
                  <div className="p-3 bg-slate-50 dark:bg-zinc-950/70 border border-slate-200/80 dark:border-white/[0.08] rounded-lg flex items-center justify-between text-xs tabular-nums">
                    <div>
                      <span className="text-slate-500 dark:text-zinc-400 block">
                        {rvTxTipo === "COMPRA" ? "Total da compra" : "Valor líquido da venda"}
                      </span>
                      {estProfit !== null && (
                        <span className={`text-[11px] font-medium ${estProfit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                          Resultado est. vs PM: {estProfit >= 0 ? "+" : ""}{brl(estProfit)}
                        </span>
                      )}
                    </div>
                    <span className="font-semibold text-sm text-slate-900 dark:text-zinc-100">{brl(total)}</span>
                  </div>
                );
              })()}

              <div className="flex gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
                <button type="button" onClick={() => setActiveModal(null)} className="flex-1 py-2.5 text-xs font-medium text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer">Cancelar</button>
                <button type="submit" disabled={saving} className="flex-1 py-2.5 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md transition-colors disabled:opacity-50 cursor-pointer">{saving ? "Salvando..." : "Registrar ordem"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal EDITAR TODOS OS CAMPOS DO CICLO / ATIVO (Ações & FIIs) */}
      {activeModal === "rv-edit-asset" && selectedRv && (
        <div onClick={() => setActiveModal(null)} className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div onClick={e => e.stopPropagation()} className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 w-full max-w-md max-h-[90vh] overflow-y-auto flex flex-col gap-5 shadow-xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mb-2 sm:hidden shrink-0" />
            <div className="flex justify-between items-start border-b border-slate-100 dark:border-white/[0.06] pb-3.5">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">Editar ciclo de {selectedRv.titulo}</h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">Edite os dados principais, cotação, proventos ou status.</p>
              </div>
              <button onClick={() => setActiveModal(null)} className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleUpdateFullRvAsset} className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Código / Ticker</label>
                  <input required type="text" value={rvTitulo} onChange={e => setRvTitulo(e.target.value)} className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Categoria</label>
                  <select value={rvCategoria} onChange={e => setRvCategoria(e.target.value)} className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 cursor-pointer">
                    <option value="Ação">Ação</option><option value="FII">FII (Fundo Imobiliário)</option><option value="ETF">ETF</option><option value="BDR">BDR</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Cotação atual (R$)</label>
                  <input required type="text" inputMode="decimal" value={rvCotacaoAtual} onChange={e => setRvCotacaoAtual(sanitizeDecimalInput(e.target.value))} className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Proventos / dividendos (R$)</label>
                  <input type="text" inputMode="decimal" value={rvDividendos} onChange={e => setRvDividendos(sanitizeDecimalInput(e.target.value))} className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100" />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Status do ciclo</label>
                <select value={rvStatus} onChange={e => setRvStatus(e.target.value as any)} className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 cursor-pointer">
                  <option value="ABERTO">Aberto (operação em andamento)</option>
                  <option value="ENCERRADO">Encerrado (posição zerada / resgatada)</option>
                </select>
              </div>
              <div className="flex gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
                <button type="button" onClick={() => setActiveModal(null)} className="flex-1 py-2.5 text-xs font-medium text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer">Cancelar</button>
                <button type="submit" disabled={saving} className="flex-1 py-2.5 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md transition-colors disabled:opacity-50 cursor-pointer">{saving ? "Salvando..." : "Salvar alterações"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Criar Novo Ciclo CRIPTO */}
      {activeModal === "crypto-create" && (
        <div onClick={() => setActiveModal(null)} className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div onClick={e => e.stopPropagation()} className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 w-full max-w-md max-h-[90vh] overflow-y-auto flex flex-col gap-5 shadow-xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mb-2 sm:hidden shrink-0" />
            <div className="flex justify-between items-start border-b border-slate-100 dark:border-white/[0.06] pb-3.5">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">Novo ativo / ciclo cripto</h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">Selecione ou digite um token para lançar um ciclo ou lote.</p>
              </div>
              <button onClick={() => setActiveModal(null)} className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"><X className="w-4 h-4" /></button>
            </div>

            <form onSubmit={handleSaveCryptoAsset} className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Token (ticker)</label>
                  <input
                    list="crypto-tokens-list"
                    required
                    type="text"
                    value={cryptoToken}
                    onChange={e => setCryptoToken(e.target.value.toUpperCase())}
                    placeholder="Ex: BTC, ETH"
                    className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500"
                  />
                  <datalist id="crypto-tokens-list">
                    {existingCryptoTokens.map(t => <option key={t} value={t} />)}
                  </datalist>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Nome da cripto</label>
                  <input
                    required
                    type="text"
                    value={cryptoNome}
                    onChange={e => setCryptoNome(e.target.value)}
                    placeholder="Ex: Bitcoin"
                    className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500"
                  />
                </div>
              </div>

              {existingCryptoOpenCycle && (
                <div className="p-3.5 bg-slate-50 dark:bg-zinc-950/70 border border-slate-200/80 dark:border-white/[0.08] rounded-lg flex flex-col gap-2">
                  <p className="text-xs font-medium text-slate-900 dark:text-zinc-100 flex items-center gap-1.5"><AlertCircle className="w-3.5 h-3.5 text-slate-500 dark:text-zinc-400" />Já existe um ciclo ativo para {cryptoToken.trim().toUpperCase()}.</p>
                  <div className="flex flex-col gap-1.5 text-xs text-slate-700 dark:text-zinc-300">
                    <label className="flex items-center gap-2 cursor-pointer"><input type="radio" name="crypto-destino-mode" value="NOVO_CICLO" checked={cryptoDestinoMode === "NOVO_CICLO"} onChange={() => setCryptoDestinoMode("NOVO_CICLO")} /><span>Criar um <strong>novo ciclo</strong></span></label>
                    <label className="flex items-center gap-2 cursor-pointer"><input type="radio" name="crypto-destino-mode" value="ADICIONAR_EXISTENTE" checked={cryptoDestinoMode === "ADICIONAR_EXISTENTE"} onChange={() => setCryptoDestinoMode("ADICIONAR_EXISTENTE")} /><span>Adicionar ao <strong>ciclo ativo existente</strong></span></label>
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Cotação atual de mercado (R$)</label>
                <input required type="text" inputMode="decimal" value={cryptoCotacao} onChange={e => setCryptoCotacao(sanitizeDecimalInput(e.target.value))} placeholder="340000,00" className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100" />
              </div>

              <div className="border-t border-slate-100 dark:border-white/[0.06] pt-3">
                <p className="text-xs font-medium text-slate-500 dark:text-zinc-400 mb-2">Primeiro aporte / lote do ciclo</p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Qtd. moedas</label>
                    <input required type="text" inputMode="decimal" value={cryptoQtdInicial} onChange={e => setCryptoQtdInicial(sanitizeDecimalInput(e.target.value))} placeholder="0,05" className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100" />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Preço pago / moeda (R$)</label>
                    <input required type="text" inputMode="decimal" value={cryptoPrecoInicial} onChange={e => setCryptoPrecoInicial(sanitizeDecimalInput(e.target.value))} placeholder="300000,00" className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100" />
                  </div>
                </div>
              </div>

              <div className="flex gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
                <button type="button" onClick={() => setActiveModal(null)} className="flex-1 py-2.5 text-xs font-medium text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer">Cancelar</button>
                <button type="submit" disabled={saving} className="flex-1 py-2.5 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md transition-colors disabled:opacity-50 cursor-pointer">{saving ? "Salvando..." : "Salvar operação"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Ordem Cripto */}
      {(activeModal === "crypto-tx" || activeModal === "crypto-tx-edit") && selectedCrypto && (
        <div onClick={() => setActiveModal(null)} className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div onClick={e => e.stopPropagation()} className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 w-full max-w-md max-h-[90vh] overflow-y-auto flex flex-col gap-5 shadow-xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mb-2 sm:hidden shrink-0" />
            <div className="flex justify-between items-start border-b border-slate-100 dark:border-white/[0.06] pb-3.5">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">{activeModal === "crypto-tx-edit" ? `Editar ordem em ${selectedCrypto.token}` : `Lançar ordem (${selectedCrypto.token})`}</h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">As vendas abatem os lotes do ciclo de forma direcionada ou via FIFO.</p>
              </div>
              <button onClick={() => setActiveModal(null)} className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"><X className="w-4 h-4" /></button>
            </div>

            <form onSubmit={handleSaveCryptoTx} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Ciclo de origem</label>
                <select value={selectedCrypto.id} onChange={e => { const found = criptoData.find(c => c.id === e.target.value); if (found) { setSelectedCrypto(found); setCryptoTxPreco(numToInputStr(found.cotacaoAtual)); setCryptoTxLoteOrigemId(""); } }} className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-medium text-slate-900 dark:text-zinc-100 cursor-pointer">
                  {criptoData.filter(c => c.status === "ABERTO").map(c => <option key={c.id} value={c.id}>{c.token} ({c.nome}) — {c.quantidadeMoedas} moedas (PM: {brl(c.precoMedio)})</option>)}
                </select>
              </div>

              <div className="p-3 bg-slate-50 dark:bg-zinc-950/70 border border-slate-200/80 dark:border-white/[0.08] rounded-lg flex items-center justify-between text-xs">
                <span className="text-slate-600 dark:text-zinc-400">Moedas disponíveis neste ciclo:</span>
                <span className="font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">{selectedCrypto.quantidadeMoedas} moedas</span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5"><label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Tipo da ordem</label><select value={cryptoTxTipo} onChange={e => setCryptoTxTipo(e.target.value as any)} className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 cursor-pointer"><option value="COMPRA">Compra (Aporte)</option><option value="VENDA">Venda (Abate)</option></select></div>
                <div className="flex flex-col gap-1.5"><label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Data da ordem</label><input required type="date" value={cryptoTxData} onChange={e => setCryptoTxData(e.target.value)} className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100" /></div>
              </div>

              {cryptoTxTipo === "VENDA" && (
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Vincular ao lote de origem</label>
                  <select value={cryptoTxLoteOrigemId} onChange={e => setCryptoTxLoteOrigemId(e.target.value)} className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-medium text-slate-900 dark:text-zinc-100 cursor-pointer">
                    <option value="">Baixa automática por FIFO (ordem cronológica)</option>
                    {selectedCrypto.lotesAbertos?.map(lot => <option key={lot.id} value={lot.id}>Lote #{lot.loteNumero} — {formatDateDisplay(lot.data)} ({lot.quantidadeRestante} moedas disp. @ {brl(lot.custoUnitarioComTaxas)})</option>)}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5"><label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Qtd. moedas</label><input required type="text" inputMode="decimal" value={cryptoTxQtd} onChange={e => setCryptoTxQtd(sanitizeDecimalInput(e.target.value))} placeholder="0,05" className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100" /></div>
                <div className="flex flex-col gap-1.5"><label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Preço unitário (R$)</label><input required type="text" inputMode="decimal" value={cryptoTxPreco} onChange={e => setCryptoTxPreco(sanitizeDecimalInput(e.target.value))} placeholder="340000,00" className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100" /></div>
              </div>

              <div className="flex flex-col gap-1.5"><label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Taxas / corretagem (R$)</label><input type="text" inputMode="decimal" value={cryptoTxTaxas} onChange={e => setCryptoTxTaxas(sanitizeDecimalInput(e.target.value))} placeholder="0,00" className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100" /></div>

              {(() => {
                const q = parsePtBrNumber(cryptoTxQtd);
                const p = parsePtBrNumber(cryptoTxPreco);
                const t = parsePtBrNumber(cryptoTxTaxas) || 0;
                if (!Number.isFinite(q) || q <= 0 || !Number.isFinite(p) || p <= 0) return null;
                const total = q * p + (cryptoTxTipo === "COMPRA" ? t : -t);
                const estProfit = cryptoTxTipo === "VENDA" ? (p - selectedCrypto.precoMedio) * q - t : null;
                return (
                  <div className="p-3 bg-slate-50 dark:bg-zinc-950/70 border border-slate-200/80 dark:border-white/[0.08] rounded-lg flex items-center justify-between text-xs tabular-nums">
                    <div>
                      <span className="text-slate-500 dark:text-zinc-400 block">
                        {cryptoTxTipo === "COMPRA" ? "Total da compra" : "Valor líquido da venda"}
                      </span>
                      {estProfit !== null && (
                        <span className={`text-[11px] font-medium ${estProfit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                          Resultado est. vs PM: {estProfit >= 0 ? "+" : ""}{brl(estProfit)}
                        </span>
                      )}
                    </div>
                    <span className="font-semibold text-sm text-slate-900 dark:text-zinc-100">{brl(total)}</span>
                  </div>
                );
              })()}

              <div className="flex gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
                <button type="button" onClick={() => setActiveModal(null)} className="flex-1 py-2.5 text-xs font-medium text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer">Cancelar</button>
                <button type="submit" disabled={saving} className="flex-1 py-2.5 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md transition-colors disabled:opacity-50 cursor-pointer">{saving ? "Salvando..." : "Registrar ordem"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Editar Todos os Campos do Ciclo Cripto */}
      {activeModal === "crypto-edit-asset" && selectedCrypto && (
        <div onClick={() => setActiveModal(null)} className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div onClick={e => e.stopPropagation()} className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 w-full max-w-md max-h-[90vh] overflow-y-auto flex flex-col gap-5 shadow-xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mb-2 sm:hidden shrink-0" />
            <div className="flex justify-between items-start border-b border-slate-100 dark:border-white/[0.06] pb-3.5">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">Editar ciclo cripto ({selectedCrypto.token})</h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">Qtd e custo total ajustam o lote para recalcular o preço médio.</p>
              </div>
              <button onClick={() => setActiveModal(null)} className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleUpdateFullCryptoAsset} className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Token / Ticker</label>
                  <input required type="text" value={cryptoToken} onChange={e => setCryptoToken(e.target.value.toUpperCase())} className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Nome da cripto</label>
                  <input required type="text" value={cryptoNome} onChange={e => setCryptoNome(e.target.value)} className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100" />
                </div>
              </div>

              <div className="border-t border-slate-100 dark:border-white/[0.06] pt-3">
                <p className="text-xs font-medium text-slate-500 dark:text-zinc-400 mb-2">Posição atual do ciclo (ajuste manual)</p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Qtd. de moedas</label>
                    <input
                      required
                      type="text"
                      inputMode="decimal"
                      value={cryptoQtdEdit}
                      onChange={e => setCryptoQtdEdit(sanitizeDecimalInput(e.target.value))}
                      className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Custo total investido (R$)</label>
                    <input
                      required
                      type="text"
                      inputMode="decimal"
                      value={cryptoCustoTotalEdit}
                      onChange={e => setCryptoCustoTotalEdit(sanitizeDecimalInput(e.target.value))}
                      className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100"
                    />
                  </div>
                </div>
                {(() => {
                  const q = parsePtBrNumber(cryptoQtdEdit);
                  const c = parsePtBrNumber(cryptoCustoTotalEdit);
                  if (!Number.isFinite(q) || q <= 0 || !Number.isFinite(c)) return null;
                  return (
                    <div className="mt-2.5 p-3 bg-slate-50 dark:bg-zinc-950/70 border border-slate-200/80 dark:border-white/[0.08] rounded-lg flex items-center justify-between text-xs">
                      <span className="text-slate-600 dark:text-zinc-400">Preço médio calculado:</span>
                      <span className="font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">{brl(c / q)}</span>
                    </div>
                  );
                })()}
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Cotação atual de mercado (R$)</label>
                <input required type="text" inputMode="decimal" value={cryptoCotacao} onChange={e => setCryptoCotacao(sanitizeDecimalInput(e.target.value))} className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100" />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Status do ciclo</label>
                <select value={cryptoStatus} onChange={e => setCryptoStatus(e.target.value as any)} className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 cursor-pointer">
                  <option value="ABERTO">Aberto (posição em carteira)</option>
                  <option value="ENCERRADO">Encerrado (posição zerada)</option>
                </select>
              </div>

              <div className="flex gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
                <button type="button" onClick={() => setActiveModal(null)} className="flex-1 py-2.5 text-xs font-medium text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer">Cancelar</button>
                <button type="submit" disabled={saving} className="flex-1 py-2.5 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md transition-colors disabled:opacity-50 cursor-pointer">{saving ? "Salvando..." : "Salvar alterações"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Editar Movimentação de Banca (bet-tx-edit) */}
      {activeModal === "bet-tx-edit" && selectedBetTx && (
        <div onClick={() => setActiveModal(null)} className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div onClick={e => e.stopPropagation()} className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 w-full max-w-md flex flex-col gap-5 shadow-xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mb-2 sm:hidden shrink-0" />
            <div className="flex justify-between items-start border-b border-slate-100 dark:border-white/[0.06] pb-3.5">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">Editar movimentação</h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">Corrija o tipo, valor ou data desta movimentação.</p>
              </div>
              <button type="button" onClick={() => setActiveModal(null)} className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleSaveBetTxEdit} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Tipo de registro</label>
                <select value={betTxEditTipo} onChange={e => setBetTxEditTipo(e.target.value as BettingMovementTipo)} className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 cursor-pointer">
                  <option value="LUCRO">Lucro do dia / operação (+)</option>
                  <option value="PREJUIZO">Prejuízo do dia / operação (-)</option>
                  <option value="DEPOSITO">Depósito extra (+)</option>
                  <option value="SAQUE">Saque (-)</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Valor (R$)</label>
                  <input required type="text" inputMode="decimal" value={betTxEditValor} onChange={e => setBetTxEditValor(sanitizeDecimalInput(e.target.value))} className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Data</label>
                  <input required type="date" value={betTxEditData} onChange={e => setBetTxEditData(e.target.value)} className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100" />
                </div>
              </div>
              <div className="flex gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
                <button type="button" onClick={() => setActiveModal(null)} className="flex-1 py-2.5 text-xs font-medium text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer">Cancelar</button>
                <button type="submit" disabled={saving} className="flex-1 py-2.5 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md transition-colors cursor-pointer disabled:opacity-50">{saving ? "Salvando..." : "Salvar alterações"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Criar Plataforma / Banca */}
      {activeModal === "bet-create" && (
        <div onClick={() => setActiveModal(null)} className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div onClick={e => e.stopPropagation()} className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 w-full max-w-md flex flex-col gap-5 shadow-xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mb-2 sm:hidden shrink-0" />
            <div className="flex justify-between items-start border-b border-slate-100 dark:border-white/[0.06] pb-3.5">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">Nova banca / plataforma</h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">Defina a banca inicial e acompanhe a evolução do saldo.</p>
              </div>
              <button type="button" onClick={() => setActiveModal(null)} className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleSaveBetAccount} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Nome da plataforma</label>
                <input required type="text" value={betPlataforma} onChange={e => setBetPlataforma(e.target.value)} placeholder="Ex: Stake, Betano" className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Banca inicial (R$)</label>
                  <input required type="text" inputMode="decimal" value={betBancaInicial} onChange={e => setBetBancaInicial(sanitizeDecimalInput(e.target.value))} placeholder="100,00" className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Data inicial</label>
                  <input required type="date" value={betDataInicial} onChange={e => setBetDataInicial(e.target.value)} className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100" />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Lucro / prejuízo inicial (R$, opcional)</label>
                <input type="text" inputMode="decimal" value={betLucroAtual} onChange={e => setBetLucroAtual(sanitizeDecimalInput(e.target.value, true))} placeholder="0,00" className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100" />
                <span className="text-[11px] text-slate-400 dark:text-zinc-500">Use valores negativos (ex: -50) para prejuízo.</span>
              </div>
              <div className="flex gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
                <button type="button" onClick={() => setActiveModal(null)} className="flex-1 py-2.5 text-xs font-medium text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer">Cancelar</button>
                <button type="submit" disabled={saving} className="flex-1 py-2.5 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md transition-colors cursor-pointer disabled:opacity-50">{saving ? "Criando..." : "Criar banca"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Nova Movimentação ou Lucro (bet-tx) */}
      {activeModal === "bet-tx" && selectedBet && (
        <div onClick={() => setActiveModal(null)} className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div onClick={e => e.stopPropagation()} className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 w-full max-w-md flex flex-col gap-5 shadow-xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mb-2 sm:hidden shrink-0" />
            <div className="flex justify-between items-start border-b border-slate-100 dark:border-white/[0.06] pb-3.5">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">Registrar movimentação ou lucro</h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">{selectedBet.nomePlataforma} — atualiza o saldo automaticamente.</p>
              </div>
              <button type="button" onClick={() => setActiveModal(null)} className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleSaveBetTx} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Tipo de registro</label>
                <select value={betTxTipo} onChange={e => setBetTxTipo(e.target.value as BettingMovementTipo)} className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 cursor-pointer">
                  <option value="LUCRO">Lucro do dia / operação (+)</option>
                  <option value="PREJUIZO">Prejuízo do dia / operação (-)</option>
                  <option value="DEPOSITO">Depósito extra (+)</option>
                  <option value="SAQUE">Saque (-)</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Data</label>
                  <input required type="date" value={betTxData} onChange={e => setBetTxData(e.target.value)} className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Valor (R$)</label>
                  <input required type="text" inputMode="decimal" value={betTxValor} onChange={e => setBetTxValor(sanitizeDecimalInput(e.target.value))} placeholder="Ex: 650,00" className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100" />
                </div>
              </div>
              <div className="flex gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
                <button type="button" onClick={() => setActiveModal(null)} className="flex-1 py-2.5 text-xs font-medium text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer">Cancelar</button>
                <button type="submit" disabled={saving} className="flex-1 py-2.5 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md transition-colors cursor-pointer disabled:opacity-50">{saving ? "Adicionando..." : "Adicionar"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Editar Banca Inicial e Lucro Direto (bet-edit) */}
      {activeModal === "bet-edit" && selectedBet && (
        <div onClick={() => setActiveModal(null)} className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div onClick={e => e.stopPropagation()} className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 w-full max-w-md flex flex-col gap-5 shadow-xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mb-2 sm:hidden shrink-0" />
            <div className="flex justify-between items-start border-b border-slate-100 dark:border-white/[0.06] pb-3.5">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">Editar banca – {selectedBet.nomePlataforma}</h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">Ajuste a banca inicial ou atualize o lucro acumulado.</p>
              </div>
              <button type="button" onClick={() => setActiveModal(null)} className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleUpdateBetDetails} className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Banca inicial (R$)</label>
                  <input required type="text" inputMode="decimal" value={betBancaInicial} onChange={e => setBetBancaInicial(sanitizeDecimalInput(e.target.value))} className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Data inicial</label>
                  <input type="date" value={betDataInicial} onChange={e => setBetDataInicial(e.target.value)} className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100" />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Lucro / prejuízo acumulado (R$)</label>
                <input required type="text" inputMode="decimal" value={betLucroAtual} onChange={e => setBetLucroAtual(sanitizeDecimalInput(e.target.value, true))} className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100" />
                <span className="text-[11px] text-slate-400 dark:text-zinc-500">Use valores negativos (ex: -50) para prejuízo.</span>
              </div>

              {(() => {
                const ini = parsePtBrNumber(betBancaInicial) || 0;
                const luc = parsePtBrNumber(betLucroAtual) || 0;
                const saldoPrevisto = Math.round((ini + luc + selectedBet.depositosExtras - selectedBet.totalSacado) * 100) / 100;
                return (
                  <div className="bg-slate-50 dark:bg-zinc-950/70 p-3.5 rounded-lg border border-slate-200/80 dark:border-white/[0.08] flex justify-between items-center gap-3">
                    <div>
                      <span className="text-xs font-medium text-slate-700 dark:text-zinc-300 block">Saldo atual calculado</span>
                      <span className="text-[11px] text-slate-400 dark:text-zinc-500 tabular-nums">
                        Ini ({brl(ini)}) + Lucro ({brl(luc)}) + Dep ({brl(selectedBet.depositosExtras)}) − Saques ({brl(selectedBet.totalSacado)})
                      </span>
                    </div>
                    <span className={`text-sm font-semibold font-tnum tabular-nums shrink-0 ${saldoPrevisto < 0 ? "text-rose-600 dark:text-rose-400" : "text-slate-900 dark:text-zinc-100"}`}>
                      {brl(saldoPrevisto)}
                    </span>
                  </div>
                );
              })()}

              <div className="flex gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
                <button type="button" onClick={() => setActiveModal(null)} className="flex-1 py-2.5 text-xs font-medium text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer">Cancelar</button>
                <button type="submit" disabled={saving} className="flex-1 py-2.5 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md transition-colors cursor-pointer disabled:opacity-50">{saving ? "Salvando..." : "Salvar alterações"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modais Excluir (RF, RV, Cripto) */}
      {activeModal === "rf-delete" && selectedRf && (
        <div onClick={() => setActiveModal(null)} className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div onClick={e => e.stopPropagation()} className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 w-full max-w-sm flex flex-col gap-4 shadow-xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto sm:hidden" />
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100">Excluir investimento</h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">Tem certeza que deseja remover <strong className="text-slate-900 dark:text-zinc-100 font-medium">{selectedRf.titulo}</strong> da renda fixa?</p>
            <div className="flex gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
              <button type="button" onClick={() => setActiveModal(null)} className="flex-1 py-2.5 text-xs font-medium text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer">Cancelar</button>
              <button type="button" onClick={handleDeleteRf} disabled={saving} className="flex-1 py-2.5 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-md transition-colors cursor-pointer disabled:opacity-50">{saving ? "Excluindo..." : "Excluir"}</button>
            </div>
          </div>
        </div>
      )}

      {activeModal === "rv-delete" && selectedRv && (
        <div onClick={() => setActiveModal(null)} className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div onClick={e => e.stopPropagation()} className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 w-full max-w-sm flex flex-col gap-4 shadow-xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto sm:hidden" />
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100">Excluir ciclo</h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">Tem certeza que deseja excluir o ciclo de operação <strong className="text-slate-900 dark:text-zinc-100 font-medium">{selectedRv.titulo}</strong>?</p>
            <div className="flex gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
              <button type="button" onClick={() => setActiveModal(null)} className="flex-1 py-2.5 text-xs font-medium text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer">Cancelar</button>
              <button type="button" onClick={handleDeleteRv} disabled={saving} className="flex-1 py-2.5 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-md transition-colors cursor-pointer disabled:opacity-50">{saving ? "Excluindo..." : "Excluir"}</button>
            </div>
          </div>
        </div>
      )}

      {activeModal === "crypto-delete" && selectedCrypto && (
        <div onClick={() => setActiveModal(null)} className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div onClick={e => e.stopPropagation()} className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 w-full max-w-sm flex flex-col gap-4 shadow-xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto sm:hidden" />
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100">Excluir ciclo cripto</h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">Tem certeza que deseja remover o ciclo <strong className="text-slate-900 dark:text-zinc-100 font-medium">{selectedCrypto.token}</strong>?</p>
            <div className="flex gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
              <button type="button" onClick={() => setActiveModal(null)} className="flex-1 py-2.5 text-xs font-medium text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer">Cancelar</button>
              <button type="button" onClick={handleDeleteCrypto} disabled={saving} className="flex-1 py-2.5 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-md transition-colors cursor-pointer disabled:opacity-50">{saving ? "Excluindo..." : "Excluir"}</button>
            </div>
          </div>
        </div>
      )}

      {/* ── ABA 6: OUTROS INVESTIMENTOS ────────────────────────────────────────── */}
      {currentTab === "outros" && (
        <section className="space-y-4 animate-in fade-in">
          
          {/* Top Bar / Actions */}
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
                Outros investimentos
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                Gestão livre de investimentos diversos (startups, empréstimos, ativos alternativos).
              </p>
            </div>
            <button
              onClick={openCreateOutroModal}
              className="bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 px-3.5 py-2 rounded-md font-medium text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Novo registro
            </button>
          </div>

          {renderSearchAndSortBar("Buscar investimento em Outros...")}

          {/* Tabela + Cards Mobile de Outros Investimentos */}
          <div className="bg-white dark:bg-zinc-900/70 border border-slate-200 dark:border-white/[0.08] rounded-lg overflow-hidden">
            {filteredOutros.length === 0 ? (
              <div className="py-14 px-6 text-center flex flex-col items-center justify-center gap-2">
                <Briefcase className="w-8 h-8 text-slate-300 dark:text-zinc-600" />
                <p className="text-sm font-medium text-slate-700 dark:text-zinc-300">Nenhum investimento encontrado</p>
                <p className="text-xs text-slate-400 dark:text-zinc-500 max-w-sm">
                  Clique em &ldquo;Novo registro&rdquo; acima para adicionar ativos ou aportes nesta categoria.
                </p>
              </div>
            ) : (
              <>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="text-[11px] font-medium text-slate-400 dark:text-zinc-500 uppercase tracking-wider border-b border-slate-100 dark:border-white/[0.06] bg-slate-50/70 dark:bg-zinc-950/50">
                        <th className="px-4 py-3">Data</th>
                        <th className="px-4 py-3">Nome do investimento</th>
                        <th className="px-4 py-3 text-right">Total investido</th>
                        <th className="px-4 py-3 text-right">Taxa / Imposto</th>
                        <th className="px-4 py-3 text-right">Total de saque</th>
                        <th className="px-4 py-3 text-right">Lucro real</th>
                        <th className="px-4 py-3 text-right">Retorno</th>
                        <th className="px-4 py-3 text-center">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06] text-slate-700 dark:text-zinc-300">
                      {filteredOutros.map((item) => {
                        const hasSaque = item.totalSaque > 0;
                        const lucroPositivo = item.lucroReal >= 0;
                        return (
                          <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-zinc-800/40 transition-colors">
                            <td className="px-4 py-3.5 text-slate-500 dark:text-zinc-400 whitespace-nowrap tabular-nums">
                              {item.data ? formatDateDisplay(item.data) : "-"}
                            </td>
                            <td className="px-4 py-3.5 font-semibold text-slate-900 dark:text-zinc-100">
                              {item.nome}
                            </td>
                            <td className="px-4 py-3.5 text-right font-medium tabular-nums font-tnum text-slate-800 dark:text-zinc-200">
                              {brl(item.totalInvestido)}
                            </td>
                            <td className="px-4 py-3.5 text-right tabular-nums font-tnum text-slate-500 dark:text-zinc-400">
                              {brl(item.taxaImposto)}
                            </td>
                            <td className="px-4 py-3.5 text-right font-medium tabular-nums font-tnum text-slate-800 dark:text-zinc-200">
                              {brl(item.totalSaque)}
                            </td>
                            <td className={`px-4 py-3.5 text-right font-semibold tabular-nums font-tnum ${!hasSaque ? "text-slate-400 dark:text-zinc-500 font-normal" : lucroPositivo ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                              {!hasSaque ? brl(0) : `${lucroPositivo ? "+" : ""}${brl(item.lucroReal)}`}
                            </td>
                            <td className="px-4 py-3.5 text-right tabular-nums font-tnum">
                              {!hasSaque ? (
                                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                                  <span className="w-1.5 h-1.5 rounded-full bg-slate-400 dark:bg-zinc-500" />
                                  Em andamento
                                </span>
                              ) : (
                                <span className={`text-xs font-semibold ${lucroPositivo ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                                  {lucroPositivo ? "+" : ""}{item.lucroPorcentagem.toFixed(2)}%
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-center whitespace-nowrap">
                              <div className="flex items-center justify-center gap-1">
                                <button
                                  onClick={() => openEditOutroModal(item)}
                                  className="p-1.5 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 transition-colors cursor-pointer"
                                  title="Editar investimento"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => { setSelectedOutro(item); setActiveModal("outro-delete"); }}
                                  className="p-1.5 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                                  title="Excluir investimento"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards - Outros */}
                <div className="md:hidden divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {filteredOutros.map((item) => {
                    const hasSaque = item.totalSaque > 0;
                    const lucroPositivo = item.lucroReal >= 0;
                    return (
                      <div key={`mob-out-${item.id}`} className="p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-sm text-slate-900 dark:text-zinc-100 truncate">{item.nome}</p>
                            <p className="text-[11px] text-slate-400 dark:text-zinc-500 tabular-nums">
                              {item.data ? formatDateDisplay(item.data) : "Sem data"}
                            </p>
                          </div>
                          <div className="text-right tabular-nums shrink-0">
                            {!hasSaque ? (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                                <span className="w-1.5 h-1.5 rounded-full bg-slate-400" /> Em andamento
                              </span>
                            ) : (
                              <>
                                <p className={`text-xs font-semibold ${lucroPositivo ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                                  {lucroPositivo ? "+" : ""}{brl(item.lucroReal)}
                                </p>
                                <p className="text-[11px] text-slate-400 dark:text-zinc-500">
                                  {lucroPositivo ? "+" : ""}{item.lucroPorcentagem.toFixed(2)}%
                                </p>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2 bg-slate-50 dark:bg-zinc-950/60 p-2.5 rounded-md border border-slate-200/80 dark:border-white/[0.06] text-xs tabular-nums">
                          <div>
                            <span className="text-[10px] text-slate-400 dark:text-zinc-500 block">Investido</span>
                            <span className="font-semibold text-slate-900 dark:text-zinc-100">{brl(item.totalInvestido)}</span>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-400 dark:text-zinc-500 block">Taxas</span>
                            <span className="font-medium text-slate-600 dark:text-zinc-400">{brl(item.taxaImposto)}</span>
                          </div>
                          <div className="text-right">
                            <span className="text-[10px] text-slate-400 dark:text-zinc-500 block">Saque</span>
                            <span className="font-semibold text-slate-900 dark:text-zinc-100">{brl(item.totalSaque)}</span>
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => openEditOutroModal(item)}
                            className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-zinc-200 flex items-center gap-1.5 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" /> Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => { setSelectedOutro(item); setActiveModal("outro-delete"); }}
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md cursor-pointer"
                            title="Excluir"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </section>
      )}

      {/* Modal Criar/Editar Outros Investimentos */}
      {(activeModal === "outro-create" || (activeModal === "outro-edit" && selectedOutro)) && (
        <div onClick={() => setActiveModal(null)} className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div onClick={e => e.stopPropagation()} className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 w-full max-w-md max-h-[90vh] overflow-y-auto flex flex-col gap-5 shadow-xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mb-2 sm:hidden shrink-0" />
            <div className="flex justify-between items-start border-b border-slate-100 dark:border-white/[0.06] pb-3.5">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
                  {activeModal === "outro-create" ? "Novo registro – Outros" : `Editar (${selectedOutro?.nome})`}
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  Preencha os campos abaixo. Nenhum campo é obrigatório.
                </p>
              </div>
              <button onClick={() => setActiveModal(null)} className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveOutro} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Nome do investimento</label>
                <input
                  type="text"
                  value={outroNome}
                  onChange={e => setOutroNome(e.target.value)}
                  placeholder="Ex: Startup Alpha / Empréstimo P2P"
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Data</label>
                  <input
                    type="date"
                    value={outroData}
                    onChange={e => setOutroData(e.target.value)}
                    className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Total investido (R$)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={outroTotalInvestido}
                    onChange={e => setOutroTotalInvestido(sanitizeDecimalInput(e.target.value))}
                    placeholder="0,00"
                    className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Taxa ou imposto (R$)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={outroTaxaImposto}
                    onChange={e => setOutroTaxaImposto(sanitizeDecimalInput(e.target.value))}
                    placeholder="0,00"
                    className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Total de saque (R$)</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={outroTotalSaque}
                    onChange={e => setOutroTotalSaque(sanitizeDecimalInput(e.target.value))}
                    placeholder="0,00"
                    className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100"
                  />
                </div>
              </div>

              {/* Preview de Lucro Real */}
              {(() => {
                const inv = parsePtBrNumber(outroTotalInvestido) || 0;
                const tax = parsePtBrNumber(outroTaxaImposto) || 0;
                const saq = parsePtBrNumber(outroTotalSaque) || 0;
                const hasSaqueVal = saq > 0;
                const lucro = hasSaqueVal ? (saq - inv - tax) : 0;
                const pct = (hasSaqueVal && inv > 0) ? (lucro / inv) * 100 : 0;
                return (
                  <div className="p-3 bg-slate-50 dark:bg-zinc-950/70 border border-slate-200/80 dark:border-white/[0.08] rounded-lg flex items-center justify-between text-xs">
                    <span className="text-slate-600 dark:text-zinc-400">Lucro real estimado:</span>
                    {!hasSaqueVal ? (
                      <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                        Em andamento
                      </span>
                    ) : (
                      <span className={`font-semibold tabular-nums ${lucro >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                        {brl(lucro)} ({pct >= 0 ? "+" : ""}{pct.toFixed(2)}%)
                      </span>
                    )}
                  </div>
                );
              })()}

              <div className="flex gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
                <button type="button" onClick={() => setActiveModal(null)} className="flex-1 py-2.5 text-xs font-medium text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer">
                  Cancelar
                </button>
                <button type="submit" disabled={saving} className="flex-1 py-2.5 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md transition-colors disabled:opacity-50 cursor-pointer">
                  {saving ? "Salvando..." : activeModal === "outro-create" ? "Criar registro" : "Salvar alterações"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Excluir Outros Investimentos */}
      {activeModal === "outro-delete" && selectedOutro && (
        <div onClick={() => setActiveModal(null)} className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 animate-in fade-in duration-150">
          <div onClick={e => e.stopPropagation()} className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 w-full max-w-sm flex flex-col gap-4 shadow-xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto sm:hidden" />
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100">Excluir investimento</h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">Tem certeza que deseja excluir <strong className="text-slate-900 dark:text-zinc-100 font-medium">{selectedOutro.nome}</strong>?</p>
            <div className="flex gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
              <button type="button" onClick={() => setActiveModal(null)} className="flex-1 py-2.5 text-xs font-medium text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer">
                Cancelar
              </button>
              <button type="button" onClick={handleDeleteOutro} disabled={saving} className="flex-1 py-2.5 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-md transition-colors cursor-pointer disabled:opacity-50">
                {saving ? "Excluindo..." : "Excluir"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL RÁPIDO: NOVO APORTE / INVESTIMENTO COM DÉBITO EM CONTA ─── */}
      {activeModal === "quick-aporte" && (
        <div onClick={() => setActiveModal(null)} className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 overflow-y-auto animate-in fade-in duration-150">
          <div onClick={e => e.stopPropagation()} className="bg-white dark:bg-zinc-900 rounded-t-2xl sm:rounded-xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 w-full max-w-lg flex flex-col gap-5 shadow-xl border border-slate-200 dark:border-white/[0.1] animate-in slide-in-from-bottom sm:zoom-in-95 sm:my-8 max-h-[90vh] overflow-y-auto duration-150">
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto -mb-2 sm:hidden shrink-0" />
            
            {/* Header do Modal */}
            <div className="flex justify-between items-start border-b border-slate-100 dark:border-white/[0.06] pb-3.5">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100 tracking-tight">
                  Novo aporte / investimento
                </h3>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  Lance novos aportes com débito automático da sua conta corrente.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveQuickAporte} className="flex flex-col gap-4">
              
              {/* Seleção da Classe de Ativo */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                  Classe do investimento
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {[
                    { id: "RENDA_FIXA" as const, icon: Landmark, title: "Renda fixa", sub: "CDB, Tesouro" },
                    { id: "RENDA_VARIAVEL" as const, icon: TrendingUp, title: "Ações/FIIs", sub: "Bolsa B3" },
                    { id: "CRIPTO" as const, icon: Coins, title: "Cripto", sub: "BTC, ETH" },
                    { id: "APOSTAS" as const, icon: Dice5, title: "Bancas", sub: "Bankroll" },
                    { id: "OUTROS" as const, icon: Briefcase, title: "Outros", sub: "Alternativos" },
                  ].map((opt) => {
                    const IconComp = opt.icon;
                    const active = quickClasse === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setQuickClasse(opt.id)}
                        className={`p-2.5 rounded-lg border text-left flex flex-col gap-1 transition-colors cursor-pointer ${
                          active
                            ? "bg-slate-900/[0.04] dark:bg-white/[0.06] border-slate-900 dark:border-zinc-200 text-slate-900 dark:text-zinc-100"
                            : "bg-white dark:bg-zinc-950 border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-zinc-400 hover:bg-slate-50 dark:hover:bg-zinc-800/60"
                        }`}
                      >
                        <IconComp className="w-4 h-4 opacity-80" />
                        <span className="text-xs font-medium leading-tight">{opt.title}</span>
                        <span className="text-[10px] text-slate-400 dark:text-zinc-500 leading-none">{opt.sub}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Título / Nome do Ativo */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                  {quickClasse === "RENDA_FIXA" && "Título ou emissor (ex: CDB Sofisa 110% CDI)"}
                  {quickClasse === "RENDA_VARIAVEL" && "Ticker ou código do ativo (ex: PETR4, HGLG11)"}
                  {quickClasse === "CRIPTO" && "Nome do criptoativo (ex: Bitcoin, Ethereum)"}
                  {quickClasse === "APOSTAS" && "Nome da plataforma (ex: Stake, Betano)"}
                  {quickClasse === "OUTROS" && "Nome do investimento (ex: Startup, P2P, Negócio)"}
                </label>
                <input
                  type="text"
                  required
                  value={quickTitulo}
                  onChange={(e) => setQuickTitulo(e.target.value)}
                  placeholder={
                    quickClasse === "RENDA_FIXA" ? "Ex: Tesouro Selic 2029" :
                    quickClasse === "RENDA_VARIAVEL" ? "Ex: WEGE3" :
                    quickClasse === "CRIPTO" ? "Ex: Bitcoin (BTC)" :
                    quickClasse === "APOSTAS" ? "Ex: Betano" : "Ex: Empréstimo P2P / Startup"
                  }
                  className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500"
                />
              </div>

              {/* Valor & Data do Aporte */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                    Valor do aporte (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    value={quickValor}
                    onChange={(e) => setQuickValor(sanitizeDecimalInput(e.target.value))}
                    placeholder="0,00"
                    className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm font-semibold text-emerald-600 dark:text-emerald-400 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 tabular-nums"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                    Data da aplicação
                  </label>
                  <input
                    type="date"
                    value={quickData}
                    onChange={(e) => setQuickData(e.target.value)}
                    className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500"
                  />
                </div>
              </div>

              {/* INTEGRAÇÃO COM CONTA CORRENTE */}
              <div className="p-3.5 bg-slate-50 dark:bg-zinc-950/70 border border-slate-200/80 dark:border-white/[0.08] rounded-lg flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-800 dark:text-zinc-200 flex items-center gap-1.5">
                    <Wallet className="w-3.5 h-3.5 text-slate-500 dark:text-zinc-400" />
                    Debitar este valor de qual conta?
                  </label>
                  <span className="text-[11px] text-slate-400 dark:text-zinc-500">
                    Integração automática
                  </span>
                </div>
                <select
                  value={quickWalletId}
                  onChange={(e) => setQuickWalletId(e.target.value)}
                  className="w-full rounded-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 cursor-pointer"
                >
                  <option value="">Não debitar de conta (sem saída de caixa)</option>
                  {wallets
                    .filter((w: any) => w.walletType !== "CREDIT_CARD")
                    .map((w: any) => (
                      <option key={w.id} value={w.id}>
                        {w.bankName || w.title} {w.walletType ? `(${w.walletType})` : ""} — Saldo: {brl(Number(w.saldoCalculado ?? w.currentTotal ?? w.currentBalance ?? w.initialBalance ?? 0))}
                      </option>
                    ))}
                </select>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                  {quickWalletId
                    ? "O valor será lançado como saída na conta selecionada e abatido do saldo automaticamente."
                    : "Selecione uma conta para registrar a saída automaticamente sem precisar lançar manualmente."}
                </p>
              </div>

              {/* Campos adicionais por classe */}
              {quickClasse === "RENDA_FIXA" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Subtipo</label>
                    <select
                      value={quickRfCategoria}
                      onChange={(e) => setQuickRfCategoria(e.target.value)}
                      className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 cursor-pointer"
                    >
                      <option value="CDB">CDB</option>
                      <option value="Tesouro Direto">Tesouro Direto</option>
                      <option value="LCI">LCI</option>
                      <option value="LCA">LCA</option>
                      <option value="CRI / CRA">CRI / CRA</option>
                      <option value="Debênture">Debênture</option>
                      <option value="Outro">Outro</option>
                    </select>
                  </div>
                </div>
              )}

              {quickClasse === "RENDA_VARIAVEL" && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Categoria</label>
                    <select
                      value={quickRvCategoria}
                      onChange={(e) => setQuickRvCategoria(e.target.value)}
                      className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 cursor-pointer"
                    >
                      <option value="Ação">Ação</option>
                      <option value="FII">Fundo Imobiliário (FII)</option>
                      <option value="ETF">ETF</option>
                      <option value="BDR">BDR</option>
                    </select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Quantidade (cotas)</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={quickRvQuantidade}
                      onChange={(e) => setQuickRvQuantidade(e.target.value.replace(/\D/g, ""))}
                      placeholder="Ex: 100"
                      className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-zinc-100"
                    />
                  </div>
                </div>
              )}

              {quickClasse === "CRIPTO" && (
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-zinc-400">Símbolo / Token</label>
                  <input
                    type="text"
                    value={quickCryptoToken}
                    onChange={(e) => setQuickCryptoToken(e.target.value)}
                    placeholder="Ex: BTC, ETH, SOL"
                    className="w-full rounded-md bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 uppercase"
                  />
                </div>
              )}

              {/* Ações do Modal */}
              <div className="flex gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setActiveModal(null)}
                  className="flex-1 py-2.5 text-xs font-medium text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 rounded-md transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 py-2.5 text-xs font-medium text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950 rounded-md transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {saving ? "Registrando..." : "Confirmar aporte"}
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

    </div>
  );
}
