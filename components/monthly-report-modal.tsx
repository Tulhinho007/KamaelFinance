"use client";

import React from "react";
import { X, Download, Printer, FileBarChart2, Building2, CreditCard, Clock } from "lucide-react";
import { CurrencyValue } from "@/components/currency-value";

export interface MonthlyReportData {
  monthLabel: string;
  monthNumber: number;
  year: number;
  saldoConsolidado: number;
  receitasPrevistas: number;
  totalFaturasCartao: number;
  totalContasFixasPendentes: number;
  totalAPagar: number;
  saldoPrevistoFinal: number;
  contasBancarias: Array<{ nome: string; saldo: number }>;
  cartoesCredito: Array<{ nome: string; faturaAtual: number; limiteTotal: number; limiteDisponivel: number }>;
  contasPendentes: Array<{ descricao: string; categoria: string; valor: number }>;
}

interface MonthlyReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  report: MonthlyReportData | null;
}

const fmtBRL = (v: number) =>
  Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const escapeHtml = (str: string) =>
  String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export function MonthlyReportModal({ isOpen, onClose, report }: MonthlyReportModalProps) {
  if (!isOpen || !report) return null;

  const isPositive = report.saldoPrevistoFinal >= 0;

  const handleDownloadCSV = () => {
    const rows: string[][] = [
      ["Kamael Finance - Resumo Mensal", `${report.monthLabel} / ${report.year}`],
      [],
      ["INDICADORES PRINCIPAIS", "VALOR (R$)"],
      ["Saldo Consolidado (Tempo Real)", report.saldoConsolidado.toFixed(2).replace(".", ",")],
      ["Receitas Previstas", report.receitasPrevistas.toFixed(2).replace(".", ",")],
      ["Faturas de Cartão (Mês)", report.totalFaturasCartao.toFixed(2).replace(".", ",")],
      ["Contas Fixas Pendentes", report.totalContasFixasPendentes.toFixed(2).replace(".", ",")],
      ["Total a Pagar", report.totalAPagar.toFixed(2).replace(".", ",")],
      ["Saldo Previsto Final", report.saldoPrevistoFinal.toFixed(2).replace(".", ",")],
      [],
      ["CONTAS BANCÁRIAS ATIVAS", "SALDO ATUAL (R$)"],
      ...report.contasBancarias.map((c) => [c.nome, c.saldo.toFixed(2).replace(".", ",")]),
      [],
      ["CARTÕES DE CRÉDITO", "FATURA ATUAL (R$)", "LIMITE DISPONÍVEL (R$)", "LIMITE TOTAL (R$)"],
      ...report.cartoesCredito.map((c) => [
        c.nome,
        c.faturaAtual.toFixed(2).replace(".", ","),
        c.limiteDisponivel.toFixed(2).replace(".", ","),
        c.limiteTotal.toFixed(2).replace(".", ","),
      ]),
      [],
      ["CONTAS FIXAS PENDENTES", "CATEGORIA", "VALOR (R$)"],
      ...report.contasPendentes.map((b) => [
        b.descricao,
        b.categoria,
        b.valor.toFixed(2).replace(".", ","),
      ]),
    ];

    const csvContent =
      "\uFEFF" +
      rows
        .map((row) => row.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(";"))
        .join("\r\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const mm = String(report.monthNumber).padStart(2, "0");
    link.download = `resumo-kamael-${report.year}-${mm}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePrintPDF = () => {
    const win = window.open("", "_blank", "width=900,height=700");
    if (!win) return;

    const generatedAt = new Date().toLocaleString("pt-BR");

    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Resumo Mensal - ${escapeHtml(report.monthLabel)} / ${report.year} | Kamael Finance</title>
  <style>
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    body { color: #0f172a; background: #fff; margin: 0; padding: 32px; font-size: 13px; }
    .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #e2e8f0; padding-bottom: 14px; margin-bottom: 24px; }
    .header h1 { margin: 0; font-size: 20px; font-weight: 800; letter-spacing: -0.02em; }
    .header p { margin: 4px 0 0; color: #64748b; font-size: 12px; text-transform: capitalize; }
    .meta { text-align: right; color: #64748b; font-size: 11px; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }
    .kpi { border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px 14px; background: #f8fafc; }
    .kpi-label { font-size: 10px; font-weight: 700; text-transform: uppercase; color: #64748b; letter-spacing: 0.05em; }
    .kpi-val { font-size: 18px; font-weight: 800; margin-top: 6px; font-variant-numeric: tabular-nums; }
    .pos { color: #059669; }
    .neg { color: #dc2626; }
    h2 { font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; color: #475569; margin: 22px 0 10px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
    th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #e2e8f0; }
    th { font-size: 10px; text-transform: uppercase; color: #64748b; background: #f8fafc; }
    td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
    .footer { margin-top: 28px; padding-top: 12px; border-top: 1px solid #e2e8f0; font-size: 11px; color: #94a3b8; display: flex; justify-content: space-between; }
    @media print { body { padding: 16px; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>Kamael Finance — Fechamento Mensal</h1>
      <p>Período: ${escapeHtml(report.monthLabel)} / ${report.year}</p>
    </div>
    <div class="meta">Gerado em ${escapeHtml(generatedAt)}</div>
  </div>

  <div class="grid">
    <div class="kpi">
      <div class="kpi-label">Saldo Consolidado</div>
      <div class="kpi-val">${fmtBRL(report.saldoConsolidado)}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Receitas Previstas</div>
      <div class="kpi-val pos">${fmtBRL(report.receitasPrevistas)}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Total a Pagar</div>
      <div class="kpi-val neg">${fmtBRL(report.totalAPagar)}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Saldo Previsto</div>
      <div class="kpi-val ${isPositive ? "pos" : "neg"}">${fmtBRL(report.saldoPrevistoFinal)}</div>
    </div>
  </div>

  <h2>Contas Bancárias (${report.contasBancarias.length})</h2>
  <table>
    <thead><tr><th>Banco / Conta</th><th class="num">Saldo Atual</th></tr></thead>
    <tbody>
      ${report.contasBancarias.length === 0 ? '<tr><td colspan="2">Nenhuma conta bancária ativa.</td></tr>' : report.contasBancarias.map((c) => `<tr><td>${escapeHtml(c.nome)}</td><td class="num"><strong>${fmtBRL(c.saldo)}</strong></td></tr>`).join("")}
    </tbody>
  </table>

  <h2>Cartões de Crédito (${report.cartoesCredito.length})</h2>
  <table>
    <thead><tr><th>Cartão</th><th class="num">Fatura do Mês</th><th class="num">Disponível</th><th class="num">Limite Total</th></tr></thead>
    <tbody>
      ${report.cartoesCredito.length === 0 ? '<tr><td colspan="4">Nenhum cartão cadastrado.</td></tr>' : report.cartoesCredito.map((c) => `<tr><td>${escapeHtml(c.nome)}</td><td class="num">${fmtBRL(c.faturaAtual)}</td><td class="num pos">${fmtBRL(c.limiteDisponivel)}</td><td class="num">${fmtBRL(c.limiteTotal)}</td></tr>`).join("")}
    </tbody>
  </table>

  <h2>Contas Fixas Pendentes (${report.contasPendentes.length})</h2>
  <table>
    <thead><tr><th>Descrição</th><th>Categoria</th><th class="num">Valor</th></tr></thead>
    <tbody>
      ${report.contasPendentes.length === 0 ? '<tr><td colspan="3">Todas as contas fixas do período estão quitadas!</td></tr>' : report.contasPendentes.map((b) => `<tr><td>${escapeHtml(b.descricao)}</td><td>${escapeHtml(b.categoria)}</td><td class="num"><strong>${fmtBRL(b.valor)}</strong></td></tr>`).join("")}
    </tbody>
  </table>

  <div class="footer">
    <span>Kamael Finance</span>
    <span>Relatório consolidado para conferência financeira</span>
  </div>
</body>
</html>`;

    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => {
      win.print();
    }, 250);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-zinc-950 border border-slate-200/80 dark:border-white/[0.1] rounded-t-3xl sm:rounded-2xl max-w-2xl w-full shadow-2xl max-h-[90vh] sm:max-h-[88vh] flex flex-col overflow-hidden animate-in slide-in-from-bottom sm:zoom-in-95 duration-200"
      >
        <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto mt-3 sm:hidden shrink-0" />
        {/* Cabeçalho */}
        <div className="px-6 py-4 border-b border-slate-100 dark:border-white/[0.06] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-200/60 dark:border-indigo-500/25 flex items-center justify-center shrink-0">
              <FileBarChart2 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-zinc-100">
                Resumo do Mês
              </h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400 capitalize">
                Fechamento consolidado · {report.monthLabel} / {report.year}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Conteúdo */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {/* 4 KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-900/80 border border-slate-200/70 dark:border-white/[0.08]">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-500 block">
                Saldo Atual
              </span>
              <span className="text-base font-bold text-slate-900 dark:text-zinc-100 tabular-nums mt-1 block">
                <CurrencyValue value={report.saldoConsolidado} />
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-900/80 border border-slate-200/70 dark:border-white/[0.08]">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-500 block">
                Receitas Prev.
              </span>
              <span className="text-base font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-1 block">
                <CurrencyValue value={report.receitasPrevistas} />
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-900/80 border border-slate-200/70 dark:border-white/[0.08]">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-500 block">
                Total a Pagar
              </span>
              <span className="text-base font-bold text-rose-600 dark:text-rose-400 tabular-nums mt-1 block">
                <CurrencyValue value={report.totalAPagar} />
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-900/80 border border-slate-200/70 dark:border-white/[0.08]">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-500 block">
                Saldo Previsto
              </span>
              <span className={`text-base font-bold tabular-nums mt-1 block ${isPositive ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                <CurrencyValue value={report.saldoPrevistoFinal} />
              </span>
            </div>
          </div>

          {/* Contas Bancárias */}
          <div className="space-y-2">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400 flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-indigo-500" />
              <span>Contas Bancárias ({report.contasBancarias.length})</span>
            </h4>
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06] border border-slate-200/70 dark:border-white/[0.08] rounded-xl overflow-hidden">
              {report.contasBancarias.length === 0 ? (
                <p className="px-4 py-3 text-xs text-slate-400">Nenhuma conta bancária ativa.</p>
              ) : (
                report.contasBancarias.map((c, idx) => (
                  <div key={idx} className="px-4 py-2.5 flex items-center justify-between text-xs bg-white dark:bg-zinc-900/40">
                    <span className="font-semibold text-slate-800 dark:text-zinc-200">{c.nome}</span>
                    <span className="font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
                      <CurrencyValue value={c.saldo} />
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Cartões */}
          {report.cartoesCredito.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400 flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5 text-indigo-500" />
                <span>Cartões de Crédito ({report.cartoesCredito.length})</span>
              </h4>
              <div className="divide-y divide-slate-100 dark:divide-white/[0.06] border border-slate-200/70 dark:border-white/[0.08] rounded-xl overflow-hidden">
                {report.cartoesCredito.map((c, idx) => (
                  <div key={idx} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs bg-white dark:bg-zinc-900/40">
                    <span className="font-semibold text-slate-800 dark:text-zinc-200">{c.nome}</span>
                    <div className="flex items-center gap-4 tabular-nums">
                      <span className="text-slate-500 dark:text-zinc-400">
                        Fatura: <strong className="text-rose-600 dark:text-rose-400"><CurrencyValue value={c.faturaAtual} /></strong>
                      </span>
                      <span className="text-slate-500 dark:text-zinc-400">
                        Disp.: <strong className="text-emerald-600 dark:text-emerald-400"><CurrencyValue value={c.limiteDisponivel} /></strong>
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Contas Pendentes */}
          <div className="space-y-2">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-500" />
              <span>Contas Fixas Pendentes ({report.contasPendentes.length})</span>
            </h4>
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06] border border-slate-200/70 dark:border-white/[0.08] rounded-xl overflow-hidden">
              {report.contasPendentes.length === 0 ? (
                <p className="px-4 py-3 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                  Todas as contas fixas do período estão quitadas!
                </p>
              ) : (
                report.contasPendentes.map((b, idx) => (
                  <div key={idx} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs bg-white dark:bg-zinc-900/40">
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-800 dark:text-zinc-200 block truncate">{b.descricao}</span>
                      <span className="text-[10px] text-slate-400 dark:text-zinc-500">{b.categoria}</span>
                    </div>
                    <span className="font-bold text-slate-900 dark:text-zinc-100 tabular-nums shrink-0">
                      <CurrencyValue value={b.valor} />
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Rodapé de Exportação */}
        <div className="px-6 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4 border-t border-slate-100 dark:border-white/[0.06] bg-slate-50/70 dark:bg-zinc-900/50 flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleDownloadCSV}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200/90 dark:bg-zinc-900 dark:hover:bg-zinc-800 dark:text-zinc-200 dark:border-white/[0.1] shadow-2xs transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Exportar CSV (Excel)</span>
          </button>
          <button
            type="button"
            onClick={handlePrintPDF}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm shadow-indigo-600/20 transition-colors cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimir / Salvar PDF</span>
          </button>
        </div>
      </div>
    </div>
  );
}
