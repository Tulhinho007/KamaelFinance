export interface MonthlyForecastPoint {
  year: number;
  month: number; // 1-12
  key: string; // YYYY-MM
  label: string; // ex: "Jan/2027"
  shortLabel: string; // ex: "Jan/27"
  income: number;
  fixedExpenses: number;
  cardInvoices: number;
  totalCommitted: number;
  freeCash: number;
}

export interface ActiveInstallmentItem {
  groupKey: string;
  description: string;
  cardId: string;
  cardName: string;
  monthlyAmount: number;
  remainingInstallments: number;
  totalInstallments: number;
  remainingTotal: number;
  endsMonthKey: string;
  endsLabel: string;
  upcomingMonthKeys: string[];
}

export interface ExtraDebtItem {
  id: string;
  title: string;
  remainingBalance: number;
  monthlyPayment: number;
  monthlyInterestRate: number; // % a.m., ex: 3.5
  createdAt: string;
}

export interface VisionPreferences {
  monthlyIncomeOverride: number | null;
  monthlyWorkHours: number; // default 176 (22 dias x 8h)
  cdiAnnualRate: number; // default 13.25 (% a.a.)
}

export interface VisionCardOption {
  id: string;
  title: string;
  creditLimit: number;
  diaFechamento: number;
  vencimento: number;
}

export interface FinancialVisionSnapshot {
  avgMonthlyIncome: number;
  avgMonthlyFixedExpenses: number;
  subscriptionsTotal: number;
  totalLiquidBalance: number;
  totalReservedInGoals: number;
  creditCards: VisionCardOption[];
  forecast12Months: MonthlyForecastPoint[];
  activeInstallments: ActiveInstallmentItem[];
  extraDebts: ExtraDebtItem[];
  prefs: VisionPreferences;
}

const MONTH_ABBR_PT = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
];

export function formatMonthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function formatMonthLabel(year: number, month: number): string {
  const abbr = MONTH_ABBR_PT[(month - 1 + 12) % 12] || "Mês";
  return `${abbr}/${year}`;
}

export function formatMonthShort(year: number, month: number): string {
  const abbr = MONTH_ABBR_PT[(month - 1 + 12) % 12] || "Mês";
  return `${abbr}/${String(year).slice(-2)}`;
}

export function addMonthsYM(
  year: number,
  month: number,
  offset: number
): { year: number; month: number } {
  const total = year * 12 + (month - 1) + offset;
  return {
    year: Math.floor(total / 12),
    month: (total % 12) + 1,
  };
}

// ── SIMULADOR 1: "POSSO COMPRAR?" ───────────────────────────────────────────

export interface PurchaseSimulationInput {
  price: number;
  paymentMode: "installments" | "cash";
  installments: number; // 1..36
  monthlyInterestRate: number; // % a.m.
  cashDiscountPct: number; // % desconto à vista
  startMonthOffset: number; // 0 = mês atual, 1 = próximo mês
  effectiveMonthlyIncome: number;
  monthlyWorkHours: number;
  cdiAnnualRate: number; // % a.a.
  forecast12Months: MonthlyForecastPoint[];
  incomeOverrideDelta?: number; // diferença caso usuário ajuste renda na simulação
}

export interface PurchaseMonthComparison {
  key: string;
  label: string;
  shortLabel: string;
  freeBefore: number;
  addedCost: number;
  freeAfter: number;
  isNegativeAfter: boolean;
}

export interface PurchaseSimulationResult {
  cashPrice: number;
  installmentValue: number;
  totalInstallmentPrice: number;
  totalInterestPaid: number;
  verdict: "APROVADA" | "ATENCAO" | "RISCO";
  verdictTitle: string;
  verdictMessage: string;
  worstMonthAfter: PurchaseMonthComparison | null;
  negativeMonthsCount: number;
  tightMonthsCount: number;
  hourlyRate: number;
  workHoursCost: number;
  workDaysCost: number;
  opportunity1Year: number;
  opportunity3Years: number;
  opportunity5Years: number;
  cashVsInstallmentWinner: "cash" | "installments" | "tie";
  cashVsInstallmentAdvantage: number;
  cashVsInstallmentExplanation: string;
  monthlyComparison: PurchaseMonthComparison[];
}

export function simulatePurchaseImpact(
  input: PurchaseSimulationInput
): PurchaseSimulationResult {
  const safePrice = Math.max(0, Number(input.price || 0));
  const safeN =
    input.paymentMode === "cash"
      ? 1
      : Math.max(1, Math.min(36, Math.round(input.installments || 1)));
  const monthlyRate = Math.max(0, Number(input.monthlyInterestRate || 0)) / 100;
  const discountPct = Math.max(0, Math.min(90, Number(input.cashDiscountPct || 0)));

  const cashPrice = Number((safePrice * (1 - discountPct / 100)).toFixed(2));

  let installmentValue = safePrice / safeN;
  if (safeN > 1 && monthlyRate > 0) {
    // Tabela Price
    const factor = Math.pow(1 + monthlyRate, safeN);
    installmentValue = (safePrice * (monthlyRate * factor)) / (factor - 1);
  }
  installmentValue = Number(installmentValue.toFixed(2));
  const totalInstallmentPrice =
    input.paymentMode === "cash"
      ? cashPrice
      : Number((installmentValue * safeN).toFixed(2));
  const totalInterestPaid = Number(
    Math.max(0, totalInstallmentPrice - safePrice).toFixed(2)
  );

  const deltaIncome = Number(input.incomeOverrideDelta || 0);
  const effectiveIncome = Math.max(0, Number(input.effectiveMonthlyIncome || 0));
  const tightThreshold = effectiveIncome > 0 ? effectiveIncome * 0.1 : 150;

  const monthlyComparison: PurchaseMonthComparison[] = input.forecast12Months.map(
    (m, idx) => {
      const freeBefore = Number((m.freeCash + deltaIncome).toFixed(2));
      let addedCost = 0;
      if (input.paymentMode === "cash") {
        if (idx === input.startMonthOffset) {
          addedCost = cashPrice;
        }
      } else {
        if (
          idx >= input.startMonthOffset &&
          idx < input.startMonthOffset + safeN
        ) {
          addedCost = installmentValue;
        }
      }
      const freeAfter = Number((freeBefore - addedCost).toFixed(2));
      return {
        key: m.key,
        label: m.label,
        shortLabel: m.shortLabel,
        freeBefore,
        addedCost,
        freeAfter,
        isNegativeAfter: freeAfter < 0,
      };
    }
  );

  const impactedMonths = monthlyComparison.filter((m) => m.addedCost > 0);
  const relevantMonths =
    impactedMonths.length > 0 ? impactedMonths : monthlyComparison;
  const worstMonthAfter =
    relevantMonths.length > 0
      ? relevantMonths.reduce((min, cur) =>
          cur.freeAfter < min.freeAfter ? cur : min
        )
      : null;

  const negativeMonthsCount = relevantMonths.filter(
    (m) => m.freeAfter < 0
  ).length;
  const tightMonthsCount = relevantMonths.filter(
    (m) => m.freeAfter >= 0 && m.freeAfter < tightThreshold
  ).length;

  let verdict: "APROVADA" | "ATENCAO" | "RISCO" = "APROVADA";
  let verdictTitle = "Pode comprar com tranquilidade";
  let verdictMessage =
    "Seu orçamento suporta essa compra mantendo folga positiva em todos os meses projetados.";

  if (safePrice <= 0) {
    verdict = "APROVADA";
    verdictTitle = "Informe o valor para simular";
    verdictMessage =
      "Digite o valor do item acima para testar o impacto real nos seus próximos 12 meses.";
  } else if (negativeMonthsCount > 0 && worstMonthAfter) {
    verdict = "RISCO";
    verdictTitle = `Risco: fecha no vermelho em ${worstMonthAfter.label}`;
    verdictMessage = `Essa compra deixaria ${negativeMonthsCount} ${
      negativeMonthsCount === 1 ? "mês negativo" : "meses negativos"
    } — o pior seria ${worstMonthAfter.label} com déficit de ${Math.abs(
      worstMonthAfter.freeAfter
    ).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}.`;
  } else if (tightMonthsCount > 0 && worstMonthAfter) {
    verdict = "ATENCAO";
    verdictTitle = `Atenção: orçamento fica apertado em ${worstMonthAfter.label}`;
    verdictMessage = `Não fecha negativo, mas em ${tightMonthsCount} ${
      tightMonthsCount === 1 ? "mês" : "meses"
    } sua folga cairia abaixo de 10% da renda (menor folga: ${worstMonthAfter.freeAfter.toLocaleString(
      "pt-BR",
      { style: "currency", currency: "BRL" }
    )}).`;
  } else if (worstMonthAfter) {
    verdict = "APROVADA";
    verdictTitle = "Pode comprar com tranquilidade";
    verdictMessage = `Mesmo no mês mais pesado (${worstMonthAfter.label}), ainda sobraria ${worstMonthAfter.freeAfter.toLocaleString(
      "pt-BR",
      { style: "currency", currency: "BRL" }
    )} livres no orçamento.`;
  }

  // Custo em horas de vida
  const safeHours = Math.max(20, Number(input.monthlyWorkHours || 176));
  const hourlyRate = effectiveIncome > 0 ? effectiveIncome / safeHours : 0;
  const effectiveCostForLife =
    input.paymentMode === "cash" ? cashPrice : totalInstallmentPrice;
  const workHoursCost =
    hourlyRate > 0 ? Number((effectiveCostForLife / hourlyRate).toFixed(1)) : 0;
  const workDaysCost = Number((workHoursCost / 8).toFixed(1));

  // Custo de oportunidade (CDI líquido aproximado ~85% do CDI anual após IR)
  const netAnnualRate = (Math.max(0, Number(input.cdiAnnualRate || 13.25)) / 100) * 0.85;
  const opportunity1Year = Number(
    (effectiveCostForLife * Math.pow(1 + netAnnualRate, 1)).toFixed(2)
  );
  const opportunity3Years = Number(
    (effectiveCostForLife * Math.pow(1 + netAnnualRate, 3)).toFixed(2)
  );
  const opportunity5Years = Number(
    (effectiveCostForLife * Math.pow(1 + netAnnualRate, 5)).toFixed(2)
  );

  // Comparador À vista (com desconto) vs. Parcelado (deixando o valor rendendo no CDI líquido)
  // Simula: se você tem `cashPrice` hoje e paga à vista, sobra 0.
  // Se você deixa `cashPrice` aplicado no CDI líquido e paga `installmentValue` todo mês durante `safeN` meses:
  // quanto sobra (ou falta) no final?
  const netMonthlyCdi = Math.pow(1 + netAnnualRate, 1 / 12) - 1;
  let balanceIfInstallments = cashPrice;
  const compareN = Math.max(2, Math.min(36, Math.round(input.installments || 12)));
  let compareInstallmentVal = safePrice / compareN;
  if (monthlyRate > 0) {
    const f = Math.pow(1 + monthlyRate, compareN);
    compareInstallmentVal = (safePrice * (monthlyRate * f)) / (f - 1);
  }
  for (let i = 0; i < compareN; i++) {
    balanceIfInstallments =
      balanceIfInstallments * (1 + netMonthlyCdi) - compareInstallmentVal;
  }
  balanceIfInstallments = Number(balanceIfInstallments.toFixed(2));

  let cashVsInstallmentWinner: "cash" | "installments" | "tie" = "tie";
  let cashVsInstallmentAdvantage = Math.abs(balanceIfInstallments);
  let cashVsInstallmentExplanation =
    "Informe um valor para comparar o desconto à vista contra o rendimento no CDI.";

  if (safePrice > 0) {
    if (balanceIfInstallments > 5) {
      cashVsInstallmentWinner = "installments";
      cashVsInstallmentAdvantage = balanceIfInstallments;
      cashVsInstallmentExplanation = `Parcelando em ${compareN}x e deixando o dinheiro rendendo no CDI líquido, ainda sobra ${balanceIfInstallments.toLocaleString(
        "pt-BR",
        { style: "currency", currency: "BRL" }
      )} a mais do que pagando à vista.`;
    } else if (balanceIfInstallments < -5) {
      cashVsInstallmentWinner = "cash";
      cashVsInstallmentAdvantage = Math.abs(balanceIfInstallments);
      cashVsInstallmentExplanation = `Pagar à vista economiza ${Math.abs(
        balanceIfInstallments
      ).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
      })} líquidos em relação a parcelar em ${compareN}x (mesmo deixando o dinheiro no CDI).`;
    } else {
      cashVsInstallmentWinner = "tie";
      cashVsInstallmentAdvantage = 0;
      cashVsInstallmentExplanation =
        "Praticamente empate técnico entre pagar à vista ou parcelar rendendo no CDI.";
    }
  }

  return {
    cashPrice,
    installmentValue,
    totalInstallmentPrice,
    totalInterestPaid,
    verdict,
    verdictTitle,
    verdictMessage,
    worstMonthAfter,
    negativeMonthsCount,
    tightMonthsCount,
    hourlyRate: Number(hourlyRate.toFixed(2)),
    workHoursCost,
    workDaysCost,
    opportunity1Year,
    opportunity3Years,
    opportunity5Years,
    cashVsInstallmentWinner,
    cashVsInstallmentAdvantage,
    cashVsInstallmentExplanation,
    monthlyComparison,
  };
}

// ── SIMULADOR 2: "DIA DA LIBERDADE" (BOLA DE NEVE vs AVALANCHE) ─────────────

export interface DebtUnifiedItem {
  id: string;
  title: string;
  source: "card_installment" | "extra_debt";
  cardName?: string;
  remainingBalance: number;
  monthlyPayment: number;
  monthlyInterestRate: number; // 0 para parcelas sem juros de cartão
  remainingMonthsBaseline: number;
}

export interface DebtPayoffStrategyResult {
  monthsToFreedom: number;
  freedomLabel: string;
  totalInterestPaid: number;
  payoffOrder: {
    id: string;
    title: string;
    monthPaidOff: number;
    labelPaidOff: string;
    originalBalance: number;
  }[];
  monthlyWeightCurve: {
    monthOffset: number;
    label: string;
    shortLabel: string;
    remainingTotal: number;
    monthlyOutflow: number;
  }[];
}

export function simulateDebtStrategy(
  items: DebtUnifiedItem[],
  extraMonthlyPayment: number,
  strategy: "snowball" | "avalanche",
  startYear: number,
  startMonth: number
): DebtPayoffStrategyResult {
  if (items.length === 0) {
    return {
      monthsToFreedom: 0,
      freedomLabel: "Livre hoje!",
      totalInterestPaid: 0,
      payoffOrder: [],
      monthlyWeightCurve: [],
    };
  }

  type WorkingDebt = DebtUnifiedItem & {
    balance: number;
    paidOffMonth: number | null;
  };

  const working: WorkingDebt[] = items.map((it) => ({
    ...it,
    balance: Math.max(0, Number(it.remainingBalance || 0)),
    paidOffMonth: it.remainingBalance <= 0 ? 0 : null,
  }));

  const safeExtra = Math.max(0, Number(extraMonthlyPayment || 0));
  const baseMinSum = working.reduce(
    (s, d) => s + Math.max(0, Number(d.monthlyPayment || 0)),
    0
  );
  const totalBudget = baseMinSum + safeExtra;

  let month = 0;
  let totalInterestPaid = 0;
  const maxMonths = 180; // limite de 15 anos
  const monthlyWeightCurve: DebtPayoffStrategyResult["monthlyWeightCurve"] = [];

  while (month < maxMonths && working.some((d) => d.balance > 0.01)) {
    month += 1;
    let remainingPool = totalBudget;
    let monthOutflow = 0;

    // 1. Aplica juros do mês nas dívidas com taxa > 0
    for (const d of working) {
      if (d.balance <= 0.01) continue;
      if (d.monthlyInterestRate > 0) {
        const interest = d.balance * (d.monthlyInterestRate / 100);
        d.balance += interest;
        totalInterestPaid += interest;
      }
    }

    // 2. Paga o mínimo obrigatório de cada dívida ativa
    for (const d of working) {
      if (d.balance <= 0.01) continue;
      const minPay = Math.min(d.balance, Math.max(1, d.monthlyPayment));
      const actualPay = Math.min(minPay, remainingPool);
      d.balance = Math.max(0, d.balance - actualPay);
      remainingPool = Math.max(0, remainingPool - actualPay);
      monthOutflow += actualPay;
      if (d.balance <= 0.01 && d.paidOffMonth === null) {
        d.balance = 0;
        d.paidOffMonth = month;
      }
    }

    // 3. Direciona todo o dinheiro sobrando (aporte extra + parcelas já quitadas = efeito bola de neve!)
    if (remainingPool > 0.01) {
      const candidates = working.filter((d) => d.balance > 0.01);
      candidates.sort((a, b) => {
        if (strategy === "avalanche") {
          if (b.monthlyInterestRate !== a.monthlyInterestRate) {
            return b.monthlyInterestRate - a.monthlyInterestRate;
          }
          return a.balance - b.balance;
        }
        // snowball: menor saldo restante primeiro
        if (a.balance !== b.balance) return a.balance - b.balance;
        return b.monthlyInterestRate - a.monthlyInterestRate;
      });

      for (const target of candidates) {
        if (remainingPool <= 0.01) break;
        const extraPay = Math.min(target.balance, remainingPool);
        target.balance = Math.max(0, target.balance - extraPay);
        remainingPool = Math.max(0, remainingPool - extraPay);
        monthOutflow += extraPay;
        if (target.balance <= 0.01 && target.paidOffMonth === null) {
          target.balance = 0;
          target.paidOffMonth = month;
        }
      }
    }

    if (month <= 24) {
      const ym = addMonthsYM(startYear, startMonth, month - 1);
      const totalRem = working.reduce((s, d) => s + d.balance, 0);
      monthlyWeightCurve.push({
        monthOffset: month,
        label: formatMonthLabel(ym.year, ym.month),
        shortLabel: formatMonthShort(ym.year, ym.month),
        remainingTotal: Number(totalRem.toFixed(2)),
        monthlyOutflow: Number(monthOutflow.toFixed(2)),
      });
    }
  }

  const endYM = addMonthsYM(startYear, startMonth, Math.max(0, month - 1));
  const payoffOrder = working
    .map((d) => {
      const mOff = d.paidOffMonth ?? month;
      const ym = addMonthsYM(startYear, startMonth, Math.max(0, mOff - 1));
      return {
        id: d.id,
        title: d.title,
        monthPaidOff: mOff,
        labelPaidOff: formatMonthLabel(ym.year, ym.month),
        originalBalance: Number(d.remainingBalance.toFixed(2)),
      };
    })
    .sort((a, b) => a.monthPaidOff - b.monthPaidOff);

  return {
    monthsToFreedom: month,
    freedomLabel: formatMonthLabel(endYM.year, endYM.month),
    totalInterestPaid: Number(totalInterestPaid.toFixed(2)),
    payoffOrder,
    monthlyWeightCurve,
  };
}
