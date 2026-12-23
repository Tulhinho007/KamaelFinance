import { prisma } from "@/lib/prisma";
import {
  getTransactionInvoiceDueDate,
  isTransactionEstorno,
} from "@/lib/invoice-utils";
import {
  addMonthsYM,
  formatMonthKey,
  formatMonthLabel,
  formatMonthShort,
  type ActiveInstallmentItem,
  type ExtraDebtItem,
  type FairSplitData,
  type FairSplitExpense,
  type FairSplitParticipant,
  type FinancialVisionSnapshot,
  type LeakGroupItem,
  type MonthlyForecastPoint,
  type RaioXSummary,
  type VisionCardOption,
  type VisionPreferences,
  type WeekdaySpendPoint,
} from "@/lib/financial-vision-types";

function getExtraDebtsKey(userId: string): string {
  return `vision_extra_debts:${userId}`;
}

function getVisionPrefsKey(userId: string): string {
  return `vision_prefs:${userId}`;
}

function getFairSplitKey(userId: string): string {
  return `vision_fair_split:${userId}`;
}

function isInvoicePaymentTx(tx: {
  source?: string | null;
  tags?: string | null;
  description?: string | null;
}): boolean {
  if (tx.source === "INVOICE_PAYMENT") return true;
  const tags = (tx.tags || "").toLowerCase();
  if (tags.includes("fatura") || tags.includes("pagamentodefatura")) return true;
  const desc = (tx.description || "").toLowerCase();
  if (
    desc.includes("pagamento fatura") ||
    desc.includes("pagamento de fatura") ||
    desc.includes("pgto fatura")
  ) {
    return true;
  }
  return false;
}

function sanitizeExtraDebts(raw: unknown): ExtraDebtItem[] {
  if (!Array.isArray(raw)) return [];
  const result: ExtraDebtItem[] = [];
  for (const item of raw.slice(0, 40)) {
    if (!item || typeof item !== "object") continue;
    const obj = item as any;
    const title = String(obj.title || "").trim().slice(0, 80);
    const remainingBalance = Math.min(
      50000000,
      Math.max(1, Math.round(Number(obj.remainingBalance || 0) * 100) / 100)
    );
    const monthlyPayment = Math.min(
      remainingBalance,
      Math.max(1, Math.round(Number(obj.monthlyPayment || 0) * 100) / 100)
    );
    const monthlyInterestRate = Math.min(
      50,
      Math.max(0, Math.round(Number(obj.monthlyInterestRate || 0) * 100) / 100)
    );
    if (!title || !Number.isFinite(remainingBalance)) continue;
    result.push({
      id: String(obj.id || crypto.randomUUID()),
      title,
      remainingBalance,
      monthlyPayment,
      monthlyInterestRate,
      createdAt:
        typeof obj.createdAt === "string"
          ? obj.createdAt
          : new Date().toISOString(),
    });
  }
  return result;
}

function sanitizeVisionPrefs(raw: unknown): VisionPreferences {
  const obj = raw && typeof raw === "object" ? (raw as any) : {};
  const overrideNum = Number(obj.monthlyIncomeOverride);
  const monthlyIncomeOverride =
    obj.monthlyIncomeOverride !== null &&
    obj.monthlyIncomeOverride !== undefined &&
    obj.monthlyIncomeOverride !== "" &&
    Number.isFinite(overrideNum) &&
    overrideNum > 0
      ? Math.min(10000000, Math.round(overrideNum * 100) / 100)
      : null;

  const hoursNum = Math.round(Number(obj.monthlyWorkHours));
  const monthlyWorkHours =
    Number.isFinite(hoursNum) && hoursNum >= 20 && hoursNum <= 400
      ? hoursNum
      : 176;

  const cdiNum = Number(obj.cdiAnnualRate);
  const cdiAnnualRate =
    Number.isFinite(cdiNum) && cdiNum >= 0 && cdiNum <= 50
      ? Math.round(cdiNum * 100) / 100
      : 13.25;

  return {
    monthlyIncomeOverride,
    monthlyWorkHours,
    cdiAnnualRate,
  };
}

function buildDefaultFairSplit(): FairSplitData {
  return {
    mode: "proportional",
    participants: [
      { id: "p-1", name: "Pessoa 1", monthlyIncome: 0 },
      { id: "p-2", name: "Pessoa 2", monthlyIncome: 0 },
    ],
    expenses: [],
  };
}

function sanitizeFairSplit(raw: unknown): FairSplitData {
  if (!raw || typeof raw !== "object") return buildDefaultFairSplit();
  const obj = raw as any;
  const mode: "proportional" | "equal" =
    obj.mode === "equal" ? "equal" : "proportional";

  const participants: FairSplitParticipant[] = Array.isArray(obj.participants)
    ? obj.participants
        .slice(0, 10)
        .filter((p: any) => p && typeof p === "object")
        .map((p: any, idx: number) => ({
          id: String(p.id || `p-${idx + 1}`).slice(0, 48),
          name: String(p.name || `Pessoa ${idx + 1}`).trim().slice(0, 50) || `Pessoa ${idx + 1}`,
          monthlyIncome: Math.min(
            10000000,
            Math.max(0, Math.round(Number(p.monthlyIncome || 0) * 100) / 100)
          ),
        }))
    : [];

  const finalParticipants =
    participants.length >= 2
      ? participants
      : buildDefaultFairSplit().participants;
  const validPIds = new Set(finalParticipants.map((p) => p.id));
  const fallbackPId = finalParticipants[0].id;

  const expenses: FairSplitExpense[] = Array.isArray(obj.expenses)
    ? obj.expenses
        .slice(0, 100)
        .filter((e: any) => e && Number(e.amount) > 0)
        .map((e: any) => ({
          id: String(e.id || crypto.randomUUID()).slice(0, 48),
          title: String(e.title || "Despesa").trim().slice(0, 80) || "Despesa",
          amount: Math.min(
            10000000,
            Math.max(0.01, Math.round(Number(e.amount || 0) * 100) / 100)
          ),
          paidById: validPIds.has(String(e.paidById))
            ? String(e.paidById)
            : fallbackPId,
        }))
    : [];

  return { mode, participants: finalParticipants, expenses };
}

function stripInstallmentSuffix(desc: string): string {
  return desc.replace(/\s*\(\d+\/\d+\)\s*$/, "").trim() || desc.trim();
}

export async function getFinancialVisionSnapshot(
  userId: string
): Promise<FinancialVisionSnapshot> {
  const now = new Date();
  const curYear = now.getFullYear();
  const curMonth = now.getMonth() + 1;

  // Janela de busca: últimos 4 meses até +24 meses à frente
  const windowStart = new Date(curYear, curMonth - 5, 1);

  const [wallets, transactions, subscriptions, goals, invoicePayments, settings] =
    await Promise.all([
      prisma.wallet.findMany({
        where: { userId },
        select: {
          id: true,
          title: true,
          bankName: true,
          walletType: true,
          initialBalance: true,
          currentBalance: true,
          creditLimit: true,
          diaFechamento: true,
          vencimento: true,
        },
        orderBy: { title: "asc" },
      }),
      prisma.transaction.findMany({
        where: {
          wallet: { userId },
          deletedAt: null,
          OR: [
            { date: { gte: windowStart } },
            { dueDate: { gte: windowStart } },
            { purchaseDate: { gte: windowStart } },
            { isRecurring: true },
          ],
        },
        select: {
          id: true,
          walletId: true,
          description: true,
          type: true,
          amount: true,
          date: true,
          purchaseDate: true,
          dueDate: true,
          competenceDate: true,
          competenceMonth: true,
          competenceYear: true,
          status: true,
          paymentMethod: true,
          isRecurring: true,
          source: true,
          tags: true,
          installmentsCount: true,
          currentInstallment: true,
          installmentGroupId: true,
        },
      }),
      prisma.subscription.findMany({
        where: { userId },
        select: { id: true, name: true, amount: true },
      }),
      prisma.goal.findMany({
        where: { userId },
        select: { id: true, acumulado: true },
      }),
      prisma.invoicePayment.findMany({
        where: { wallet: { userId } },
        select: { walletId: true, month: true, year: true, amount: true },
      }),
      (prisma as any).systemSetting.findMany({
        where: {
          key: {
            in: [
              getExtraDebtsKey(userId),
              getVisionPrefsKey(userId),
              getFairSplitKey(userId),
            ],
          },
        },
        select: { key: true, value: true },
      }) as Promise<{ key: string; value: string }[]>,
    ]);

  // Carrega preferências, dívidas extras e divisão justa
  const debtsRow = settings.find((s) => s.key === getExtraDebtsKey(userId));
  const prefsRow = settings.find((s) => s.key === getVisionPrefsKey(userId));
  const splitRow = settings.find((s) => s.key === getFairSplitKey(userId));
  let extraDebts: ExtraDebtItem[] = [];
  let prefs: VisionPreferences = sanitizeVisionPrefs({});
  let fairSplit: FairSplitData = buildDefaultFairSplit();
  if (debtsRow?.value) {
    try {
      extraDebts = sanitizeExtraDebts(JSON.parse(debtsRow.value));
    } catch {}
  }
  if (prefsRow?.value) {
    try {
      prefs = sanitizeVisionPrefs(JSON.parse(prefsRow.value));
    } catch {}
  }
  if (splitRow?.value) {
    try {
      fairSplit = sanitizeFairSplit(JSON.parse(splitRow.value));
    } catch {}
  }

  const walletMap = new Map(wallets.map((w) => [w.id, w]));
  const creditCards: VisionCardOption[] = [];
  const creditCardIds = new Set<string>();

  for (const w of wallets) {
    const isCard =
      w.walletType === "CREDIT_CARD" || w.walletType === "credit_card";
    if (isCard) {
      creditCardIds.add(w.id);
      creditCards.push({
        id: w.id,
        title: w.title,
        creditLimit: Number(w.creditLimit || 0),
        diaFechamento: Number(w.diaFechamento || 1),
        vencimento: Number(w.vencimento || 10),
      });
    }
  }

  // Saldo líquido aproximado nas contas (não-cartão) + reservas em metas
  let totalLiquidBalance = 0;
  for (const w of wallets) {
    if (creditCardIds.has(w.id)) continue;
    const bal = Number(w.currentBalance ?? w.initialBalance ?? 0);
    if (Number.isFinite(bal)) totalLiquidBalance += bal;
  }
  totalLiquidBalance = Number(totalLiquidBalance.toFixed(2));

  const totalReservedInGoals = Number(
    goals.reduce((s, g) => s + Number(g.acumulado || 0), 0).toFixed(2)
  );

  // Renda mensal média (últimos 3 meses completos ou mês atual, o que tiver dados)
  const incomeByMonth = new Map<string, number>();
  const nonCardExpenseByMonth = new Map<string, number>();
  const recurringFixedMap = new Map<string, number>();

  for (const tx of transactions) {
    const amt = Number(tx.amount || 0);
    if (!Number.isFinite(amt) || amt <= 0) continue;
    const isCardTx = creditCardIds.has(tx.walletId) || tx.paymentMethod === "CREDITO";
    const d = tx.competenceDate || tx.date;
    const ymKey =
      tx.competenceYear && tx.competenceMonth
        ? formatMonthKey(tx.competenceYear, tx.competenceMonth)
        : formatMonthKey(d.getFullYear(), d.getMonth() + 1);

    if (tx.type === "INCOME" && !isCardTx && tx.source !== "TRANSFER") {
      incomeByMonth.set(ymKey, (incomeByMonth.get(ymKey) || 0) + amt);
    }

    if (
      tx.type === "EXPENSE" &&
      !isCardTx &&
      tx.source !== "TRANSFER" &&
      !isInvoicePaymentTx(tx)
    ) {
      nonCardExpenseByMonth.set(
        ymKey,
        (nonCardExpenseByMonth.get(ymKey) || 0) + amt
      );
      if (tx.isRecurring) {
        const cleanDesc = tx.description.trim().toLowerCase();
        recurringFixedMap.set(
          cleanDesc,
          Math.max(recurringFixedMap.get(cleanDesc) || 0, amt)
        );
      }
    }
  }

  // Média dos últimos 3 meses (incluindo atual) com receita > 0
  const recentMonthKeys = [0, -1, -2, -3].map((off) => {
    const ym = addMonthsYM(curYear, curMonth, off);
    return formatMonthKey(ym.year, ym.month);
  });

  const recentIncomes = recentMonthKeys
    .map((k) => incomeByMonth.get(k) || 0)
    .filter((v) => v > 0)
    .slice(0, 3);

  const avgMonthlyIncome =
    recentIncomes.length > 0
      ? Number(
          (
            recentIncomes.reduce((a, b) => a + b, 0) / recentIncomes.length
          ).toFixed(2)
        )
      : 0;

  // Assinaturas + despesas recorrentes/fixas
  const subscriptionsTotal = Number(
    subscriptions.reduce((s, sub) => s + Number(sub.amount || 0), 0).toFixed(2)
  );
  const recurringSum = Array.from(recurringFixedMap.values()).reduce(
    (a, b) => a + b,
    0
  );

  // Caso usuário não marque `isRecurring`, usa média das despesas não-cartão recentes como fallback suave
  const recentNonCardExpenses = recentMonthKeys
    .map((k) => nonCardExpenseByMonth.get(k) || 0)
    .filter((v) => v > 0)
    .slice(0, 3);
  const avgNonCardExpenses =
    recentNonCardExpenses.length > 0
      ? recentNonCardExpenses.reduce((a, b) => a + b, 0) /
        recentNonCardExpenses.length
      : 0;

  const avgMonthlyFixedExpenses = Number(
    (
      (recurringSum > 0 ? recurringSum : avgNonCardExpenses) +
      subscriptionsTotal
    ).toFixed(2)
  );

  // Mapa de pagamentos de faturas já realizados (walletId:YYYY-MM)
  const paidInvoiceSet = new Set<string>();
  for (const p of invoicePayments) {
    // competence M -> due M+1; armazenamos ambos os formatos com segurança via billing month
    const dueYM = addMonthsYM(p.year, p.month, 1);
    paidInvoiceSet.add(`${p.walletId}:${formatMonthKey(dueYM.year, dueYM.month)}`);
  }

  // Faturas de cartão por mês de vencimento + agrupamento de parcelamentos ativos
  const cardInvoiceByDueMonth = new Map<string, number>();
  const currentMonthKey = formatMonthKey(curYear, curMonth);

  type InstallmentAccum = {
    groupKey: string;
    description: string;
    cardId: string;
    cardName: string;
    totalInstallments: number;
    entries: { dueKey: string; amount: number; dueYear: number; dueMonth: number }[];
  };
  const installmentGroups = new Map<string, InstallmentAccum>();

  for (const tx of transactions) {
    const isCardTx =
      creditCardIds.has(tx.walletId) || tx.paymentMethod === "CREDITO";
    if (!isCardTx) continue;
    const card = walletMap.get(tx.walletId);
    const fechamento = Number(card?.diaFechamento || 1);
    const vencimento = Number(card?.vencimento || 10);

    const dueDate = getTransactionInvoiceDueDate(tx, fechamento, vencimento);
    const dueYear = dueDate.getFullYear();
    const dueMonth = dueDate.getMonth() + 1;
    const dueKey = formatMonthKey(dueYear, dueMonth);

    // Ignora meses passados e faturas já pagas
    if (dueKey < currentMonthKey) continue;
    if (paidInvoiceSet.has(`${tx.walletId}:${dueKey}`)) continue;

    const rawAmt = Number(tx.amount || 0);
    if (!Number.isFinite(rawAmt) || rawAmt <= 0) continue;

    const estorno = isTransactionEstorno(tx) || tx.type === "INCOME";
    const signedAmt = estorno ? -rawAmt : rawAmt;

    cardInvoiceByDueMonth.set(
      dueKey,
      (cardInvoiceByDueMonth.get(dueKey) || 0) + signedAmt
    );

    // Identifica compras parceladas (installmentsCount > 1 ou "(X/Y)" na descrição)
    if (!estorno) {
      const descMatch = tx.description.match(/\((\d+)\/(\d+)\)/);
      const totalInst =
        tx.installmentsCount && tx.installmentsCount > 1
          ? tx.installmentsCount
          : descMatch
          ? Number(descMatch[2])
          : 1;

      if (totalInst > 1) {
        const cleanTitle = stripInstallmentSuffix(tx.description);
        const groupKey = tx.installmentGroupId
          ? `grp:${tx.installmentGroupId}`
          : `desc:${tx.walletId}:${cleanTitle.toLowerCase()}:${totalInst}`;

        const existing = installmentGroups.get(groupKey) || {
          groupKey,
          description: cleanTitle,
          cardId: tx.walletId,
          cardName: card?.title || "Cartão",
          totalInstallments: totalInst,
          entries: [],
        };
        existing.entries.push({ dueKey, amount: rawAmt, dueYear, dueMonth });
        installmentGroups.set(groupKey, existing);
      }
    }
  }

  // Monta lista limpa de parcelamentos ativos
  const activeInstallments: ActiveInstallmentItem[] = Array.from(
    installmentGroups.values()
  )
    .map((g) => {
      const sorted = [...g.entries].sort((a, b) =>
        a.dueKey.localeCompare(b.dueKey)
      );
      const last = sorted[sorted.length - 1];
      const remainingTotal = Number(
        sorted.reduce((s, e) => s + e.amount, 0).toFixed(2)
      );
      const monthlyAmount = Number(
        (remainingTotal / Math.max(1, sorted.length)).toFixed(2)
      );

      return {
        groupKey: g.groupKey,
        description: g.description,
        cardId: g.cardId,
        cardName: g.cardName,
        monthlyAmount,
        remainingInstallments: sorted.length,
        totalInstallments: Math.max(g.totalInstallments, sorted.length),
        remainingTotal,
        endsMonthKey: last.dueKey,
        endsLabel: formatMonthLabel(last.dueYear, last.dueMonth),
        upcomingMonthKeys: sorted.map((e) => e.dueKey),
      };
    })
    .sort((a, b) => a.endsMonthKey.localeCompare(b.endsMonthKey));

  // Monta projeção de 12 meses (mês atual + 11 futuros)
  const effectiveIncome = prefs.monthlyIncomeOverride ?? avgMonthlyIncome;
  const forecast12Months: MonthlyForecastPoint[] = Array.from(
    { length: 12 },
    (_, offset) => {
      const ym = addMonthsYM(curYear, curMonth, offset);
      const key = formatMonthKey(ym.year, ym.month);
      const cardInvoices = Number(
        Math.max(0, cardInvoiceByDueMonth.get(key) || 0).toFixed(2)
      );
      const fixedExpenses = avgMonthlyFixedExpenses;
      const totalCommitted = Number((fixedExpenses + cardInvoices).toFixed(2));
      const freeCash = Number((effectiveIncome - totalCommitted).toFixed(2));

      return {
        year: ym.year,
        month: ym.month,
        key,
        label: formatMonthLabel(ym.year, ym.month),
        shortLabel: formatMonthShort(ym.year, ym.month),
        income: effectiveIncome,
        fixedExpenses,
        cardInvoices,
        totalCommitted,
        freeCash,
      };
    }
  );

  // ── RAIO-X DE VAZAMENTOS (últimos 90 dias de despesas reais) ──
  const ninetyDaysAgo = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
  const weekdayLabels = [
    { label: "Domingo", short: "Dom" },
    { label: "Segunda", short: "Seg" },
    { label: "Terça", short: "Ter" },
    { label: "Quarta", short: "Qua" },
    { label: "Quinta", short: "Qui" },
    { label: "Sexta", short: "Sex" },
    { label: "Sábado", short: "Sáb" },
  ];
  const weekdayTotals = Array.from({ length: 7 }, () => ({ total: 0, count: 0 }));
  const leakMap = new Map<string, { display: string; count: number; total: number }>();
  let totalExpenses90d = 0;
  let smallLeaksTotal90d = 0;
  let smallLeaksCount = 0;

  for (const tx of transactions) {
    if (tx.type !== "EXPENSE") continue;
    if (tx.source === "TRANSFER" || isInvoicePaymentTx(tx) || isTransactionEstorno(tx)) {
      continue;
    }
    const rawAmt = Number(tx.amount || 0);
    if (!Number.isFinite(rawAmt) || rawAmt <= 0) continue;

    // Ignora parcelas futuras além de hoje na auditoria de comportamento passado
    const txDate = tx.purchaseDate || tx.date;
    if (txDate < ninetyDaysAgo || txDate > now) continue;

    totalExpenses90d += rawAmt;
    const dow = txDate.getDay();
    weekdayTotals[dow].total += rawAmt;
    weekdayTotals[dow].count += 1;

    if (rawAmt <= 80 && !tx.isRecurring) {
      smallLeaksTotal90d += rawAmt;
      smallLeaksCount += 1;
    }

    // Agrupa por nome normalizado (sem sufixo de parcela) para detectar vazamentos repetitivos
    const cleanLabel = stripInstallmentSuffix(tx.description).replace(/\s+/g, " ").trim();
    const normKey = cleanLabel.toLowerCase();
    if (normKey && !tx.isRecurring) {
      const cur = leakMap.get(normKey) || { display: cleanLabel, count: 0, total: 0 };
      cur.count += 1;
      cur.total += rawAmt;
      leakMap.set(normKey, cur);
    }
  }

  const weekdayHeatmap: WeekdaySpendPoint[] = weekdayTotals.map((w, idx) => ({
    dayIndex: idx,
    label: weekdayLabels[idx].label,
    shortLabel: weekdayLabels[idx].short,
    total: Number(w.total.toFixed(2)),
    count: w.count,
    pct:
      totalExpenses90d > 0
        ? Number(((w.total / totalExpenses90d) * 100).toFixed(1))
        : 0,
  }));

  const sortedDays = [...weekdayHeatmap].sort((a, b) => b.total - a.total);
  const top2Pct = Number(
    ((sortedDays[0]?.pct || 0) + (sortedDays[1]?.pct || 0)).toFixed(0)
  );
  const peakWeekdaysLabel =
    totalExpenses90d > 0 && sortedDays[0] && sortedDays[1]
      ? `${sortedDays[0].label} e ${sortedDays[1].label} concentram ${top2Pct}% dos seus gastos`
      : "Registre algumas despesas para mapear seus dias de maior gasto";

  // Top vazamentos: prioriza itens repetidos (>= 2x) ou pequenos recorrentes, ordenados por impacto anual
  const allLeaks: LeakGroupItem[] = Array.from(leakMap.values())
    .filter((item) => item.count >= 2 || item.total / item.count <= 100)
    .map((item) => {
      const monthlyAvg = Number((item.total / 3).toFixed(2));
      return {
        label: item.display,
        count: item.count,
        total90d: Number(item.total.toFixed(2)),
        monthlyAvg,
        annualized: Number((monthlyAvg * 12).toFixed(2)),
        avgTicket: Number((item.total / item.count).toFixed(2)),
      };
    })
    .sort((a, b) => b.annualized - a.annualized)
    .slice(0, 8);

  const smallLeaksMonthly = Number((smallLeaksTotal90d / 3).toFixed(2));
  const smallLeaksAnnualized = Number((smallLeaksMonthly * 12).toFixed(2));

  const currentMonthForecast = forecast12Months[0];
  const committedMonthlyAmount = currentMonthForecast
    ? currentMonthForecast.totalCommitted
    : avgMonthlyFixedExpenses;
  const committedSalaryPct =
    effectiveIncome > 0
      ? Number(
          Math.min(200, (committedMonthlyAmount / effectiveIncome) * 100).toFixed(1)
        )
      : 0;

  // Nota de Saúde Financeira (0–100) baseada em 3 pilares objetivos
  let healthScore = 70;
  if (effectiveIncome > 0) {
    const commitScore =
      committedSalaryPct <= 50
        ? 40
        : committedSalaryPct <= 70
        ? 30
        : committedSalaryPct <= 85
        ? 18
        : 5;
    const reserveTarget = Math.max(1, committedMonthlyAmount * 6);
    const totalReserve = totalLiquidBalance + totalReservedInGoals;
    const reserveScore = Math.min(30, Math.round((totalReserve / reserveTarget) * 30));
    const leaksRatio = smallLeaksMonthly / effectiveIncome;
    const leakScore =
      leaksRatio <= 0.08 ? 30 : leaksRatio <= 0.15 ? 20 : leaksRatio <= 0.25 ? 10 : 4;
    healthScore = Math.max(0, Math.min(100, commitScore + reserveScore + leakScore));
  }

  const healthRating: RaioXSummary["healthRating"] =
    healthScore >= 80
      ? "Excelente"
      : healthScore >= 60
      ? "Saudável"
      : healthScore >= 40
      ? "Atenção"
      : "Crítico";

  const actionTips: string[] = [];
  if (committedSalaryPct > 70) {
    actionTips.push(
      `Mais de ${committedSalaryPct}% da sua renda já nasce comprometida. Evite novas parcelas nos próximos 60 dias.`
    );
  } else if (effectiveIncome > 0) {
    actionTips.push(
      `Seu comprometimento atual (${committedSalaryPct}%) está sob controle — tente direcionar pelo menos 15% da folga para sua reserva.`
    );
  }
  if (smallLeaksAnnualized >= 1200) {
    actionTips.push(
      `Pequenos gastos até R$ 80 somam ${smallLeaksAnnualized.toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
      })}/ano. Cortar 25% deles libera ${Math.round(smallLeaksAnnualized * 0.25).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
      })} no ano.`
    );
  }
  if (totalExpenses90d > 0 && sortedDays[0]?.pct >= 22) {
    actionTips.push(
      `${sortedDays[0].label} é seu dia mais caro (${sortedDays[0].pct}% dos gastos). Defina um teto específico para esse dia.`
    );
  }
  if (subscriptionsTotal > 0) {
    actionTips.push(
      `Suas assinaturas somam ${(subscriptionsTotal * 12).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
      })}/ano — revise se todas estão realmente sendo usadas.`
    );
  }
  if (actionTips.length === 0) {
    actionTips.push(
      "Continue registrando suas receitas e despesas para recomendações cada vez mais precisas."
    );
  }

  const raioX: RaioXSummary = {
    analyzedDays: 90,
    totalExpenses90d: Number(totalExpenses90d.toFixed(2)),
    smallLeaksCount,
    smallLeaksMonthly,
    smallLeaksAnnualized,
    committedSalaryPct,
    committedMonthlyAmount,
    weekdayHeatmap,
    peakWeekdaysLabel,
    topLeaks: allLeaks,
    subscriptions: subscriptions.map((s) => {
      const amt = Number(s.amount || 0);
      return {
        id: s.id,
        name: s.name,
        amount: amt,
        annual: Number((amt * 12).toFixed(2)),
      };
    }),
    healthScore,
    healthRating,
    actionTips: actionTips.slice(0, 3),
  };

  return {
    avgMonthlyIncome,
    avgMonthlyFixedExpenses,
    subscriptionsTotal,
    totalLiquidBalance,
    totalReservedInGoals,
    creditCards,
    forecast12Months,
    activeInstallments,
    extraDebts,
    prefs,
    raioX,
    fairSplit,
  };
}

export async function saveVisionFairSplit(
  userId: string,
  rawSplit: FairSplitData
): Promise<{ success: boolean; fairSplit: FairSplitData; error?: string }> {
  try {
    const cleaned = sanitizeFairSplit(rawSplit);
    const key = getFairSplitKey(userId);
    await (prisma as any).systemSetting.upsert({
      where: { key },
      create: { key, value: JSON.stringify(cleaned) },
      update: { value: JSON.stringify(cleaned) },
    });
    return { success: true, fairSplit: cleaned };
  } catch (error) {
    console.error("Erro ao salvar Divisão Justa:", error);
    return {
      success: false,
      fairSplit: buildDefaultFairSplit(),
      error: "Não foi possível salvar a divisão agora.",
    };
  }
}

export async function saveVisionExtraDebts(
  userId: string,
  debts: ExtraDebtItem[]
): Promise<{ success: boolean; extraDebts: ExtraDebtItem[]; error?: string }> {
  try {
    const cleaned = sanitizeExtraDebts(debts);
    const key = getExtraDebtsKey(userId);
    await (prisma as any).systemSetting.upsert({
      where: { key },
      create: { key, value: JSON.stringify(cleaned) },
      update: { value: JSON.stringify(cleaned) },
    });
    return { success: true, extraDebts: cleaned };
  } catch (error) {
    console.error("Erro ao salvar dívidas extras:", error);
    return {
      success: false,
      extraDebts: [],
      error: "Não foi possível salvar suas dívidas agora.",
    };
  }
}

export async function saveVisionPreferences(
  userId: string,
  rawPrefs: Partial<VisionPreferences>
): Promise<{ success: boolean; prefs: VisionPreferences; error?: string }> {
  try {
    const cleaned = sanitizeVisionPrefs(rawPrefs);
    const key = getVisionPrefsKey(userId);
    await (prisma as any).systemSetting.upsert({
      where: { key },
      create: { key, value: JSON.stringify(cleaned) },
      update: { value: JSON.stringify(cleaned) },
    });
    return { success: true, prefs: cleaned };
  } catch (error) {
    console.error("Erro ao salvar preferências de Visão Financeira:", error);
    return {
      success: false,
      prefs: sanitizeVisionPrefs({}),
      error: "Não foi possível salvar suas preferências agora.",
    };
  }
}
