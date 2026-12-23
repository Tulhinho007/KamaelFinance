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
  type FinancialVisionSnapshot,
  type MonthlyForecastPoint,
  type VisionCardOption,
  type VisionPreferences,
} from "@/lib/financial-vision-types";

function getExtraDebtsKey(userId: string): string {
  return `vision_extra_debts:${userId}`;
}

function getVisionPrefsKey(userId: string): string {
  return `vision_prefs:${userId}`;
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
          key: { in: [getExtraDebtsKey(userId), getVisionPrefsKey(userId)] },
        },
        select: { key: true, value: true },
      }) as Promise<{ key: string; value: string }[]>,
    ]);

  // Carrega preferências e dívidas extras
  const debtsRow = settings.find((s) => s.key === getExtraDebtsKey(userId));
  const prefsRow = settings.find((s) => s.key === getVisionPrefsKey(userId));
  let extraDebts: ExtraDebtItem[] = [];
  let prefs: VisionPreferences = sanitizeVisionPrefs({});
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
  };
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
