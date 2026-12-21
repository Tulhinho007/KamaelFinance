"use server";

import { cache } from "react";
import { CATEGORIES, getCategoryColor, getMonthName } from "./constants";
import { revalidatePath } from "next/cache";
import { prisma, PRISMA_TX_OPTIONS } from "./prisma";
import { z } from "zod";
import { PaymentMethod, type Goal, type GoalHistory, type Prisma } from "@prisma/client";
import { cookies } from "next/headers";
import { SESSION_COOKIE_NAME, verifySessionToken } from "./session-crypto";
import { getInvoiceDueDateInfo, getFaturaVencimento, getInvoiceCycleDates, isTransactionInInvoice, getTransactionInvoiceDueDate, getTransactionCompetence, isTransactionEstorno } from "./invoice-utils";
import { getExpenseEmoji } from "./formatters";

// ---------- Validação de entrada (DTOs) ----------

const createTransactionSchema = z.object({
  walletId: z.string().uuid(),
  categoryId: z.string().uuid().optional(),
  description: z.string().min(1).max(120),
  type: z.enum(["INCOME", "EXPENSE"]),
  amount: z.number().positive(),
  date: z.coerce.date(),
  isRecurring: z.boolean().default(false),
});

const createWalletSchema = z.object({
  userId: z.string().uuid(),
  title: z.string().min(1).max(80),
  walletType: z.string().min(1).max(40),
  initialBalance: z.number().nonnegative(),
  creditLimit: z.number().nonnegative().optional(),
});

// ---------- Helper: Identificação de Lançamentos de Pagamento de Fatura ----------

function isInvoicePaymentTransaction(t: {
  categoryId?: string | null;
  category?: { name?: string | null } | null;
  description?: string | null;
  tags?: string | null;
  source?: string | null;
}): boolean {
  if (t.source === "INVOICE_PAYMENT") return true;

  const catName = (t.category?.name || "").toLowerCase().trim();
  if (
    catName.includes("pagamento de fatura") ||
    catName.includes("pagamento fatura") ||
    catName.includes("fatura de cartão") ||
    catName.includes("fatura do cartão") ||
    catName.includes("fatura de cartao") ||
    catName.includes("fatura do cartao") ||
    catName.includes("fatura cartão") ||
    catName.includes("fatura cartao") ||
    catName === "fatura" ||
    catName === "faturas" ||
    catName === "cartão de crédito" ||
    catName === "cartao de credito"
  ) {
    return true;
  }

  const tags = (t.tags || "").toLowerCase();
  if (
    tags.includes("pagamentodefatura") ||
    tags.includes("pagamento_fatura") ||
    tags.includes("fatura_cartao") ||
    tags.includes("#fatura") ||
    tags.includes("fatura")
  ) {
    return true;
  }

  if (t.description) {
    const desc = t.description.toLowerCase().trim();
    if (
      desc.includes("pagamento fatura") ||
      desc.includes("pagamento de fatura") ||
      desc.includes("pgto fatura") ||
      desc.includes("pgto de fatura") ||
      desc.includes("pgt fatura") ||
      desc.includes("quitação fatura") ||
      desc.includes("quitacao fatura") ||
      desc.includes("quitação de fatura") ||
      desc.includes("quitacao de fatura") ||
      desc.includes("liquidação fatura") ||
      desc.includes("liquidacao fatura") ||
      desc.includes("fatura cartão") ||
      desc.includes("fatura cartao") ||
      desc.includes("fatura de cartão") ||
      desc.includes("fatura do cartão") ||
      desc.includes("pagamento cartão") ||
      desc.includes("pagamento cartao") ||
      desc.includes("pagamento do cartão") ||
      desc.includes("pagamento do cartao") ||
      desc.includes("pgto cartão") ||
      desc.includes("pgto cartao")
    ) {
      return true;
    }

    if (/^fatura\s+(nubank|ita[uú]|inter|c6|bradesco|santander|xp|btg|neon|digio|next|will|ourocard|credicard|caixa|brasil|pan)/i.test(desc)) {
      return true;
    }
    if (/^(pagamento|pgto|quitação|quitacao)\s+(fatura\s+)?(nubank|ita[uú]|inter|c6|bradesco|santander|xp|btg|neon|digio|next|will|ourocard|credicard|caixa|brasil|pan)/i.test(desc)) {
      return true;
    }
  }

  return false;
}

function isSubscriptionPaymentTransaction(t: {
  source?: string | null;
  tags?: string | null;
  description?: string | null;
}): boolean {
  if (t.source === "SUBSCRIPTION") return true;
  if (t.tags && (t.tags.includes("#assinatura") || t.tags.toLowerCase().includes("assinatura"))) return true;
  if (t.description && (t.description.toLowerCase().startsWith("assinatura ") || t.description.toLowerCase().includes("assinatura "))) return true;
  return false;
}

// ---------- Helper: resolve o ID real do usuário ativo no banco ----------

/**
 * Resolve o ID do usuário ativo com cache de requisição do React.
 * 1. Verifica se existe sessão válida via Cookie kamael_session.
 * 2. Tenta o DEV_USER_ID do .env se existir no banco.
 * 3. Fallback: primeiro usuário cadastrado.
 */
export async function getActiveUserId(): Promise<string> {
  // 1. Resolução prioritária via Cookie kamael_session assinado (HMAC-SHA256)
  try {
    const cookieStore = await cookies();
    const sessionVal = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const parsed = verifySessionToken(sessionVal);
    if (parsed?.id && parsed.id.trim().length > 0) {
      return parsed.id.trim();
    }
  } catch (e) {
    // Ignora erro de leitura de cookie em contexto estático/build
  }

  // 2. Resolução secundária: DEV_USER_ID apenas em desenvolvimento local explícito
  if (process.env.NODE_ENV === "development") {
    const devId = process.env.DEV_USER_ID;
    if (devId && devId !== "00000000-0000-0000-0000-000000000000") {
      try {
        const user = await prisma.user.findUnique({ where: { id: devId }, select: { id: true } });
        if (user?.id) return user.id;
      } catch {}
    }
  }

  // NUNCA fazer fallback para outro usuário no banco (proteção estrita de isolamento multi-tenant)
  return "";
}

export async function requireActiveUserId(): Promise<string> {
  const userId = await getActiveUserId();
  if (!userId) {
    throw new Error("Não autorizado: Sessão de usuário inválida ou ausente.");
  }
  return userId;
}

// ---------- Actions ----------

export async function createTransaction(input: z.infer<typeof createTransactionSchema>) {
  const userId = await requireActiveUserId();
  const data = createTransactionSchema.parse(input);

  // Valida que a carteira pertence ao usuário autenticado
  const wallet = await prisma.wallet.findFirst({
    where: { id: data.walletId, userId },
  });
  if (!wallet) {
    throw new Error("Carteira não encontrada ou não pertence ao usuário autenticado.");
  }

  const transaction = await prisma.transaction.create({
    data: {
      userId,
      walletId: data.walletId,
      categoryId: data.categoryId,
      description: data.description,
      type: data.type,
      amount: data.amount,
      date: data.date,
      isRecurring: false,
      source: "MANUAL",
    },
  });

  revalidatePath("/dashboard");
  return transaction;
}

export async function updateTransaction(
  id: string,
  input: Partial<z.infer<typeof createTransactionSchema>>
) {
  const userId = await requireActiveUserId();

  // Garante que o registro pertence ao usuário autenticado
  const existing = await prisma.transaction.findFirst({
    where: { id, wallet: { userId } },
  });
  if (!existing) {
    throw new Error("Lançamento não encontrado ou não pertence ao usuário autenticado.");
  }

  if (input.walletId && input.walletId !== existing.walletId) {
    const targetWallet = await prisma.wallet.findFirst({
      where: { id: input.walletId, userId },
    });
    if (!targetWallet) {
      throw new Error("Carteira de destino não pertence ao usuário autenticado.");
    }
  }

  const transaction = await prisma.transaction.update({
    where: { id },
    data: { ...input, userId },
  });

  revalidatePath("/dashboard");
  return transaction;
}

// Regra A: Exclusão de transação sem deletar a operação mãe de PIX no Crédito
export async function deleteTransaction(id: string) {
  return deleteCardPurchase(id);
}

export async function deleteExpense(id: string) {
  return deleteCardPurchase(id);
}

export async function createWallet(input: z.infer<typeof createWalletSchema>) {
  const activeUserId = await requireActiveUserId();
  const data = createWalletSchema.parse(input);

  const wallet = await prisma.wallet.create({
    data: {
      userId: activeUserId,
      title: data.title,
      walletType: data.walletType,
      initialBalance: data.initialBalance,
    },
  });

  if (data.initialBalance && Number(data.initialBalance) > 0) {
    let category = await prisma.category.findFirst({
      where: { name: "Saldo Inicial / Abertura" },
    });
    if (!category) {
      category = await prisma.category.create({
        data: { name: "Saldo Inicial / Abertura", color: "#10B981" },
      });
    }

    await prisma.transaction.create({
      data: {
        userId: activeUserId,
        walletId: wallet.id,
        description: "Saldo Inicial de Abertura",
        amount: data.initialBalance,
        type: "INCOME",
        status: "COMPLETED",
        categoryId: category.id,
        date: new Date(),
      },
    });
  }

  revalidatePath("/dashboard");
  revalidatePath("/cartoes");
  return wallet;
}

// ---------- Helper: critério único de período (Dashboard, Receitas, Conta Corrente) ----------
// Uma transação pertence ao período se sua COMPETÊNCIA ou sua DATA (fuso Brasília e UTC)
// cair no mês/ano. Evita sumir lançamentos de 01/mês ou 31/mês por fuso e competências divergentes.
// Converte a data de vencimento da fatura na competência (mês das compras = vencimento - 1 mês)
function invComp(due: Date): { month: number; year: number } {
  const m = due.getMonth() + 1;
  return m === 1 ? { month: 12, year: due.getFullYear() - 1 } : { month: m - 1, year: due.getFullYear() };
}

function isTxInPeriod(t: any, year: number, month?: number | null): boolean {
  const hasMonth = !!month && month >= 1 && month <= 12;

  // Se for cartão de crédito e a carteira estiver vinculada:
  if (t.wallet?.walletType === "CREDIT_CARD") {
    const fechamento = t.wallet.diaFechamento ?? 1;
    const vencimento = t.wallet.vencimento ?? 10;
    if (hasMonth) {
      return isTransactionInInvoice(t, month!, year, fechamento, vencimento);
    }
    const invDueDate = getTransactionCompetence(t, fechamento, vencimento);
    return invDueDate.year === year;
  }

  // Competência definida = única fonte de verdade (cada lançamento pertence a UM só mês)
  if (t.competenceYear != null) {
    if (hasMonth) return t.competenceYear === year && t.competenceMonth === month;
    return t.competenceYear === year;
  }

  // Sem competência: usa a data (UTC ou Brasília) para não perder 01/mês e 31/mês por fuso
  const raw = t.competenceDate || t.date || t.paymentDate;
  if (!raw) return false;
  const d = new Date(raw);
  if (isNaN(d.getTime())) return false;
  const brt = new Date(d.getTime() - 3 * 3600 * 1000);
  const candidates = [
    [d.getUTCFullYear(), d.getUTCMonth() + 1],
    [brt.getUTCFullYear(), brt.getUTCMonth() + 1],
  ];
  return candidates.some(([y, m]) => y === year && (!hasMonth || m === month));
}

// ---------- Actions de Receitas ----------

export async function getRevenues(
  month?: number | null | string,
  year: number = 2026,
  preloadedTransactions?: any[]
) {
  const isAnnualView = !month || month === "ALL" || month === "0" || Number.isNaN(Number(month));

  let from: Date;
  let to: Date;

  if (!isAnnualView) {
    const numMonth = Number(month);
    from = new Date(Date.UTC(year, numMonth - 1, 1, 0, 0, 0));
    to   = new Date(Date.UTC(year, numMonth, 0, 23, 59, 59, 999));
  } else {
    from = new Date(Date.UTC(year, 0, 1, 0, 0, 0));
    to   = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));
  }

  const BENEFIT_TYPES = [
    "TICKET", "BENEFICIO", "BENEFÍCIO", 
    "ticket", "beneficio", "benefício", 
    "Ticket", "Benefício", "Beneficio"
  ];

  let transactions: any[];
  if (preloadedTransactions) {
    transactions = preloadedTransactions.filter(
      (t: any) =>
        t.type === "INCOME" &&
        !t.deletedAt &&
        !(t.tags || "").toLowerCase().includes("ajuste_saldo") &&
        !(t.description || "").toLowerCase().includes("ajuste para saldo real") &&
        !(t.description || "").toLowerCase().includes("saldo inicial")
    );
  } else {
    const userId = await getActiveUserId();
    transactions = await prisma.transaction.findMany({
      where: {
        wallet: { 
          userId,
          walletType: {
            notIn: BENEFIT_TYPES
          }
        },
        type: "INCOME",
        deletedAt: null,
        NOT: [
          { tags: { contains: "AJUSTE_SALDO", mode: "insensitive" } },
          { description: { contains: "ajuste para saldo real", mode: "insensitive" } },
          { description: { contains: "saldo inicial", mode: "insensitive" } },
        ],
        OR: !isAnnualView ? [
          { competenceMonth: Number(month), competenceYear: year },
          { competenceDate: { gte: from, lte: to } },
          { date: { gte: new Date(from.getTime() - 24 * 3600 * 1000), lte: new Date(to.getTime() + 24 * 3600 * 1000) } }
        ] : [
          { competenceYear: year },
          { competenceDate: { gte: from, lte: to } },
          { date: { gte: from, lte: to } }
        ]
      } as any,
      include: { wallet: true },
      orderBy: { date: "asc" }
    });
  }

  // Salvaguarda adicional em memória para garantir isolamento estrito de benefícios, exclusão de ajustes e filtragem por competência
  return transactions
    .filter((t: any) => {
      const wType = (t.wallet?.walletType || "").toUpperCase();
      if (["TICKET", "BENEFICIO", "BENEFÍCIO"].includes(wType)) return false;

      const desc = (t.description || "").toLowerCase();
      const tags = (t.tags || "").toLowerCase();
      if (
        tags.includes("ajuste_saldo") ||
        desc.includes("ajuste para saldo real") ||
        desc.includes("saldo inicial") ||
        desc.includes("abertura")
      ) {
        return false;
      }

      return isTxInPeriod(t, year, isAnnualView ? null : Number(month));
    })
    .map((t: any) => ({
      id: t.id,
      description: t.description,
      amount: Number(t.amount),
      status: t.status || "COMPLETED",
      date: t.date ? (typeof t.date === "string" ? t.date.split("T")[0] : new Date(t.date).toISOString().split("T")[0]) : "",
      competenceDate: t.competenceDate ? (typeof t.competenceDate === "string" ? t.competenceDate.split("T")[0] : new Date(t.competenceDate).toISOString().split("T")[0]) : (t.date ? (typeof t.date === "string" ? t.date.split("T")[0] : new Date(t.date).toISOString().split("T")[0]) : ""),
      competenceMonth: t.competenceMonth != null ? t.competenceMonth : (t.competenceDate ? new Date(t.competenceDate).getUTCMonth() + 1 : undefined),
      competenceYear: t.competenceYear != null ? t.competenceYear : (t.competenceDate ? new Date(t.competenceDate).getUTCFullYear() : undefined),
      walletId: t.walletId,
      account: t.wallet?.bankName || t.wallet?.title || "",
      walletType: t.wallet?.walletType,
      isBeneficio: false
    }));
}

/**
 * Action unificada da página de Receitas
 * Carrega receitas e carteiras em 1 único round-trip paralelo ao banco,
 * eliminando requisições duplicadas do cliente e otimizando o processamento em memória.
 */
export async function getReceitasBundleAction(
  month?: number | null | string,
  year: number = 2026
): Promise<{
  revenues: Awaited<ReturnType<typeof getRevenues>>;
  wallets: Awaited<ReturnType<typeof getWalletsAction>>;
}> {
  const t0 = Date.now();
  try {
    const userId = await getActiveUserId();

    const [wallets, transactions] = await Promise.all([
      prisma.wallet.findMany({
        where: { userId },
        orderBy: { title: "asc" },
      }),
      prisma.transaction.findMany({
        where: {
          wallet: { userId },
          deletedAt: null,
        },
        include: {
          category: { select: { id: true, name: true, color: true } },
          wallet: true,
        },
        orderBy: { date: "asc" },
      }),
    ]);

    const tDb = Date.now() - t0;

    const [revenues, walletList] = await Promise.all([
      getRevenues(month, year, transactions).catch(() => []),
      getWalletsAction(wallets, transactions).catch(() => []),
    ]);

    const total = Date.now() - t0;
    console.log(`[PERF] getReceitasBundleAction: ${total}ms (db: ${tDb}ms, compute: ${total - tDb}ms)`);

    return { revenues: revenues || [], wallets: walletList || [] };
  } catch (err) {
    console.error("Erro crítico em getReceitasBundleAction:", err);
    return { revenues: [], wallets: [] };
  }
}

export async function getSalaryCycleSummary(month: number, year: number) {
  const userId = await getActiveUserId();

  // 1. Busca contas bancárias/correntes do usuário (exclui TICKET e BENEFÍCIO)
  const bankWallets = await prisma.wallet.findMany({
    where: {
      userId,
      walletType: { 
        in: ["CONTA_CORRENTE", "Conta Corrente"],
        notIn: ["TICKET", "BENEFICIO", "BENEFÍCIO", "ticket", "beneficio", "benefício", "Ticket", "Benefício", "Beneficio"]
      }
    }
  });

  // 2. Calcula o saldo remanescente do mês anterior (M-1)
  let totalSaldoAnterior = 0;
  for (const w of bankWallets) {
    const bInfo = await calculateAccountBalance(w.id, month, year);
    totalSaldoAnterior += Number(bInfo.previousBalance || 0);
  }

  // 3. Receitas Previstas do mês (M)
  const revenues = await getRevenues(month, year);
  const totalReceitaPrevista = revenues.reduce((sum, r) => sum + Number(r.amount || 0), 0);

  return {
    totalSaldoAnterior,
    totalReceitaPrevista,
    disponivelReal: totalSaldoAnterior + totalReceitaPrevista,
    revenues
  };
}

export async function toggleTransactionStatusAction(id: string) {
  const userId = await requireActiveUserId();
  // Garante isolamento multi-tenant: transação precisa pertencer a uma carteira do usuário logado
  const transaction = await prisma.transaction.findFirst({
    where: { id, wallet: { userId } }
  });

  if (!transaction) throw new Error("Transação não encontrada ou não autorizada.");

  // Inverte o status: PENDING → COMPLETED ou COMPLETED → PENDING
  const currentStatus = transaction.status ?? "COMPLETED";
  const newStatus = currentStatus === "PENDING" ? "COMPLETED" : "PENDING";
  const isConfirming = newStatus === "COMPLETED";
  const now = new Date();

  const updated = await prisma.$transaction(async (tx) => {
    // 1. Atualiza status e data de liquidação da transação
    const updatedTx = await tx.transaction.update({
      where: { id },
      data: {
        status: newStatus,
        paymentDate: isConfirming ? now : null,
      },
    });

    // 2. Operação atômica no saldo da conta de destino/origem
    if (transaction.walletId && Number(transaction.amount) > 0) {
      const amountNum = Number(transaction.amount);
      const wallet = await tx.wallet.findUnique({
        where: { id: transaction.walletId },
      });

      if (wallet) {
        const isIncome = transaction.type === "INCOME";
        // Confirmação de receita: incrementa saldo (+). Estorno de receita: subtrai saldo (-).
        // Confirmação de despesa: subtrai saldo (-). Estorno de despesa: devolve saldo (+).
        const factor = isConfirming ? (isIncome ? 1 : -1) : (isIncome ? -1 : 1);

        const baseBalance = wallet.currentBalance != null
          ? Number(wallet.currentBalance)
          : Number(wallet.initialBalance || 0);

        const newBalance = Math.round((baseBalance + factor * amountNum) * 100) / 100;

        await tx.wallet.update({
          where: { id: transaction.walletId },
          data: { currentBalance: newBalance },
        });
      }
    }

    return updatedTx;
  });

  revalidatePath("/receitas");
  revalidatePath("/despesas");
  revalidatePath("/cartoes");
  revalidatePath("/dashboard");
  revalidatePath("/contas");

  return { id: updated.id, status: updated.status };
}

/**
 * Marca um lote de receitas selecionadas como RECEBIDAS (COMPLETED) e credita seus saldos nas contas
 */
export async function markBatchRevenuesAsReceivedAction(ids: string[]) {
  if (!ids || ids.length === 0) return { count: 0 };

  const userId = await requireActiveUserId();

  const txs = await prisma.transaction.findMany({
    where: { id: { in: ids }, type: "INCOME", wallet: { userId } }
  });

  const now = new Date();
  let updatedCount = 0;

  await prisma.$transaction(async (tx) => {
    for (const t of txs) {
      if (t.status !== "COMPLETED") {
        await tx.transaction.update({
          where: { id: t.id },
          data: {
            status: "COMPLETED",
            paymentDate: now,
          },
        });

        if (t.walletId && Number(t.amount) > 0) {
          const wallet = await tx.wallet.findFirst({ where: { id: t.walletId, userId } });
          if (wallet) {
            const baseBalance = wallet.currentBalance != null
              ? Number(wallet.currentBalance)
              : Number(wallet.initialBalance || 0);
            const newBalance = Math.round((baseBalance + Number(t.amount)) * 100) / 100;
            await tx.wallet.update({
              where: { id: t.walletId },
              data: { currentBalance: newBalance },
            });
          }
        }
        updatedCount++;
      }
    }
  });

  revalidatePath("/receitas");
  revalidatePath("/despesas");
  revalidatePath("/cartoes");
  revalidatePath("/dashboard");
  revalidatePath("/contas");

  return { count: updatedCount };
}

/**
 * Clona uma receita para o mês seguinte (+1 mês na data prevista e +1 mês na competência de referência)
 */
export async function duplicateRevenueToNextMonthAction(
  revenueId: string,
  baseMonth?: number,
  baseYear?: number
) {
  const userId = await requireActiveUserId();
  const original = await prisma.transaction.findFirst({
    where: { id: revenueId, wallet: { userId } }
  });
  if (!original) throw new Error("Receita não encontrada ou não autorizada.");

  // Data base da receita de origem
  const origDate = new Date(
    original.date || (original as any).paymentDate || new Date()
  );

  const sourceYear = baseYear ?? origDate.getUTCFullYear();
  const sourceMonth = baseMonth ?? (origDate.getUTCMonth() + 1);
  const sourceDay = origDate.getUTCDate();

  // Mês seguinte (+1 mês na data prevista de recebimento)
  let targetMonth = sourceMonth + 1;
  let targetYear = sourceYear;
  if (targetMonth > 12) {
    targetMonth = 1;
    targetYear += 1;
  }

  // Ajuste de dias seguro
  const maxDays = new Date(targetYear, targetMonth, 0).getDate();
  const safeDay = Math.min(Math.max(1, sourceDay), maxDays);
  const nextDate = new Date(Date.UTC(targetYear, targetMonth - 1, safeDay, 12, 0, 0));

  // Competência de referência também avança +1 mês
  const origCompDate = original.competenceDate ? new Date(original.competenceDate) : origDate;
  let origCompMonth = original.competenceMonth ?? (origCompDate.getUTCMonth() + 1);
  let origCompYear = original.competenceYear ?? origCompDate.getUTCFullYear();

  let targetCompMonth = origCompMonth + 1;
  let targetCompYear = origCompYear;
  if (targetCompMonth > 12) {
    targetCompMonth = 1;
    targetCompYear += 1;
  }
  const nextCompDate = new Date(Date.UTC(targetCompYear, targetCompMonth - 1, 1, 12, 0, 0));

  const monthShorts = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
  const newMonthLabel = `${monthShorts[targetMonth - 1]}/${targetYear}`;

  // Idempotência
  const existing = await prisma.transaction.findFirst({
    where: {
      userId,
      walletId: original.walletId,
      description: original.description,
      deletedAt: null,
      type: "INCOME",
      date: nextDate,
    }
  });
  if (existing) {
    return { success: true, newMonthLabel, id: existing.id };
  }

  const newTx = await prisma.transaction.create({
    data: {
      userId,
      walletId: original.walletId,
      categoryId: original.categoryId,
      description: original.description,
      type: "INCOME",
      amount: original.amount,
      date: nextDate,
      purchaseDate: nextDate,
      dueDate: nextDate,
      status: "PENDING",
      competenceDate: nextCompDate,
      competenceMonth: targetCompMonth,
      competenceYear: targetCompYear,
      source: original.source || "MANUAL",
      tags: original.tags,
      isRecurring: false,
      recurringDay: safeDay,
    } as any
  });

  revalidatePath("/receitas");
  revalidatePath("/dashboard");
  revalidatePath("/contas");

  return { success: true, newMonthLabel, id: newTx.id };
}

export async function createRevenueAction(
  description: string,
  amount: number,
  dateStr: string,
  walletId?: string,
  status: string = "COMPLETED",
  competenceDateStr?: string,
  categoryName?: string,
  competenceMonth?: number,
  competenceYear?: number,
  skipBalanceUpdate: boolean = false
) {
  const userId = await requireActiveUserId();
  
  let wallet = null;
  if (walletId) {
    wallet = await prisma.wallet.findFirst({
      where: { id: walletId, userId }
    });
  }

  // Cartão de Crédito NUNCA recebe receita/salário. Se por ventura um cartão for passado, redireciona para Conta Bancária.
  if (wallet && (wallet.walletType === "CREDIT_CARD" || (wallet as any).tipo === "CREDITO")) {
    wallet = null;
  }

  if (!wallet) {
    wallet = await prisma.wallet.findFirst({
      where: { userId, walletType: { in: ["CONTA_CORRENTE", "Conta Corrente", "DEBITO", "CONTA"] } },
      orderBy: { title: "asc" }
    }) || await prisma.wallet.findFirst({
      where: { userId, walletType: { notIn: ["CREDIT_CARD", "CREDITO"] } },
      orderBy: { title: "asc" }
    });
  }

  if (!wallet) {
    wallet = await prisma.wallet.create({
      data: {
        userId,
        title: "Conta Bancária",
        bankName: "Conta Bancária",
        walletType: "CONTA_CORRENTE",
        initialBalance: 0
      }
    });
  }

  const parts = dateStr.split("-");
  const date = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));

  let competenceDate: Date = date;
  let compMonth: number = competenceMonth || (date.getUTCMonth() + 1);
  let compYear: number = competenceYear || date.getUTCFullYear();

  if (competenceMonth && competenceYear) {
    competenceDate = new Date(Date.UTC(competenceYear, competenceMonth - 1, 1));
  } else if (competenceDateStr) {
    const compParts = competenceDateStr.split("-");
    compYear = Number(compParts[0]);
    compMonth = Number(compParts[1]);
    competenceDate = new Date(Date.UTC(compYear, compMonth - 1, Number(compParts[2] || 1)));
  }

  const catNameToUse = categoryName || "Aporte / Injeção de Saldo";
  let dbCategory = await prisma.category.findFirst({
    where: { name: { equals: catNameToUse, mode: "insensitive" } }
  });
  if (!dbCategory) {
    dbCategory = await prisma.category.create({
      data: { name: catNameToUse, color: "#10B981" }
    });
  }

  const effectiveStatus = status || "COMPLETED";
  const transaction: any = await prisma.transaction.create({
    data: {
      userId: wallet.userId || userId,
      walletId: wallet.id,
      categoryId: dbCategory.id,
      description,
      type: "INCOME",
      amount: amount,
      status: effectiveStatus,
      date,
      competenceDate,
      competenceMonth: compMonth,
      competenceYear: compYear,
      source: "MANUAL",
      ...(skipBalanceUpdate ? { tags: "saldo_ja_considerado" } : {}),
    } as any
  });

  if (!skipBalanceUpdate && effectiveStatus === "COMPLETED" && wallet?.id && Number(amount) > 0) {
    await prisma.wallet.update({
      where: { id: wallet.id },
      data: { currentBalance: { increment: Number(amount) } } as any
    }).catch(() => {});
  }

  revalidatePath("/receitas");
  revalidatePath("/despesas");
  revalidatePath("/cartoes");
  revalidatePath("/dashboard");
  revalidatePath("/contas");

  return {
    id: transaction.id,
    description: transaction.description,
    amount: Number(transaction.amount),
    date: new Date(transaction.date).toISOString().split("T")[0],
    competenceDate: transaction.competenceDate ? new Date(transaction.competenceDate).toISOString().split("T")[0] : new Date(transaction.date).toISOString().split("T")[0],
    competenceMonth: transaction.competenceMonth || compMonth,
    competenceYear: transaction.competenceYear || compYear,
    walletId: transaction.walletId,
    categoryId: dbCategory.id
  };
}

export async function updateRevenueAction(
  id: string,
  description: string,
  amount: number,
  dateStr: string,
  walletId?: string,
  competenceDateStr?: string,
  competenceMonth?: number,
  competenceYear?: number,
  categoryName?: string,
  skipBalanceUpdate: boolean = false,
  status?: string
) {
  const userId = await requireActiveUserId();
  const parts = dateStr.split("-");
  const date = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));

  if (walletId) {
    const ownedWallet = await prisma.wallet.findFirst({ where: { id: walletId, userId }, select: { id: true } });
    if (!ownedWallet) throw new Error("Conta bancária não encontrada ou não autorizada.");
  }

  let competenceDate: Date = date;
  let compMonth: number = competenceMonth || (date.getUTCMonth() + 1);
  let compYear: number = competenceYear || date.getUTCFullYear();

  if (competenceMonth && competenceYear) {
    competenceDate = new Date(Date.UTC(competenceYear, competenceMonth - 1, 1));
  } else if (competenceDateStr) {
    const compParts = competenceDateStr.split("-");
    compYear = Number(compParts[0]);
    compMonth = Number(compParts[1]);
    competenceDate = new Date(Date.UTC(compYear, compMonth - 1, Number(compParts[2] || 1)));
  }

  let resolvedCategoryId: string | undefined;
  if (categoryName && categoryName.trim()) {
    let dbCategory = await prisma.category.findFirst({
      where: { name: { equals: categoryName.trim(), mode: "insensitive" } }
    });
    if (!dbCategory) {
      dbCategory = await prisma.category.create({
        data: { name: categoryName.trim(), color: "#10B981" }
      });
    }
    resolvedCategoryId = dbCategory.id;
  }

  let transaction: any;

  await prisma.$transaction(async (tx) => {
    const existingTx = await tx.transaction.findFirst({
      where: { id, wallet: { userId } }
    });
    if (!existingTx) throw new Error("Receita não encontrada ou não autorizada.");

    const oldAmount = Number(existingTx.amount);
    const oldWalletId = existingTx.walletId;
    const oldStatus = existingTx.status || "COMPLETED";
    const nextStatus = status || oldStatus;
    const targetWalletId = walletId || oldWalletId;

    const dataToUpdate: any = {
      description,
      amount: amount,
      date,
      competenceDate,
      competenceMonth: compMonth,
      competenceYear: compYear,
      status: nextStatus,
    };
    if (walletId) {
      dataToUpdate.walletId = walletId;
    }
    if (resolvedCategoryId) {
      dataToUpdate.categoryId = resolvedCategoryId;
    }

    transaction = await tx.transaction.update({
      where: { id },
      data: dataToUpdate
    });

    const isCofrinho = existingTx.source === "COFRINHO" ||
      Boolean((existingTx as any).goalId) ||
      Boolean((existingTx as any).goalContributionId) ||
      existingTx.description.startsWith("Aporte Cofrinho:");

    if (!isCofrinho && !skipBalanceUpdate) {
      const wasCredited = oldStatus !== "PENDING";
      const willBeCredited = nextStatus !== "PENDING";

      if (wasCredited && willBeCredited) {
        if (oldWalletId === targetWalletId && targetWalletId) {
          const diff = amount - oldAmount;
          if (diff !== 0) {
            await tx.wallet.update({
              where: { id: targetWalletId },
              data: { currentBalance: { increment: diff } } as any
            }).catch(() => {});
          }
        } else {
          if (oldWalletId && oldAmount > 0) {
            await tx.wallet.update({
              where: { id: oldWalletId },
              data: { currentBalance: { decrement: oldAmount } } as any
            }).catch(() => {});
          }
          if (targetWalletId && amount > 0) {
            await tx.wallet.update({
              where: { id: targetWalletId },
              data: { currentBalance: { increment: amount } } as any
            }).catch(() => {});
          }
        }
      } else if (!wasCredited && willBeCredited) {
        if (targetWalletId && amount > 0) {
          await tx.wallet.update({
            where: { id: targetWalletId },
            data: { currentBalance: { increment: amount } } as any
          }).catch(() => {});
        }
      } else if (wasCredited && !willBeCredited) {
        if (oldWalletId && oldAmount > 0) {
          await tx.wallet.update({
            where: { id: oldWalletId },
            data: { currentBalance: { decrement: oldAmount } } as any
          }).catch(() => {});
        }
      }
    }

    if (isCofrinho) {
      // 1. Ajusta o saldo da conta se houve alteração de valor ou conta
      if (oldWalletId === targetWalletId && targetWalletId) {
        const diff = amount - oldAmount;
        if (diff !== 0) {
          await tx.wallet.update({
            where: { id: targetWalletId },
            data: { currentBalance: { increment: diff } } as any
          }).catch(() => {});
        }
      } else {
        if (oldWalletId && oldAmount > 0) {
          await tx.wallet.update({
            where: { id: oldWalletId },
            data: { currentBalance: { decrement: oldAmount } } as any
          }).catch(() => {});
        }
        if (targetWalletId && amount > 0) {
          await tx.wallet.update({
            where: { id: targetWalletId },
            data: { currentBalance: { increment: amount } } as any
          }).catch(() => {});
        }
      }

      // 2. Localiza e atualiza o histórico do aporte na meta
      const linkedHistory = await tx.goalHistory.findFirst({
        where: {
          OR: [
            ...((existingTx as any).goalContributionId ? [{ id: (existingTx as any).goalContributionId }] : []),
            { transactionId: id } as any
          ]
        }
      });

      if (linkedHistory) {
        await tx.goalHistory.update({
          where: { id: linkedHistory.id },
          data: {
            amount,
            date,
            ...(targetWalletId ? { walletId: targetWalletId } : {})
          }
        });

        // Recalcula acumulado da meta
        const goalId = linkedHistory.goalId;
        const allHistory = await tx.goalHistory.findMany({ where: { goalId } });
        const goal = await tx.goal.findUnique({ where: { id: goalId } });
        if (goal) {
          const totalAportado = allHistory.reduce((s, h) => s + Number(h.amount), 0);
          const isCompleted = totalAportado >= Number(goal.objetivo) && Number(goal.objetivo) > 0;
          await tx.goal.update({
            where: { id: goalId },
            data: {
              acumulado: totalAportado,
              status: isCompleted ? "COMPLETED" : "ACTIVE",
              completedAt: isCompleted ? ((goal as any)?.completedAt || new Date()) : null
            } as any
          });
        }
      }
    }
  }, PRISMA_TX_OPTIONS);

  revalidatePath("/receitas");
  revalidatePath("/metas");
  revalidatePath("/despesas");
  revalidatePath("/cartoes");
  revalidatePath("/dashboard");
  revalidatePath("/contas");

  return {
    id: transaction.id,
    description: transaction.description,
    amount: Number(transaction.amount),
    date: new Date(transaction.date).toISOString().split("T")[0],
    competenceDate: transaction.competenceDate ? new Date(transaction.competenceDate).toISOString().split("T")[0] : new Date(transaction.date).toISOString().split("T")[0]
  };
}

export async function deleteRevenueAction(id: string) {
  const userId = await requireActiveUserId();
  await prisma.$transaction(async (tx) => {
    const transaction = await tx.transaction.findFirst({
      where: { id, wallet: { userId } }
    });

    if (!transaction) return;

    // Se for uma receita de cofrinho/meta
    const isCofrinho = transaction.source === "COFRINHO" ||
      Boolean((transaction as any).goalId) ||
      Boolean((transaction as any).goalContributionId) ||
      transaction.description.startsWith("Aporte Cofrinho:");

    if (isCofrinho) {
      // 1. Estorna o saldo da conta bancária
      if (transaction.walletId && Number(transaction.amount) > 0) {
        await tx.wallet.update({
          where: { id: transaction.walletId },
          data: { currentBalance: { decrement: transaction.amount } } as any
        }).catch(() => {});
      }

      // 2. Localiza e remove o registro correspondente em GoalHistory
      const linkedHistory = await tx.goalHistory.findFirst({
        where: {
          OR: [
            ...((transaction as any).goalContributionId ? [{ id: (transaction as any).goalContributionId }] : []),
            { transactionId: id } as any
          ]
        }
      });

      if (linkedHistory) {
        const goalId = linkedHistory.goalId;
        await tx.goalHistory.delete({ where: { id: linkedHistory.id } });

        // Recalcula acumulado da meta
        const allHistory = await tx.goalHistory.findMany({ where: { goalId } });
        const goal = await tx.goal.findUnique({ where: { id: goalId } });
        if (goal) {
          const totalAportado = allHistory.reduce((s, h) => s + Number(h.amount), 0);
          const isCompleted = totalAportado >= Number(goal.objetivo) && Number(goal.objetivo) > 0;
          await tx.goal.update({
            where: { id: goalId },
            data: {
              acumulado: totalAportado,
              status: isCompleted ? "COMPLETED" : "ACTIVE",
              completedAt: isCompleted ? ((goal as any)?.completedAt || new Date()) : null
            } as any
          });
        }
      }
    } else {
      // Receita padrão recebida: estorna o saldo creditado na conta bancária
      if (transaction.status === "COMPLETED" && transaction.walletId && Number(transaction.amount) > 0) {
        await tx.wallet.update({
          where: { id: transaction.walletId },
          data: { currentBalance: { decrement: transaction.amount } } as any
        }).catch(() => {});
      }
    }

    await tx.transaction.update({
      where: { id },
      data: {
        deletedAt: new Date()
      }
    });
  }, PRISMA_TX_OPTIONS);

  revalidatePath("/receitas");
  revalidatePath("/metas");
  revalidatePath("/dashboard");
  revalidatePath("/contas");
  revalidatePath("/despesas");
}

// ---------- Actions de Metas ----------

export async function getGoals(customUserId?: string, preloadedGoals?: any[]) {
  try {
    let goals = preloadedGoals;
    if (!goals) {
      const userId = customUserId || await getActiveUserId();
      goals = await prisma.goal.findMany({
        where: {
          userId,
          tipo: { not: "RECEIVABLE" },
        },
        include: {
          history: {
            orderBy: { date: "asc" },
            include: { wallet: true }
          },
          wallet: true,
        } as any,
        orderBy: { dataInicio: "asc" }
      });
    }

    const monthNames = [
      "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
      "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
    ];

    return goals.map((g: any) => {
        let acumulado = Number(g.acumulado || 0);

        const objetivo = Number(g.objetivo || 0);
        const pct = objetivo > 0 ? Math.min(100, Math.round((acumulado / objetivo) * 100)) : 0;

        // Cálculo de Média Móvel de Aportes Mensais com base no histórico
        let mediaAporteMensal = 0;
        let estimatedDateStr = "Aguardando aportes";
        let paceStatus: "COMPLETED" | "ADVANCED" | "BEHIND" | "UNKNOWN" = "UNKNOWN";

        if (pct >= 100) {
          paceStatus = "COMPLETED";
          estimatedDateStr = "Meta Concluída!";
        } else if (g.history && g.history.length > 0) {
          const totalAportado = g.history.reduce((s: number, h: any) => s + Number(h.amount || 0), 0);
          const firstDate = g.history[0]?.date ? new Date(g.history[0].date) : new Date();
          const now = new Date();
          const diffMonths = Math.max(1, (now.getFullYear() - firstDate.getFullYear()) * 12 + (now.getMonth() - firstDate.getMonth()) + 1);
          mediaAporteMensal = totalAportado / diffMonths;

          if (mediaAporteMensal > 0 && acumulado < objetivo) {
            const remainingAmount = objetivo - acumulado;
            const monthsNeeded = Math.ceil(remainingAmount / mediaAporteMensal);
            const targetEstDate = new Date(now.getFullYear(), now.getMonth() + monthsNeeded, 1);

            estimatedDateStr = `${monthNames[targetEstDate.getMonth()]}/${targetEstDate.getFullYear()}`;
            const plannedEndDate = g.dataFim ? new Date(g.dataFim) : new Date();

            if (targetEstDate <= plannedEndDate) {
              paceStatus = "ADVANCED";
            } else {
              paceStatus = "BEHIND";
            }
          }
        }

        const isCompleted = g.status === "COMPLETED" || pct >= 100;
        const status = isCompleted ? "COMPLETED" : "ACTIVE";
        let completedAtStr: string | null = null;
        if (g.completedAt) {
          completedAtStr = new Date(g.completedAt).toLocaleDateString("pt-BR");
        } else if (isCompleted && g.history && g.history.length > 0) {
          const lastHist = g.history[g.history.length - 1];
          completedAtStr = lastHist?.date ? new Date(lastHist.date).toLocaleDateString("pt-BR") : new Date().toLocaleDateString("pt-BR");
        } else if (isCompleted) {
          completedAtStr = new Date().toLocaleDateString("pt-BR");
        }

        // Detalhamento de distribuição de saldos guardados por conta/banco
        const walletBreakdownMap: Record<string, { walletId: string; walletTitle: string; totalAmount: number }> = {};
        (g.history || []).forEach((h: any) => {
          const wId = h.walletId || g.walletId || "default";
          const wTitle = h.wallet?.bankName || h.wallet?.title || g.wallet?.bankName || g.wallet?.title || "Outra Conta";
          if (!walletBreakdownMap[wId]) {
            walletBreakdownMap[wId] = { walletId: wId, walletTitle: wTitle, totalAmount: 0 };
          }
          walletBreakdownMap[wId].totalAmount += Number(h.amount || 0);
        });

        // Se não houver histórico mas houver conta padrão definida na meta
        if (Object.keys(walletBreakdownMap).length === 0 && g.wallet) {
          walletBreakdownMap[g.walletId] = {
            walletId: g.walletId,
            walletTitle: g.wallet.bankName || g.wallet.title,
            totalAmount: acumulado,
          };
        }

        const walletBreakdown = Object.values(walletBreakdownMap).sort((a, b) => b.totalAmount - a.totalAmount);

        const dataInicioStr = g.dataInicio ? new Date(g.dataInicio).toISOString().split("T")[0] : "";
        const dataFimStr = g.dataFim ? new Date(g.dataFim).toISOString().split("T")[0] : "";

        return {
          id: g.id,
          title: g.title,
          dataInicio: dataInicioStr,
          dataFim: dataFimStr,
          acumulado,
          objetivo,
          pct,
          iconName: (g.iconName || "Target") as string,
          tipo: ((g.tipo as "VISUAL" | "COFRINHO") || (g.isRealSaving ? "COFRINHO" : "VISUAL")),
          isRealSaving: !!(g.isRealSaving || g.tipo === "COFRINHO"),
          walletId: g.walletId || null,
          walletTitle: g.wallet?.bankName || g.wallet?.title || null,
          walletBreakdown,
          status,
          completedAt: completedAtStr,
          mediaAporteMensal,
          estimatedDateStr,
          paceStatus,
          history: (g.history || []).map((h: any) => {
            const hDate = h.date ? new Date(h.date) : new Date();
            return {
              id: h.id,
              rawDate: hDate.toISOString().split("T")[0],
              date: hDate.toLocaleDateString("pt-BR"),
              amount: Number(h.amount || 0),
              walletId: h.walletId || g.walletId || null,
              walletTitle: h.wallet?.bankName || h.wallet?.title || g.wallet?.bankName || g.wallet?.title || null,
              transactionId: h.transactionId || null,
            };
          })
        };
      });
  } catch (error) {
    console.error("Erro ao obter metas:", error);
    return [];
  }
}

/**
 * ⚡ Bundle Action de Metas & Carteiras:
 * Unifica a busca de metas e contas bancárias em UMA única requisição HTTP Server Action,
 * evitando concorrência de 2 serverless functions e reduzindo o tempo de carregamento pela metade.
 */
export async function getMetasBundleAction() {
  const [goals, wallets] = await Promise.all([
    getGoals(),
    getWalletsAction(),
  ]);
  return { goals, wallets };
}

export async function createGoalAction(
  title: string,
  dataInicio: string,
  dataFim: string,
  objetivo: number,
  acumuladoInicial: number,
  iconName: string,
  walletId?: string,
  tipo: "VISUAL" | "COFRINHO" = "VISUAL",
  isRealSaving: boolean = false
) {
  const userId = await getActiveUserId();
  const isCompleted = acumuladoInicial > 0 && acumuladoInicial >= objetivo;
  const isReal = isRealSaving || tipo === "COFRINHO";
  const historyId = crypto.randomUUID();
  const goalId = crypto.randomUUID();

  let aporteDate = new Date();
  if (dataInicio) {
    const parts = dataInicio.split("-");
    if (parts.length === 3) {
      aporteDate = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12, 0, 0));
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.goal.create({
      data: {
        id: goalId,
        userId,
        walletId: walletId || null,
        title,
        dataInicio: new Date(dataInicio),
        dataFim: new Date(dataFim),
        objetivo,
        acumulado: acumuladoInicial,
        iconName,
        tipo,
        isRealSaving: isReal,
        status: isCompleted ? "COMPLETED" : "ACTIVE",
        completedAt: isCompleted ? new Date() : null,
      } as any
    });

    let transactionId: string | null = null;

    if (acumuladoInicial > 0) {
      // Se é cofrinho e possui saldo inicial e conta vinculada, cria transação de receita e incrementa saldo
      if (isReal && walletId) {
        let dbCategory = await tx.category.findFirst({
          where: { name: { equals: "Cofrinho", mode: "insensitive" } }
        });
        if (!dbCategory) {
          dbCategory = await tx.category.create({
            data: { name: "Cofrinho", color: "#10B981" }
          });
        }

        const newTx = await tx.transaction.create({
          data: {
            walletId,
            categoryId: dbCategory.id,
            type: "INCOME",
            amount: acumuladoInicial,
            date: aporteDate,
            competenceDate: aporteDate,
            description: `Aporte Cofrinho: ${title}`,
            status: "COMPLETED",
            tags: "#cofrinho, #meta",
            source: "COFRINHO",
            goalId,
            goalContributionId: historyId
          } as any
        });
        transactionId = newTx.id;

        await tx.wallet.update({
          where: { id: walletId },
          data: {
            currentBalance: { increment: acumuladoInicial }
          } as any
        }).catch(() => {});
      }

      await tx.goalHistory.create({
        data: {
          id: historyId,
          goalId,
          date: aporteDate,
          amount: acumuladoInicial,
          walletId: walletId || null,
          transactionId
        } as any
      });
    }
  }, PRISMA_TX_OPTIONS);

  revalidatePath("/metas");
  revalidatePath("/receitas");
  revalidatePath("/dashboard");
  revalidatePath("/contas");
  if (walletId) {
    revalidatePath(`/contas/${walletId}`);
  }
}

export async function updateGoalAction(
  id: string,
  title: string,
  dataInicio: string,
  dataFim: string,
  objetivo: number,
  iconName: string,
  walletId?: string,
  tipo?: "VISUAL" | "COFRINHO",
  isRealSaving?: boolean
) {
  const userId = await requireActiveUserId();
  const currentGoal = await prisma.goal.findFirst({ where: { id, userId } });
  if (!currentGoal) throw new Error("Meta não encontrada ou não autorizada.");
  if (walletId) {
    const ownedWallet = await prisma.wallet.findFirst({ where: { id: walletId, userId }, select: { id: true } });
    if (!ownedWallet) throw new Error("Conta bancária vinculada não autorizada.");
  }
  const isCompleted = Number(currentGoal.acumulado) >= objetivo;
  const resolvedTipo = tipo || (currentGoal as any)?.tipo || "VISUAL";
  const resolvedIsReal = isRealSaving !== undefined ? isRealSaving : (resolvedTipo === "COFRINHO" || !!(currentGoal as any)?.isRealSaving);

  await prisma.$transaction(async (tx) => {
    // 1. Se o título mudou, atualiza a descrição de todas as receitas vinculadas
    if (currentGoal && currentGoal.title !== title) {
      await tx.transaction.updateMany({
        where: {
          wallet: { userId },
          OR: [
            { goalId: id } as any,
            { description: `Aporte Cofrinho: ${currentGoal.title}`, source: "COFRINHO" }
          ]
        },
        data: {
          description: `Aporte Cofrinho: ${title}`
        }
      });
    }

    // 2. Se a conta vinculada mudou, atualiza nas receitas vinculadas e estorna/transfere o saldo
    if (currentGoal && walletId && currentGoal.walletId !== walletId) {
      const linkedTxs = await tx.transaction.findMany({
        where: {
          wallet: { userId },
          OR: [
            { goalId: id } as any,
            { description: `Aporte Cofrinho: ${title}`, source: "COFRINHO" }
          ]
        }
      });

      for (const t of linkedTxs) {
        await tx.transaction.update({
          where: { id: t.id },
          data: { walletId }
        });
        if (currentGoal.walletId) {
          await tx.wallet.update({
            where: { id: currentGoal.walletId },
            data: { currentBalance: { decrement: t.amount } } as any
          }).catch(() => {});
        }
        await tx.wallet.update({
          where: { id: walletId },
          data: { currentBalance: { increment: t.amount } } as any
        }).catch(() => {});
      }
    }

    await tx.goal.update({
      where: { id },
      data: {
        title,
        walletId: walletId || null,
        dataInicio: new Date(dataInicio),
        dataFim: new Date(dataFim),
        objetivo,
        iconName,
        tipo: resolvedTipo,
        isRealSaving: resolvedIsReal,
        status: isCompleted ? "COMPLETED" : ((currentGoal as any)?.status || "ACTIVE"),
        completedAt: isCompleted ? ((currentGoal as any)?.completedAt || new Date()) : null,
      } as any
    });
  }, PRISMA_TX_OPTIONS);

  revalidatePath("/metas");
  revalidatePath("/receitas");
  revalidatePath("/dashboard");
  revalidatePath("/contas");
  if (walletId) {
    revalidatePath(`/contas/${walletId}`);
  }
}

export async function deleteGoalAction(id: string) {
  const userId = await requireActiveUserId();
  const affectedWalletIds: string[] = [];

  await prisma.$transaction(async (tx) => {
    const goal = await tx.goal.findFirst({
      where: { id, userId },
      include: { history: true }
    });

    if (!goal) return;

    if (goal.walletId) {
      affectedWalletIds.push(goal.walletId);
    }

    // 1. Localize todos os aportes e transações de receita vinculados a esse cofrinho (goalId)
    const historyTxIds = goal.history
      .map(h => (h as any).transactionId)
      .filter((tid): tid is string => Boolean(tid));

    const linkedTxs = await tx.transaction.findMany({
      where: {
        wallet: { userId },
        OR: [
          { goalId: id } as any,
          ...(historyTxIds.length > 0 ? [{ id: { in: historyTxIds } }] : []),
          { description: `Aporte Cofrinho: ${goal.title}`, source: "COFRINHO" },
        ]
      }
    });

    // 2. Para cada transação vinculada, estorne o valor do saldo da conta correspondente:
    for (const transaction of linkedTxs) {
      if (transaction.walletId && Number(transaction.amount) > 0) {
        affectedWalletIds.push(transaction.walletId);
        await tx.wallet.update({
          where: { id: transaction.walletId },
          data: { currentBalance: { decrement: transaction.amount } } as any
        }).catch(() => {});
      }
    }

    // Estorno de segurança para histórico com walletId mas sem transactionId vinculado
    const handledTxIds = new Set(linkedTxs.map(t => t.id));
    for (const h of goal.history) {
      if (
        h.walletId &&
        Number(h.amount) > 0 &&
        (!(h as any).transactionId || !handledTxIds.has((h as any).transactionId)) &&
        ((goal as any).tipo === "COFRINHO" || (goal as any).isRealSaving)
      ) {
        affectedWalletIds.push(h.walletId);
        await tx.wallet.update({
          where: { id: h.walletId },
          data: { currentBalance: { decrement: h.amount } } as any
        }).catch(() => {});
      }
    }

    // 3. Delete todas as transações de receita vinculadas
    const txIdsToDelete = linkedTxs.map(t => t.id);
    if (txIdsToDelete.length > 0) {
      await tx.transaction.deleteMany({
        where: { id: { in: txIdsToDelete } }
      });
    }

    // 4. Delete os registros de histórico de aportes e, por fim, delete o cofrinho/meta
    await tx.goalHistory.deleteMany({
      where: { goalId: id }
    });

    await tx.goal.delete({
      where: { id }
    });
  }, PRISMA_TX_OPTIONS);

  // 5. Revalidação de Cache
  revalidatePath("/metas");
  revalidatePath("/receitas");
  revalidatePath("/dashboard");
  revalidatePath("/contas");
  for (const wId of Array.from(new Set(affectedWalletIds))) {
    revalidatePath(`/contas/${wId}`);
  }
  revalidatePath("/despesas");
}

export async function toggleGoalStatusAction(goalId: string, status: "ACTIVE" | "COMPLETED") {
  const userId = await requireActiveUserId();
  const existing = await prisma.goal.findFirst({ where: { id: goalId, userId }, select: { id: true } });
  if (!existing) throw new Error("Meta não encontrada ou não autorizada.");

  const isCompleted = status === "COMPLETED";
  await prisma.goal.update({
    where: { id: goalId },
    data: {
      status,
      completedAt: isCompleted ? new Date() : null,
    } as any
  });

  revalidatePath("/metas");
}

/**
 * Exemplo de cálculo unificado para todas as partes do sistema:
 * Conta bancária: base (initialBalance se não houver tx de abertura) + soma(receitas) - soma(despesas)
 * Cartão de crédito: saldo da fatura / limite
 */
export async function getContasComSaldo(userIdParam?: string) {
  const userId = userIdParam || (await getActiveUserId());
  if (!userId) return [];

  const wallets = await prisma.wallet.findMany({
    where: { userId },
    include: {
      transactions: {
        where: {
          deletedAt: null,
          source: { not: "RECURRING_PROJECTION" },
          status: { in: ["COMPLETED", "PAGO", "pago", "CONCLUIDA", "concluida"] },
        },
        select: {
          id: true,
          type: true,
          amount: true,
          status: true,
          description: true,
          tags: true,
        },
      },
    },
    orderBy: { title: "asc" },
  });

  return wallets.map((conta: any) => {
    const isCredit = conta.walletType === "CREDIT_CARD";

    // Verifica se já existe transação de saldo inicial / abertura
    const hasOpeningTx = conta.transactions.some(
      (t: any) =>
        t.type === "INCOME" &&
        ((t.description || "").toLowerCase().includes("saldo inicial") ||
          (t.description || "").toLowerCase().includes("abertura") ||
          (t.tags || "").toLowerCase().includes("abertura"))
    );
    // Saldo inicial definido no botão "Ajustar Saldo" ou no cadastro
    const base = hasOpeningTx ? 0 : Number(conta.initialBalance ?? 0);

    // Soma todas as receitas e subtrai todas as despesas da história da conta
    const movimentacoes = conta.transactions.reduce((acc: number, t: any) => {
      const v = Number(t.amount || 0);
      return t.type === "INCOME" ? acc + v : acc - v;
    }, 0);

    const rawCalculated = isCredit
      ? Number(conta.currentBalance || 0)
      : Math.round((base + movimentacoes) * 100) / 100;

    const saldoCalculado = Math.abs(rawCalculated) < 0.001 ? 0 : rawCalculated;

    return {
      ...conta,
      id: conta.id,
      title: conta.title,
      bankName: conta.bankName || conta.title,
      walletType: conta.walletType,
      initialBalance: Number(conta.initialBalance || 0),
      currentBalance: isCredit ? Number(conta.currentBalance || 0) : saldoCalculado,
      creditLimit: conta.creditLimit ? Number(conta.creditLimit) : null,
      currentTotal: saldoCalculado,
      saldoCalculado: saldoCalculado,
      saldoAtual: saldoCalculado,
    };
  });
}

export async function getWalletsAction(preloadedWallets?: any[], preloadedTransactions?: any[]) {
  if (preloadedWallets && preloadedTransactions) {
    const totalsMap = new Map<string, { income: number; expense: number; hasOpeningTx: boolean }>();
    for (const t of preloadedTransactions) {
      if (
        (t.status === "COMPLETED" || t.status === "PAGO" || t.status === "CONCLUIDA") &&
        !t.deletedAt &&
        t.source !== "RECURRING_PROJECTION"
      ) {
        const cur = totalsMap.get(t.walletId) ?? { income: 0, expense: 0, hasOpeningTx: false };
        const amt = Number(t.amount || 0);
        if (t.type === "INCOME") {
          cur.income += amt;
          const desc = (t.description || "").toLowerCase();
          const tags = (t.tags || "").toLowerCase();
          if (desc.includes("saldo inicial") || desc.includes("abertura") || tags.includes("abertura")) {
            cur.hasOpeningTx = true;
          }
        } else if (t.type === "EXPENSE") {
          cur.expense += amt;
        }
        totalsMap.set(t.walletId, cur);
      }
    }
    return preloadedWallets.map((w: any) => {
      const totals = totalsMap.get(w.id) ?? { income: 0, expense: 0, hasOpeningTx: false };
      const base = totals.hasOpeningTx ? 0 : Number(w.initialBalance || 0);
      const isCredit = w.walletType === "CREDIT_CARD";
      const rawCalculated = isCredit
        ? Number(w.currentBalance || 0)
        : Math.round((base + totals.income - totals.expense) * 100) / 100;
      const saldoCalculado = Math.abs(rawCalculated) < 0.001 ? 0 : rawCalculated;

      return {
        ...w,
        id: w.id,
        title: w.title,
        bankName: w.bankName || w.title,
        walletType: w.walletType,
        initialBalance: Number(w.initialBalance || 0),
        currentBalance: isCredit ? Number(w.currentBalance || 0) : saldoCalculado,
        creditLimit: w.creditLimit ? Number(w.creditLimit) : null,
        currentTotal: saldoCalculado,
        saldoCalculado: saldoCalculado,
        saldoAtual: saldoCalculado,
      };
    });
  }

  return getContasComSaldo();
}

export async function addAporteAction(
  goalId: string,
  amount: number,
  arg3?: string,
  arg4?: string | boolean,
  arg5?: boolean | string
) {
  let dateStr: string | undefined;
  let walletId: string | undefined;
  let moveRealBalance: boolean = true;

  if (typeof arg4 === "boolean") {
    walletId = typeof arg3 === "string" ? arg3 : undefined;
    moveRealBalance = arg4;
    dateStr = typeof arg5 === "string" ? arg5 : undefined;
  } else if (typeof arg3 === "string" && /^\d{4}-\d{2}-\d{2}/.test(arg3)) {
    dateStr = arg3;
    walletId = typeof arg4 === "string" ? arg4 : undefined;
    moveRealBalance = typeof arg5 === "boolean" ? arg5 : true;
  } else {
    if (typeof arg3 === "string" && arg3.length > 20) {
      walletId = arg3;
    } else if (typeof arg3 === "string") {
      dateStr = arg3;
    }
    if (typeof arg4 === "string") walletId = arg4;
    if (typeof arg4 === "boolean") moveRealBalance = arg4;
    if (typeof arg5 === "boolean") moveRealBalance = arg5;
    if (typeof arg5 === "string" && /^\d{4}-\d{2}-\d{2}/.test(arg5)) dateStr = arg5;
  }

  const userId = await requireActiveUserId();
  const goal = await prisma.goal.findFirst({
    where: { id: goalId, userId }
  });

  if (!goal) throw new Error("Meta não encontrada ou não autorizada.");

  const isCofrinho = (goal as any).tipo === "COFRINHO" || !!(goal as any).isRealSaving;
  const resolvedWalletId = walletId || goal.walletId || undefined;
  const shouldMoveBalance = moveRealBalance !== false && (isCofrinho || !!resolvedWalletId);

  if (resolvedWalletId) {
    const ownedWallet = await prisma.wallet.findFirst({ where: { id: resolvedWalletId, userId }, select: { id: true } });
    if (!ownedWallet) throw new Error("Conta bancária vinculada não autorizada.");
  }

  if (isCofrinho && !resolvedWalletId) {
    throw new Error("Conta bancária vinculada é obrigatória para o Cofrinho.");
  }

  let aporteDate = new Date();
  if (dateStr) {
    const parts = dateStr.split("-");
    if (parts.length === 3) {
      aporteDate = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12, 0, 0));
    }
  }

  const historyId = crypto.randomUUID();

  await prisma.$transaction(async (tx) => {
    let transactionId: string | null = null;

    if (shouldMoveBalance && resolvedWalletId) {
      // Garante que a categoria "Cofrinho" exista no sistema
      let dbCategory = await tx.category.findFirst({
        where: { name: { equals: "Cofrinho", mode: "insensitive" } }
      });
      if (!dbCategory) {
        dbCategory = await tx.category.create({
          data: { name: "Cofrinho", color: "#10B981" }
        });
      }

      // 1. Cria a transação de Receita/Entrada (INCOME) na conta selecionada
      const newTx = await tx.transaction.create({
        data: {
          walletId: resolvedWalletId,
          categoryId: dbCategory.id,
          type: "INCOME",
          amount,
          date: aporteDate,
          competenceDate: aporteDate,
          description: `Aporte Cofrinho: ${goal.title}`,
          status: "COMPLETED",
          tags: "#cofrinho, #meta",
          source: "COFRINHO",
          goalId: goalId,
          goalContributionId: historyId,
        } as any
      });
      transactionId = newTx.id;

      // 2. Atualiza o saldo real da conta (incrementa)
      await tx.wallet.update({
        where: { id: resolvedWalletId },
        data: {
          currentBalance: { increment: amount }
        } as any
      }).catch(() => {});
    }

    // Registra o aporte no histórico da meta com vínculos mútuos
    await tx.goalHistory.create({
      data: {
        id: historyId,
        goalId,
        date: aporteDate,
        amount,
        walletId: resolvedWalletId || null,
        transactionId: transactionId || null,
      } as any
    });

    const newAcumulado = Number(goal.acumulado) + amount;
    const isNowCompleted = newAcumulado >= Number(goal.objetivo) && Number(goal.objetivo) > 0;

    await tx.goal.update({
      where: { id: goalId },
      data: {
        acumulado: newAcumulado,
        ...(isNowCompleted ? { status: "COMPLETED", completedAt: new Date() } : {})
      }
    });
  }, PRISMA_TX_OPTIONS);

  // 3. Invalidação de Cache e Revalidação (Next.js)
  revalidatePath("/metas");
  revalidatePath("/receitas");
  revalidatePath("/dashboard");
  if (resolvedWalletId) {
    revalidatePath(`/contas/${resolvedWalletId}`);
  }
  revalidatePath("/contas");
  revalidatePath("/despesas");
}

export async function updateAporteAction(historyId: string, amount: number, dateStr?: string, walletId?: string) {
  const userId = await requireActiveUserId();
  if (walletId) {
    const ownedWallet = await prisma.wallet.findFirst({ where: { id: walletId, userId }, select: { id: true } });
    if (!ownedWallet) throw new Error("Conta bancária não autorizada.");
  }
  let targetWalletId: string | null = null;
  let oldWalletId: string | null = null;

  await prisma.$transaction(async (tx) => {
    const existingHistory = await tx.goalHistory.findFirst({
      where: { id: historyId, goal: { userId } },
      include: { goal: true }
    });

    if (!existingHistory) return;

    const oldAmount = Number(existingHistory.amount || 0);
    oldWalletId = existingHistory.walletId;
    targetWalletId = walletId !== undefined ? (walletId || null) : oldWalletId;

    const updateData: any = { amount };
    let newDate: Date | undefined;
    if (dateStr) {
      const parts = dateStr.split("-");
      if (parts.length === 3) {
        newDate = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12, 0, 0));
        updateData.date = newDate;
      }
    }
    if (walletId !== undefined) {
      updateData.walletId = targetWalletId;
    }

    await tx.goalHistory.update({
      where: { id: historyId },
      data: updateData
    });

    // Localiza a transação vinculada (via transactionId, goalContributionId ou descrição cofrinho)
    let linkedTx: any = null;
    const existingTxId = (existingHistory as any).transactionId;
    if (existingTxId) {
      linkedTx = await tx.transaction.findUnique({
        where: { id: existingTxId }
      });
    }
    if (!linkedTx) {
      linkedTx = await tx.transaction.findFirst({
        where: {
          wallet: { userId },
          OR: [
            { goalContributionId: historyId } as any,
            ...(existingHistory.goal ? [{
              description: `Aporte Cofrinho: ${existingHistory.goal.title}`,
              amount: existingHistory.amount,
              source: "COFRINHO"
            }] : [])
          ]
        }
      });
    }

    // Se possui transação vinculada, sincroniza amount, date, walletId e vínculos
    if (linkedTx) {
      const txUpdateData: any = {
        amount,
        goalId: existingHistory.goalId,
        goalContributionId: historyId,
        description: `Aporte Cofrinho: ${existingHistory.goal?.title || "Meta"}`
      };
      if (newDate) {
        txUpdateData.date = newDate;
        txUpdateData.competenceDate = newDate;
      }
      if (targetWalletId) {
        txUpdateData.walletId = targetWalletId;
      }
      await tx.transaction.update({
        where: { id: linkedTx.id },
        data: txUpdateData
      }).catch(() => {});

      // Ajusta a diferença de saldo da conta bancária
      if (oldWalletId === targetWalletId && targetWalletId) {
        const diff = amount - oldAmount;
        if (diff !== 0) {
          await tx.wallet.update({
            where: { id: targetWalletId },
            data: { currentBalance: { increment: diff } } as any
          }).catch(() => {});
        }
      } else {
        if (oldWalletId && oldAmount > 0) {
          await tx.wallet.update({
            where: { id: oldWalletId },
            data: { currentBalance: { decrement: oldAmount } } as any
          }).catch(() => {});
        }
        if (targetWalletId && amount > 0) {
          await tx.wallet.update({
            where: { id: targetWalletId },
            data: { currentBalance: { increment: amount } } as any
          }).catch(() => {});
        }
      }
    } else if (targetWalletId) {
      // Se não existia transação no módulo de Receitas (ex: aporte antigo), cria a receita agora
      let dbCategory = await tx.category.findFirst({
        where: { name: { equals: "Cofrinho", mode: "insensitive" } }
      });
      if (!dbCategory) {
        dbCategory = await tx.category.create({
          data: { name: "Cofrinho", color: "#10B981" }
        });
      }

      const newTx = await tx.transaction.create({
        data: {
          walletId: targetWalletId,
          categoryId: dbCategory.id,
          type: "INCOME",
          amount,
          date: newDate || existingHistory.date,
          competenceDate: newDate || existingHistory.date,
          description: `Aporte Cofrinho: ${existingHistory.goal?.title || "Meta"}`,
          status: "COMPLETED",
          tags: "#cofrinho, #meta",
          source: "COFRINHO",
          goalId: existingHistory.goalId,
          goalContributionId: historyId
        } as any
      });

      await tx.goalHistory.update({
        where: { id: historyId },
        data: { transactionId: newTx.id } as any
      });

      if (oldWalletId === targetWalletId) {
        const diff = amount - oldAmount;
        if (diff !== 0) {
          await tx.wallet.update({
            where: { id: targetWalletId },
            data: { currentBalance: { increment: diff } } as any
          }).catch(() => {});
        }
      } else {
        if (oldWalletId && oldAmount > 0) {
          await tx.wallet.update({
            where: { id: oldWalletId },
            data: { currentBalance: { decrement: oldAmount } } as any
          }).catch(() => {});
        }
        if (targetWalletId && amount > 0) {
          await tx.wallet.update({
            where: { id: targetWalletId },
            data: { currentBalance: { increment: amount } } as any
          }).catch(() => {});
        }
      }
    }

    const goalId = existingHistory.goalId;
    const allHistory = await tx.goalHistory.findMany({
      where: { goalId }
    });

    const goal = await tx.goal.findUnique({ where: { id: goalId } });
    if (goal) {
      const totalAportado = allHistory.reduce((s, h) => s + Number(h.amount), 0);
      const isCompleted = totalAportado >= Number(goal.objetivo) && Number(goal.objetivo) > 0;

      await tx.goal.update({
        where: { id: goalId },
        data: {
          acumulado: totalAportado,
          status: isCompleted ? "COMPLETED" : "ACTIVE",
          completedAt: isCompleted ? ((goal as any)?.completedAt || new Date()) : null
        } as any
      });
    }
  }, PRISMA_TX_OPTIONS);

  revalidatePath("/metas");
  revalidatePath("/receitas");
  revalidatePath("/dashboard");
  if (targetWalletId) {
    revalidatePath(`/contas/${targetWalletId}`);
  }
  if (oldWalletId && oldWalletId !== targetWalletId) {
    revalidatePath(`/contas/${oldWalletId}`);
  }
  revalidatePath("/contas");
  revalidatePath("/despesas");
}

export async function deleteAporteAction(historyId: string) {
  const userId = await requireActiveUserId();
  let targetWalletId: string | null = null;

  await prisma.$transaction(async (tx) => {
    const existingHistory = await tx.goalHistory.findFirst({
      where: { id: historyId, goal: { userId } },
      include: { goal: true }
    });

    if (!existingHistory) return;

    const goalId = existingHistory.goalId;
    const aporteAmount = Number(existingHistory.amount || 0);
    targetWalletId = existingHistory.walletId;

    // 1. Localiza a transação vinculada (via transactionId, goalContributionId ou descrição cofrinho)
    let linkedTx: any = null;
    const existingTxId = (existingHistory as any).transactionId;
    if (existingTxId) {
      linkedTx = await tx.transaction.findUnique({
        where: { id: existingTxId }
      });
    }
    if (!linkedTx) {
      linkedTx = await tx.transaction.findFirst({
        where: {
          wallet: { userId },
          OR: [
            { goalContributionId: historyId } as any,
            ...(existingHistory.goal ? [{
              description: `Aporte Cofrinho: ${existingHistory.goal.title}`,
              amount: existingHistory.amount,
              source: "COFRINHO"
            }] : [])
          ]
        }
      });
    }

    // 2. Subtrai o valor correspondente do saldo da conta (decrement: amount)
    const walletToDecrement = linkedTx?.walletId || targetWalletId;
    const amountToDecrement = linkedTx ? Number(linkedTx.amount) : aporteAmount;

    if (walletToDecrement && amountToDecrement > 0) {
      await tx.wallet.update({
        where: { id: walletToDecrement },
        data: { currentBalance: { decrement: amountToDecrement } } as any
      }).catch(() => {});
    }

    // 3. Remove a receita da tabela de transações
    if (linkedTx) {
      await tx.transaction.delete({
        where: { id: linkedTx.id }
      }).catch(() => {});
    }

    // 4. Remove o registro de aporte do histórico
    await tx.goalHistory.delete({
      where: { id: historyId }
    });

    // 5. Recalcula o acumulado total com base no histórico restante da meta
    const allHistory = await tx.goalHistory.findMany({
      where: { goalId }
    });

    const goal = await tx.goal.findUnique({ where: { id: goalId } });
    if (goal) {
      const totalAportado = allHistory.reduce((s, h) => s + Number(h.amount), 0);
      const isCompleted = totalAportado >= Number(goal.objetivo) && Number(goal.objetivo) > 0;

      await tx.goal.update({
        where: { id: goalId },
        data: {
          acumulado: totalAportado,
          status: isCompleted ? "COMPLETED" : "ACTIVE",
          completedAt: isCompleted ? ((goal as any)?.completedAt || new Date()) : null
        } as any
      });
    }
  }, PRISMA_TX_OPTIONS);

  // Revalidações após exclusão
  revalidatePath("/metas");
  revalidatePath("/receitas");
  revalidatePath("/dashboard");
  if (targetWalletId) {
    revalidatePath(`/contas/${targetWalletId}`);
  }
  revalidatePath("/contas");
  revalidatePath("/despesas");
}

// ---------- Actions de Cartões e Contas ----------

export async function getCardData() {
  const userId = await getActiveUserId();

  // 1. Tenta encontrar um cartão de crédito
  let wallet = await prisma.wallet.findFirst({
    where: { userId, walletType: "CREDIT_CARD" },
  });

  // 2. Se não existir cartão de crédito, usa qualquer wallet do usuário
  //    (evita criar um phantom wallet quando o usuário já tem outros cartões)
  if (!wallet) {
    wallet = await prisma.wallet.findFirst({ where: { userId } });
  }

  // 3. SOMENTE cria wallet padrão se o usuário não tiver absolutamente nenhum
  if (!wallet) {
    wallet = await prisma.wallet.create({
      data: {
        userId,
        title: "Cartão Principal",
        walletType: "CREDIT_CARD",
        initialBalance: 0,
        creditLimit: 5000,
      },
    });
  }

  const purchases = await prisma.transaction.findMany({
    where: {
      walletId: wallet.id,
      wallet: { userId },
      type: "EXPENSE",
      deletedAt: null
    },
    include: { category: true },
    orderBy: { date: "desc" }
  });

  return {
    walletId: wallet.id,
    title: wallet.title,
    bankName: wallet.bankName || wallet.title,
    walletType: wallet.walletType,
    holder: (wallet as any).holder || "",
    agencia: wallet.agencia || "",
    conta: wallet.conta || "",
    initialBalance: Number(wallet.initialBalance || 0),
    creditLimit: Number(wallet.creditLimit || 5000),
    purchases: purchases.map(p => ({
      id: p.id,
      type: (p.installmentsCount && p.installmentsCount > 1) ? ("parcelado" as const) : ("vista" as const),
      description: p.description,
      category: p.category?.name || "Outros",
      amount: Number(p.amount),
      installmentsCount: p.installmentsCount || undefined,
      currentInstallment: (p as any).currentInstallment || undefined,
      installmentGroupId: (p as any).installmentGroupId || undefined,
      tags: (p as any).tags || undefined,
      isRecurring: Boolean((p as any).isRecurring),
      recurringDay: (p as any).recurringDay || undefined,
      date: p.date.toISOString().split("T")[0]
    }))
  };
}

// ---------- Sincronização Definitiva de Saldo Bancário (Fonte Única de Verdade) ----------

export async function syncBankAccountBalance(walletId: string): Promise<number> {
  const userId = await getActiveUserId();
  const wallet = await prisma.wallet.findFirst({
    where: { id: walletId, ...(userId ? { userId } : {}) },
    select: { id: true, initialBalance: true, walletType: true, currentBalance: true },
  });
  if (!wallet || wallet.walletType === "CREDIT_CARD") return 0;

  const transactions = await prisma.transaction.findMany({
    where: {
      walletId,
      ...(userId ? { wallet: { userId } } : {}),
      deletedAt: null,
      status: "COMPLETED",
      source: { not: "RECURRING_PROJECTION" },
    },
    select: {
      id: true,
      type: true,
      amount: true,
      description: true,
      tags: true,
    },
  });

  const hasOpeningTx = transactions.some(
    (t) =>
      t.type === "INCOME" &&
      ((t.description || "").toLowerCase().includes("saldo inicial") ||
        (t.description || "").toLowerCase().includes("abertura") ||
        (t.tags || "").toLowerCase().includes("abertura"))
  );

  const baseInitial = hasOpeningTx ? 0 : Number(wallet.initialBalance || 0);

  let totalEntradas = 0;
  let totalSaidas = 0;
  for (const t of transactions) {
    const amt = Number(t.amount || 0);
    if (t.type === "INCOME") totalEntradas += amt;
    else if (t.type === "EXPENSE") totalSaidas += amt;
  }

  const calculatedNewBalance = Math.round((baseInitial + totalEntradas - totalSaidas) * 100) / 100;

  await prisma.wallet.update({
    where: { id: walletId },
    data: { currentBalance: calculatedNewBalance },
  });

  return calculatedNewBalance;
}

// ---------- Cálculo de Saldo Acumulado (Rollover / Carryover) ----------

export async function calculateAccountBalance(
  walletId: string,
  month: number,
  year: number,
  existingWallet?: any,
  existingTransactions?: any[]
) {
  const wallet = existingWallet || await prisma.wallet.findUnique({
    where: { id: walletId },
  });

  if (!wallet) {
    return {
      initialBalance: 0,
      carryoverBalance: 0,
      previousBalance: 0,
      totalAvailable: 0,
      monthIncome: 0,
      monthExpense: 0,
      finalBalance: 0,
    };
  }

  const startOfMonth = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0));
  const endOfMonth   = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
  const now = new Date();

  // Fetch ALL historical non-deleted transactions for this wallet
  const allWalletTransactions = existingTransactions
    ? existingTransactions.filter((t: any) => {
        if (t.walletId !== walletId || t.deletedAt || t.source === "RECURRING_PROJECTION") return false;
        return true;
      })
    : await (prisma.transaction as any).findMany({
        where: {
          walletId: walletId,
          deletedAt: null,
          source: { not: "RECURRING_PROJECTION" }
        },
        select: { 
          id: true,
          type: true, 
          amount: true, 
          status: true, 
          description: true,
          tags: true,
          date: true, 
          competenceDate: true, 
          competenceMonth: true, 
          competenceYear: true, 
          purchaseDate: true, 
          paymentDate: true,
          dueDate: true
        },
      });

  const getTxCashDate = (t: any) => {
    return new Date(t.paymentDate || t.date || t.purchaseDate || t.competenceDate);
  };

  const getTxCompetence = (t: any) => {
    if (t.competenceMonth != null && t.competenceYear != null) {
      return { month: t.competenceMonth, year: t.competenceYear };
    }
    const d = new Date(t.competenceDate || t.dueDate || t.purchaseDate || t.date);
    return { month: d.getUTCMonth() + 1, year: d.getUTCFullYear() };
  };

  // Verifica se já existe transação formal de abertura/saldo inicial
  const hasOpeningTx = (allWalletTransactions as any[]).some(
    (t: any) => t.type === "INCOME" && (
      (t.description || "").toLowerCase().includes("saldo inicial") ||
      (t.description || "").toLowerCase().includes("abertura") ||
      ((t.tags || "").toLowerCase().includes("abertura"))
    )
  );
  const baseInitial = hasOpeningTx ? 0 : Number(wallet.initialBalance || 0);

  // 1. SALDO REAL ATUAL (HOJE - Atemporal): todas as transações liquidadas até o exato momento presente
  const totalEntradasHoje = (allWalletTransactions as any[])
    .filter((t: any) => {
      if (t.type !== "INCOME" || t.status === "PENDING") return false;
      return true;
    })
    .reduce((s: number, t: any) => s + Number(t.amount), 0);

  const totalSaidasHoje = (allWalletTransactions as any[])
    .filter((t: any) => {
      if (t.type !== "EXPENSE" || t.status === "PENDING") return false;
      return true;
    })
    .reduce((s: number, t: any) => s + Number(t.amount), 0);

  // Cálculo sequencial exato do Saldo Pós-Transação (Extrato Dinâmico)
  const sortedAscReal = [...(allWalletTransactions as any[])]
    .filter((t: any) => {
      if (t.status === "PENDING") return false;
      return true;
    })
    .sort((a: any, b: any) => {
      const da = getTxCashDate(a).getTime();
      const db = getTxCashDate(b).getTime();
      if (da !== db) return da - db;
      return (a.id || "").localeCompare(b.id || "");
    });

  let runningReal = baseInitial;
  for (const tx of sortedAscReal) {
    if (tx.type === "INCOME") {
      runningReal += Number(tx.amount || 0);
    } else {
      runningReal -= Number(tx.amount || 0);
    }
  }

  let currentRealBalance = Math.round(
    (sortedAscReal.length > 0 ? runningReal : (baseInitial + totalEntradasHoje - totalSaidasHoje)) * 100
  ) / 100;

  // Auto-sincronização do saldo real da conta no banco de dados se houver divergência
  if (wallet.walletType !== "CREDIT_CARD" && Number(wallet.currentBalance) !== currentRealBalance) {
    try {
      await prisma.wallet.update({
        where: { id: wallet.id },
        data: { currentBalance: currentRealBalance },
      });
      wallet.currentBalance = currentRealBalance;
    } catch {}
  }

  // Trava de competência histórica para meses anteriores a Julho de 2026
  const isPriorToJuly2026 = year < 2026 || (year === 2026 && month < 7);
  if (isPriorToJuly2026) {
    return {
      initialBalance: Number(wallet.initialBalance || 0),
      carryoverBalance: 0,
      previousBalance: 0,
      totalAvailable: 0,
      monthIncome: 0,
      monthExpense: 0,
      finalBalance: 0,
      currentRealBalance,
      totalEntradasHoje,
      totalSaidasHoje,
    };
  }

  // 2. Saldo Histórico até o final do mês selecionado
  const totalEntradasHistoricas = (allWalletTransactions as any[])
    .filter((t: any) => {
      if (t.type !== "INCOME" || t.status === "PENDING") return false;
      const cashDate = getTxCashDate(t);
      return cashDate <= endOfMonth;
    })
    .reduce((s: number, t: any) => s + Number(t.amount), 0);

  const totalSaidasHistoricas = (allWalletTransactions as any[])
    .filter((t: any) => {
      if (t.type !== "EXPENSE" || t.status === "PENDING") return false;
      const cashDate = getTxCashDate(t);
      return cashDate <= endOfMonth;
    })
    .reduce((s: number, t: any) => s + Number(t.amount), 0);

  let finalBalance = Math.round(
    (baseInitial + totalEntradasHistoricas - totalSaidasHistoricas) * 100
  ) / 100;

  // Transações do mês selecionado por competência
  const monthTransactions = (allWalletTransactions as any[]).filter((t: any) => {
    const comp = getTxCompetence(t);
    return comp.year === year && comp.month === month;
  });

  const monthIncome = (allWalletTransactions as any[])
    .filter((t: any) => {
      if (t.type !== "INCOME" || t.status === "PENDING") return false;
      const cashDate = getTxCashDate(t);
      return cashDate >= startOfMonth && cashDate <= endOfMonth;
    })
    .reduce((s: number, t: any) => s + Number(t.amount), 0);

  const monthExpense = monthTransactions
    .filter((t: any) => t.type === "EXPENSE" && t.status !== "PENDING")
    .reduce((s: number, t: any) => s + Number(t.amount), 0);

  // Transações anteriores ao mês selecionado por caixa
  const prevIncome = (allWalletTransactions as any[])
    .filter((t: any) => {
      if (t.type !== "INCOME" || t.status === "PENDING") return false;
      const cashDate = getTxCashDate(t);
      return cashDate < startOfMonth;
    })
    .reduce((s: number, t: any) => s + Number(t.amount), 0);

  const prevExpense = (allWalletTransactions as any[])
    .filter((t: any) => {
      if (t.type !== "EXPENSE" || t.status === "PENDING") return false;
      const cashDate = getTxCashDate(t);
      return cashDate < startOfMonth;
    })
    .reduce((s: number, t: any) => s + Number(t.amount), 0);

  const previousBalance = (baseInitial + prevIncome) - prevExpense;
  const totalAvailable  = previousBalance + monthIncome;

  // Auto-sincroniza o saldo estático da carteira no banco caso divergente do saldo real
  if (wallet.id && wallet.walletType !== "CREDIT_CARD" && wallet.walletType !== "TICKET" && Number(wallet.currentBalance || 0) !== currentRealBalance) {
    prisma.wallet.update({
      where: { id: wallet.id },
      data: { currentBalance: currentRealBalance }
    }).catch(() => {});
  }

  return {
    initialBalance: baseInitial,
    carryoverBalance: previousBalance,
    previousBalance,
    totalAvailable,
    monthIncome,
    monthExpense,
    finalBalance,
    currentRealBalance,
    totalEntradasHoje,
    totalSaidasHoje,
  };
}

export async function addCapitalInjectionAction(input: {
  walletId: string;
  originType: "SALARIO" | "RECARGA" | "FREELANCE" | "INVESTIMENTO" | "APORTE" | "ROLLOVER";
  amount: number;
  month: number;
  year: number;
  customDescription?: string;
}) {
  const userId = await requireActiveUserId();
  const wallet = await prisma.wallet.findFirst({
    where: { id: input.walletId, userId }
  });
  if (!wallet) throw new Error("Carteira não encontrada ou não autorizada.");

  const originLabels: Record<string, string> = {
    SALARIO: "[Salário]",
    RECARGA: "[Recarga de Saldo]",
    FREELANCE: "[Renda Extra]",
    INVESTIMENTO: "[Investimento]",
    APORTE: "[Aporte Direto]",
    ROLLOVER: "[Saldo Anterior]",
  };

  const tag = originLabels[input.originType] || "[Injeção]";
  const desc = input.customDescription
    ? `${tag} ${input.customDescription}`
    : `${tag} Injeção de Capital`;

  const date = new Date(Date.UTC(input.year, input.month - 1, 1, 12, 0, 0));

  const transaction = await prisma.transaction.create({
    data: {
      userId,
      walletId: input.walletId,
      description: desc,
      type: "INCOME",
      amount: input.amount,
      date,
      source: `INJECTION_${input.originType}`,
    },
  });

  revalidatePath("/despesas");
  revalidatePath("/cartoes");
  revalidatePath("/ticket");
  revalidatePath("/dashboard");

  return transaction;
}

function safeIsoDate(d: any): string {
  if (!d) return new Date().toISOString().split("T")[0];
  try {
    const dt = new Date(d);
    if (isNaN(dt.getTime())) return new Date().toISOString().split("T")[0];
    return dt.toISOString().split("T")[0];
  } catch (e) {
    return new Date().toISOString().split("T")[0];
  }
}

export async function ensureRecurringExpensesForMonth(
  _targetMonth: number,
  _targetYear: number,
  _walletId?: string
) {
  // Desativado: Duplicação de despesas é estritamente pontual (+1 mês apenas)
  // sob demanda explícita do usuário (clone único P2P), sem cron job ou auto-replicação contínua.
  return;
}

export async function getCardDataById(id: string, month?: number, year?: number) {
  try {
    const userId = await getActiveUserId();
    if (!userId) {
      return null;
    }

    const wallet = await prisma.wallet.findFirst({
      where: { id, userId }
    });

    if (!wallet) {
      return null;
    }

    const targetMonth = month || (new Date().getMonth() + 1);
    const targetYear  = year || new Date().getFullYear();

    // Garantir que as despesas recorrentes ativas já existam geradas para este mês na carteira
    await ensureRecurringExpensesForMonth(targetMonth, targetYear, wallet.id);

    const allTransactions = await prisma.transaction.findMany({
      where: {
        walletId: wallet.id,
        wallet: { userId },
        deletedAt: null,
        source: { not: "RECURRING_PROJECTION" }
      },
      include: { category: true },
      orderBy: { date: "asc" }
    });

    // Auditoria de Saldo Inicial: Garante que existas uma transação formal de Abertura de Saldo se initialBalance > 0
    if (Number(wallet.initialBalance || 0) > 0) {
      const hasOpeningTx = allTransactions.some(
        (t) => t.type === "INCOME" && (t.description?.includes("Saldo Inicial") || t.description?.includes("Abertura"))
      );

      if (!hasOpeningTx) {
        let category = await prisma.category.findFirst({
          where: { name: "Saldo Inicial / Abertura" },
        });
        if (!category) {
          category = await prisma.category.create({
            data: { name: "Saldo Inicial / Abertura", color: "#10B981" },
          });
        }
        const newOpeningTx = await prisma.transaction.create({
          data: {
            userId: wallet.userId || userId,
            walletId: wallet.id,
            description: "Saldo Inicial de Abertura",
            amount: wallet.initialBalance,
            type: "INCOME",
            status: "COMPLETED",
            categoryId: category.id,
            date: (wallet as any).createdAt || new Date("2026-10-01T12:00:00Z"),
          },
          include: { category: true },
        });
        allTransactions.unshift(newOpeningTx);
      }
    }

    const purchases = allTransactions.filter(t => t.type === "EXPENSE");
    const injections = allTransactions.filter(t => t.type === "INCOME");

    let balanceInfo = null;
    try {
      if (month && year) {
        balanceInfo = await calculateAccountBalance(wallet.id, month, year);
      } else {
        const now = new Date();
        balanceInfo = await calculateAccountBalance(wallet.id, now.getUTCMonth() + 1, now.getUTCFullYear());
      }
    } catch (calcErr) {
      console.error("Erro ao calcular saldo em getCardDataById:", calcErr);
    }

    const dueDateInfo = getInvoiceDueDateInfo(
      (wallet as any).diaFechamento ?? 1,
      wallet.vencimento ?? 10,
      targetMonth,
      targetYear
    );

    const paidRecord = await (prisma as any).invoicePayment.findFirst({
      where: {
        walletId: wallet.id,
        month: targetMonth,
        year: targetYear,
      }
    });

    const allPaidInvoices = await (prisma as any).invoicePayment.findMany({
      where: { walletId: wallet.id }
    });
    const totalPaidAmount = allPaidInvoices.reduce((s: number, p: any) => s + Number(p.amount), 0);

    const currentInvoicePurchases = wallet.walletType === "CREDIT_CARD"
      ? purchases.filter(p =>
          isTransactionInInvoice(p, targetMonth, targetYear, (wallet as any).diaFechamento ?? 1, wallet.vencimento ?? 10)
        )
      : [];
    const hasPendingPurchases = currentInvoicePurchases.some(
      p => p.status === "PENDING" || (p.status !== "COMPLETED" && p.status !== "PAID" && p.status !== "pago" && p.status !== "confirmado")
    );
    const isPaid = !!paidRecord || (currentInvoicePurchases.length > 0 && !hasPendingPurchases);

    return {
      walletId: wallet.id,
      title: wallet.title || "Conta sem nome",
      bankName: wallet.bankName || wallet.title || "Banco",
      walletType: wallet.walletType || "CONTA_CORRENTE",
      holder: (wallet as any).holder || "",
      agencia: wallet.agencia || "",
      conta: wallet.conta || "",
      vencimento: wallet.vencimento ?? 10,
      diaFechamento: (wallet as any).diaFechamento ?? 1,
      melhorDiaCompra: (wallet as any).diaFechamento ? ((wallet as any).diaFechamento % 31) + 1 : 2,
      initialBalance: Number(wallet.initialBalance || 0),
      creditLimit: Number(wallet.creditLimit || 0),
      totalPaidAmount,
      vencimentoStr:    dueDateInfo.dateStr,
      isPast:           dueDateInfo.isPast,
      billingMonth:     dueDateInfo.billingMonth,
      billingYear:      dueDateInfo.billingYear,
      isPaid,
      paidAmount:       paidRecord ? Number(paidRecord.amount) : 0,
      paidAt:           paidRecord?.paidAt ? safeIsoDate(paidRecord.paidAt) : null,
      allPaidInvoices:  allPaidInvoices.map((p: any) => ({
        month: p.month,
        year: p.year,
        amount: Number(p.amount),
        paidAt: p.paidAt ? safeIsoDate(p.paidAt) : null
      })),
      balanceInfo,
      purchases: purchases.map(p => {
        const invDue = wallet.walletType === "CREDIT_CARD"
          ? getTransactionInvoiceDueDate(p, (wallet as any).diaFechamento ?? 1, wallet.vencimento ?? 10)
          : null;
        const isEstorno = isTransactionEstorno(p);
        return {
          id: p.id,
          type: (p.installmentsCount && p.installmentsCount > 1) ? ("parcelado" as const) : ("vista" as const),
          description: p.description || "Lançamento",
          category: p.category?.name || "Outros",
          amount: Number(p.amount || 0),
          installmentsCount: p.installmentsCount || undefined,
          currentInstallment: (p as any).currentInstallment || undefined,
          installmentGroupId: (p as any).installmentGroupId || undefined,
          tags: (p as any).tags || undefined,
          isRecurring: Boolean((p as any).isRecurring),
          recurringDay: (p as any).recurringDay || undefined,
          date: safeIsoDate(p.date),
          competenceDate: safeIsoDate((p as any).competenceDate || (invDue ? invDue : p.date)),
          competenceMonth: invDue ? invComp(invDue).month : ((p as any).competenceMonth || ((p as any).competenceDate ? new Date((p as any).competenceDate).getUTCMonth() + 1 : undefined)),
          competenceYear: invDue ? invComp(invDue).year : ((p as any).competenceYear || ((p as any).competenceDate ? new Date((p as any).competenceDate).getUTCFullYear() : undefined)),
          purchaseDate: safeIsoDate((p as any).purchaseDate || (p as any).competenceDate || p.date),
          paymentDate: (p as any).paymentDate ? safeIsoDate((p as any).paymentDate) : null,
          dueDate: (p as any).dueDate ? safeIsoDate((p as any).dueDate) : (invDue ? safeIsoDate(invDue) : null),
          status: p.status || "COMPLETED",
          paymentMethod: (p as any).paymentMethod || null,
          isEstorno,
          tipo: isEstorno ? "ESTORNO" : "DESPESA",
        };
      }),
      injections: injections.map(i => ({
        id: i.id,
        description: i.description || "Injeção",
        category: i.category?.name || "Injeção de Capital",
        amount: Number(i.amount || 0),
        date: safeIsoDate(i.date),
        source: i.source,
        tags: (i as any).tags || undefined,
        competenceDate: safeIsoDate((i as any).competenceDate || i.date),
        competenceMonth: (i as any).competenceMonth || ((i as any).competenceDate ? new Date((i as any).competenceDate).getUTCMonth() + 1 : undefined),
        competenceYear: (i as any).competenceYear || ((i as any).competenceDate ? new Date((i as any).competenceDate).getUTCFullYear() : undefined),
        purchaseDate: safeIsoDate((i as any).purchaseDate || (i as any).competenceDate || i.date),
        paymentDate: (i as any).paymentDate ? safeIsoDate((i as any).paymentDate) : null
      })),
      allTransactions: allTransactions.map(t => {
        const invDue = wallet.walletType === "CREDIT_CARD" && t.type === "EXPENSE"
          ? getTransactionInvoiceDueDate(t, (wallet as any).diaFechamento ?? 1, wallet.vencimento ?? 10)
          : null;
        const isEstorno = isTransactionEstorno(t);
        return {
          id: t.id,
          type: t.type,
          description: t.description || "Transação",
          category: t.category?.name || (t.type === "INCOME" ? "Injeção de Capital" : "Outros"),
          amount: Number(t.amount || 0),
          status: t.status || "COMPLETED",
          installmentsCount: t.installmentsCount || undefined,
          currentInstallment: (t as any).currentInstallment || undefined,
          installmentGroupId: (t as any).installmentGroupId || undefined,
          tags: (t as any).tags || undefined,
          isRecurring: Boolean((t as any).isRecurring),
          recurringDay: (t as any).recurringDay || undefined,
          date: safeIsoDate(t.date),
          competenceDate: safeIsoDate((t as any).competenceDate || (invDue ? invDue : t.date)),
          competenceMonth: invDue ? invComp(invDue).month : ((t as any).competenceMonth || ((t as any).competenceDate ? new Date((t as any).competenceDate).getUTCMonth() + 1 : undefined)),
          competenceYear: invDue ? invComp(invDue).year : ((t as any).competenceYear || ((t as any).competenceDate ? new Date((t as any).competenceDate).getUTCFullYear() : undefined)),
          purchaseDate: safeIsoDate((t as any).purchaseDate || (t as any).competenceDate || t.date),
          paymentDate: (t as any).paymentDate ? safeIsoDate((t as any).paymentDate) : null,
          dueDate: (t as any).dueDate ? safeIsoDate((t as any).dueDate) : (invDue ? safeIsoDate(invDue) : null),
          paymentMethod: (t as any).paymentMethod || null,
          source: t.source,
          isEstorno,
          tipo: isEstorno ? "ESTORNO" : (t.type === "INCOME" ? "RECEITA" : "DESPESA"),
        };
      }),
    };
  } catch (err) {
    console.error("Erro interno em getCardDataById:", err);
    return null;
  }
}

export async function getBankAccountDataById(id: string, month?: number, year?: number) {
  try {
    const userId = await getActiveUserId();
    if (!userId) {
      return null;
    }

    const wallet = await prisma.wallet.findFirst({
      where: { id, userId },
      include: {
        user: { select: { name: true, email: true } },
      },
    });

    if (!wallet) {
      return null;
    }

    const targetYear = year || new Date().getFullYear();
    const targetMonth = month || (new Date().getMonth() + 1);

    // Sincroniza e garante integridade do saldo real da conta
    const currentRealBalance = await syncBankAccountBalance(wallet.id);

    const fromPeriod = new Date(Date.UTC(targetYear, targetMonth - 1, 1, 0, 0, 0));
    const toPeriod = new Date(Date.UTC(targetYear, targetMonth, 0, 23, 59, 59, 999));

    const fromYear = new Date(Date.UTC(targetYear, 0, 1, 0, 0, 0));
    const toYear = new Date(Date.UTC(targetYear, 11, 31, 23, 59, 59, 999));

    const allTransactions = await prisma.transaction.findMany({
      where: {
        walletId: wallet.id,
        wallet: { userId },
        deletedAt: null,
        source: { not: "RECURRING_PROJECTION" },
      },
      include: {
        category: { select: { id: true, name: true, color: true } },
      },
      orderBy: [
        { date: "desc" },
        { paymentDate: "desc" },
      ],
    });

    // 1. Busca registros de auditoria persistentes de ajuste manual de saldo
    const auditLogs = await prisma.auditLog.findMany({
      where: {
        action: "BALANCE_ADJUSTMENT",
        details: { contains: wallet.id },
      },
      orderBy: { createdAt: "desc" },
    });

    const parsedAuditLogs = auditLogs
      .map((log) => {
        try {
          const details = JSON.parse(log.details || "{}");
          const dt = new Date(details.data || log.createdAt);
          return {
            id: log.id,
            sourceType: "AUDIT_LOG" as const,
            data: dt.toISOString(),
            rawDate: dt.toISOString().split("T")[0],
            ano: dt.getFullYear(),
            saldoAnterior: Number(details.saldoAnterior ?? 0),
            novoSaldo: Number(details.novoSaldo ?? 0),
            diff: Number(details.diff ?? 0),
            motivo: details.motivo || "Ajuste manual de conferência",
          };
        } catch {
          return null;
        }
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    // 2. Busca registros históricos de ajuste vindos de transações (ex: "Ajuste para saldo real (R$ 400,00)")
    const txAdjustments = allTransactions
      .filter((t) => {
        const desc = (t.description || "").toLowerCase();
        const tags = (t.tags || "").toLowerCase();
        return (
          tags.includes("ajuste_saldo") ||
          tags.includes("abertura") ||
          desc.includes("ajuste para saldo real") ||
          desc.includes("ajuste de saldo") ||
          desc.includes("saldo inicial")
        );
      })
      .map((t) => {
        const dt = new Date(t.date);
        const desc = t.description || "";
        const amt = Number(t.amount || 0);
        const isEntrada = t.type === "INCOME";
        const diff = isEntrada ? amt : -amt;

        const match = desc.match(/saldo real \((?:R\$\s*)?([0-9.,]+)\)/i);
        let novoSaldo = amt;
        if (match) {
          const cleanNum = match[1].replace(/\./g, "").replace(",", ".");
          const parsedNum = parseFloat(cleanNum);
          if (!isNaN(parsedNum)) {
            novoSaldo = parsedNum;
          }
        }
        const saldoAnterior = Math.round((novoSaldo - diff) * 100) / 100;

        return {
          id: t.id,
          sourceType: "TRANSACTION" as const,
          data: dt.toISOString(),
          rawDate: dt.toISOString().split("T")[0],
          ano: dt.getFullYear(),
          saldoAnterior,
          novoSaldo,
          diff,
          motivo: t.description || "Ajuste manual de conferência",
        };
      });

    // Combina ambos preferindo transações reais sobre audit logs de mesmo dia e saldo
    const allAdjustmentsMap = new Map<string, any>();
    for (const a of txAdjustments) {
      const key = `${a.data.split("T")[0]}-${Math.round(a.novoSaldo * 100)}`;
      allAdjustmentsMap.set(key, a);
    }
    for (const a of parsedAuditLogs) {
      const key = `${a.data.split("T")[0]}-${Math.round(a.novoSaldo * 100)}`;
      if (!allAdjustmentsMap.has(key)) {
        allAdjustmentsMap.set(key, a);
      }
    }

    const allAdjustments = Array.from(allAdjustmentsMap.values()).sort(
      (a, b) => new Date(b.data).getTime() - new Date(a.data).getTime()
    );

    const yearAdjustments = allAdjustments.filter((a) => a.ano === targetYear);

    const otherAccounts = await prisma.wallet.findMany({
      where: {
        userId,
        id: { not: wallet.id },
        walletType: { in: ["CONTA_CORRENTE", "Conta Corrente", "DEBITO", "CONTA", "POUPANCA", "CARTEIRA"] },
      },
      select: { id: true, title: true, bankName: true, currentBalance: true, walletType: true },
      orderBy: { title: "asc" },
    });

    return {
      wallet: {
        id: wallet.id,
        nome: wallet.title || wallet.bankName || "Conta Bancária",
        title: wallet.title || "Conta sem nome",
        bankName: wallet.bankName || wallet.title || "Banco",
        walletType: wallet.walletType || "CONTA_CORRENTE",
        titular: (wallet as any).holder || wallet.user?.name || "Titular",
        holder: (wallet as any).holder || wallet.user?.name || "Titular",
        saldo: currentRealBalance,
        currentRealBalance,
      },
      anoSelecionado: targetYear,
      anosDisponiveis: [targetYear - 1, targetYear, targetYear + 1],
      ajustes: yearAdjustments,
      todosAjustes: allAdjustments,
      otherAccounts: otherAccounts.map((w) => ({
        id: w.id,
        title: w.title,
        bankName: w.bankName || w.title,
        balance: Number(w.currentBalance || 0),
        walletType: w.walletType,
      })),
    };
  } catch (err) {
    console.error("Erro interno em getBankAccountDataById:", err);
    return null;
  }
}

export async function deleteBankAccountMovementAction(transactionId: string) {
  return await deleteCardPurchase(transactionId);
}

export async function updateBankAccountAdjustmentAction(input: {
  id: string;
  sourceType?: "TRANSACTION" | "AUDIT_LOG";
  dateStr: string;
  novoSaldo: number;
  motivo?: string;
}) {
  try {
    const userId = await requireActiveUserId();
    const newAmount = Number(input.novoSaldo);
    if (isNaN(newAmount)) {
      return { success: false, error: "Valor de saldo inválido." };
    }

    const [y, m, d] = input.dateStr.split("-").map(Number);
    const newDate = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));

    // 1. Tenta encontrar a transação correspondente
    const tx = await prisma.transaction.findFirst({
      where: { id: input.id },
      include: { wallet: true },
    });

    if (tx && tx.wallet) {
      if (tx.wallet.userId !== userId && tx.userId !== userId) {
        return { success: false, error: "Não autorizado." };
      }

      const desc = (tx.description || "").toLowerCase();
      const isOpening = desc.includes("saldo inicial") || desc.includes("abertura");

      if (isOpening) {
        await prisma.transaction.update({
          where: { id: tx.id },
          data: {
            amount: newAmount,
            date: newDate,
            paymentDate: newDate,
            purchaseDate: newDate,
            competenceDate: newDate,
            competenceMonth: m,
            competenceYear: y,
            description: input.motivo?.trim() || tx.description || "Saldo Inicial de Abertura",
          },
        });

        await prisma.wallet.update({
          where: { id: tx.wallet.id },
          data: { initialBalance: newAmount },
        });
      } else {
        await prisma.transaction.update({
          where: { id: tx.id },
          data: {
            amount: newAmount,
            date: newDate,
            paymentDate: newDate,
            purchaseDate: newDate,
            competenceDate: newDate,
            competenceMonth: m,
            competenceYear: y,
            description: input.motivo?.trim() || tx.description,
          },
        });
      }

      await syncBankAccountBalance(tx.wallet.id);

      revalidatePath(`/contas/${tx.wallet.id}`);
      revalidatePath("/contas");
      revalidatePath("/dashboard");

      return { success: true };
    }

    // 2. Se for um AuditLog
    const auditLog = await prisma.auditLog.findUnique({
      where: { id: input.id },
    });

    if (auditLog) {
      let details: any = {};
      try {
        details = JSON.parse(auditLog.details || "{}");
      } catch {}

      const walletId = details.walletId;
      details.data = newDate.toISOString();
      details.novoSaldo = newAmount;
      if (input.motivo) details.motivo = input.motivo.trim();
      details.diff = Math.round((newAmount - Number(details.saldoAnterior ?? 0)) * 100) / 100;

      await prisma.auditLog.update({
        where: { id: auditLog.id },
        data: { details: JSON.stringify(details) },
      });

      if (walletId) {
        const openingTx = await prisma.transaction.findFirst({
          where: {
            walletId,
            type: "INCOME",
            deletedAt: null,
            OR: [
              { description: { contains: "saldo inicial", mode: "insensitive" } },
              { description: { contains: "abertura", mode: "insensitive" } },
            ],
          },
        });
        if (openingTx) {
          await prisma.transaction.update({
            where: { id: openingTx.id },
            data: {
              amount: newAmount,
              date: newDate,
              paymentDate: newDate,
              competenceDate: newDate,
              competenceMonth: m,
              competenceYear: y,
            },
          });
        }

        await prisma.wallet.update({
          where: { id: walletId },
          data: { initialBalance: newAmount },
        });

        await syncBankAccountBalance(walletId);

        revalidatePath(`/contas/${walletId}`);
        revalidatePath("/contas");
        revalidatePath("/dashboard");
      }

      return { success: true };
    }

    return { success: false, error: "Registro de ajuste não encontrado." };
  } catch (error: any) {
    console.error("Erro ao atualizar ajuste de saldo:", error);
    return { success: false, error: error?.message || "Erro interno ao atualizar ajuste." };
  }
}

async function applyExactWalletBalanceSilently(walletId: string, targetBalance: number) {
  const target = Math.round(Number(targetBalance) * 100) / 100;
  const wallet = await prisma.wallet.findUnique({
    where: { id: walletId },
    select: { id: true, initialBalance: true, walletType: true },
  });
  if (!wallet || wallet.walletType === "CREDIT_CARD") return;

  const currentAfter = await syncBankAccountBalance(walletId);
  const delta = Math.round((target - currentAfter) * 100) / 100;
  if (delta === 0) return;

  const openingTx = await prisma.transaction.findFirst({
    where: {
      walletId,
      type: "INCOME",
      deletedAt: null,
      status: "COMPLETED",
      OR: [
        { description: { contains: "saldo inicial", mode: "insensitive" } },
        { description: { contains: "abertura", mode: "insensitive" } },
        { tags: { contains: "abertura", mode: "insensitive" } },
      ],
    },
  });

  if (openingTx) {
    const newOpeningAmt = Math.round((Number(openingTx.amount || 0) + delta) * 100) / 100;
    await prisma.transaction.update({
      where: { id: openingTx.id },
      data: { amount: newOpeningAmt },
    });
  } else {
    const newInitial = Math.round((Number(wallet.initialBalance || 0) + delta) * 100) / 100;
    await prisma.wallet.update({
      where: { id: walletId },
      data: { initialBalance: newInitial },
    });
  }

  await syncBankAccountBalance(walletId);
}

export async function deleteBankAccountAdjustmentAction(
  id: string,
  options?: {
    revertBalance?: boolean;
    saldoAnterior?: number;
    diff?: number;
  }
) {
  try {
    const userId = await requireActiveUserId();
    const shouldRevertBalance = options?.revertBalance !== false;

    // 1. Tenta encontrar a transação
    const tx = await prisma.transaction.findFirst({
      where: { id },
      include: { wallet: true },
    });

    if (tx && tx.wallet) {
      if (tx.wallet.userId !== userId && tx.userId !== userId) {
        return { success: false, error: "Não autorizado." };
      }

      const walletId = tx.wallet.id;
      const balanceBefore = await syncBankAccountBalance(walletId);
      const desc = (tx.description || "").toLowerCase();
      const isOpening = desc.includes("saldo inicial") || desc.includes("abertura");

      await prisma.transaction.update({
        where: { id: tx.id },
        data: { deletedAt: new Date() },
      });

      // Remove também eventual AuditLog duplicado do mesmo dia/saldo para não reaparecer no histórico
      try {
        const txDateStr = new Date(tx.date).toISOString().split("T")[0];
        const matchingLogs = await prisma.auditLog.findMany({
          where: {
            action: "BALANCE_ADJUSTMENT",
            details: { contains: walletId },
          },
        });
        for (const log of matchingLogs) {
          try {
            const parsed = JSON.parse(log.details || "{}");
            const logDateStr = new Date(parsed.data || log.createdAt).toISOString().split("T")[0];
            if (logDateStr === txDateStr && Math.abs(Number(parsed.diff || 0)) === Math.abs(Number(tx.amount || 0))) {
              await prisma.auditLog.delete({ where: { id: log.id } });
            }
          } catch {}
        }
      } catch {}

      if (shouldRevertBalance) {
        if (isOpening) {
          await prisma.wallet.update({
            where: { id: walletId },
            data: { initialBalance: 0 },
          });
        }
        await syncBankAccountBalance(walletId);
      } else {
        // Mantém o saldo atual intacto mesmo após apagar a linha do extrato
        await applyExactWalletBalanceSilently(walletId, balanceBefore);
      }

      revalidatePath(`/contas/${walletId}`);
      revalidatePath("/contas");
      revalidatePath("/dashboard");

      return { success: true, revertedBalance: shouldRevertBalance };
    }

    // 2. Se for um AuditLog
    const auditLog = await prisma.auditLog.findUnique({
      where: { id },
    });

    if (auditLog) {
      let details: any = {};
      try {
        details = JSON.parse(auditLog.details || "{}");
      } catch {}

      const walletId = details.walletId;

      if (walletId) {
        const walletCheck = await prisma.wallet.findFirst({
          where: { id: walletId, userId },
          select: { id: true },
        });
        if (!walletCheck) {
          return { success: false, error: "Não autorizado." };
        }
      }

      await prisma.auditLog.delete({
        where: { id: auditLog.id },
      });

      if (walletId) {
        if (shouldRevertBalance) {
          const currentBefore = await syncBankAccountBalance(walletId);
          const targetPreviousBalance =
            options?.saldoAnterior !== undefined && Number.isFinite(Number(options.saldoAnterior))
              ? Number(options.saldoAnterior)
              : details.saldoAnterior !== undefined && Number.isFinite(Number(details.saldoAnterior))
              ? Number(details.saldoAnterior)
              : Math.round((currentBefore - Number(options?.diff ?? details.diff ?? 0)) * 100) / 100;

          await applyExactWalletBalanceSilently(walletId, targetPreviousBalance);
        }
        // Quando shouldRevertBalance === false, apenas apaga o registro do histórico e preserva o saldo atual intacto

        revalidatePath(`/contas/${walletId}`);
        revalidatePath("/contas");
        revalidatePath("/dashboard");
      }

      return { success: true, revertedBalance: shouldRevertBalance };
    }

    return { success: false, error: "Registro de ajuste não encontrado." };
  } catch (error: any) {
    console.error("Erro ao excluir ajuste de saldo:", error);
    return { success: false, error: error?.message || "Erro interno ao excluir ajuste." };
  }
}

export async function deleteBatchBankAccountAdjustmentsAction(
  walletId: string,
  items: Array<{ id: string; diff?: number }>,
  options: { revertBalance: boolean }
) {
  try {
    const userId = await requireActiveUserId();
    if (!walletId || !Array.isArray(items) || items.length === 0) {
      return { success: false, error: "Nenhum lançamento selecionado." };
    }

    const wallet = await prisma.wallet.findFirst({
      where: { id: walletId, userId },
      select: { id: true },
    });
    if (!wallet) {
      return { success: false, error: "Conta não encontrada ou não autorizada." };
    }

    const shouldRevertBalance = Boolean(options?.revertBalance);
    const balanceBefore = await syncBankAccountBalance(walletId);

    const uniqueIds = Array.from(new Set(items.map((i) => i.id).filter(Boolean)));
    const diffById = new Map(items.map((i) => [i.id, Number(i.diff || 0)]));

    let deletedCount = 0;
    let auditOnlyDiffSum = 0;
    let resetOpeningBalance = false;

    const matchingLogsCache = await prisma.auditLog.findMany({
      where: {
        action: "BALANCE_ADJUSTMENT",
        details: { contains: walletId },
      },
    });
    const deletedLogIds = new Set<string>();

    for (const id of uniqueIds) {
      const tx = await prisma.transaction.findFirst({
        where: { id, walletId },
      });

      if (tx) {
        const desc = (tx.description || "").toLowerCase();
        if (desc.includes("saldo inicial") || desc.includes("abertura")) {
          resetOpeningBalance = true;
        }

        await prisma.transaction.update({
          where: { id: tx.id },
          data: { deletedAt: new Date() },
        });
        deletedCount += 1;

        // Remove também eventual AuditLog espelhado para não reaparecer na lista
        try {
          const txDateStr = new Date(tx.date).toISOString().split("T")[0];
          for (const log of matchingLogsCache) {
            if (deletedLogIds.has(log.id)) continue;
            try {
              const parsed = JSON.parse(log.details || "{}");
              const logDateStr = new Date(parsed.data || log.createdAt).toISOString().split("T")[0];
              if (logDateStr === txDateStr && Math.abs(Number(parsed.diff || 0)) === Math.abs(Number(tx.amount || 0))) {
                await prisma.auditLog.delete({ where: { id: log.id } });
                deletedLogIds.add(log.id);
              }
            } catch {}
          }
        } catch {}
        continue;
      }

      // Caso contrário, tenta excluir como AuditLog
      const auditLog = await prisma.auditLog.findUnique({ where: { id } });
      if (auditLog && !deletedLogIds.has(auditLog.id)) {
        let details: any = {};
        try {
          details = JSON.parse(auditLog.details || "{}");
        } catch {}
        if (!details.walletId || details.walletId === walletId) {
          await prisma.auditLog.delete({ where: { id: auditLog.id } });
          deletedLogIds.add(auditLog.id);
          deletedCount += 1;
          const itemDiff = Number.isFinite(diffById.get(id))
            ? Number(diffById.get(id))
            : Number(details.diff || 0);
          auditOnlyDiffSum += itemDiff;
        }
      }
    }

    if (shouldRevertBalance) {
      if (resetOpeningBalance) {
        await prisma.wallet.update({
          where: { id: walletId },
          data: { initialBalance: 0 },
        });
      }
      const syncedAfterTx = await syncBankAccountBalance(walletId);
      if (Math.abs(auditOnlyDiffSum) > 0.001) {
        const target = Math.round((syncedAfterTx - auditOnlyDiffSum) * 100) / 100;
        await applyExactWalletBalanceSilently(walletId, target);
      }
    } else {
      await applyExactWalletBalanceSilently(walletId, balanceBefore);
    }

    revalidatePath(`/contas/${walletId}`);
    revalidatePath("/contas");
    revalidatePath("/dashboard");

    return { success: true, deletedCount, revertedBalance: shouldRevertBalance };
  } catch (error: any) {
    console.error("Erro ao excluir ajustes em lote:", error);
    return { success: false, error: error?.message || "Erro interno ao excluir lançamentos em lote." };
  }
}

export async function getAllWalletsSimple() {
  const userId = await getActiveUserId();

  const wallets = await prisma.wallet.findMany({
    where: {
      userId,
      walletType: { in: ["CREDIT_CARD", "TICKET", "CONTA_CORRENTE"] }
    },
    orderBy: { title: "asc" }
  });

  return wallets.map(w => ({
    id: w.id,
    title: w.title,
    bankName: w.bankName || w.title,
    walletType: w.walletType,
    diaFechamento: w.diaFechamento ?? 1,
    diaVencimento: w.vencimento ?? 10
  }));
}

export async function saveCardLimit(walletId: string, limit: number) {
  const userId = await requireActiveUserId();
  const res = await prisma.wallet.updateMany({
    where: { id: walletId, userId },
    data: { creditLimit: limit }
  });
  if (res.count === 0) throw new Error("Cartão não encontrado ou não autorizado.");
  revalidatePath("/cartoes");
  revalidatePath("/despesas");
}

export async function saveCardDates(walletId: string, diaFechamento: number, diaVencimento: number) {
  const userId = await requireActiveUserId();
  const res = await prisma.wallet.updateMany({
    where: { id: walletId, userId },
    data: {
      diaFechamento: Number(diaFechamento) || 1,
      vencimento: Number(diaVencimento) || 10,
    } as any,
  });
  if (res.count === 0) throw new Error("Cartão não encontrado ou não autorizado.");
  revalidatePath("/cartoes");
  revalidatePath("/despesas");
  revalidatePath(`/cartoes/${walletId}`);
}

function parseInputDate(dateStr: string): Date {
  if (!dateStr) return new Date();
  if (dateStr.includes("-")) {
    const parts = dateStr.split("-");
    return new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12, 0, 0));
  } else if (dateStr.includes("/")) {
    const parts = dateStr.split("/");
    return new Date(Date.UTC(Number(parts[2]), Number(parts[1]) - 1, Number(parts[0]), 12, 0, 0));
  }
  return new Date(dateStr);
}

function addMonthsUTC(baseDate: Date, monthsToAdd: number): Date {
  const year = baseDate.getUTCFullYear();
  const month = baseDate.getUTCMonth();
  const day = baseDate.getUTCDate();
  const daysInTargetMonth = new Date(Date.UTC(year, month + monthsToAdd + 1, 0)).getUTCDate();
  const targetDay = Math.min(day, daysInTargetMonth);
  return new Date(Date.UTC(year, month + monthsToAdd, targetDay, 12, 0, 0));
}

function extractTags(description: string, explicitTags?: string): string | null {
  if (explicitTags && explicitTags.trim()) {
    return explicitTags.trim();
  }
  const extracted = description.match(/#[\wáàâãéèêíïóôõöúçñ\-_]+/gi);
  if (extracted && extracted.length > 0) {
    return Array.from(new Set(extracted)).join(",");
  }
  return null;
}

export async function createCardPurchase(
  walletId: string,
  description: string,
  category: string,
  amount: number,
  installmentsCount: number | undefined,
  dateStr: string,
  tags?: string,
  isRecurring?: boolean,
  recurringDay?: number,
  competenceDateStr?: string,
  paymentDateStr?: string,
  purchaseDateStr?: string,
  status: string = "PENDING",
  paymentMethod?: string,
  dueDateStr?: string,
  isEstorno?: boolean
) {
  let dbCategory = await prisma.category.findFirst({
    where: { name: { equals: category, mode: "insensitive" } }
  }) || await prisma.category.findFirst({
    where: { name: category }
  });
  if (!dbCategory) {
    dbCategory = await prisma.category.create({
      data: {
        name: category,
        color: getCategoryColor(category)
      }
    });
  }

  const userId = await getActiveUserId();
  const isEstornoTx = Boolean(isEstorno || isTransactionEstorno({ tags, description }));
  let finalTags = extractTags(description, tags) || "";
  if (isEstornoTx && !finalTags.toLowerCase().includes("estorno")) {
    finalTags = finalTags ? `${finalTags} #estorno` : "#estorno";
  }
  const source = isEstornoTx ? "ESTORNO" : "MANUAL";
  
  // Data em que a compra/despesa foi realizada
  const purchaseDate = purchaseDateStr ? parseInputDate(purchaseDateStr) : parseInputDate(dateStr);
  
  const targetWallet = await prisma.wallet.findUnique({
    where: { id: walletId },
    select: { walletType: true, diaFechamento: true, vencimento: true }
  });
  const isCredit = targetWallet?.walletType === "CREDIT_CARD";
  const diaFechamento = targetWallet?.diaFechamento || 1;
  const diaVencimento = targetWallet?.vencimento || 10;
  const initialInvoiceDue = isCredit
    ? getFaturaVencimento(purchaseDate, diaFechamento, diaVencimento)
    : (dueDateStr ? parseInputDate(dueDateStr) : parseInputDate(dateStr));

  const isPending = status === "PENDING";
  const dueDate = isPending ? (isCredit ? initialInvoiceDue : (dueDateStr ? parseInputDate(dueDateStr) : parseInputDate(dateStr))) : (isCredit ? initialInvoiceDue : (dueDateStr ? parseInputDate(dueDateStr) : null));
  // Data de vencimento / liquidação do pagamento
  const paymentDate = isPending ? null : (paymentDateStr ? parseInputDate(paymentDateStr) : (isCredit ? initialInvoiceDue : purchaseDate));

  let competenceDate: Date = isCredit ? initialInvoiceDue : purchaseDate;
  if (!isCredit && competenceDateStr) {
    const compParts = competenceDateStr.split("-");
    competenceDate = new Date(Date.UTC(Number(compParts[0]), Number(compParts[1]) - 1, Number(compParts[2] || 1), 12, 0, 0));
  } else if (!isCredit && dueDate) {
    competenceDate = dueDate;
  }

  const numInstallments = installmentsCount && installmentsCount > 1 ? installmentsCount : 1;
  let createdTxId: string | undefined;

  if (numInstallments > 1) {
    const groupId = crypto.randomUUID();
    const cleanDesc = description.replace(/\s*\(\d+\/\d+\)$/, "").trim();
    const baseInstallment = Math.floor((amount / numInstallments) * 100) / 100;
    const remainder = Math.round((amount - baseInstallment * numInstallments) * 100) / 100;

    const transactionsData = [];
    for (let i = 1; i <= numInstallments; i++) {
      let instDueDate: Date;
      let instCompMonth: number;
      let instCompYear: number;

      if (isCredit) {
        instDueDate = new Date(initialInvoiceDue);
        instDueDate.setMonth(instDueDate.getMonth() + (i - 1));
        instCompMonth = instDueDate.getMonth() + 1;
        instCompYear = instDueDate.getFullYear();
      } else {
        const baseDate = paymentDate || purchaseDate;
        instDueDate = addMonthsUTC(dueDate || baseDate, i - 1);
        const instComp = addMonthsUTC(competenceDate, i - 1);
        instCompMonth = instComp.getUTCMonth() + 1;
        instCompYear = instComp.getUTCFullYear();
      }

      const instPurchaseDate = addMonthsUTC(purchaseDate, i - 1);
      const instPaymentDate = isPending ? null : (isCredit ? instDueDate : addMonthsUTC(paymentDate || purchaseDate, i - 1));
      const instAmount = i === 1 ? baseInstallment + remainder : baseInstallment;
      const instDesc = `${cleanDesc} (${i}/${numInstallments})`;

      transactionsData.push({
        walletId,
        categoryId: dbCategory.id,
        description: instDesc,
        type: "EXPENSE" as const,
        amount: instAmount,
        installmentsCount: numInstallments,
        currentInstallment: i,
        installmentGroupId: groupId,
        date: isCredit ? instDueDate : (instPaymentDate || instPurchaseDate),
        purchaseDate: instPurchaseDate,
        paymentDate: instPaymentDate,
        dueDate: isCredit ? instDueDate : (dueDate ? instDueDate : null),
        competenceDate: isCredit ? instDueDate : addMonthsUTC(competenceDate, i - 1),
        competenceMonth: instCompMonth,
        competenceYear: instCompYear,
        source: source,
        tags: finalTags,
        status: isPending ? "PENDING" : "COMPLETED",
        paymentMethod: (paymentMethod === "CARTAO_CREDITO" ? "CREDITO" : paymentMethod) || (isCredit ? "CREDITO" : "DEBITO"),
      });
    }

    await (prisma.transaction as any).createMany({
      data: transactionsData,
    });
  } else {
    const compMonth = isCredit ? initialInvoiceDue.getMonth() + 1 : (competenceDate.getUTCMonth() + 1);
    const compYear = isCredit ? initialInvoiceDue.getFullYear() : (competenceDate.getUTCFullYear());
    const finalDueDate = isCredit ? initialInvoiceDue : dueDate;
    const txDate = isCredit ? initialInvoiceDue : (isPending ? (dueDate || parseInputDate(dateStr)) : (paymentDate || purchaseDate));

    const newTx = await (prisma.transaction as any).create({
      data: {
        walletId,
        categoryId: dbCategory.id,
        description,
        type: "EXPENSE",
        amount,
        installmentsCount: 1,
        date: txDate,
        purchaseDate,
        paymentDate: isPending ? null : (isCredit ? initialInvoiceDue : (paymentDate || purchaseDate)),
        dueDate: finalDueDate,
        status: isPending ? "PENDING" : "COMPLETED",
        paymentMethod: (paymentMethod === "CARTAO_CREDITO" ? "CREDITO" : paymentMethod) || (isCredit ? "CREDITO" : "DEBITO"),
        competenceDate: isCredit ? initialInvoiceDue : competenceDate,
        competenceMonth: compMonth,
        competenceYear: compYear,
        source: source,
        tags: finalTags,
        isRecurring: !!isRecurring,
        recurringDay: isRecurring ? (finalDueDate ? finalDueDate.getUTCDate() : purchaseDate.getUTCDate()) : null
      }
    });
    createdTxId = newTx?.id;


    if (!isPending) {
      const targetW = await prisma.wallet.findUnique({ where: { id: walletId }, select: { walletType: true } });
      if (targetW && targetW.walletType !== "CREDIT_CARD") {
        await prisma.wallet.update({
          where: { id: walletId },
          data: { currentBalance: { decrement: amount } } as any
        });
      }

      await syncRecurringProjections(
        walletId,
        description,
        dbCategory.name,
        dbCategory.id,
        amount,
        paymentDate || purchaseDate,
        false,
        undefined,
        finalTags
      );
    }
  }

  revalidatePath("/cartoes");
  revalidatePath("/despesas");
  revalidatePath("/dashboard");

  return { success: true, id: createdTxId };
}

async function syncRecurringProjections(
  walletId: string,
  description: string,
  _categoryName?: string,
  _categoryId?: string,
  _amount?: number,
  _initialDate?: Date,
  _isRecurring?: boolean,
  _recurringDay?: number,
  _finalTags?: string | null,
  previousDescription?: string
) {
  const userId = await getActiveUserId();
  const cleanDescription = description.trim();

  // 1. Apagar quaisquer projeções futuras vinculadas a esta descrição
  await prisma.transaction.deleteMany({
    where: {
      walletId,
      description: { in: [cleanDescription, previousDescription].filter(Boolean) as string[] },
      source: "RECURRING_PROJECTION"
    }
  });

  // 2. Apagar do modelo Subscription
  await (prisma as any).subscription.deleteMany({
    where: {
      userId,
      OR: [
        { name: cleanDescription },
        { name: previousDescription || cleanDescription }
      ]
    }
  });

  // OBS: Projeção automática de meses futuros foi desativada.
  // Toda despesa criada ou editada é estritamente pontual (mês único).
}

export async function updateCardPurchase(
  id: string,
  walletId: string,
  description: string,
  category: string,
  amount: number,
  installmentsCount: number | undefined,
  dateStr: string,
  tags?: string,
  isRecurring?: boolean,
  _recurringDay?: number,
  competenceDateStr?: string,
  paymentDateStr?: string,
  purchaseDateStr?: string,
  status?: string,
  paymentMethod?: string,
  dueDateStr?: string,
  isEstorno?: boolean
) {
  const userId = await getActiveUserId();

  let dbCategory = await prisma.category.findFirst({
    where: { name: { equals: category, mode: "insensitive" } }
  }) || await prisma.category.findFirst({
    where: { name: category }
  });
  if (!dbCategory) {
    dbCategory = await prisma.category.create({
      data: {
        name: category,
        color: getCategoryColor(category)
      }
    });
  }

  const existingTx = await prisma.transaction.findUnique({ where: { id } });

  const isEstornoTx = isEstorno !== undefined
    ? Boolean(isEstorno)
    : isTransactionEstorno({
        tags: tags || (existingTx as any)?.tags,
        description: description || existingTx?.description,
        source: (existingTx as any)?.source,
      });

  let cleanDesc = description
    .replace(/^\[estorno\]\s*/i, "")
    .replace(/^estorno:\s*/i, "")
    .replace(/^estorno\s*-\s*/i, "")
    .trim();

  if (isEstornoTx && !cleanDesc.toLowerCase().startsWith("[estorno]")) {
    cleanDesc = `[Estorno] ${cleanDesc}`;
  }

  let finalTags = extractTags(cleanDesc, tags) || "";
  if (isEstornoTx) {
    if (!finalTags.toLowerCase().includes("estorno")) {
      finalTags = finalTags ? `${finalTags} #estorno` : "#estorno";
    }
  } else {
    finalTags = finalTags
      .replace(/#estorno/gi, "")
      .replace(/\bestorno\b/gi, "")
      .trim();
  }
  const source = isEstornoTx ? "ESTORNO" : (existingTx?.source === "ESTORNO" ? "MANUAL" : ((existingTx as any)?.source || "MANUAL"));

  const purchaseDate = purchaseDateStr ? parseInputDate(purchaseDateStr) : parseInputDate(dateStr);
  const isPending = status === "PENDING";
  const dueDate = isPending ? (dueDateStr ? parseInputDate(dueDateStr) : parseInputDate(dateStr)) : (dueDateStr ? parseInputDate(dueDateStr) : null);
  const paymentDate = isPending ? null : (paymentDateStr ? parseInputDate(paymentDateStr) : (purchaseDateStr ? parseInputDate(dateStr) : purchaseDate));

  let competenceDate: Date = purchaseDate;
  if (competenceDateStr) {
    const compParts = competenceDateStr.split("-");
    competenceDate = new Date(Date.UTC(Number(compParts[0]), Number(compParts[1]) - 1, Number(compParts[2] || 1)));
  } else if (dueDate) {
    competenceDate = dueDate;
  }

  const txDate = isPending ? (dueDate || parseInputDate(dateStr)) : (paymentDate || purchaseDate);

  await prisma.transaction.update({
    where: { id },
    data: {
      walletId,
      description: cleanDesc,
      categoryId: dbCategory.id,
      amount,
      installmentsCount,
      date: txDate,
      purchaseDate,
      paymentDate,
      dueDate,
      status: status || (existingTx as any)?.status || "COMPLETED",
      paymentMethod: (paymentMethod === "CARTAO_CREDITO" ? "CREDITO" : paymentMethod) !== undefined
        ? ((paymentMethod === "CARTAO_CREDITO" ? "CREDITO" : paymentMethod) || "DEBITO")
        : ((existingTx as any)?.paymentMethod || "DEBITO"),
      competenceDate,
      competenceMonth: competenceDate.getUTCMonth() + 1,
      competenceYear: competenceDate.getUTCFullYear(),
      tags: finalTags,
      source: source,
      isRecurring: isRecurring !== undefined ? !!isRecurring : (existingTx as any)?.isRecurring,
      recurringDay: isRecurring ? (dueDate ? dueDate.getUTCDate() : purchaseDate.getUTCDate()) : null
    } as any
  });


  if (existingTx) {
    const oldStatus = (existingTx as any).status;
    const newStatus = status || oldStatus || "COMPLETED";
    const oldAmount = Number(existingTx.amount);

    const targetW = await prisma.wallet.findUnique({ where: { id: walletId }, select: { walletType: true } });
    if (targetW && targetW.walletType !== "CREDIT_CARD") {
      if (oldStatus === "PENDING" && newStatus !== "PENDING") {
        await prisma.wallet.update({
          where: { id: walletId },
          data: { currentBalance: { decrement: amount } } as any
        });
      } else if (oldStatus !== "PENDING" && newStatus === "PENDING") {
        await prisma.wallet.update({
          where: { id: existingTx.walletId },
          data: { currentBalance: { increment: oldAmount } } as any
        });
      } else if (oldStatus !== "PENDING" && newStatus !== "PENDING" && oldAmount !== amount) {
        const diff = oldAmount - amount;
        await prisma.wallet.update({
          where: { id: walletId },
          data: { currentBalance: { increment: diff } } as any
        });
      }
    }
  }

  if (!isPending) {
    await syncRecurringProjections(
      walletId,
      description,
      dbCategory.name,
      dbCategory.id,
      amount,
      paymentDate || purchaseDate,
      false,
      undefined,
      finalTags,
      existingTx?.description
    );
  }

  revalidatePath("/cartoes");
  revalidatePath("/despesas");
  revalidatePath("/receitas");
  revalidatePath("/dashboard");

  return { success: true, id };
}

export type UpdateCreditCardTransactionInput = {
  id: string;
  description: string;
  category: string;
  amount: number;
  purchaseDate: string; // YYYY-MM-DD
  walletId: string;
  applyToAllInstallments?: boolean;
  isEstorno?: boolean;
};

export async function updateCreditCardTransactionAction(
  data: UpdateCreditCardTransactionInput
): Promise<{ success: boolean; error?: string; updatedCount?: number }> {
  try {
    const { id, description, category, amount, purchaseDate, walletId, applyToAllInstallments, isEstorno } = data;
    if (!id || typeof id !== "string") {
      return { success: false, error: "ID do lançamento inválido." };
    }
    if (!description?.trim()) {
      return { success: false, error: "Descrição é obrigatória." };
    }
    const numAmount = Number(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      return { success: false, error: "Valor da parcela deve ser maior que zero." };
    }
    if (!purchaseDate) {
      return { success: false, error: "Data da compra é obrigatória." };
    }
    if (!walletId) {
      return { success: false, error: "Cartão vinculado é obrigatório." };
    }

    const userId = await requireActiveUserId();

    const tx = await prisma.transaction.findFirst({
      where: { id, wallet: { userId } },
      include: { wallet: true },
    });

    if (!tx || tx.deletedAt) {
      return { success: false, error: "Lançamento não encontrado ou não autorizado." };
    }

    const isEstornoTx = isEstorno !== undefined
      ? Boolean(isEstorno)
      : isTransactionEstorno({ tags: tx.tags, description, source: tx.source });

    let cleanDescription = description
      .replace(/^\[estorno\]\s*/i, "")
      .replace(/^estorno:\s*/i, "")
      .replace(/^estorno\s*-\s*/i, "")
      .trim();

    if (isEstornoTx && !cleanDescription.toLowerCase().startsWith("[estorno]")) {
      cleanDescription = `[Estorno] ${cleanDescription}`;
    }

    let finalTags = tx.tags || "";
    if (isEstornoTx) {
      if (!finalTags.toLowerCase().includes("estorno")) {
        finalTags = finalTags ? `${finalTags} #estorno` : "#estorno";
      }
    } else {
      finalTags = finalTags
        .replace(/#estorno/gi, "")
        .replace(/\bestorno\b/gi, "")
        .trim();
    }
    const sourceVal = isEstornoTx ? "ESTORNO" : (tx.source === "ESTORNO" ? "MANUAL" : (tx.source || "MANUAL"));

    const targetWallet = await prisma.wallet.findFirst({
      where: { id: walletId, userId },
    });
    if (!targetWallet) {
      return { success: false, error: "Cartão de destino não encontrado ou não autorizado." };
    }

    let dbCategory = await prisma.category.findFirst({
      where: { name: { equals: category.trim(), mode: "insensitive" } },
    }) || await prisma.category.findFirst({
      where: { name: category.trim() },
    });
    if (!dbCategory) {
      dbCategory = await prisma.category.create({
        data: {
          name: category.trim(),
          color: getCategoryColor(category.trim()),
        },
      });
    }

    const oldWalletId = tx.walletId;
    const closingDay = targetWallet.diaFechamento || 1;
    const baseParsedPurchaseDate = parseInputDate(purchaseDate);

    // Identificar transações a serem atualizadas (única ou todas as parcelas do grupo)
    let targetTxs: Array<{
      id: string;
      currentInstallment?: number | null;
      installmentsCount?: number | null;
      description?: string | null;
      purchaseDate?: Date | null;
      date?: Date | null;
    }> = [{
      id: tx.id,
      currentInstallment: (tx as any).currentInstallment,
      installmentsCount: tx.installmentsCount,
      description: tx.description,
      purchaseDate: tx.purchaseDate,
      date: tx.date,
    }];

    const isInstallmentGroup = Boolean(
      tx.installmentGroupId ||
      (tx.installmentsCount && tx.installmentsCount > 1) ||
      /\((\d+)\/(\d+)\)/.test(tx.description || "") ||
      /Parcela\s*\d+\/\d+/i.test(tx.description || "")
    );

    if (applyToAllInstallments && isInstallmentGroup) {
      if (tx.installmentGroupId) {
        const groupTxs = await prisma.transaction.findMany({
          where: {
            walletId: tx.walletId,
            wallet: { userId },
            installmentGroupId: tx.installmentGroupId,
            deletedAt: null,
          },
          select: {
            id: true,
            currentInstallment: true,
            installmentsCount: true,
            description: true,
            purchaseDate: true,
            date: true,
          },
          orderBy: { currentInstallment: "asc" },
        });
        if (groupTxs.length > 0) {
          targetTxs = groupTxs;
        }
      } else if (tx.installmentsCount && tx.installmentsCount > 1) {
        const cleanDesc = (tx.description || "")
          .replace(/\s*\(\d+\/\d+\)$/, "")
          .replace(/\s*Parcela\s*\d+\/\d+/i, "")
          .trim();
        if (cleanDesc) {
          const matchingTxs = await prisma.transaction.findMany({
            where: {
              walletId: tx.walletId,
              wallet: { userId },
              deletedAt: null,
              installmentsCount: tx.installmentsCount,
              description: { startsWith: cleanDesc },
            },
            select: {
              id: true,
              currentInstallment: true,
              installmentsCount: true,
              description: true,
              purchaseDate: true,
              date: true,
            },
            orderBy: { date: "asc" },
          });
          if (matchingTxs.length > 0) {
            targetTxs = matchingTxs;
          }
        }
      }
    }

    const cleanBaseDesc = cleanDescription
      .replace(/\s*\(\d+\/\d+\)$/, "")
      .replace(/\s*Parcela\s*\d+\/\d+/i, "")
      .trim();

    if (applyToAllInstallments && isInstallmentGroup && targetTxs.length > 1) {
      // Localiza o índice da parcela da transação selecionada para calcular o delta de meses
      const selectedMatch = (tx.description || "").match(/\((\d+)\/(\d+)\)/);
      const currentTxInstIndex =
        (tx as any).currentInstallment ||
        (selectedMatch ? Number(selectedMatch[1]) : 1);
      const totalCount = tx.installmentsCount || targetTxs.length;

      for (let i = 0; i < targetTxs.length; i++) {
        const t = targetTxs[i];
        const instMatch = (t.description || "").match(/\((\d+)\/(\d+)\)/);
        const instIndex =
          t.currentInstallment ||
          (instMatch ? Number(instMatch[1]) : i + 1);

        const instDesc = `${cleanBaseDesc} (${instIndex}/${totalCount})`;

        // Calcula a nova data da parcela com base no deslocamento de meses
        const monthOffset = instIndex - currentTxInstIndex;
        const instPurchaseDate = addMonthsUTC(baseParsedPurchaseDate, monthOffset);

        // Competência da fatura e vencimento calculados com base estrita no ciclo do cartão
        const instDue = getFaturaVencimento(instPurchaseDate, targetWallet.diaFechamento || 1, targetWallet.vencimento || 10);
        const invoiceMonth = instDue.getMonth();
        const invoiceYear = instDue.getFullYear();

        await prisma.transaction.update({
          where: { id: t.id },
          data: {
            walletId,
            categoryId: dbCategory.id,
            description: instDesc,
            amount: numAmount,
            purchaseDate: instPurchaseDate,
            date: instDue,
            dueDate: instDue,
            competenceDate: instDue,
            competenceMonth: invoiceMonth + 1,
            competenceYear: invoiceYear,
            source: sourceVal,
            tags: finalTags,
          } as any,
        });
      }
    } else {
      // Atualiza apenas a parcela individual selecionada
      const invDue = getFaturaVencimento(baseParsedPurchaseDate, targetWallet.diaFechamento || 1, targetWallet.vencimento || 10);
      const invoiceMonth = invDue.getMonth();
      const invoiceYear = invDue.getFullYear();

      let singleDesc = cleanDescription.trim();
      const isSingleParcel = Boolean(
        (tx.installmentsCount && tx.installmentsCount > 1) ||
        /\((\d+)\/(\d+)\)/.test(tx.description || "")
      );
      if (isSingleParcel) {
        const clean = singleDesc
          .replace(/\s*\(\d+\/\d+\)$/, "")
          .replace(/\s*Parcela\s*\d+\/\d+/i, "")
          .trim();
        const instMatch = (tx.description || "").match(/\((\d+)\/(\d+)\)/);
        const cur = (tx as any).currentInstallment || (instMatch ? Number(instMatch[1]) : 1);
        const tot = tx.installmentsCount || (instMatch ? Number(instMatch[2]) : 1);
        if (tot > 1) {
          singleDesc = `${clean} (${cur}/${tot})`;
        }
      }

      await prisma.transaction.update({
        where: { id },
        data: {
          walletId,
          categoryId: dbCategory.id,
          description: singleDesc,
          amount: numAmount,
          purchaseDate: baseParsedPurchaseDate,
          date: invDue,
          dueDate: invDue,
          competenceDate: invDue,
          competenceMonth: invoiceMonth + 1,
          competenceYear: invoiceYear,
          source: sourceVal,
          tags: finalTags,
        } as any,
      });
    }

    revalidatePath("/cartoes");
    if (walletId) revalidatePath(`/cartoes/${walletId}`);
    if (oldWalletId && oldWalletId !== walletId) revalidatePath(`/cartoes/${oldWalletId}`);
    revalidatePath("/despesas");
    revalidatePath("/contas");
    revalidatePath("/dashboard");

    return { success: true, updatedCount: targetTxs.length };
  } catch (err: any) {
    console.error("Erro ao atualizar transação do cartão:", err);
    return { success: false, error: err?.message || "Erro interno ao atualizar transação." };
  }
}

export async function deleteCardPurchase(
  id: string,
  options?: { cascadeAllInstallments?: boolean }
): Promise<{ success: boolean; error?: string; deletedCount?: number; isInstallmentGroup?: boolean }> {
  try {
    if (!id || typeof id !== "string") {
      return { success: false, error: "ID do lançamento inválido." };
    }

    const userId = await requireActiveUserId();

    const tx = await prisma.transaction.findFirst({
      where: { id, wallet: { userId } },
      select: {
        id: true,
        walletId: true,
        type: true,
        amount: true,
        status: true,
        description: true,
        installmentsCount: true,
        currentInstallment: true,
        installmentGroupId: true,
        deletedAt: true,
      },
    });

    if (!tx || tx.deletedAt) {
      return { success: false, error: "Lançamento não encontrado ou não autorizado." };
    }

    // Identifica transações a serem excluídas (única ou cascata de parcelas)
    let targetIds: string[] = [tx.id];
    let isInstallmentGroup = false;

    // Se a exclusão em cascata for solicitada ou se for grupo com identificador comum
    if (options?.cascadeAllInstallments || (options?.cascadeAllInstallments === undefined && tx.installmentGroupId)) {
      if (tx.installmentGroupId) {
        const groupTxs = await prisma.transaction.findMany({
          where: {
            walletId: tx.walletId,
            wallet: { userId },
            installmentGroupId: tx.installmentGroupId,
            deletedAt: null,
          },
          select: { id: true },
        });
        if (groupTxs.length > 0) {
          targetIds = groupTxs.map((t) => t.id);
          isInstallmentGroup = targetIds.length > 1;
        }
      } else if (tx.installmentsCount && tx.installmentsCount > 1) {
        // Fallback para parcelas sem installmentGroupId: busca pelo mesmo cartão e prefixo da descrição
        const cleanDesc = (tx.description || "")
          .replace(/\s*\(\d+\/\d+\)$/, "")
          .replace(/\s*Parcela\s*\d+\/\d+/i, "")
          .trim();

        if (cleanDesc) {
          const matchingTxs = await prisma.transaction.findMany({
            where: {
              walletId: tx.walletId,
              wallet: { userId },
              deletedAt: null,
              installmentsCount: tx.installmentsCount,
              description: { startsWith: cleanDesc },
            },
            select: { id: true },
          });
          if (matchingTxs.length > 0) {
            targetIds = matchingTxs.map((t) => t.id);
            isInstallmentGroup = targetIds.length > 1;
          }
        }
      }
    }

    // 1. Desvincula com segurança quaisquer referências de tabelas filhas (sem quebrar chaves)
    try {
      await (prisma as any).goalHistory?.updateMany({
        where: { transactionId: { in: targetIds } },
        data: { transactionId: null },
      });
    } catch (e) {}

    try {
      await (prisma as any).eventItem?.updateMany({
        where: { transactionId: { in: targetIds } },
        data: { transactionId: null },
      });
    } catch (e) {}

    try {
      await (prisma as any).invoicePayment?.updateMany({
        where: { paymentTransactionId: { in: targetIds } },
        data: { paymentTransactionId: null },
      });
    } catch (e) {}

    try {
      await (prisma as any).subscriptionPayment?.updateMany({
        where: { paymentTransactionId: { in: targetIds } },
        data: { paymentTransactionId: null },
      });
    } catch (e) {}

    try {
      await (prisma as any).creditPixOperation?.updateMany({
        where: { incomeTransactionId: { in: targetIds } },
        data: { incomeTransactionId: null },
      });
    } catch (e) {}

    // 2. Soft Delete garantido (padrão de segurança financeira com isolamento de tenant)
    await prisma.transaction.updateMany({
      where: { id: { in: targetIds }, wallet: { userId } },
      data: { deletedAt: new Date() },
    });

    // Tenta desvincular pixCreditOperationId se a coluna existir no banco
    try {
      await (prisma.transaction as any).updateMany({
        where: { id: { in: targetIds }, wallet: { userId } },
        data: { pixCreditOperationId: null },
      });
    } catch (e) {}

    // 3. Tenta exclusão física (Hard Delete) caso não haja restrição externa
    try {
      await prisma.transaction.deleteMany({
        where: { id: { in: targetIds }, wallet: { userId } },
      });
    } catch (hardDeleteErr) {
      console.log("Transação mantida via Soft Delete devido a dependências históricas:", hardDeleteErr);
    }

    // 4. Se pertencia a uma conta corrente, sincroniza o saldo definitivo
    if (tx.walletId && tx.status === "COMPLETED") {
      try {
        const wallet = await prisma.wallet.findUnique({
          where: { id: tx.walletId },
          select: { id: true, currentBalance: true, initialBalance: true, walletType: true },
        });

        if (wallet && wallet.walletType !== "CREDIT_CARD") {
          await syncBankAccountBalance(wallet.id);
        }
      } catch (balErr) {
        console.warn("Aviso ao sincronizar currentBalance após exclusão:", balErr);
      }
    }

    revalidatePath("/cartoes");
    if (tx.walletId) {
      revalidatePath(`/cartoes/${tx.walletId}`);
      revalidatePath(`/contas/${tx.walletId}`);
    }
    revalidatePath("/despesas");
    revalidatePath("/dashboard");
    revalidatePath("/receitas");
    revalidatePath("/contas");

    return { success: true, deletedCount: targetIds.length, isInstallmentGroup };
  } catch (error: any) {
    console.error("Erro ao excluir lançamento:", error);
    return {
      success: false,
      error: error?.message || "Erro interno ao excluir lançamento.",
    };
  }
}

export async function deleteCascadePurchaseAction(
  id: string
): Promise<{ success: boolean; error?: string; deletedCount?: number; isInstallmentGroup?: boolean }> {
  return deleteCardPurchase(id, { cascadeAllInstallments: true });
}

export async function deleteBatchPurchasesAction(ids: string[]): Promise<{ success: boolean; error?: string }> {
  if (!ids || ids.length === 0) return { success: true };
  try {
    const userId = await requireActiveUserId();
    const txs = await prisma.transaction.findMany({
      where: { id: { in: ids }, deletedAt: null, wallet: { userId } },
      select: { id: true, walletId: true, type: true, amount: true, status: true },
    });

    if (txs.length === 0) return { success: true };

    const validIds = txs.map(t => t.id);

    // 1. Limpar referências filhas
    try {
      await (prisma as any).goalHistory?.updateMany({
        where: { transactionId: { in: validIds } },
        data: { transactionId: null },
      });
    } catch (e) {}

    try {
      await (prisma as any).eventItem?.updateMany({
        where: { transactionId: { in: validIds } },
        data: { transactionId: null },
      });
    } catch (e) {}

    try {
      await (prisma as any).invoicePayment?.updateMany({
        where: { paymentTransactionId: { in: validIds } },
        data: { paymentTransactionId: null },
      });
    } catch (e) {}

    try {
      await (prisma as any).subscriptionPayment?.updateMany({
        where: { paymentTransactionId: { in: validIds } },
        data: { paymentTransactionId: null },
      });
    } catch (e) {}

    try {
      await (prisma as any).creditPixOperation?.updateMany({
        where: { incomeTransactionId: { in: validIds } },
        data: { incomeTransactionId: null },
      });
    } catch (e) {}

    // 2. Soft delete garantido primeiro com isolamento por usuário
    await prisma.transaction.updateMany({
      where: { id: { in: validIds }, wallet: { userId } },
      data: { deletedAt: new Date() },
    });

    try {
      await (prisma.transaction as any).updateMany({
        where: { id: { in: validIds }, wallet: { userId } },
        data: { pixCreditOperationId: null },
      });
    } catch (e) {}

    // 3. Tenta hard delete
    try {
      await prisma.transaction.deleteMany({
        where: { id: { in: validIds }, wallet: { userId } },
      });
    } catch (hardDeleteErr) {
      console.log("Transações em lote mantidas via Soft Delete:", hardDeleteErr);
    }

    // 4. Reajuste de saldos para contas bancárias
    const walletIds = Array.from(new Set(txs.map(t => t.walletId).filter(Boolean)));
    for (const wId of walletIds) {
      try {
        const wallet = await prisma.wallet.findUnique({
          where: { id: wId },
          select: { id: true, currentBalance: true, initialBalance: true, walletType: true },
        });
        if (wallet && wallet.walletType !== "CREDIT_CARD") {
          const walletTxs = txs.filter(t => t.walletId === wId && t.status === "COMPLETED");
          let diff = 0;
          for (const t of walletTxs) {
            const amt = Number(t.amount || 0);
            diff += t.type === "INCOME" ? -amt : amt;
          }
          const currentVal = Number(wallet.currentBalance ?? wallet.initialBalance ?? 0);
          await prisma.wallet.update({
            where: { id: wId },
            data: { currentBalance: currentVal + diff },
          });
        }
      } catch (e) {}
    }

    revalidatePath("/cartoes");
    for (const wId of walletIds) {
      revalidatePath(`/cartoes/${wId}`);
    }
    revalidatePath("/despesas");
    revalidatePath("/dashboard");
    revalidatePath("/receitas");
    revalidatePath("/contas");

    return { success: true };
  } catch (error: any) {
    console.error("Erro ao excluir transações em lote:", error);
    return {
      success: false,
      error: error?.message || "Erro interno ao excluir despesas selecionadas.",
    };
  }
}

export async function cleanFutureRecurringProjectionsAction() {
  const userId = await getActiveUserId();

  const deleteResult = await prisma.transaction.deleteMany({
    where: {
      source: "RECURRING_PROJECTION"
    }
  });

  const updateResult = await prisma.transaction.updateMany({
    where: {
      isRecurring: true
    },
    data: {
      isRecurring: false,
      recurringDay: null
    }
  });

  await (prisma as any).subscription.deleteMany({
    where: { userId }
  });

  revalidatePath("/cartoes");
  revalidatePath("/despesas");
  revalidatePath("/receitas");
  revalidatePath("/dashboard");

  return {
    success: true,
    deletedCount: deleteResult.count,
    updatedCount: updateResult.count
  };
}

export async function markBatchTransactionsPaidAction(ids: string[]) {
  const userId = await requireActiveUserId();
  if (!ids || ids.length === 0) return { success: true };
  await prisma.transaction.updateMany({
    where: { id: { in: ids }, wallet: { userId } },
    data: { status: "COMPLETED" }
  });
  revalidatePath("/cartoes");
  revalidatePath("/despesas");
  revalidatePath("/dashboard");
  return { success: true };
}

export async function unmarkBatchTransactionsPaidAction(ids: string[]) {
  const userId = await requireActiveUserId();
  if (!ids || ids.length === 0) return { success: true };
  await prisma.transaction.updateMany({
    where: { id: { in: ids }, wallet: { userId } },
    data: { status: "PENDING" }
  });
  revalidatePath("/cartoes");
  revalidatePath("/despesas");
  revalidatePath("/dashboard");
  return { success: true };
}

export async function duplicateExpenseToNextMonthAction(
  expenseId: string,
  baseMonth?: number,
  baseYear?: number
) {
  const userId = await requireActiveUserId();
  const original = await prisma.transaction.findFirst({
    where: { id: expenseId, wallet: { userId } }
  });
  if (!original) throw new Error("Lançamento não encontrado ou não autorizado.");

  // 1. Data base da compra/pagamento de origem
  const origDate = new Date(
    (original as any).paymentDate ||
    (original as any).purchaseDate ||
    original.date ||
    (original as any).dueDate
  );

  const sourceYear = baseYear ?? origDate.getUTCFullYear();
  const sourceMonth = baseMonth ?? (origDate.getUTCMonth() + 1); // 1-12 (Setembro = 9)
  const sourceDay = (original as any).recurringDay || origDate.getUTCDate();

  // 2. Mês seguinte (+1 mês exato da data de pagamento)
  let targetMonth = sourceMonth + 1;
  let targetYear = sourceYear;
  if (targetMonth > 12) {
    targetMonth = 1;
    targetYear += 1;
  }

  // 3. Ajuste de dias com clamp seguro (mesmo dia base)
  const maxDays = new Date(targetYear, targetMonth, 0).getDate();
  const safeDay = Math.min(Math.max(1, sourceDay), maxDays);

  // Nova data de pagamento/agendamento no mês seguinte (+1 mês)
  const nextDate = new Date(Date.UTC(targetYear, targetMonth - 1, safeDay, 12, 0, 0));

  // 4. Mês de Referência da nova despesa: mês da despesa de origem (ex: se nova está em Outubro, Ref é Setembro/2026)
  const nextComp = new Date(Date.UTC(sourceYear, sourceMonth - 1, 1, 12, 0, 0));
  const nextCompMonth = sourceMonth;
  const nextCompYear = sourceYear;

  const monthShorts = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
  const newMonthLabel = `${monthShorts[targetMonth - 1]}/${targetYear}`;

  // Idempotência: Se já existir lançamento idêntico para o mês alvo, não duplica novamente
  const existing = await prisma.transaction.findFirst({
    where: {
      userId,
      walletId: original.walletId,
      description: original.description,
      deletedAt: null,
      type: "EXPENSE",
      date: nextDate,
    }
  });
  if (existing) {
    return { success: true, newMonthLabel, id: existing.id };
  }

  const newTx = await prisma.transaction.create({
    data: {
      userId,
      walletId: original.walletId,
      categoryId: original.categoryId,
      description: original.description,
      type: original.type,
      amount: original.amount,
      // Regra 1: Data exatamente no mês seguinte (+1 mês)
      date: nextDate,
      purchaseDate: nextDate,
      dueDate: nextDate,
      paymentDate: null,
      // Regra 3: Status obrigatoriamente PENDENTE
      status: "PENDING",
      paymentMethod: (original as any).paymentMethod || null,
      // Regra 2: Mês de referência = mês da despesa de origem (Setembro/2026)
      competenceDate: nextComp,
      competenceMonth: nextCompMonth,
      competenceYear: nextCompYear,
      source: original.source || "MANUAL",
      tags: original.tags,
      // Regra 4: Toggle de repetição no clone: false por padrão para evitar loop infinito
      isRecurring: false,
      recurringDay: safeDay,
      installmentsCount: original.installmentsCount || null,
      currentInstallment: (original as any).currentInstallment || null,
      installmentGroupId: (original as any).installmentGroupId || null
    } as any
  });

  revalidatePath("/cartoes");
  revalidatePath("/despesas");
  revalidatePath("/receitas");
  revalidatePath("/dashboard");

  return { success: true, newMonthLabel, id: newTx.id };
}

// Duplica uma saída de conta corrente para o mês seguinte, como compromisso PENDENTE
// (não altera o saldo até ser paga; aparece em "Contas Fixas & Despesas do Mês" do mês seguinte).
export async function duplicateBankMovementToNextMonthAction(movementId: string) {
  const userId = await requireActiveUserId();
  const original = await prisma.transaction.findFirst({
    where: { id: movementId, deletedAt: null, wallet: { userId } },
  });
  if (!original) throw new Error("Lançamento não encontrado ou não autorizado.");
  if (original.type !== "EXPENSE") throw new Error("Apenas despesas podem ser duplicadas para o mês seguinte.");

  const origDate = new Date(
    (original as any).purchaseDate || original.date || (original as any).paymentDate || (original as any).dueDate
  );
  const sourceYear = origDate.getUTCFullYear();
  const sourceMonth = origDate.getUTCMonth() + 1;
  const sourceDay = origDate.getUTCDate();

  const targetMonth = sourceMonth === 12 ? 1 : sourceMonth + 1;
  const targetYear = sourceMonth === 12 ? sourceYear + 1 : sourceYear;
  const maxDays = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const safeDay = Math.min(Math.max(1, sourceDay), maxDays);
  const nextDate = new Date(Date.UTC(targetYear, targetMonth - 1, safeDay, 12, 0, 0));

  const monthShorts = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
  const newMonthLabel = `${monthShorts[targetMonth - 1]}/${targetYear}`;

  const dayStart = new Date(Date.UTC(targetYear, targetMonth - 1, 1, 0, 0, 0));
  const dayEnd = new Date(Date.UTC(targetYear, targetMonth, 0, 23, 59, 59, 999));
  const existing = await prisma.transaction.findFirst({
    where: {
      walletId: original.walletId,
      description: original.description,
      deletedAt: null,
      type: "EXPENSE",
      date: { gte: dayStart, lte: dayEnd },
    },
  });
  if (existing) {
    return { success: true, alreadyExists: true, newMonthLabel, id: existing.id };
  }

  const baseTags = (original.tags || "").trim();
  const tags = baseTags.toUpperCase().includes("#COMPROMISSO") ? baseTags : `${baseTags} #compromisso`.trim();

  const newTx = await prisma.transaction.create({
    data: {
      userId,
      walletId: original.walletId,
      categoryId: original.categoryId,
      description: original.description,
      type: "EXPENSE",
      amount: original.amount,
      date: nextDate,
      purchaseDate: nextDate,
      dueDate: nextDate,
      paymentDate: null,
      competenceDate: nextDate,
      competenceMonth: targetMonth,
      competenceYear: targetYear,
      status: "PENDING",
      paymentMethod: (original as any).paymentMethod || null,
      source: "COMMITMENT",
      tags,
      isRecurring: false,
      recurringDay: safeDay,
    } as any,
  });

  revalidatePath("/contas");
  revalidatePath(`/contas/${original.walletId}`);
  revalidatePath(`/cartoes/${original.walletId}`);
  revalidatePath("/despesas");
  revalidatePath("/dashboard");
  revalidatePath("/compromissos");

  return { success: true, alreadyExists: false, newMonthLabel, id: newTx.id };
}

export async function duplicateBatchExpensesToNextMonthAction(
  expenseIds: string[],
  baseMonth?: number,
  baseYear?: number
) {
  if (!expenseIds || expenseIds.length === 0) return { success: true, count: 0, newMonthLabel: "" };

  const userId = await requireActiveUserId();

  const originals = await prisma.transaction.findMany({
    where: { id: { in: expenseIds }, deletedAt: null, wallet: { userId } }
  });

  let createdCount = 0;
  let lastMonthLabel = "";
  const monthShorts = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

  for (const original of originals) {
    const origDate = new Date(
      (original as any).paymentDate ||
      (original as any).purchaseDate ||
      original.date ||
      (original as any).dueDate
    );

    const sourceYear = baseYear ?? origDate.getUTCFullYear();
    const sourceMonth = baseMonth ?? (origDate.getUTCMonth() + 1);
    const sourceDay = (original as any).recurringDay || origDate.getUTCDate();

    let targetMonth = sourceMonth + 1;
    let targetYear = sourceYear;
    if (targetMonth > 12) {
      targetMonth = 1;
      targetYear += 1;
    }

    lastMonthLabel = `${monthShorts[targetMonth - 1]}/${targetYear}`;

    const maxDays = new Date(targetYear, targetMonth, 0).getDate();
    const safeDay = Math.min(Math.max(1, sourceDay), maxDays);

    const nextDate = new Date(Date.UTC(targetYear, targetMonth - 1, safeDay, 12, 0, 0));
    const nextComp = new Date(Date.UTC(sourceYear, sourceMonth - 1, 1, 12, 0, 0));

    // Evitar duplicações se já existe para este mês
    const existing = await prisma.transaction.findFirst({
      where: {
        userId,
        walletId: original.walletId,
        description: original.description,
        deletedAt: null,
        type: "EXPENSE",
        date: nextDate,
      }
    });
    if (existing) {
      createdCount++;
      continue;
    }

    await prisma.transaction.create({
      data: {
        userId,
        walletId: original.walletId,
        categoryId: original.categoryId,
        description: original.description,
        type: original.type,
        amount: original.amount,
        date: nextDate,
        purchaseDate: nextDate,
        dueDate: nextDate,
        paymentDate: null,
        status: "PENDING",
        paymentMethod: (original as any).paymentMethod || null,
        competenceDate: nextComp,
        competenceMonth: sourceMonth,
        competenceYear: sourceYear,
        source: original.source || "MANUAL",
        tags: original.tags,
        isRecurring: false,
        recurringDay: safeDay,
        installmentsCount: original.installmentsCount || null,
        currentInstallment: (original as any).currentInstallment || null,
        installmentGroupId: (original as any).installmentGroupId || null
      } as any
    });
    createdCount++;
  }

  revalidatePath("/cartoes");
  revalidatePath("/despesas");
  revalidatePath("/receitas");
  revalidatePath("/dashboard");

  return { success: true, count: createdCount, newMonthLabel: lastMonthLabel };
}

/**
 * Ação de limpeza no banco: remove projeções futuras indevidas e garante que
 * 'Energia - Celpe' e 'Seguro energia solar' fiquem apenas até Setembro/2026,
 * e 'Internet - Tim Live' fique apenas em Setembro e Outubro/2026.
 */
export async function cleanupPollutedFutureExpensesAction() {
  const userId = await requireActiveUserId();
  // 1. Deletar 'Energia - Celpe' e 'Seguro energia solar' a partir de Outubro/2026 (>= 2026-10-01)
  const cutOffOct = new Date(Date.UTC(2026, 9, 1, 0, 0, 0));
  const delCelpeSolar = await prisma.transaction.deleteMany({
    where: {
      wallet: { userId },
      date: { gte: cutOffOct },
      OR: [
        { description: { contains: "Celpe", mode: "insensitive" } },
        { description: { contains: "solar", mode: "insensitive" } },
      ],
    },
  });

  // 2. Deletar 'Internet - Tim Live' a partir de Novembro/2026 (>= 2026-11-01)
  const cutOffNov = new Date(Date.UTC(2026, 10, 1, 0, 0, 0));
  const delTim = await prisma.transaction.deleteMany({
    where: {
      wallet: { userId },
      date: { gte: cutOffNov },
      description: { contains: "Tim Live", mode: "insensitive" },
    },
  });

  // 3. Desativar flags isRecurring residuais para evitar repetições automáticas contínuas
  const updatedRec = await prisma.transaction.updateMany({
    where: {
      wallet: { userId },
      isRecurring: true,
      OR: [
        { description: { contains: "Celpe", mode: "insensitive" } },
        { description: { contains: "solar", mode: "insensitive" } },
        { description: { contains: "Tim Live", mode: "insensitive" } },
      ],
    },
    data: {
      isRecurring: false,
    },
  });

  revalidatePath("/cartoes");
  revalidatePath("/despesas");
  revalidatePath("/receitas");
  revalidatePath("/dashboard");

  return {
    success: true,
    deletedCelpeSolar: delCelpeSolar.count,
    deletedTim: delTim.count,
    updatedRecurring: updatedRec.count,
  };
}

// ---------- Actions de Ticket Alimentação ----------

export async function getTicketData(month: number, year: number) {
  const userId = await getActiveUserId();
  
  let wallet = await prisma.wallet.findFirst({
    where: { userId, walletType: "TICKET" }
  });

  if (!wallet) {
    wallet = await prisma.wallet.create({
      data: {
        userId,
        title: "Ticket Alimentação",
        walletType: "TICKET",
        initialBalance: 270
      }
    });
  }

  const balanceInfo = await calculateAccountBalance(wallet.id, month, year);

  const from = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0));
  const to = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));

  const expenses = await prisma.transaction.findMany({
    where: {
      walletId: wallet.id,
      wallet: { userId },
      type: "EXPENSE",
      date: {
        gte: from,
        lte: to
      },
      deletedAt: null
    },
    include: { category: true },
    orderBy: { date: "asc" }
  });

  return {
    walletId: wallet.id,
    saldoDisponivel: balanceInfo.finalBalance,
    saldoInicial: balanceInfo.carryoverBalance,
    monthIncome: balanceInfo.monthIncome,
    monthExpense: balanceInfo.monthExpense,
    expenses: expenses.map(e => ({
      id: e.id,
      description: e.description,
      category: e.category?.name || "Alimentação",
      amount: Number(e.amount),
      date: e.date.toISOString().split("T")[0]
    }))
  };
}

export async function saveTicketCarga(walletId: string, carga: number) {
  const userId = await requireActiveUserId();
  const wallet = await prisma.wallet.findFirst({
    where: { id: walletId, userId }
  });
  if (!wallet) throw new Error("Carteira não encontrada ou não autorizada.");

  await prisma.wallet.update({
    where: { id: walletId },
    data: { initialBalance: carga }
  });
  revalidatePath("/ticket");
  revalidatePath("/cartoes");
  revalidatePath("/despesas");
}

export async function addTicketCarga(walletId: string, value: number, month?: number, year?: number, categoryName: string = "Recarga de Saldo") {
  const userId = await requireActiveUserId();
  const wallet = await prisma.wallet.findFirst({
    where: { id: walletId, userId }
  });
  if (!wallet) throw new Error("Carteira não encontrada ou não autorizada.");

  let category = await prisma.category.findFirst({
    where: { name: categoryName }
  });
  if (!category) {
    category = await prisma.category.create({
      data: { name: categoryName, color: "#10B981" }
    });
  }

  const txDate = (month && year) ? new Date(Date.UTC(year, month - 1, 15, 12, 0, 0)) : new Date();

  await prisma.transaction.create({
    data: {
      userId,
      walletId,
      description: "Recarga de Saldo",
      amount: value,
      type: "INCOME",
      status: "COMPLETED",
      categoryId: category.id,
      date: txDate,
    }
  });

  revalidatePath("/ticket");
  revalidatePath("/cartoes");
  revalidatePath("/despesas");
  revalidatePath("/dashboard");
}

export async function removeTicketCarga(walletId: string, value: number, month?: number, year?: number) {
  const userId = await requireActiveUserId();
  const wallet = await prisma.wallet.findFirst({
    where: { id: walletId, userId }
  });
  if (!wallet) throw new Error("Carteira não encontrada ou não autorizada.");

  let category = await prisma.category.findFirst({
    where: { name: "Ajuste / Retirada de Saldo" }
  });
  if (!category) {
    category = await prisma.category.create({
      data: { name: "Ajuste / Retirada de Saldo", color: "#EF4444" }
    });
  }

  const txDate = (month && year) ? new Date(Date.UTC(year, month - 1, 15, 12, 0, 0)) : new Date();

  await prisma.transaction.create({
    data: {
      userId,
      walletId,
      description: "Ajuste / Retirada de Saldo",
      amount: value,
      type: "EXPENSE",
      status: "COMPLETED",
      categoryId: category.id,
      date: txDate,
    }
  });

  revalidatePath("/ticket");
  revalidatePath("/cartoes");
  revalidatePath("/despesas");
  revalidatePath("/dashboard");
}

export async function recordBalanceMovementAction(
  walletId: string,
  amount: number,
  origin: string,
  month?: number,
  year?: number,
  customDateStr?: string
) {
  const userId = await getActiveUserId();
  const wallet = await prisma.wallet.findFirst({
    where: { id: walletId, userId }
  });
  if (!wallet) throw new Error("Conta não encontrada.");

  const now = new Date();
  const targetYear = year || now.getFullYear();
  const targetMonth = month || (now.getMonth() + 1);
  const dateToUse = customDateStr || `${targetYear}-${String(targetMonth).padStart(2, "0")}-01`;

  const originLabels: Record<string, string> = {
    DEPOSITO: "Depósito em Conta",
    SAQUE: "Saque em Dinheiro",
    SALARIO: "Injeção de Capital / Salário",
    RECARGA: "Recarga de Saldo",
    FREELANCE: "Renda Extra / Freelance",
    INVESTIMENTO: "Resgate de Investimento",
    APORTE: "Outra Fonte / Aporte Direto",
    ROLLOVER: "Saldo do Mês Anterior"
  };

  const isSaque = origin === "SAQUE";
  const labelText = originLabels[origin] || (isSaque ? "Saque em Dinheiro" : "Depósito em Conta");

  if (isSaque) {
    let category = await prisma.category.findFirst({
      where: { name: { equals: "Saque em Dinheiro", mode: "insensitive" } }
    });
    if (!category) {
      category = await prisma.category.create({
        data: { name: "Saque em Dinheiro", color: "#EF4444" }
      });
    }

    const txDate = new Date(Date.UTC(targetYear, targetMonth - 1, 1, 12, 0, 0));
    const tx = await prisma.transaction.create({
      data: {
        userId: wallet.userId || userId,
        walletId: wallet.id,
        categoryId: category.id,
        description: labelText,
        type: "EXPENSE",
        amount: Math.abs(amount),
        status: "COMPLETED",
        date: txDate,
        paymentDate: txDate,
        purchaseDate: txDate,
        competenceDate: txDate,
        competenceMonth: targetMonth,
        competenceYear: targetYear,
        source: "MANUAL"
      }
    });

    revalidatePath("/cartoes");
    revalidatePath(`/cartoes/${walletId}`);
    revalidatePath("/despesas");
    revalidatePath("/dashboard");
    return {
      id: tx.id,
      description: tx.description,
      amount: Number(tx.amount),
      type: "EXPENSE"
    };
  } else {
    return await createRevenueAction(
      labelText,
      Math.abs(amount),
      dateToUse,
      wallet.id,
      "COMPLETED",
      dateToUse,
      labelText,
      targetMonth,
      targetYear
    );
  }
}

function mapMovementToPaymentMethod(movementType: string): PaymentMethod {
  switch (movementType) {
    case "PIX_RECEBIDO":
    case "PIX_ENVIADO":
      return PaymentMethod.PIX;
    case "BOLETO":
      return PaymentMethod.BOLETO;
    case "SAQUE":
      return PaymentMethod.DINHEIRO;
    case "DEBITO_AUTOMATICO":
      return PaymentMethod.DEBITO;
    default:
      return PaymentMethod.DEBITO;
  }
}

export async function createBankAccountMovementAction(input: {
  walletId: string;
  type: "ENTRADA" | "SAIDA";
  description: string;
  amount: number;
  dateStr: string;
  movementType: "SALARIO" | "PIX_RECEBIDO" | "INJECAO" | "BOLETO" | "FATURA_CARTAO" | "PIX_ENVIADO" | "SAQUE" | "DEBITO_AUTOMATICO" | string;
}) {
  const userId = await requireActiveUserId();
  const wallet = await prisma.wallet.findFirst({
    where: { id: input.walletId, userId }
  });
  if (!wallet) throw new Error("Conta Bancária não encontrada ou não autorizada.");

  const amount = Math.abs(Number(input.amount));
  if (!amount || isNaN(amount)) throw new Error("Valor inválido.");

  const dateParts = input.dateStr.split("-");
  const year = Number(dateParts[0]);
  const month = Number(dateParts[1]);
  const day = Number(dateParts[2] || 1);
  const txDate = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));

  const isEntrada = input.type === "ENTRADA";

  // Mapeamento amigável de Categoria pelo Tipo de Lançamento
  const categoryMap: Record<string, string> = {
    SALARIO: "Salário",
    PIX_RECEBIDO: "Pix / Transferência",
    INJECAO: "Ajuste de Saldo",
    BOLETO: "Pagamento de Boleto",
    FATURA_CARTAO: "Pagamento de Fatura",
    PIX_ENVIADO: "Pix / Transferência",
    SAQUE: "Saque em Dinheiro",
    DEBITO_AUTOMATICO: "Débito Automático",
  };

  const categoryName = categoryMap[input.movementType] || (isEntrada ? "Entrada em Conta" : "Saída da Conta");
  const categoryColor = isEntrada ? "#10B981" : "#EF4444";

  let category = await prisma.category.findFirst({
    where: { name: { equals: categoryName, mode: "insensitive" } }
  });
  if (!category) {
    category = await prisma.category.create({
      data: { name: categoryName, color: categoryColor }
    });
  }

  const tx = await prisma.transaction.create({
    data: {
      userId: wallet.userId || userId,
      walletId: wallet.id,
      categoryId: category.id,
      description: input.description.trim() || categoryName,
      type: isEntrada ? "INCOME" : "EXPENSE",
      amount,
      status: "COMPLETED",
      date: txDate,
      paymentDate: txDate,
      purchaseDate: txDate,
      competenceDate: txDate,
      dueDate: txDate,
      competenceMonth: month,
      competenceYear: year,
      paymentMethod: mapMovementToPaymentMethod(input.movementType),
      tags: input.movementType,
      source: "MANUAL"
    }
  });

  // Atualiza e sincroniza o saldo real da conta selecionada (Fonte Única de Verdade)
  const updatedBalance = await syncBankAccountBalance(wallet.id);

  revalidatePath("/contas");
  revalidatePath(`/contas/${wallet.id}`);
  revalidatePath("/cartoes");
  revalidatePath(`/cartoes/${wallet.id}`);
  revalidatePath("/despesas");
  revalidatePath("/dashboard");
  revalidatePath("/receitas");
  revalidatePath("/compromissos");
  revalidatePath("/historico-pagamentos");

  return { ...tx, calculatedNewBalance: updatedBalance };
}

export async function createBatchWeeklyDebitAction(input: {
  walletId: string;
  amount: number;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  periodLabel?: string;
  paymentMethod?: "PIX" | "DEBITO";
  categoryName?: string;
  description?: string;
  notes?: string;
}) {
  const userId = await requireActiveUserId();
  const wallet = await prisma.wallet.findFirst({
    where: { id: input.walletId, userId },
  });
  if (!wallet) throw new Error("Conta Bancária não encontrada ou não autorizada.");

  const amount = Math.abs(Number(input.amount));
  if (!amount || isNaN(amount) || amount <= 0) {
    throw new Error("Informe um valor válido maior que zero.");
  }

  // Data de conciliação: se a data final do período for <= hoje, usa ela; caso contrário, usa hoje para exibição imediata no extrato
  const today = new Date();
  const todayStr = safeIsoDate(today);
  const targetDateStr = input.endDate <= todayStr ? input.endDate : todayStr;

  const dateParts = targetDateStr.split("-");
  const year = Number(dateParts[0]);
  const month = Number(dateParts[1]);
  const day = Number(dateParts[2] || 1);
  const txDate = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));

  const chosenCategoryName = (input.categoryName || "").trim() || "Gastos Formiga / Pix & Débito Semanal";
  let category = await prisma.category.findFirst({
    where: { name: { equals: chosenCategoryName, mode: "insensitive" } },
  });
  if (!category) {
    category = await prisma.category.create({
      data: {
        name: chosenCategoryName,
        color: "#F59E0B",
      },
    });
  }

  // Descrição automática / formatada
  const formattedDesc =
    (input.description || "").trim() ||
    `[Semanal] Fechamento Débito/Pix (${input.periodLabel || `${input.startDate} a ${input.endDate}`})`;

  const tagsList = ["#FECHAMENTO_SEMANAL", "#LOTE"];
  if (input.periodLabel) tagsList.push(`#${input.periodLabel.replace(/\s+/g, "_")}`);
  if (input.notes?.trim()) tagsList.push(`#OBS: ${input.notes.trim()}`);
  const tags = tagsList.join(" ");

  const pm = input.paymentMethod === "DEBITO" ? PaymentMethod.DEBITO : PaymentMethod.PIX;

  const tx = await prisma.transaction.create({
    data: {
      userId: wallet.userId || userId,
      walletId: wallet.id,
      categoryId: category.id,
      description: formattedDesc,
      type: "EXPENSE",
      amount,
      status: "COMPLETED",
      date: txDate,
      paymentDate: txDate,
      purchaseDate: txDate,
      competenceDate: txDate,
      dueDate: txDate,
      competenceMonth: month,
      competenceYear: year,
      paymentMethod: pm,
      tags,
      source: "BATCH_WEEKLY",
    },
  });

  // Sincroniza o saldo real definitivo da conta selecionada
  await syncBankAccountBalance(wallet.id);

  revalidatePath("/contas");
  revalidatePath(`/contas/${wallet.id}`);
  revalidatePath("/despesas");
  revalidatePath("/dashboard");
  revalidatePath("/cartoes");
  revalidatePath(`/cartoes/${wallet.id}`);

  return { success: true, transaction: tx };
}

export async function updateRealizedBankMovementAction(input: {
  id: string;
  description: string;
  amount: number;
  dateStr: string;
  walletId?: string;
  categoryName?: string;
  paymentMethod?: string;
  notes?: string;
}) {
  const userId = await requireActiveUserId();
  const tx = await prisma.transaction.findFirst({
    where: { id: input.id, wallet: { userId } },
    include: { wallet: true, category: true },
  });
  if (!tx) throw new Error("Lançamento não encontrado ou não autorizado.");

  const newAmount = Math.abs(Number(input.amount));
  if (!newAmount || isNaN(newAmount) || newAmount <= 0) {
    throw new Error("Valor deve ser maior que zero.");
  }

  const newWalletId = input.walletId || tx.walletId;
  const targetWallet = await prisma.wallet.findFirst({
    where: { id: newWalletId, userId },
  });
  if (!targetWallet) throw new Error("Conta Bancária não encontrada ou não autorizada.");

  const dateParts = input.dateStr.split("-");
  const year = Number(dateParts[0]);
  const month = Number(dateParts[1]);
  const day = Number(dateParts[2] || 1);
  const txDate = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));

  // Categoria
  let categoryId = tx.categoryId;
  if (input.categoryName?.trim()) {
    let cat = await prisma.category.findFirst({
      where: { name: { equals: input.categoryName.trim(), mode: "insensitive" } },
    });
    if (!cat) {
      cat = await prisma.category.create({
        data: { name: input.categoryName.trim(), color: tx.category?.color || "#F59E0B" },
      });
    }
    categoryId = cat.id;
  }

  // Tags e Observações
  let updatedTags = tx.tags || "";
  if (input.notes !== undefined) {
    const baseTags = (tx.tags || "").replace(/#OBS:.*$/, "").trim();
    updatedTags = input.notes.trim() ? `${baseTags} #OBS: ${input.notes.trim()}`.trim() : baseTags;
  }

  const oldWalletId = tx.walletId;
  const isCompleted = tx.status === "COMPLETED";

  // Mapear paymentMethod
  let finalPm = tx.paymentMethod;
  if (input.paymentMethod) {
    if (input.paymentMethod === "PIX") finalPm = PaymentMethod.PIX;
    else if (input.paymentMethod === "DEBITO") finalPm = PaymentMethod.DEBITO;
    else if (input.paymentMethod === "BOLETO") finalPm = PaymentMethod.BOLETO;
    else if (input.paymentMethod === "DINHEIRO") finalPm = PaymentMethod.DINHEIRO;
  }

  const updatedTx = await prisma.transaction.update({
    where: { id: tx.id },
    data: {
      description: input.description.trim() || tx.description,
      amount: newAmount,
      walletId: newWalletId,
      categoryId,
      date: txDate,
      paymentDate: txDate,
      purchaseDate: txDate,
      competenceDate: txDate,
      dueDate: txDate,
      competenceMonth: month,
      competenceYear: year,
      paymentMethod: finalPm,
      tags: updatedTags,
    },
  });

  // Sincroniza os saldos definitivos das contas afetadas
  if (isCompleted) {
    if (oldWalletId) await syncBankAccountBalance(oldWalletId);
    if (newWalletId && newWalletId !== oldWalletId) await syncBankAccountBalance(newWalletId);
  }

  revalidatePath("/contas");
  if (newWalletId) revalidatePath(`/contas/${newWalletId}`);
  if (oldWalletId) revalidatePath(`/contas/${oldWalletId}`);
  revalidatePath("/dashboard");
  revalidatePath("/despesas");
  revalidatePath("/cartoes");
  revalidatePath(`/cartoes/${newWalletId}`);

  return { success: true, transaction: updatedTx };
}

export async function updateMicroexpenseAction(input: {
  id: string;
  description: string;
  amount: number;
  dateStr: string;
  categoryName?: string;
}) {
  const userId = await getActiveUserId();
  const tx = await prisma.transaction.findFirst({
    where: { id: input.id, ...(userId ? { wallet: { userId } } : {}) },
    include: { wallet: true, category: true },
  });
  if (!tx) throw new Error("Despesa não encontrada.");

  const newAmount = Math.abs(Number(input.amount));
  if (!newAmount || isNaN(newAmount) || newAmount <= 0) {
    throw new Error("Valor deve ser maior que zero.");
  }

  const dateParts = input.dateStr.split("-");
  const year = Number(dateParts[0]);
  const month = Number(dateParts[1]);
  const day = Number(dateParts[2] || 1);
  const txDate = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));

  let categoryId = tx.categoryId;
  if (input.categoryName?.trim()) {
    let cat = await prisma.category.findFirst({
      where: { name: { equals: input.categoryName.trim(), mode: "insensitive" } },
    });
    if (!cat) {
      cat = await prisma.category.create({
        data: { name: input.categoryName.trim(), color: tx.category?.color || "#6366F1" },
      });
    }
    categoryId = cat.id;
  }

  const oldAmount = Number(tx.amount);
  const updatedTx = await prisma.transaction.update({
    where: { id: tx.id },
    data: {
      description: input.description.trim() || tx.description,
      amount: newAmount,
      categoryId,
      date: txDate,
      paymentDate: txDate,
      purchaseDate: txDate,
      competenceDate: txDate,
      dueDate: txDate,
      competenceMonth: month,
      competenceYear: year,
    },
  });

  // Se pertencia a uma conta corrente/débito, ajusta o currentBalance
  if (tx.status === "COMPLETED" && tx.wallet.walletType !== "CREDIT_CARD") {
    const diff = oldAmount - newAmount;
    if (diff !== 0) {
      const curBal = Number(tx.wallet.currentBalance ?? tx.wallet.initialBalance ?? 0);
      await prisma.wallet.update({
        where: { id: tx.walletId },
        data: { currentBalance: curBal + diff },
      });
    }
  }

  revalidatePath("/contas");
  revalidatePath("/dashboard");
  revalidatePath("/despesas");
  revalidatePath("/cartoes");
  revalidatePath(`/cartoes/${tx.walletId}`);

  return { success: true, transaction: updatedTx };
}



export async function recordBankAccountMovementAction(input: {
  contaId: string;
  valor: number | string;
  dataOperacao: string;
  descricao: string;
  tipoOperacao: "ENTRADA" | "SAIDA";
  isVisualOnly?: boolean;
}) {
  const userId = await requireActiveUserId();
  const wallet = await prisma.wallet.findFirst({
    where: { id: input.contaId, userId }
  });
  if (!wallet) throw new Error("Conta Bancária não encontrada ou não autorizada.");

  const valorNumerico = Math.abs(parseFloat(String(input.valor)));
  if (!valorNumerico || isNaN(valorNumerico) || valorNumerico <= 0) {
    throw new Error("Valor deve ser maior que zero.");
  }

  const isEntrada = input.tipoOperacao === "ENTRADA";
  const now = new Date();
  const bInfo = await calculateAccountBalance(wallet.id, now.getUTCMonth() + 1, now.getUTCFullYear());
  const currentBal = Number(bInfo.currentRealBalance ?? wallet.currentBalance ?? 0);
  const updatedBalance = isEntrada ? currentBal + valorNumerico : currentBal - valorNumerico;

  if (input.isVisualOnly) {
    const netTxs = Number(bInfo.totalEntradasHoje ?? 0) - Number(bInfo.totalSaidasHoje ?? 0);
    const newInitial = Math.round((updatedBalance - netTxs) * 100) / 100;
    await prisma.wallet.update({
      where: { id: wallet.id },
      data: {
        currentBalance: updatedBalance,
        initialBalance: newInitial,
      },
    });

    revalidatePath("/contas");
    revalidatePath("/dashboard");
    return {
      id: `visual-${Date.now()}`,
      contaId: wallet.id,
      data: input.dataOperacao,
      descricao: input.descricao,
      tipo: input.tipoOperacao,
      valor: isEntrada ? valorNumerico : -valorNumerico,
      saldoAtualizado: updatedBalance
    };
  }

  const dateParts = input.dataOperacao.split("-");
  const year = Number(dateParts[0]);
  const month = Number(dateParts[1]);
  const day = Number(dateParts[2] || 1);
  const txDate = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));

  const defaultCategoryName = isEntrada ? "Entrada / Depósito" : "Saída / Retirada";
  const defaultCategoryColor = isEntrada ? "#10B981" : "#EF4444";

  let category = await prisma.category.findFirst({
    where: { name: { equals: defaultCategoryName, mode: "insensitive" } }
  });
  if (!category) {
    category = await prisma.category.create({
      data: { name: defaultCategoryName, color: defaultCategoryColor }
    });
  }

  // 1. Cria a transação oficial no extrato daquela conta
  const tx = await prisma.transaction.create({
    data: {
      userId: wallet.userId || userId,
      walletId: wallet.id,
      categoryId: category.id,
      description: input.descricao.trim() || (isEntrada ? "Depósito em Conta" : "Saque / Retirada"),
      type: isEntrada ? "INCOME" : "EXPENSE",
      amount: valorNumerico,
      status: "COMPLETED",
      date: txDate,
      paymentDate: txDate,
      purchaseDate: txDate,
      competenceDate: txDate,
      dueDate: txDate,
      competenceMonth: month,
      competenceYear: year,
      paymentMethod: isEntrada ? PaymentMethod.PIX : PaymentMethod.DEBITO,
      tags: isEntrada ? "ENTRADA_CONTA" : "SAIDA_CONTA",
      source: "MANUAL"
    }
  });

  // 2. Sincroniza o saldo real definitivo da conta selecionada
  const finalBalance = await syncBankAccountBalance(wallet.id);

  revalidatePath("/contas");
  revalidatePath(`/contas/${wallet.id}`);
  revalidatePath("/cartoes");
  revalidatePath(`/cartoes/${wallet.id}`);
  revalidatePath("/despesas");
  revalidatePath("/dashboard");
  revalidatePath("/receitas");
  revalidatePath("/historico-pagamentos");

  return {
    id: tx.id,
    contaId: wallet.id,
    data: input.dataOperacao,
    descricao: tx.description,
    tipo: input.tipoOperacao,
    valor: isEntrada ? valorNumerico : -valorNumerico,
    saldoAtualizado: finalBalance
  };
}

export async function setExactBankAccountBalanceAction(input: {
  contaId: string;
  novoSaldo: number;
  descricao?: string;
  isVisualOnly?: boolean;
}) {
  const userId = await requireActiveUserId();
  const currentUser = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true }
  });
  const isMaster = currentUser?.role === "MASTER";

  const wallet = await prisma.wallet.findFirst({
    where: isMaster ? { id: input.contaId } : { id: input.contaId, userId }
  });
  if (!wallet) throw new Error("Conta Bancária não encontrada ou não autorizada.");

  const now = new Date();
  const bInfo = await calculateAccountBalance(wallet.id, now.getUTCMonth() + 1, now.getUTCFullYear());
  const currentReal = Number(bInfo.currentRealBalance ?? wallet.currentBalance ?? 0);
  const target = Math.round(Number(input.novoSaldo) * 100) / 100;
  const diff = Math.round((target - currentReal) * 100) / 100;

  if (diff !== 0) {
    const isVisual = input.isVisualOnly !== false;
    if (isVisual) {
      // Ajuste puramente visual: atualiza o saldo diretamente sem criar lançamentos em Receitas/Despesas
      const netTxs = Number(bInfo.totalEntradasHoje ?? 0) - Number(bInfo.totalSaidasHoje ?? 0);
      const newInitial = Math.round((target - netTxs) * 100) / 100;

      // Se houver transação formal de abertura/saldo inicial, atualiza o valor dela também para manter sincronizado com calculateAccountBalance
      const openingTx = await prisma.transaction.findFirst({
        where: {
          walletId: wallet.id,
          type: "INCOME",
          deletedAt: null,
          OR: [
            { description: { contains: "saldo inicial", mode: "insensitive" } },
            { description: { contains: "abertura", mode: "insensitive" } },
            { tags: { contains: "abertura", mode: "insensitive" } },
          ],
        },
      });

      if (openingTx) {
        const otherIncomes = Number(bInfo.totalEntradasHoje ?? 0) - Number(openingTx.amount || 0);
        const adjustedOpening = Math.round((target + Number(bInfo.totalSaidasHoje ?? 0) - otherIncomes) * 100) / 100;
        await prisma.transaction.update({
          where: { id: openingTx.id },
          data: { amount: adjustedOpening },
        });
      }

      await prisma.wallet.update({
        where: { id: wallet.id },
        data: {
          currentBalance: target,
          initialBalance: newInitial,
        },
      });
    } else {
      // Ajuste contábil formal: cria transação correspondente com tag AJUSTE_SALDO
      const isEntrada = diff > 0;
      const valorNumerico = Math.abs(diff);

      const defaultCategoryName = isEntrada ? "Ajuste de Saldo (Entrada)" : "Ajuste de Saldo (Saída)";
      let category = await prisma.category.findFirst({
        where: { name: { equals: defaultCategoryName, mode: "insensitive" } }
      });
      if (!category) {
        category = await prisma.category.create({
          data: { name: defaultCategoryName, color: isEntrada ? "#10B981" : "#EF4444" }
        });
      }

      await prisma.transaction.create({
        data: {
          userId: wallet.userId || userId,
          walletId: wallet.id,
          categoryId: category.id,
          description: input.descricao?.trim() || `Ajuste para saldo real (${target.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })})`,
          type: isEntrada ? "INCOME" : "EXPENSE",
          amount: valorNumerico,
          status: "COMPLETED",
          date: now,
          paymentDate: now,
          purchaseDate: now,
          competenceDate: now,
          dueDate: now,
          competenceMonth: now.getMonth() + 1,
          competenceYear: now.getFullYear(),
          paymentMethod: isEntrada ? PaymentMethod.PIX : PaymentMethod.DEBITO,
          tags: "AJUSTE_SALDO",
          source: "MANUAL"
        }
      });

      await prisma.wallet.update({
        where: { id: wallet.id },
        data: { currentBalance: target },
      });
    }
  } else {
    await prisma.wallet.update({
      where: { id: wallet.id },
      data: { currentBalance: target }
    });
  }

  // Registra histórico persistente do ajuste manual de saldo
  try {
    await prisma.auditLog.create({
      data: {
        userId: wallet.userId || userId,
        action: "BALANCE_ADJUSTMENT",
        details: JSON.stringify({
          walletId: wallet.id,
          saldoAnterior: currentReal,
          novoSaldo: target,
          diff: diff,
          motivo: input.descricao?.trim() || `Ajuste para saldo real (${target.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })})`,
          data: now.toISOString(),
        }),
      },
    });
  } catch (logErr) {
    console.error("Erro ao registrar auditoria de ajuste de saldo:", logErr);
  }

  // Sincroniza saldo final da conta
  await syncBankAccountBalance(wallet.id);

  revalidatePath("/contas");
  revalidatePath(`/contas/${wallet.id}`);
  revalidatePath("/cartoes");
  revalidatePath(`/cartoes/${wallet.id}`);
  revalidatePath("/despesas");
  revalidatePath("/dashboard");
  revalidatePath("/receitas");
  revalidatePath("/historico-pagamentos");

  return { success: true, updatedBalance: target, diff };
}

export async function transferBetweenBankAccountsAction(input: {
  fromWalletId: string;
  toWalletId: string;
  amount: number;
  description?: string;
}) {
  const userId = await requireActiveUserId();
  const currentUser = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true },
  });
  const isMaster = currentUser?.role === "MASTER";

  const amount = Math.round(Number(input.amount || 0) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) {
    return { success: false, error: "Informe um valor de transferência maior que zero." };
  }
  if (!input.fromWalletId || !input.toWalletId) {
    return { success: false, error: "Selecione a conta de origem e a conta de destino." };
  }
  if (input.fromWalletId === input.toWalletId) {
    return { success: false, error: "A conta de origem e a conta de destino precisam ser diferentes." };
  }

  const [fromWallet, toWallet] = await Promise.all([
    prisma.wallet.findFirst({
      where: isMaster ? { id: input.fromWalletId } : { id: input.fromWalletId, userId },
    }),
    prisma.wallet.findFirst({
      where: isMaster ? { id: input.toWalletId } : { id: input.toWalletId, userId },
    }),
  ]);

  if (!fromWallet || !toWallet) {
    return { success: false, error: "Conta bancária não encontrada ou não autorizada." };
  }

  const now = new Date();
  const [fromInfo, toInfo] = await Promise.all([
    calculateAccountBalance(fromWallet.id, now.getUTCMonth() + 1, now.getUTCFullYear()),
    calculateAccountBalance(toWallet.id, now.getUTCMonth() + 1, now.getUTCFullYear()),
  ]);

  const fromCurrent = Number(fromInfo.currentRealBalance ?? fromWallet.currentBalance ?? 0);
  const toCurrent = Number(toInfo.currentRealBalance ?? toWallet.currentBalance ?? 0);

  const fromNext = Math.round((fromCurrent - amount) * 100) / 100;
  const toNext = Math.round((toCurrent + amount) * 100) / 100;

  const fromName = fromWallet.bankName || fromWallet.title || "Conta de Origem";
  const toName = toWallet.bankName || toWallet.title || "Conta de Destino";
  const obsSuffix = input.description?.trim() ? ` — ${input.description.trim()}` : "";

  const applyVisualBalance = async (
    wallet: typeof fromWallet,
    info: typeof fromInfo,
    target: number,
    prevVal: number,
    diffVal: number,
    motivo: string
  ) => {
    const netTxs = Number(info.totalEntradasHoje ?? 0) - Number(info.totalSaidasHoje ?? 0);
    const newInitial = Math.round((target - netTxs) * 100) / 100;

    const openingTx = await prisma.transaction.findFirst({
      where: {
        walletId: wallet.id,
        type: "INCOME",
        deletedAt: null,
        OR: [
          { description: { contains: "saldo inicial", mode: "insensitive" } },
          { description: { contains: "abertura", mode: "insensitive" } },
          { tags: { contains: "abertura", mode: "insensitive" } },
        ],
      },
    });

    if (openingTx) {
      const otherIncomes = Number(info.totalEntradasHoje ?? 0) - Number(openingTx.amount || 0);
      const adjustedOpening = Math.round((target + Number(info.totalSaidasHoje ?? 0) - otherIncomes) * 100) / 100;
      await prisma.transaction.update({
        where: { id: openingTx.id },
        data: { amount: adjustedOpening },
      });
    }

    await prisma.wallet.update({
      where: { id: wallet.id },
      data: {
        currentBalance: target,
        initialBalance: newInitial,
      },
    });

    try {
      await prisma.auditLog.create({
        data: {
          userId: wallet.userId || userId,
          action: "BALANCE_ADJUSTMENT",
          details: JSON.stringify({
            walletId: wallet.id,
            saldoAnterior: prevVal,
            novoSaldo: target,
            diff: diffVal,
            motivo,
            data: now.toISOString(),
          }),
        },
      });
    } catch (logErr) {
      console.error("Erro ao registrar auditoria de transferência:", logErr);
    }

    await syncBankAccountBalance(wallet.id);
  };

  await applyVisualBalance(
    fromWallet,
    fromInfo,
    fromNext,
    fromCurrent,
    -amount,
    `Transferência enviada para ${toName}${obsSuffix}`
  );
  await applyVisualBalance(
    toWallet,
    toInfo,
    toNext,
    toCurrent,
    amount,
    `Transferência recebida de ${fromName}${obsSuffix}`
  );

  safeRevalidatePath("/contas");
  safeRevalidatePath(`/contas/${fromWallet.id}`);
  safeRevalidatePath(`/contas/${toWallet.id}`);
  safeRevalidatePath("/dashboard");
  safeRevalidatePath("/");

  return {
    success: true,
    fromBalance: fromNext,
    toBalance: toNext,
    fromName,
    toName,
    amount,
  };
}

export async function clearAccountAdjustmentsAction(walletId: string) {
  const userId = await getActiveUserId();
  const wallet = await prisma.wallet.findFirst({
    where: { id: walletId, ...(userId ? { userId } : {}) },
  });
  if (!wallet) throw new Error("Conta não encontrada.");

  await prisma.transaction.deleteMany({
    where: {
      walletId,
      OR: [
        { tags: { contains: "AJUSTE" } },
        { description: { contains: "Ajuste para saldo", mode: "insensitive" } },
        { description: { contains: "Reversão:", mode: "insensitive" } },
      ],
    },
  });

  await prisma.wallet.update({
    where: { id: walletId },
    data: { initialBalance: 0 },
  });

  const now = new Date();
  const bInfo = await calculateAccountBalance(walletId, now.getUTCMonth() + 1, now.getUTCFullYear());
  const newBal = Number(bInfo.currentRealBalance ?? 0);

  await prisma.wallet.update({
    where: { id: walletId },
    data: { currentBalance: newBal },
  });

  revalidatePath("/contas");
  revalidatePath("/dashboard");
  return { success: true, updatedBalance: newBal };
}

export async function getBankAccountsListAction() {
  const userId = await getActiveUserId();
  const wallets = await prisma.wallet.findMany({
    where: {
      ...(userId ? { userId } : {}),
      walletType: { in: ["CONTA_CORRENTE", "DEBITO", "CONTA"] }
    },
    orderBy: { title: "asc" }
  });

  const now = new Date();
  const curMonth = now.getUTCMonth() + 1;
  const curYear = now.getUTCFullYear();

  return await Promise.all(
    wallets.map(async (w) => {
      const bInfo = await calculateAccountBalance(w.id, curMonth, curYear);
      const s = bInfo.currentRealBalance ?? bInfo.finalBalance ?? Number(w.currentBalance || 0);
      return {
        id: w.id,
        banco: w.bankName || w.title,
        saldo: s,
        balance: s,
      };
    })
  );
}

export async function updateBankAccountMovementAction(input: {
  transactionId: string;
  type: "ENTRADA" | "SAIDA";
  description: string;
  amount: number;
  dateStr: string;
  movementType: string;
}) {
  const userId = await getActiveUserId();
  const tx = await prisma.transaction.findUnique({
    where: { id: input.transactionId },
    include: { wallet: true }
  });
  if (!tx) throw new Error("Transação não encontrada.");
  if (userId && tx.wallet?.userId && tx.wallet.userId !== userId) {
    throw new Error("Transação não encontrada ou sem permissão.");
  }

  const amount = Math.abs(Number(input.amount));
  if (isNaN(amount) || amount <= 0) throw new Error("Valor inválido.");
  const isEntrada = input.type === "ENTRADA";

  const dateParts = input.dateStr.split("-");
  const year = Number(dateParts[0]);
  const month = Number(dateParts[1]);
  const day = Number(dateParts[2] || 1);
  const txDate = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));

  const categoryMap: Record<string, string> = {
    SALARIO: "Salário",
    PIX_RECEBIDO: "Pix / Transferência",
    INJECAO: "Ajuste de Saldo",
    BOLETO: "Pagamento de Boleto",
    FATURA_CARTAO: "Pagamento de Fatura",
    PIX_ENVIADO: "Pix / Transferência",
    SAQUE: "Saque em Dinheiro",
    DEBITO_AUTOMATICO: "Débito Automático",
  };

  const categoryName = categoryMap[input.movementType] || (isEntrada ? "Entrada em Conta" : "Saída da Conta");
  const categoryColor = isEntrada ? "#10B981" : "#EF4444";

  let category = await prisma.category.findFirst({
    where: { name: { equals: categoryName, mode: "insensitive" } }
  });
  if (!category) {
    category = await prisma.category.create({
      data: { name: categoryName, color: categoryColor }
    });
  }

  // Preserva marcadores de compromisso se a transação for vinculada a compromisso pago
  const isComm = tx.source === "COMMITMENT" || (tx.tags && tx.tags.includes("#compromisso"));
  const finalTags = isComm
    ? (input.movementType.includes("#compromisso") ? input.movementType : `#compromisso #pago FORMA:${input.movementType} ${input.movementType}`)
    : input.movementType;

  const updatedTx = await prisma.transaction.update({
    where: { id: input.transactionId },
    data: {
      description: input.description.trim() || categoryName,
      amount,
      type: isEntrada ? "INCOME" : "EXPENSE",
      categoryId: category.id,
      date: txDate,
      paymentDate: txDate,
      purchaseDate: txDate,
      competenceDate: txDate,
      dueDate: txDate,
      competenceMonth: month,
      competenceYear: year,
      paymentMethod: mapMovementToPaymentMethod(input.movementType),
      tags: finalTags,
      status: "COMPLETED",
    }
  });

  // Sincroniza o saldo definitivo da conta
  if (tx.walletId) {
    await syncBankAccountBalance(tx.walletId);
  }

  revalidatePath("/contas");
  if (tx.walletId) {
    revalidatePath(`/contas/${tx.walletId}`);
    revalidatePath(`/cartoes/${tx.walletId}`);
  }
  revalidatePath("/cartoes");
  revalidatePath("/despesas");
  revalidatePath("/dashboard");
  revalidatePath("/receitas");
  revalidatePath("/compromissos");
  revalidatePath("/historico-pagamentos");

  return {
    id: updatedTx.id,
    description: updatedTx.description,
    amount: Number(updatedTx.amount),
    type: updatedTx.type,
    date: safeIsoDate(updatedTx.date),
    purchaseDate: safeIsoDate(updatedTx.purchaseDate || updatedTx.date),
    paymentDate: safeIsoDate(updatedTx.paymentDate || updatedTx.date),
    dueDate: safeIsoDate(updatedTx.dueDate || updatedTx.date),
    competenceDate: safeIsoDate(updatedTx.competenceDate || updatedTx.date),
    competenceMonth: updatedTx.competenceMonth,
    competenceYear: updatedTx.competenceYear,
    paymentMethod: updatedTx.paymentMethod,
    tags: updatedTx.tags,
    status: updatedTx.status,
  };
}

export async function createTicketExpense(
  walletId: string,
  description: string,
  category: string,
  amount: number,
  dateStr: string
) {
  const userId = await requireActiveUserId();
  const wallet = await prisma.wallet.findFirst({
    where: { id: walletId, userId }
  });
  if (!wallet) throw new Error("Carteira não encontrada ou não autorizada.");

  let dbCategory = await prisma.category.findFirst({
    where: { name: { equals: category, mode: "insensitive" } }
  }) || await prisma.category.findFirst({
    where: { name: category }
  });
  if (!dbCategory && category) {
    dbCategory = await prisma.category.create({
      data: { name: category, color: getCategoryColor(category) }
    });
  }

  const parts = dateStr.split("-");
  const date = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));

  await prisma.transaction.create({
    data: {
      userId,
      walletId,
      description,
      categoryId: dbCategory?.id,
      type: "EXPENSE",
      amount,
      date,
      source: "MANUAL"
    }
  });
  revalidatePath("/ticket");
}

export async function updateTicketExpense(
  id: string,
  description: string,
  category: string,
  amount: number,
  dateStr: string
) {
  const userId = await requireActiveUserId();
  const tx = await prisma.transaction.findFirst({
    where: { id, wallet: { userId } }
  });
  if (!tx) throw new Error("Despesa não encontrada ou não autorizada.");

  let dbCategory = await prisma.category.findFirst({
    where: { name: { equals: category, mode: "insensitive" } }
  }) || await prisma.category.findFirst({
    where: { name: category }
  });
  if (!dbCategory && category) {
    dbCategory = await prisma.category.create({
      data: { name: category, color: getCategoryColor(category) }
    });
  }

  const parts = dateStr.split("-");
  const date = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));

  await prisma.transaction.update({
    where: { id },
    data: {
      description,
      categoryId: dbCategory?.id,
      amount,
      date
    }
  });
  revalidatePath("/ticket");
}

export async function deleteTicketExpense(id: string) {
  const userId = await requireActiveUserId();
  const tx = await prisma.transaction.findFirst({
    where: { id, wallet: { userId } }
  });
  if (!tx) throw new Error("Despesa não encontrada ou não autorizada.");

  await prisma.transaction.update({
    where: { id },
    data: { deletedAt: new Date() }
  });
  revalidatePath("/ticket");
}

// ---------- Actions de Visão Geral de Despesas ----------

export async function getAllCardsOverview(
  month?: number | null | string,
  year: number = 2026,
  preloaded?: { wallets?: any[]; transactions?: any[]; paidInvoices?: any[] }
) {
  const userId = await requireActiveUserId();
  let wallets: any[] = [];
  if (preloaded?.wallets) {
    wallets = preloaded.wallets.filter((w: any) =>
      (!w.userId || w.userId === userId) &&
      ["CREDIT_CARD", "TICKET", "CONTA_CORRENTE"].includes(w.walletType)
    );
  } else {
    wallets = await prisma.wallet.findMany({
      where: {
        userId,
        walletType: { in: ["CREDIT_CARD", "TICKET", "CONTA_CORRENTE"] },
      },
      orderBy: { title: "asc" },
    });
  }

  const isAnnualView = !month || month === "ALL" || month === "0" || Number.isNaN(Number(month));

  let from: Date;
  let to: Date;
  let monthStart: Date;
  let monthEnd: Date;

  if (!isAnnualView) {
    const numMonth = Number(month);
    monthStart = new Date(Date.UTC(year, numMonth - 1, 1, 0, 0, 0));
    monthEnd   = new Date(Date.UTC(year, numMonth, 0, 23, 59, 59, 999));
    // Buffer ampliado para capturar o ciclo completo das faturas de cartão
    from = new Date(Date.UTC(year, numMonth - 2, 1, 0, 0, 0));
    to   = new Date(Date.UTC(year, numMonth, 15, 23, 59, 59, 999));
  } else {
    monthStart = new Date(Date.UTC(year, 0, 1, 0, 0, 0));
    monthEnd   = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));
    from = monthStart;
    to   = monthEnd;
  }

  const effectiveMonth = !isAnnualView ? Number(month) : (new Date().getMonth() + 1);
  await ensureRecurringExpensesForMonth(effectiveMonth, year);

  const walletIds = wallets.map((w) => w.id);
  const bankWallets = wallets.filter((w) => w.walletType !== "CREDIT_CARD");

  let rawTransactionsBatch: any[];
  let allExpensesBatch: any[];
  let allPaidInvoicesBatch: any[];
  let rawPeriodIncomesBatch: any[];
  let bankBalancesList: any[];

  if (preloaded?.transactions) {
    // ⚡ Utiliza o cache pré-carregado em memória (Zero I/O no banco)
    allExpensesBatch = preloaded.transactions.filter(
      (t: any) => walletIds.includes(t.walletId) && t.type === "EXPENSE" && !t.deletedAt && t.source !== "RECURRING_PROJECTION"
    );
    rawTransactionsBatch = allExpensesBatch;
    allPaidInvoicesBatch = preloaded.paidInvoices
      ? preloaded.paidInvoices.filter((p: any) => walletIds.includes(p.walletId))
      : [];
    rawPeriodIncomesBatch = preloaded.transactions.filter(
      (t: any) => walletIds.includes(t.walletId) && t.type === "INCOME" && !t.deletedAt
    );
    bankBalancesList = await Promise.all(
      bankWallets.map(async (w) => {
        const info = await calculateAccountBalance(w.id, effectiveMonth, year, w, preloaded.transactions);
        return { walletId: w.id, info };
      })
    );
  } else {
    // DISPARA QUERIES AGREGADAS EM PARALELO PARA TODAS AS CARTEIRAS (Elimina o problema N+1)
    [
      rawTransactionsBatch,
      allExpensesBatch,
      allPaidInvoicesBatch,
      rawPeriodIncomesBatch,
      bankBalancesList
    ] = await Promise.all([
      // 1. Despesas no período para todas as carteiras em 1 query única
      (prisma.transaction as any).findMany({
        where: {
          walletId: { in: walletIds },
          wallet: { userId },
          type: "EXPENSE",
          source: { not: "RECURRING_PROJECTION" },
          OR: [
            ...(!isAnnualView ? [{ competenceMonth: Number(month), competenceYear: year }] : [{ competenceYear: year }]),
            { competenceDate: { gte: from, lte: to } },
            { purchaseDate: { gte: from, lte: to } },
            { date: { gte: from, lte: to } },
            { paymentDate: { gte: from, lte: to } },
            { dueDate: { gte: from, lte: to } }
          ],
          deletedAt: null,
        },
        include: { category: true },
        orderBy: { date: "asc" },
      }),

      // 2. Todas as despesas para cálculo de limite usado e projeções em 1 query única com select enxuto
      prisma.transaction.findMany({
        where: {
          walletId: { in: walletIds },
          wallet: { userId },
          type: "EXPENSE",
          deletedAt: null,
          source: { not: "RECURRING_PROJECTION" }
        },
        select: {
          id: true,
          walletId: true,
          amount: true,
          date: true,
          dueDate: true,
          purchaseDate: true,
          competenceDate: true,
          status: true,
          competenceMonth: true,
          competenceYear: true,
          currentInstallment: true,
          installmentsCount: true,
          tags: true,
          source: true,
          description: true,
        }
      }),

      // 3. Pagamentos de faturas para todas as carteiras em 1 query única
      (prisma as any).invoicePayment.findMany({
        where: { walletId: { in: walletIds }, wallet: { userId } }
      }),

      // 4. Entradas no período para todas as carteiras em 1 query única
      prisma.transaction.findMany({
        where: {
          walletId: { in: walletIds },
          wallet: { userId },
          type: "INCOME",
          OR: [
            ...(!isAnnualView ? [{ competenceMonth: Number(month), competenceYear: year }] : [{ competenceYear: year }]),
            { competenceDate: { gte: from, lte: to } },
            { date: { gte: from, lte: to } }
          ],
          deletedAt: null,
        },
        select: {
          walletId: true,
          amount: true,
          date: true,
          competenceDate: true,
          competenceMonth: true,
          competenceYear: true,
          status: true
        },
      }),

      // 5. Saldo histórico apenas para contas correntes/tickets (cartões de crédito não usam)
      Promise.all(
        bankWallets.map(async (w) => {
          const info = await calculateAccountBalance(w.id, effectiveMonth, year, w);
          return { walletId: w.id, info };
        })
      )
    ]);
  }

  // Agrupamentos em memória para mapeamento instantâneo
  const rawTransactionsByWallet = new Map<string, any[]>();
  for (const t of rawTransactionsBatch) {
    let list = rawTransactionsByWallet.get(t.walletId);
    if (!list) {
      list = [];
      rawTransactionsByWallet.set(t.walletId, list);
    }
    list.push(t);
  }

  const allExpensesByWallet = new Map<string, any[]>();
  for (const t of allExpensesBatch) {
    let list = allExpensesByWallet.get(t.walletId);
    if (!list) {
      list = [];
      allExpensesByWallet.set(t.walletId, list);
    }
    list.push(t);
  }

  const paidInvoicesByWallet = new Map<string, any[]>();
  for (const p of allPaidInvoicesBatch) {
    let list = paidInvoicesByWallet.get(p.walletId);
    if (!list) {
      list = [];
      paidInvoicesByWallet.set(p.walletId, list);
    }
    list.push(p);
  }

  const rawPeriodIncomesByWallet = new Map<string, any[]>();
  for (const t of rawPeriodIncomesBatch) {
    let list = rawPeriodIncomesByWallet.get(t.walletId);
    if (!list) {
      list = [];
      rawPeriodIncomesByWallet.set(t.walletId, list);
    }
    list.push(t);
  }

  const bankBalanceMap = new Map<string, any>();
  for (const b of bankBalancesList) {
    bankBalanceMap.set(b.walletId, b.info);
  }

  const result = wallets.map((w) => {
    const isCredit = w.walletType === "CREDIT_CARD";
    const balanceInfo = isCredit
      ? { initialBalance: 0, carryoverBalance: 0, previousBalance: 0, totalAvailable: 0, monthIncome: 0, monthExpense: 0, finalBalance: 0, currentRealBalance: 0 }
      : (bankBalanceMap.get(w.id) || { initialBalance: 0, carryoverBalance: 0, previousBalance: 0, totalAvailable: 0, monthIncome: 0, monthExpense: 0, finalBalance: 0, currentRealBalance: Number(w.initialBalance || 0) });

    const rawTransactions = rawTransactionsByWallet.get(w.id) || [];
    const isBank = !isCredit && w.walletType !== "TICKET";

    const transactions = rawTransactions.filter((t: any) => {
      if (isCredit) {
        if (!isAnnualView && month) {
          return isTransactionInInvoice(t, Number(month), year, (w as any).diaFechamento ?? 1, w.vencimento ?? 10);
        }
        const compYear = t.competenceYear || new Date(t.dueDate || t.date).getFullYear();
        return compYear === year;
      }

      // Para conta corrente:
      // Conta corrente não possui "Pendente" nem "Gasto no Mês" projetado.
      // Apenas despesas que foram de fato efetivadas/liquidadas (status !== "PENDING")
      // e compromissos que já receberam baixa transitam pelo extrato!
      if (isBank && (t.status === "PENDING" || (t.source === "COMMITMENT" && t.status !== "COMPLETED" && t.status !== "PAID"))) {
        return false;
      }

      if (isAnnualView) {
        const compYear = t.competenceYear || new Date(t.paymentDate || t.date).getUTCFullYear();
        return compYear === year;
      }

      const numM = Number(month);
      const payD = t.paymentDate ? new Date(t.paymentDate) : null;
      const dueD = t.dueDate ? new Date(t.dueDate) : (t.competenceDate ? new Date(t.competenceDate) : null);

      // 1. Se foi pago neste mês (paymentDate no mês selecionado): dinheiro saiu da conta neste mês
      if (payD && payD >= monthStart && payD <= monthEnd) return true;

      // 2. Se a competência / vencimento é deste mês
      const isCompThisMonth = (t.competenceMonth === numM && (t.competenceYear || year) === year) ||
        (dueD && dueD >= monthStart && dueD <= monthEnd);

      return isCompThisMonth;
    });

    const filteredTransactions = isCredit
      ? transactions
      : transactions.filter((t: any) => !isInvoicePaymentTransaction(t) && !isSubscriptionPaymentTransaction(t));

    const allExpenses = allExpensesByWallet.get(w.id) || [];

    // Para cartão de crédito: faturaAtual é SEMPRE a fatura do mês de referência (effectiveMonth),
    // e NUNCA a soma anual de todas as faturas do histórico
    const currentMonthCreditTxs = isCredit
      ? allExpenses.filter((t: any) =>
          isTransactionInInvoice(t, effectiveMonth, year, (w as any).diaFechamento ?? 1, w.vencimento ?? 10)
        )
      : [];

    const faturaAtual = isCredit
      ? currentMonthCreditTxs.reduce((s: number, t: any) => isTransactionEstorno(t) ? s : s + Number(t.amount || 0), 0)
      : filteredTransactions.reduce((s: number, t: any) => s + Number(t.amount || 0), 0);

    const faturaPaga = isCredit
      ? currentMonthCreditTxs
          .filter((t: any) => t.status === "COMPLETED" || t.status === "PAID" || t.status === "pago" || t.status === "confirmado")
          .reduce((s: number, t: any) => isTransactionEstorno(t) ? s : s + Number(t.amount || 0), 0)
      : filteredTransactions
          .filter((t: any) => t.status === "COMPLETED" || t.status === "pago" || t.status === "confirmado")
          .reduce((s: number, t: any) => s + Number(t.amount || 0), 0);

    const faturaPendente = isCredit
      ? currentMonthCreditTxs
          .filter((t: any) => t.status === "PENDING" || (t.status !== "COMPLETED" && t.status !== "PAID" && t.status !== "pago" && t.status !== "confirmado"))
          .reduce((s: number, t: any) => isTransactionEstorno(t) ? s : s + Number(t.amount || 0), 0)
      : filteredTransactions
          .filter((t: any) => t.status === "PENDING" || (t.status !== "COMPLETED" && t.status !== "pago" && t.status !== "confirmado"))
          .reduce((s: number, t: any) => s + Number(t.amount || 0), 0);

    // Para cartão de crédito: limitTotal é o limite de crédito.
    // Para conta corrente e ticket: limitTotal é o SALDO FINAL ACUMULADO.
    const limitTotal = isCredit
      ? Number(w.creditLimit || 0)
      : balanceInfo.finalBalance;

    const nowCur = new Date();
    const curMonthNow = nowCur.getMonth() + 1;
    const curYearNow = nowCur.getFullYear();
    const curMonthCreditTxs = isCredit
      ? allExpenses.filter((t: any) =>
          isTransactionInInvoice(t, curMonthNow, curYearNow, (w as any).diaFechamento ?? 1, w.vencimento ?? 10)
        )
      : [];
    const faturaMesAtual = isCredit
      ? curMonthCreditTxs.reduce((s: number, t: any) => isTransactionEstorno(t) ? s : s + Number(t.amount || 0), 0)
      : 0;

    const walletPaidInvoices = paidInvoicesByWallet.get(w.id) || [];
    const paidRecord = walletPaidInvoices.find((p: any) => p.year === year && p.month === effectiveMonth);
    const isCardFullyPaid = isCredit
      ? (Boolean(paidRecord) || (currentMonthCreditTxs.length > 0 && faturaPendente <= 0))
      : false;

    let limitUsed = 0;
    if (isCredit) {
      const paidKeys = new Set(walletPaidInvoices.map((p: any) => `${p.month}-${p.year}`));
      const refAbs = year * 12 + effectiveMonth;

      // Mesma regra da página do cartão (/cartoes/[id]):
      // Limite Comprometido = Fatura Corrente (se não paga) + Faturas Futuras (competências > mês de referência não pagas)
      const faturaCorrenteComprometida = isCardFullyPaid ? 0 : Math.max(0, faturaAtual);
      const faturasFuturas = allExpenses
        .filter((t: any) => {
          if (!t || !Number(t.amount || 0)) return false;
          const comp = getTransactionCompetence(t, (w as any).diaFechamento ?? 1, w.vencimento ?? 10);
          const isFuture = (comp.year * 12 + comp.month) > refAbs;
          const isPaid = paidKeys.has(`${comp.month}-${comp.year}`);
          return isFuture && !isPaid;
        })
        .reduce((s: number, t: any) => isTransactionEstorno(t) ? s : s + Number(t.amount || 0), 0);

      limitUsed = faturaCorrenteComprometida + faturasFuturas;
    } else {
      limitUsed = balanceInfo.monthExpense;
    }

    const titleDigits = w.title.replace(/\D/g, "").slice(-4).padStart(4, "0");
    const lastDigits  = titleDigits ? `**** ${titleDigits}` : "**** ----";

    // Total gasto / saídas da conta no período selecionado (Mês ou Ano)
    // Para conta corrente, apenas saídas efetivadas no extrato
    const accountExpenses = transactions.reduce((s: number, t: any) => s + Number(t.amount), 0);
    const totalSpentInPeriod = accountExpenses;

    // Entradas na conta no período selecionado
    const rawPeriodIncomes = rawPeriodIncomesByWallet.get(w.id) || [];
    const periodIncomes = rawPeriodIncomes.filter((t) => {
      // Para conta corrente, apenas entradas efetivadas contam como recebidas
      if (isBank && (t as any).status === "PENDING") {
        return false;
      }
      if ((t as any).competenceMonth != null && (t as any).competenceYear != null) {
        if (!isAnnualView) {
          return (t as any).competenceMonth === Number(month) && (t as any).competenceYear === year;
        }
        return (t as any).competenceYear === year;
      }
      const d = new Date((t as any).competenceDate || t.date);
      return d >= from && d <= to;
    });
    const accountIncomes = periodIncomes.reduce((s, t) => s + Number(t.amount), 0);

    const dueDateInfo = getInvoiceDueDateInfo(
      (w as any).diaFechamento ?? 1,
      w.vencimento ?? 10,
      effectiveMonth,
      year
    );

    // Pendência do Próximo Mês: Conta Corrente NÃO tem pendente (apenas cartão / benefícios)
    const nextMonthNum = effectiveMonth === 12 ? 1 : effectiveMonth + 1;
    const nextYearNum = effectiveMonth === 12 ? year + 1 : year;

    const isDateInTargetMonth = (rawDate: any) => {
      if (!rawDate) return false;
      if (typeof rawDate === "string") {
        const clean = rawDate.split("T")[0];
        const [y, m] = clean.split("-").map(Number);
        if (y === nextYearNum && m === nextMonthNum) return true;
      }
      const d = new Date(rawDate);
      if (isNaN(d.getTime())) return false;
      const utcY = d.getUTCFullYear();
      const utcM = d.getUTCMonth() + 1;
      const brt = new Date(d.getTime() - 3 * 3600 * 1000);
      const brtY = brt.getUTCFullYear();
      const brtM = brt.getUTCMonth() + 1;
      return (utcY === nextYearNum && utcM === nextMonthNum) || (brtY === nextYearNum && brtM === nextMonthNum);
    };

    const totalPendenteProximoMes = isBank
      ? 0
      : allExpenses
          .filter((t: any) => {
            const isPending = t.status === "PENDING" || (t.status !== "COMPLETED" && t.status !== "PAID" && t.status !== "pago" && t.status !== "confirmado" && t.status !== "RECEBIDO");
            if (!isPending) return false;

            // Se for cartão de crédito com competência explicitamente definida:
            if (isCredit && t.competenceMonth != null && t.competenceYear != null) {
              return t.competenceMonth === nextMonthNum && t.competenceYear === nextYearNum;
            }

            return isDateInTargetMonth(t.dueDate) || isDateInTargetMonth(t.date) || isDateInTargetMonth(t.purchaseDate);
          })
          .reduce((s: number, t: any) => s + Number(t.amount || 0), 0);

    const rawBankBal = Number(w.currentBalance ?? balanceInfo.currentRealBalance ?? 0);
    const resolvedBankBalance = rawBankBal;

    return {
      id:               w.id,
      title:            w.title,
      bankName:         w.bankName || w.title,
      walletType:       w.walletType,
      tipo:             w.walletType,
      saldoAtual:       isCredit ? 0 : resolvedBankBalance,
      currentRealBalance: isCredit ? 0 : resolvedBankBalance,
      balance:          isCredit ? 0 : resolvedBankBalance,
      holder:           (w as any).holder || "",
      agencia:          w.agencia || "",
      conta:            w.conta || "",
      lastDigits,
      cardBrand:        isCredit ? "VISA" : "",
      limitTotal:       isCredit ? limitTotal : resolvedBankBalance,
      limitUsed:        isCredit ? Math.max(0, limitUsed) : limitUsed,
      faturaAtual,
      faturaMesAtual,
      faturaPaga,
      faturaPendente,
      accountExpenses,
      totalSpentInPeriod,
      accountIncomes,
      isAnnualView,
      periodExpenseCount: transactions.length,
      periodIncomeCount:  periodIncomes.length,
      carryoverBalance: balanceInfo.carryoverBalance,
      monthIncome:      isAnnualView ? accountIncomes : balanceInfo.monthIncome,
      monthExpense:     isAnnualView ? accountExpenses : balanceInfo.monthExpense,
      finalBalance:     balanceInfo.finalBalance,
      gastoMes:         isAnnualView ? accountExpenses : balanceInfo.monthExpense,
      recargaMes:       isAnnualView ? accountIncomes : balanceInfo.monthIncome,
      totalPendenteProximoMes: Math.round(totalPendenteProximoMes * 100) / 100,
      vencimento:       w.vencimento ?? 10,
      diaFechamento:    (w as any).diaFechamento ?? 1,
      melhorDiaCompra:  (w as any).diaFechamento ? (((w as any).diaFechamento % 31) + 1) : 2,
      color:            "from-indigo-600 via-purple-600 to-violet-600",
      vencimentoStr:    dueDateInfo.dateStr,
      isPast:           dueDateInfo.isPast,
      billingMonth:     dueDateInfo.billingMonth,
      billingYear:      dueDateInfo.billingYear,
      isPaid:           isCardFullyPaid,
      paidAmount:       paidRecord ? Number(paidRecord.amount) : 0,
      paidAt:           paidRecord ? paidRecord.paidAt.toISOString() : null,
    };
  });

  return result;
}

export async function getRecurringExpensesAction(
  month?: number | null | string,
  year: number = 2026,
  preloadedTransactions?: any[]
) {
  const isAnnualView = !month || month === "ALL" || month === "0" || Number.isNaN(Number(month));
  const numMonth = !isAnnualView ? Number(month) : null;

  let from: Date;
  let to: Date;
  if (!isAnnualView && numMonth) {
    if (!preloadedTransactions) {
      await ensureRecurringExpensesForMonth(numMonth, year);
    }
    from = new Date(Date.UTC(year, numMonth - 1, 1, 0, 0, 0));
    to   = new Date(Date.UTC(year, numMonth, 0, 23, 59, 59, 999));
  } else {
    from = new Date(Date.UTC(year, 0, 1, 0, 0, 0));
    to   = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));
  }

  let txs: any[];
  if (preloadedTransactions) {
    txs = preloadedTransactions.filter((t: any) => {
      if (t.type !== "EXPENSE" || t.deletedAt || t.source === "RECURRING_PROJECTION") return false;
      const isRec = t.isRecurring ||
        (t.tags && (t.tags.toLowerCase().includes("assinatura") || t.tags.toLowerCase().includes("recorrente")));
      if (!isRec) return false;

      if (!isAnnualView && numMonth) {
        if (t.competenceMonth === numMonth && t.competenceYear === year) return true;
        const refD = new Date(t.dueDate || t.competenceDate || t.paymentDate || t.date);
        return refD >= from && refD <= to;
      } else {
        if (t.competenceYear === year) return true;
        const refD = new Date(t.dueDate || t.competenceDate || t.paymentDate || t.date);
        return refD >= from && refD <= to;
      }
    });
  } else {
    const userId = await getActiveUserId();
    txs = await (prisma.transaction as any).findMany({
      where: {
        wallet: { userId },
        type: "EXPENSE",
        deletedAt: null,
        source: { not: "RECURRING_PROJECTION" },
        OR: [
          { isRecurring: true },
          { tags: { contains: "assinatura", mode: "insensitive" } },
          { tags: { contains: "recorrente", mode: "insensitive" } },
        ],
        AND: [
          !isAnnualView && numMonth
            ? {
                OR: [
                  { competenceMonth: numMonth, competenceYear: year },
                  { date: { gte: from, lte: to } },
                  { competenceDate: { gte: from, lte: to } },
                  { dueDate: { gte: from, lte: to } },
                  { paymentDate: { gte: from, lte: to } },
                ]
              }
            : {
                OR: [
                  { competenceYear: year },
                  { date: { gte: from, lte: to } },
                  { competenceDate: { gte: from, lte: to } },
                  { dueDate: { gte: from, lte: to } },
                  { paymentDate: { gte: from, lte: to } },
                ]
              }
        ]
      },
      include: {
        wallet: true,
        category: true,
      },
      orderBy: [
        { dueDate: "asc" },
        { date: "asc" }
      ]
    });
  }

  return (txs as any[]).map(t => {
    const isCredit = t.wallet?.walletType === "CREDIT_CARD";
    const refDate = t.dueDate || t.competenceDate || t.date;
    const d = new Date(refDate);
    const day = t.recurringDay || d.getUTCDate();
    const billingDayText = `Todo dia ${String(day).padStart(2, "0")}`;

    let formaPagamento = t.wallet?.title || "Conta";
    if (isCredit) {
      formaPagamento = `Cartão ${t.wallet?.title}`;
    } else if (t.paymentMethod) {
      formaPagamento = `${t.wallet?.title} (${t.paymentMethod})`;
    } else {
      formaPagamento = `${t.wallet?.title} (Débito / Pix)`;
    }

    let statusLabel = "Agendado";
    let statusStyle = "bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800";

    if (isCredit) {
      statusLabel = "Na Fatura";
      statusStyle = "bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800";
    } else if (t.status === "COMPLETED" || t.status === "pago") {
      statusLabel = "Pago";
      statusStyle = "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800";
    } else if (t.status === "PENDING") {
      statusLabel = "Pendente";
      statusStyle = "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800";
    }

    return {
      id: t.id,
      description: t.description,
      categoryName: t.category?.name || "Geral",
      billingDayText,
      formaPagamento,
      amount: Number(t.amount),
      status: statusLabel,
      statusStyle,
      isCredit,
      isPaid: t.status === "COMPLETED" || t.status === "pago",
      walletId: t.walletId,
    };
  });
}

export async function getRealRevenueAction(
  month: number | null | string,
  year: number = 2026,
  preloadedTransactions?: any[]
) {
  const isAnnualView = !month || month === "ALL" || month === "0" || Number.isNaN(Number(month));
  const monthNum = isAnnualView ? null : Number(month);

  let from: Date;
  let to: Date;

  if (monthNum) {
    from = new Date(Date.UTC(year, monthNum - 1, 1, 0, 0, 0));
    to = new Date(Date.UTC(year, monthNum, 0, 23, 59, 59, 999));
  } else {
    from = new Date(Date.UTC(year, 0, 1, 0, 0, 0));
    to = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));
  }

  let transactions: any[];
  if (preloadedTransactions) {
    transactions = preloadedTransactions.filter((t: any) => {
      if (t.type !== "INCOME" || t.deletedAt) return false;
      if (!isAnnualView && monthNum) {
        if (t.competenceMonth === monthNum && t.competenceYear === year) return true;
        const d = new Date(t.competenceDate || t.paymentDate || t.date);
        return d >= from && d <= to;
      } else {
        if (t.competenceYear === year) return true;
        const d = new Date(t.competenceDate || t.paymentDate || t.date);
        return d >= from && d <= to;
      }
    });
  } else {
    const userId = await getActiveUserId();
    transactions = await prisma.transaction.findMany({
      where: {
        wallet: { userId },
        type: "INCOME",
        deletedAt: null,
        ...(!isAnnualView ? {
          OR: [
            { competenceMonth: monthNum, competenceYear: year },
            { competenceDate: { gte: from, lte: to } },
            { date: { gte: from, lte: to } }
          ]
        } : {
          OR: [
            { competenceYear: year },
            { competenceDate: { gte: from, lte: to } },
            { date: { gte: from, lte: to } }
          ]
        })
      },
      include: { wallet: true },
    });
  }

  let total = 0;
  transactions.forEach((t) => {
    const isRealized = t.status === "COMPLETED" || t.status === "PAID";
    const wType = (t.wallet?.walletType || "").toUpperCase();
    const isBenefit = ["TICKET", "BENEFICIO", "BENEFÍCIO"].includes(wType);
    if (isRealized && !isBenefit) {
      total += Number(t.amount);
    }
  });

  return Math.round(total * 100) / 100;
}

export async function getPendingRevenuesAction(
  month?: number | null | string,
  year: number = 2026,
  preloadedTransactions?: any[]
) {
  const now = new Date();
  const targetYear = year || now.getFullYear();
  const targetMonth = month && month !== "ALL" && !isNaN(Number(month)) ? Number(month) : (now.getMonth() + 1);

  const BENEFIT_TYPES = [
    "TICKET", "BENEFICIO", "BENEFÍCIO", 
    "ticket", "beneficio", "benefício", 
    "Ticket", "Benefício", "Beneficio"
  ];

  const targetRefMonth = `${targetYear}-${String(targetMonth).padStart(2, "0")}`;

  let transactions: any[];
  if (preloadedTransactions) {
    transactions = preloadedTransactions.filter((t: any) => {
      if (t.type !== "INCOME" || t.deletedAt) return false;
      const wType = (t.wallet?.walletType || "").toUpperCase();
      return !BENEFIT_TYPES.some(b => b.toUpperCase() === wType);
    });
  } else {
    const userId = await getActiveUserId();
    transactions = await prisma.transaction.findMany({
      where: {
        wallet: {
          userId,
          walletType: { notIn: BENEFIT_TYPES }
        },
        type: "INCOME",
        deletedAt: null,
      },
      include: { wallet: true },
      orderBy: { date: "asc" }
    });
  }

  const filtered = transactions.filter((t: any) => {
    // 1. Status: deve ser pendente (status !== 'RECEBIDO' ou !isReceived)
    const st = (t.status || "").toUpperCase();
    const isReceived = ["COMPLETED", "PAID", "RECEBIDO"].includes(st);
    if (isReceived) return false;

    // 2. Isolamento de benefício / ticket
    const wType = (t.wallet?.walletType || "").toUpperCase();
    if (BENEFIT_TYPES.some(b => b.toUpperCase() === wType)) return false;

    // 3. Regra para Capturar as Receitas Pendentes:
    if ((t as any).referenceMonth) {
      return String((t as any).referenceMonth).substring(0, 7) === targetRefMonth;
    }

    if (t.competenceMonth != null && t.competenceYear != null) {
      return t.competenceMonth === targetMonth && t.competenceYear === targetYear;
    }

    if (t.competenceDate) {
      const cDate = new Date(t.competenceDate);
      if (!isNaN(cDate.getTime())) {
        return cDate.getUTCFullYear() === targetYear && (cDate.getUTCMonth() + 1) === targetMonth;
      }
      return false;
    }

    const d = new Date(t.paymentDate || t.date);
    if (!isNaN(d.getTime())) {
      return d.getUTCFullYear() === targetYear && (d.getUTCMonth() + 1) === targetMonth;
    }

    return false;
  });

  const total = filtered.reduce((s, t) => s + Number(t.amount || 0), 0);

  return {
    items: filtered.map(t => ({
      id: t.id,
      description: t.description,
      amount: Number(t.amount),
      status: t.status,
      date: t.date ? new Date(t.date).toISOString().split("T")[0] : "",
      referenceMonth: (t as any).referenceMonth || (t.competenceDate ? new Date(t.competenceDate).toISOString().substring(0, 7) : undefined),
      competenceMonth: t.competenceMonth,
      competenceYear: t.competenceYear
    })),
    total: Math.round(total * 100) / 100
  };
}

// ---------- Actions de Pagamento de Faturas ----------

// Retorna as despesas que compõem a fatura de competência (month/year) de um cartão,
// respeitando o ciclo de fechamento/vencimento (e não o mês calendário da compra).
async function getCardInvoiceTransactions(cardWalletId: string, month: number, year: number) {
  const card = await prisma.wallet.findUnique({
    where: { id: cardWalletId },
    select: { diaFechamento: true, vencimento: true },
  } as any);
  const fechamento = (card as any)?.diaFechamento ?? 1;
  const vencimento = (card as any)?.vencimento ?? 10;

  const txs: any[] = await (prisma.transaction as any).findMany({
    where: {
      walletId: cardWalletId,
      type: "EXPENSE",
      deletedAt: null,
      source: { not: "RECURRING_PROJECTION" },
    },
  });

  return txs.filter((t) => isTransactionInInvoice(t, month, year, fechamento, vencimento));
}

export async function payCardInvoiceAction(
  cardWalletId: string,
  month: number,
  year: number,
  amount: number,
  paymentWalletId?: string,
  paymentDateStr?: string,
  deductFromBalance: boolean = true
) {
  const userId = await requireActiveUserId();

  const card = await prisma.wallet.findUnique({
    where: { id: cardWalletId, userId },
  });
  if (!card) throw new Error("Cartão não encontrado ou não autorizado.");

  const payDate = paymentDateStr ? parseInputDate(paymentDateStr) : new Date();
  let paymentTransactionId: string | null = null;

  if (deductFromBalance && paymentWalletId && paymentWalletId !== "NONE") {
    const paymentWallet = await prisma.wallet.findUnique({
      where: { id: paymentWalletId, userId },
    });

    if (paymentWallet) {
      let invoiceCat = await prisma.category.findFirst({
        where: { name: { equals: "Pagamento de Fatura", mode: "insensitive" } },
      });
      if (!invoiceCat) {
        invoiceCat = await prisma.category.create({
          data: {
            name: "Pagamento de Fatura",
            color: "#6366F1",
          },
        });
      }

      const monthName = getMonthName(month);
      const tx = await prisma.transaction.create({
        data: {
          userId: paymentWallet.userId || userId,
          walletId: paymentWallet.id,
          categoryId: invoiceCat.id,
          description: `Pagamento de Fatura - ${card.title || card.bankName} (${monthName}/${year})`,
          type: "EXPENSE",
          amount: amount,
          date: payDate,
          paymentDate: payDate,
          competenceDate: payDate,
          source: "MANUAL",
          tags: "#pagamentodefatura #fatura_cartao",
        },
      });
      paymentTransactionId = tx.id;

      // Sincroniza imediatamente o saldo da conta bancária
      await syncBankAccountBalance(paymentWallet.id);
    }
  }

  await (prisma as any).invoicePayment.upsert({
    where: {
      walletId_month_year: {
        walletId: cardWalletId,
        month,
        year,
      },
    },
    create: {
      userId: card.userId || userId,
      walletId: cardWalletId,
      month,
      year,
      amount: amount,
      paymentWalletId: (deductFromBalance && paymentWalletId && paymentWalletId !== "NONE") ? paymentWalletId : null,
      paymentTransactionId: deductFromBalance ? paymentTransactionId : null,
      paidAt: payDate,
    },
    update: {
      userId: card.userId || userId,
      amount: amount,
      paymentWalletId: (deductFromBalance && paymentWalletId && paymentWalletId !== "NONE") ? paymentWalletId : null,
      paymentTransactionId: deductFromBalance ? paymentTransactionId : null,
      paidAt: payDate,
    },
  });

  // Atualiza todas as transações do ciclo da fatura para COMPLETED
  const invoiceTxs = await getCardInvoiceTransactions(cardWalletId, month, year);
  if (invoiceTxs.length > 0) {
    await prisma.transaction.updateMany({
      where: { id: { in: invoiceTxs.map((t) => t.id) } },
      data: { status: "COMPLETED" },
    });
  }

  safeRevalidatePath("/despesas");
  safeRevalidatePath("/cartoes");
  safeRevalidatePath("/cartoes/" + cardWalletId);
  safeRevalidatePath("/dashboard");
  safeRevalidatePath("/contas");
  safeRevalidatePath("/compromissos");
  return { success: true };
}

export async function undoCardInvoicePaymentAction(
  cardWalletId: string,
  month: number,
  year: number
) {
  try {
    const userId = await getActiveUserId();

    const card = await prisma.wallet.findFirst({
      where: { id: cardWalletId, userId },
    });
    if (!card) return { success: true };

    const dueDateInfo = getInvoiceDueDateInfo(
      (card as any).diaFechamento ?? 1,
      card.vencimento ?? 10,
      month,
      year
    );
    // Busca o pagamento da fatura pelo mês de competência exato
    const payments = await (prisma as any).invoicePayment.findMany({
      where: {
        walletId: cardWalletId,
        month,
        year,
      },
      orderBy: { paidAt: "desc" },
    });

    const specificPayment = payments[0] || null;

    let refundedWalletId: string | null = null;
    let refundedAmount: number = 0;

    if (specificPayment) {
      if (specificPayment.paymentTransactionId) {
        try {
          await prisma.transaction.updateMany({
            where: { id: specificPayment.paymentTransactionId },
            data: { deletedAt: new Date() },
          });
        } catch (e) {
          console.warn("Aviso ao remover transação de baixa da fatura:", e);
        }
      }

      // Se houve débito em conta bancária, estorna o saldo
      if (specificPayment.paymentWalletId && specificPayment.amount) {
        try {
          await syncBankAccountBalance(specificPayment.paymentWalletId);
          refundedWalletId = specificPayment.paymentWalletId;
          refundedAmount = Number(specificPayment.amount || 0);
        } catch (e) {
          console.warn("Aviso ao estornar saldo bancário da fatura:", e);
        }
      }

      try {
        await (prisma as any).invoicePayment.delete({
          where: { id: specificPayment.id },
        });
      } catch (e) {
        console.warn("Aviso ao deletar registro invoicePayment:", e);
      }
    }

    // Atualiza as transações do ciclo da fatura de volta para PENDING
    try {
      const invoiceTxs = await getCardInvoiceTransactions(cardWalletId, month, year);
      if (invoiceTxs.length > 0) {
        await prisma.transaction.updateMany({
          where: { id: { in: invoiceTxs.map((t) => t.id) } },
          data: { status: "PENDING" },
        });
      }
    } catch (e) {
      console.warn("Aviso ao resetar status das despesas do cartão:", e);
    }

    safeRevalidatePath("/despesas");
    safeRevalidatePath("/cartoes");
    safeRevalidatePath("/cartoes/" + cardWalletId);
    safeRevalidatePath("/dashboard");
    safeRevalidatePath("/contas");
    safeRevalidatePath("/compromissos");
    return { success: true, refundedWalletId, refundedAmount };
  } catch (error: any) {
    console.error("Erro em undoCardInvoicePaymentAction:", error);
    return { success: false, error: error?.message || "Erro ao desfazer pagamento da fatura." };
  }
}

export async function getPaidInvoicesAction(
  month?: number | null | string,
  year: number = 2026,
  preloaded?: { wallets?: any[]; paidInvoices?: any[] }
) {
  let paidInvoices: any[];
  let walletsList: any[];

  if (preloaded?.paidInvoices && preloaded?.wallets) {
    paidInvoices = preloaded.paidInvoices;
    walletsList = preloaded.wallets;
  } else {
    const userId = await getActiveUserId();
    [paidInvoices, walletsList] = await Promise.all([
      (prisma as any).invoicePayment.findMany({
        where: { wallet: { userId } },
        include: { wallet: true },
        orderBy: { paidAt: "desc" },
      }),
      prisma.wallet.findMany({
        where: { userId },
        select: { id: true, title: true, bankName: true },
      }),
    ]);
  }

  const walletsMap = new Map(walletsList.map((w: any) => [w.id, w]));

  const isAnnualView = !month || month === "ALL" || month === "0" || Number.isNaN(Number(month));

  const filtered = paidInvoices.filter((p: any) => {
    if (!isAnnualView) {
      const numMonth = Number(month);
      if (p.month === numMonth && p.year === year) return true;
      const paidDate = new Date(p.paidAt);
      return (paidDate.getUTCMonth() + 1 === numMonth && paidDate.getUTCFullYear() === year);
    } else {
      if (p.year === year) return true;
      const paidDate = new Date(p.paidAt);
      return paidDate.getUTCFullYear() === year;
    }
  });

  return filtered.map((p: any) => {
    const cardWallet = walletsMap.get(p.walletId) || p.wallet;
    const sourceWallet = p.paymentWalletId ? walletsMap.get(p.paymentWalletId) : null;
    const paymentWalletTitle = sourceWallet ? sourceWallet.title : "Sem Débito em Conta";

    return {
      id: p.id,
      walletId: p.walletId,
      cardTitle: cardWallet?.title || "Cartão",
      bankName: cardWallet?.bankName || cardWallet?.title || "Cartão",
      month: p.month,
      year: p.year,
      amount: Number(p.amount),
      paidAt: p.paidAt ? (typeof p.paidAt === "string" ? p.paidAt : p.paidAt.toISOString()) : new Date().toISOString(),
      paymentWalletId: p.paymentWalletId,
      paymentWalletTitle,
    };
  });
}

// ---------- Actions de Ciclo de Vida de Despesas (Contas / Boletos / Pix) ----------

export async function getUpcomingBillsWindowAction(
  month?: number | null | string,
  year: number = 2026,
  preloaded?: { wallets?: any[]; transactions?: any[]; paidInvoices?: any[] }
) {
  const now = new Date();
  const curYear = year || now.getFullYear();
  const isAnnualView = !month || month === "ALL" || month === "0" || Number.isNaN(Number(month));
  const targetMonth = isAnnualView ? null : Number(month);

  const from = isAnnualView
    ? new Date(Date.UTC(curYear, 0, 1, 0, 0, 0))
    : new Date(Date.UTC(curYear, (targetMonth || 1) - 1, 1, 0, 0, 0));
  const to = isAnnualView
    ? new Date(Date.UTC(curYear, 11, 31, 23, 59, 59, 999))
    : new Date(Date.UTC(curYear, targetMonth || 1, 0, 23, 59, 59, 999));

  let creditCards: any[];
  let allPaidInvoices: any[];
  let allCardPurchases: any[];

  if (preloaded?.wallets && preloaded?.transactions && preloaded?.paidInvoices) {
    creditCards = preloaded.wallets.filter((w: any) => w.walletType === "CREDIT_CARD");
    const cardIds = creditCards.map(c => c.id);
    allPaidInvoices = preloaded.paidInvoices.filter((p: any) =>
      cardIds.includes(p.walletId) &&
      (isAnnualView ? p.year === curYear : (p.month === targetMonth && p.year === curYear))
    );
    allCardPurchases = preloaded.transactions.filter((t: any) => {
      if (!cardIds.includes(t.walletId) || t.type !== "EXPENSE" || t.deletedAt || t.source === "RECURRING_PROJECTION") return false;
      if (t.competenceMonth != null && t.competenceYear != null) {
        return isAnnualView
          ? t.competenceYear === curYear
          : (t.competenceMonth === targetMonth && t.competenceYear === curYear);
      }
      const d = new Date(t.competenceDate || t.purchaseDate || t.date);
      return d >= from && d <= to;
    });
  } else {
    const userId = await getActiveUserId();
    creditCards = await prisma.wallet.findMany({
      where: { userId, walletType: "CREDIT_CARD" },
      select: { id: true, title: true, bankName: true, vencimento: true, diaFechamento: true }
    });
    const cardIds = creditCards.map(c => c.id);
    [allPaidInvoices, allCardPurchases] = await Promise.all([
      cardIds.length > 0
        ? (prisma as any).invoicePayment.findMany({
            where: {
              walletId: { in: cardIds },
              wallet: { userId },
              year: curYear,
              ...(!isAnnualView && targetMonth ? { month: targetMonth } : {})
            }
          })
        : Promise.resolve([]),
      cardIds.length > 0
        ? prisma.transaction.findMany({
            where: {
              walletId: { in: cardIds },
              wallet: { userId },
              type: "EXPENSE",
              deletedAt: null,
              source: { not: "RECURRING_PROJECTION" },
              OR: [
                ...(!isAnnualView && targetMonth ? [{ competenceMonth: targetMonth, competenceYear: curYear }] : [{ competenceYear: curYear }]),
                { competenceDate: { gte: from, lte: to } },
                { purchaseDate: { gte: from, lte: to } },
                { date: { gte: from, lte: to } }
              ]
            },
            select: {
              id: true,
              walletId: true,
              amount: true,
              date: true,
              competenceDate: true,
              purchaseDate: true,
              competenceMonth: true,
              competenceYear: true,
              tags: true,
              source: true,
              description: true,
            }
          })
        : Promise.resolve([]),
    ]);
  }

  const purchasesByCard = new Map<string, any[]>();
  for (const t of allCardPurchases) {
    const list = purchasesByCard.get(t.walletId) ?? [];
    list.push(t);
    purchasesByCard.set(t.walletId, list);
  }

  const upcomingCardInvoices: any[] = [];
  const paidCardInvoices: any[] = [];

  for (const card of creditCards) {
    const cardPurchases = purchasesByCard.get(card.id) ?? [];
    const monthsToCheck = isAnnualView ? Array.from({ length: 12 }, (_, i) => i + 1) : [targetMonth || (now.getMonth() + 1)];

    for (const m of monthsToCheck) {
      const paidThisMonth = allPaidInvoices.find((p: any) => p.walletId === card.id && p.month === m && p.year === curYear);
      const monthTxs = cardPurchases.filter((t: any) =>
        isTransactionInInvoice(t, m, curYear, (card as any).diaFechamento ?? 1, card.vencimento ?? 10)
      );

      const totalFatura = monthTxs.reduce((s, t) => isTransactionEstorno(t) ? s - Number(t.amount) : s + Number(t.amount), 0);

      const dueDateInfo = getInvoiceDueDateInfo(
        (card as any).diaFechamento ?? 1,
        card.vencimento ?? 10,
        m,
        curYear
      );

      if (paidThisMonth) {
        paidCardInvoices.push({
          id: paidThisMonth.id,
          walletId: card.id,
          cardTitle: card.title || card.bankName,
          amount: Number(paidThisMonth.amount),
          paidAt: paidThisMonth.paidAt ? (typeof paidThisMonth.paidAt === "string" ? paidThisMonth.paidAt : paidThisMonth.paidAt.toISOString()) : new Date().toISOString(),
          month: m,
          year: curYear,
          paymentWalletId: paidThisMonth.paymentWalletId || null,
          paymentWalletTitle: "Conta Bancária",
        });
      } else if (totalFatura > 0) {
        upcomingCardInvoices.push({
          id: isAnnualView ? `${card.id}-${curYear}-${m}` : card.id,
          cardId: card.id,
          title: card.title || card.bankName,
          bankName: card.bankName || card.title,
          vencimento: dueDateInfo.dateStr,
          valor: totalFatura,
          dueDateRaw: dueDateInfo.dueDate.toISOString(),
          dueDateMs: dueDateInfo.dueDate.getTime(),
          status: dueDateInfo.isPast ? "vencido" : "aberto",
          month: m,
          billingMonth: dueDateInfo.billingMonth,
          billingYear: dueDateInfo.billingYear,
          year: curYear,
        });
      }
    }
  }

  upcomingCardInvoices.sort((a, b) => a.dueDateMs - b.dueDateMs);
  paidCardInvoices.sort((a, b) => new Date(b.paidAt).getTime() - new Date(a.paidAt).getTime());

  const totalFaturasPendentes = upcomingCardInvoices.reduce((s: number, c: any) => s + Number(c.valor || 0), 0);
  const totalFaturasPagas = paidCardInvoices.reduce((s: number, c: any) => s + Number(c.amount || 0), 0);
  const totalGeral = totalFaturasPendentes + totalFaturasPagas;
  const pctGeralPago = totalGeral > 0
    ? Math.min(100, Math.round((totalFaturasPagas / totalGeral) * 100))
    : (totalFaturasPagas > 0 ? 100 : 0);

  const pendingRevData = await getPendingRevenuesAction(month, year, preloaded?.transactions);
  const receitasPendentesDoMes = pendingRevData.total;

  return {
    pendingBills: [],
    paidBills: [],
    upcomingCardInvoices,
    paidCardInvoices,
    receitasPendentesDoMes,
    pendingRevenues: pendingRevData.items,
    totals: {
      totalPendente: totalFaturasPendentes,
      totalPago: totalFaturasPagas,
      receitasPendentes: receitasPendentesDoMes,
      totalGeral,
      pctGeralPago,
    }
  };
}

export interface MonthlyCashFlowRollForwardResult {
  curMonth: number;
  curYear: number;
  targetMonth: number;
  targetYear: number;
  isCurrentMonth: boolean;
  isFutureMonth: boolean;
  isPastMonth: boolean;
  isAnnualView: boolean;
  saldoAtualContas: number;
  saldoHerdado: number;
  saldoPrevisto: number;
  previousMonthLabel?: string;
  receitasMes: number;
  receitasPendentes: number;
  receitasRealizadas: number;
  faturasMes: number;
  faturasPendentes: number;
  faturasPagas: number;
  boletosMes: number;
  boletosPendentes: number;
  boletosPagos: number;
  totalDespesasMes: number;
  sobraMes: number;
}

async function getMonthCashFlowMetrics(
  userId: string,
  m: number,
  y: number,
  preloadedTransactions?: any[]
) {
  const from = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0));
  const to = new Date(Date.UTC(y, m, 0, 23, 59, 59, 999));
  const fromBuffer = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0) - 24 * 3600 * 1000);
  const toBuffer = new Date(Date.UTC(y, m, 0, 23, 59, 59, 999) + 24 * 3600 * 1000);

  const BENEFIT_TYPES = ["TICKET", "BENEFICIO", "BENEFÍCIO"];

  let incomes: any[];
  let cardExpenses: any[];
  let commitments: any[];

  if (preloadedTransactions) {
    incomes = preloadedTransactions.filter((t: any) =>
      t.type === "INCOME" && !t.deletedAt && !BENEFIT_TYPES.includes((t.wallet?.walletType || "").toUpperCase())
    );
    cardExpenses = preloadedTransactions.filter((t: any) =>
      t.type === "EXPENSE" && !t.deletedAt && t.source !== "RECURRING_PROJECTION" && (t.wallet?.walletType === "CREDIT_CARD")
    );
    commitments = preloadedTransactions.filter((t: any) =>
      t.source === "COMMITMENT" && !t.deletedAt
    );
  } else {
    // ⚡ Dispara as 3 queries em paralelo (antes: sequenciais)
    [incomes, cardExpenses, commitments] = await Promise.all([
      // 1. Receitas
      prisma.transaction.findMany({
        where: {
          wallet: { userId, walletType: { notIn: BENEFIT_TYPES } },
          type: "INCOME",
          deletedAt: null,
          OR: [
            { competenceMonth: m, competenceYear: y },
            { competenceDate: { gte: fromBuffer, lte: toBuffer } },
            { paymentDate: { gte: fromBuffer, lte: toBuffer } },
            { date: { gte: fromBuffer, lte: toBuffer } },
          ],
        },
        select: {
          amount: true, status: true,
          competenceMonth: true, competenceYear: true,
          competenceDate: true, paymentDate: true, date: true,
          wallet: { select: { walletType: true } },
        },
      }),
      // 2. Faturas de Cartão
      prisma.transaction.findMany({
        where: {
          wallet: { userId, walletType: "CREDIT_CARD" },
          type: "EXPENSE",
          deletedAt: null,
          source: { not: "RECURRING_PROJECTION" },
        },
        select: {
          amount: true, status: true,
          competenceMonth: true, competenceYear: true,
          competenceDate: true, purchaseDate: true, date: true, dueDate: true,
          tags: true, source: true, description: true,
          wallet: { select: { diaFechamento: true, vencimento: true, walletType: true } },
        },
      }),
      // 3. Boletos / Central de Compromissos
      prisma.transaction.findMany({
        where: {
          wallet: { userId },
          source: "COMMITMENT",
          deletedAt: null,
          OR: [
            { competenceMonth: m, competenceYear: y },
            { dueDate: { gte: fromBuffer, lte: toBuffer } },
            { date: { gte: fromBuffer, lte: toBuffer } },
          ],
        },
        select: {
          amount: true, status: true,
          competenceMonth: true, competenceYear: true,
          dueDate: true, date: true,
        },
      }),
    ]);
  }

  // Filtragem e cálculos em memória
  const monthIncomes = incomes.filter((t: any) => {
    const desc = (t.description || "").toLowerCase();
    const tags = (t.tags || "").toLowerCase();
    if (
      tags.includes("ajuste_saldo") ||
      desc.includes("ajuste para saldo real") ||
      desc.includes("saldo inicial") ||
      desc.includes("abertura")
    ) {
      return false;
    }

    if (t.competenceMonth != null && t.competenceYear != null) {
      return t.competenceMonth === m && t.competenceYear === y;
    }
    if (t.competenceDate) {
      const cDate = new Date(t.competenceDate);
      if (!isNaN(cDate.getTime())) {
        return cDate.getUTCFullYear() === y && (cDate.getUTCMonth() + 1) === m;
      }
    }
    const d = new Date(t.paymentDate || t.date);
    return d.getUTCFullYear() === y && (d.getUTCMonth() + 1) === m;
  });

  const totalReceitas = monthIncomes.reduce((s: number, t: any) => s + Number(t.amount || 0), 0);
  const receitasPendentes = monthIncomes
    .filter((t: any) => t.status !== "COMPLETED" && t.status !== "PAID")
    .reduce((s: number, t: any) => s + Number(t.amount || 0), 0);
  const receitasRealizadas = totalReceitas - receitasPendentes;

  const monthCardTxs = cardExpenses.filter((t: any) => {
    const cardClosing = t.wallet?.diaFechamento ?? 1;
    const cardDue = t.wallet?.vencimento ?? 10;
    return isTransactionInInvoice(t, m, y, cardClosing, cardDue);
  });

  const totalFaturas = monthCardTxs.reduce((s: number, t: any) => isTransactionEstorno(t) ? s : s + Number(t.amount || 0), 0);
  const faturasPendentes = monthCardTxs
    .filter((t: any) => t.status !== "COMPLETED" && t.status !== "PAID")
    .reduce((s: number, t: any) => isTransactionEstorno(t) ? s : s + Number(t.amount || 0), 0);
  const faturasPagas = totalFaturas - faturasPendentes;

  const monthCommitments = commitments.filter((t: any) => {
    if (t.competenceMonth != null && t.competenceYear != null) {
      return t.competenceMonth === m && t.competenceYear === y;
    }
    const d = new Date(t.dueDate || t.date);
    return d >= from && d <= to;
  });

  const totalBoletos = monthCommitments.reduce((s: number, t: any) => s + Number(t.amount || 0), 0);
  const boletosPendentes = monthCommitments
    .filter((t: any) => t.status !== "COMPLETED" && t.status !== "PAID")
    .reduce((s: number, t: any) => s + Number(t.amount || 0), 0);
  const boletosPagos = totalBoletos - boletosPendentes;

  const totalDespesas = totalFaturas + totalBoletos;
  const sobraMes = totalReceitas - totalDespesas;

  return {
    month: m,
    year: y,
    totalReceitas: Math.round(totalReceitas * 100) / 100,
    receitasPendentes: Math.round(receitasPendentes * 100) / 100,
    receitasRealizadas: Math.round(receitasRealizadas * 100) / 100,
    totalFaturas: Math.round(totalFaturas * 100) / 100,
    faturasPendentes: Math.round(faturasPendentes * 100) / 100,
    faturasPagas: Math.round(faturasPagas * 100) / 100,
    totalBoletos: Math.round(totalBoletos * 100) / 100,
    boletosPendentes: Math.round(boletosPendentes * 100) / 100,
    boletosPagos: Math.round(boletosPagos * 100) / 100,
    totalDespesas: Math.round(totalDespesas * 100) / 100,
    sobraMes: Math.round(sobraMes * 100) / 100,
  };
}

export async function getMonthlyCashFlowRollForwardAction(
  month?: number | null | string,
  year: number = 2026,
  preloadedWallets?: any[],
  preloadedTransactions?: any[]
): Promise<MonthlyCashFlowRollForwardResult> {
  const userId = await getActiveUserId();
  const now = new Date();
  const curMonth = now.getMonth() + 1;
  const curYear = now.getFullYear();

  const isAnnualView = !month || month === "ALL" || month === "0" || Number.isNaN(Number(month));
  const targetMonth = isAnnualView ? curMonth : Number(month);
  const targetYear = year || curYear;

  let bankWallets: any[];
  let curMetrics: any;

  if (preloadedWallets && preloadedTransactions) {
    bankWallets = preloadedWallets.filter((w: any) => w.walletType === "CONTA_CORRENTE");
    curMetrics = await getMonthCashFlowMetrics(userId, curMonth, curYear, preloadedTransactions);
  } else {
    // ⚡ Busca wallets e métricas do mês atual em paralelo
    [bankWallets, curMetrics] = await Promise.all([
      prisma.wallet.findMany({
        where: { userId, walletType: "CONTA_CORRENTE" },
        select: { id: true, currentBalance: true, initialBalance: true },
      }),
      getMonthCashFlowMetrics(userId, curMonth, curYear),
    ]);
  }

  let bankWalletsWithReal: any[] = [];
  if (preloadedWallets && preloadedTransactions) {
    bankWalletsWithReal = bankWallets.map((w: any) => {
      if (w.currentRealBalance !== undefined) return w;
      const wTxs = (preloadedTransactions || []).filter((t: any) => t.walletId === w.id && !t.deletedAt);
      const inc = wTxs.filter((t: any) => t.type === "INCOME" && t.status !== "PENDING" && new Date(t.paymentDate || t.date) <= now).reduce((acc: number, t: any) => acc + Number(t.amount || 0), 0);
      const exp = wTxs.filter((t: any) => t.type === "EXPENSE" && t.status !== "PENDING" && new Date(t.paymentDate || t.date) <= now).reduce((acc: number, t: any) => acc + Number(t.amount || 0), 0);
      const realBal = Math.round((Number(w.initialBalance || 0) + inc - exp) * 100) / 100;
      return { ...w, currentRealBalance: realBal };
    });
  } else {
    const txsList = await prisma.transaction.findMany({
      where: {
        walletId: { in: bankWallets.map(w => w.id) },
        wallet: { userId },
        deletedAt: null,
        status: { not: "PENDING" },
        date: { lte: now }
      },
      select: { walletId: true, type: true, amount: true, paymentDate: true, date: true }
    });
    const txsByWallet = new Map<string, any[]>();
    for (const t of txsList) {
      let l = txsByWallet.get(t.walletId);
      if (!l) { l = []; txsByWallet.set(t.walletId, l); }
      l.push(t);
    }
    bankWalletsWithReal = bankWallets.map((w: any) => {
      const wTxs = txsByWallet.get(w.id) || [];
      const inc = wTxs.filter((t: any) => t.type === "INCOME").reduce((acc: number, t: any) => acc + Number(t.amount || 0), 0);
      const exp = wTxs.filter((t: any) => t.type === "EXPENSE").reduce((acc: number, t: any) => acc + Number(t.amount || 0), 0);
      const realBal = Math.round((Number(w.initialBalance || 0) + inc - exp) * 100) / 100;
      return { ...w, currentRealBalance: realBal };
    });
  }

  const saldoAtualContas = bankWalletsWithReal.reduce(
    (s: number, w: any) => s + Number(w.currentRealBalance ?? w.currentBalance ?? w.initialBalance ?? 0),
    0
  );

  const saldoPrevistoCurMonth = Math.round(
    (saldoAtualContas + curMetrics.receitasPendentes - (curMetrics.faturasPendentes + curMetrics.boletosPendentes)) * 100
  ) / 100;


  const isCurrentMonth = !isAnnualView && targetMonth === curMonth && targetYear === curYear;
  const isFutureMonth = !isAnnualView && (targetYear > curYear || (targetYear === curYear && targetMonth > curMonth));
  const isPastMonth = !isAnnualView && (targetYear < curYear || (targetYear === curYear && targetMonth < curMonth));

  let saldoHerdado = 0;
  let saldoPrevisto = 0;
  let targetMetrics: any;
  let prevMonthName = "";

  const MONTH_NAMES_FULL = [
    "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
    "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
  ];

  if (isAnnualView) {
    // ⚡ Paraleliza todas as 12 queries em simultâneo (antes: serial, 36 queries)
    const allMonthMetrics = await Promise.all(
      Array.from({ length: 12 }, (_, i) => getMonthCashFlowMetrics(userId, i + 1, targetYear, preloadedTransactions))
    );
    const anoReceitas = allMonthMetrics.reduce((s, m) => s + m.totalReceitas, 0);
    const anoFaturas  = allMonthMetrics.reduce((s, m) => s + m.totalFaturas, 0);
    const anoBoletos  = allMonthMetrics.reduce((s, m) => s + m.totalBoletos, 0);
    saldoHerdado = saldoAtualContas;
    saldoPrevisto = Math.round((saldoAtualContas + anoReceitas - (anoFaturas + anoBoletos)) * 100) / 100;
    targetMetrics = {
      totalReceitas: anoReceitas,
      receitasPendentes: 0,
      receitasRealizadas: anoReceitas,
      totalFaturas: anoFaturas,
      faturasPendentes: 0,
      faturasPagas: anoFaturas,
      totalBoletos: anoBoletos,
      boletosPendentes: 0,
      boletosPagos: anoBoletos,
      totalDespesas: anoFaturas + anoBoletos,
      sobraMes: anoReceitas - (anoFaturas + anoBoletos),
    };
  } else if (isCurrentMonth) {
    targetMetrics = curMetrics;
    saldoHerdado = saldoAtualContas;
    saldoPrevisto = saldoPrevistoCurMonth;
  } else if (isFutureMonth) {
    // Mês Futuro: coleta os meses intermediários e o alvo em paralelo
    const intermediateMonths: Array<{ m: number; y: number }> = [];
    let m = curMonth + 1;
    let y = curYear;
    while (y < targetYear || (y === targetYear && m < targetMonth)) {
      intermediateMonths.push({ m, y });
      m++;
      if (m > 12) { m = 1; y++; }
    }

    // ⚡ Busca todos os meses intermediários + o mês alvo em paralelo
    const [interMetricsList, fetchedTargetMetrics] = await Promise.all([
      Promise.all(intermediateMonths.map(({ m: im, y: iy }) => getMonthCashFlowMetrics(userId, im, iy, preloadedTransactions))),
      getMonthCashFlowMetrics(userId, targetMonth, targetYear, preloadedTransactions),
    ]);

    const running = interMetricsList.reduce((s, met) => s + met.sobraMes, saldoPrevistoCurMonth);
    saldoHerdado = Math.round(running * 100) / 100;
    targetMetrics = fetchedTargetMetrics;
    saldoPrevisto = Math.round(
      (saldoHerdado + targetMetrics.totalReceitas - (targetMetrics.totalFaturas + targetMetrics.totalBoletos)) * 100
    ) / 100;

    const prevM = targetMonth === 1 ? 12 : targetMonth - 1;
    const prevY = targetMonth === 1 ? targetYear - 1 : targetYear;
    prevMonthName = `${MONTH_NAMES_FULL[prevM - 1]}/${prevY}`;
  } else {
    // Mês Passado: exibe a sobra histórica
    targetMetrics = await getMonthCashFlowMetrics(userId, targetMonth, targetYear, preloadedTransactions);
    saldoHerdado = 0;
    saldoPrevisto = targetMetrics.sobraMes;
  }

  return {
    curMonth,
    curYear,
    targetMonth,
    targetYear,
    isCurrentMonth,
    isFutureMonth,
    isPastMonth,
    isAnnualView,
    saldoAtualContas: Math.round(saldoAtualContas * 100) / 100,
    saldoHerdado: Math.round(saldoHerdado * 100) / 100,
    saldoPrevisto: Math.round(saldoPrevisto * 100) / 100,
    previousMonthLabel: prevMonthName,
    receitasMes: targetMetrics.totalReceitas,
    receitasPendentes: targetMetrics.receitasPendentes,
    receitasRealizadas: targetMetrics.receitasRealizadas,
    faturasMes: targetMetrics.totalFaturas,
    faturasPendentes: targetMetrics.faturasPendentes,
    faturasPagas: targetMetrics.faturasPagas,
    boletosMes: targetMetrics.totalBoletos,
    boletosPendentes: targetMetrics.boletosPendentes,
    boletosPagos: targetMetrics.boletosPagos,
    totalDespesasMes: targetMetrics.totalDespesas,
    sobraMes: targetMetrics.sobraMes,
  };
}

export async function getPendingExpensesAction(
  month?: number | null | string,
  year: number = 2026,
  preloadedTransactions?: any[],
  preloadedWallets?: any[]
) {
  const isAnnualView = !month || month === "ALL" || month === "0" || Number.isNaN(Number(month));
  const numMonth = !isAnnualView ? Number(month) : null;

  let from: Date;
  let to: Date;
  if (!isAnnualView && numMonth) {
    if (!preloadedTransactions) {
      await ensureRecurringExpensesForMonth(numMonth, year);
    }
    from = new Date(Date.UTC(year, numMonth - 1, 1, 0, 0, 0));
    to   = new Date(Date.UTC(year, numMonth, 0, 23, 59, 59, 999));
  } else {
    // Para a listagem geral de contas a vencer na visão anual, restringir para a janela de vencimento imediata (mês atual + próximo mês)
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth();
    from = new Date(Date.UTC(curYear, curMonth, 1, 0, 0, 0));
    to   = new Date(Date.UTC(curYear, curMonth + 2, 0, 23, 59, 59, 999));
  }

  let pendingTxs: any[];
  if (preloadedTransactions) {
    pendingTxs = preloadedTransactions.filter((t: any) => {
      if (t.type !== "EXPENSE" || t.status !== "PENDING" || t.deletedAt) return false;
      const wType = (t.wallet?.walletType || "").toUpperCase();
      if (wType === "CREDIT_CARD") return false;
      const due = t.dueDate || t.date;
      if (!due) return false;
      const d = new Date(due);
      return d >= from && d <= to;
    });
  } else {
    const userId = await getActiveUserId();
    pendingTxs = await (prisma.transaction as any).findMany({
      where: {
        wallet: { userId, walletType: { not: "CREDIT_CARD" } },
        type: "EXPENSE",
        status: "PENDING",
        deletedAt: null,
        OR: [
          { dueDate: { gte: from, lte: to } },
          { AND: [{ dueDate: null }, { date: { gte: from, lte: to } }] }
        ]
      },
      include: {
        wallet: true,
        category: true,
      },
      orderBy: [
        { dueDate: "asc" },
        { date: "asc" }
      ]
    });
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return (pendingTxs as any[]).map((t: any) => {
    const due = t.dueDate || t.date;
    const d = new Date(due);
    const isPast = d < today;
    const dayStr = String(d.getUTCDate()).padStart(2, "0");
    const monthStr = String(d.getUTCMonth() + 1).padStart(2, "0");
    const dateFormatted = `${dayStr}/${monthStr}/${d.getUTCFullYear()}`;

    return {
      id: t.id,
      description: t.description,
      amount: Number(t.amount),
      dueDate: dateFormatted,
      dueDateRaw: due instanceof Date ? due.toISOString() : new Date(due).toISOString(),
      walletId: t.walletId,
      walletTitle: t.wallet?.title || "Conta",
      bankName: t.wallet?.bankName || t.wallet?.title || "Conta",
      categoryName: t.category?.name || "Outros",
      categoryColor: t.category?.color || "#6366F1",
      paymentMethod: t.paymentMethod || "DEBITO",
      isRecurring: !!t.isRecurring,
      isPast,
      status: isPast ? ("vencido" as const) : ("aberto" as const),
      month: d.getUTCMonth() + 1,
      year: d.getUTCFullYear(),
      type: "BILL" as const,
    };
  });
}

export async function markExpenseAsPaidAction(
  transactionId: string,
  paymentDateStr?: string,
  paymentWalletId?: string
) {
  const userId = await getActiveUserId();

  const tx = await prisma.transaction.findFirst({
    where: { id: transactionId, wallet: { userId } },
    include: { wallet: true },
  });
  if (!tx) throw new Error("Despesa não encontrada.");

  const pDate = paymentDateStr ? parseInputDate(paymentDateStr) : new Date();

  const updateData: any = {
    status: "COMPLETED",
    paymentDate: pDate,
  };

  const targetWalletId = (paymentWalletId && paymentWalletId !== "NONE") ? paymentWalletId : tx.walletId;
  if (paymentWalletId && paymentWalletId !== "NONE") {
    updateData.walletId = paymentWalletId;
  }

  const updated = await prisma.transaction.update({
    where: { id: transactionId },
    data: updateData,
  });

  // Sempre atualiza o saldo real da conta no exato momento da ação:
  const targetWallet = await prisma.wallet.findUnique({ where: { id: targetWalletId }, select: { walletType: true } });
  if (targetWallet && targetWallet.walletType !== "CREDIT_CARD") {
    await prisma.wallet.update({
      where: { id: targetWalletId },
      data: { currentBalance: { decrement: tx.amount } } as any
    });
  }

  // Duplicação não é realizada na baixa do pagamento para evitar criação de séries contínuas ou duplicatas indesejadas.
  revalidatePath("/despesas");
  revalidatePath("/cartoes");
  revalidatePath("/dashboard");

  return { success: true, id: updated.id };
}

export async function undoExpensePaymentAction(transactionId: string) {
  const userId = await getActiveUserId();

  const tx = await prisma.transaction.findFirst({
    where: { id: transactionId, wallet: { userId } },
    include: { wallet: true },
  });
  if (!tx) throw new Error("Despesa não encontrada.");

  const updated = await prisma.transaction.update({
    where: { id: transactionId },
    data: {
      status: "PENDING",
      paymentDate: null,
    },
  });

  if (tx.wallet && tx.wallet.walletType !== "CREDIT_CARD") {
    await prisma.wallet.update({
      where: { id: tx.walletId },
      data: { currentBalance: { increment: tx.amount } } as any
    });
  }

  revalidatePath("/despesas");
  revalidatePath("/cartoes");
  revalidatePath("/dashboard");

  return { success: true, id: updated.id };
}

export async function getPaidExpensesAction(
  month?: number | null | string,
  year: number = 2026,
  preloadedTransactions?: any[]
) {
  const isAnnualView = !month || month === "ALL" || month === "0" || Number.isNaN(Number(month));
  const numMonth = !isAnnualView ? Number(month) : null;

  let from: Date;
  let to: Date;
  if (!isAnnualView && numMonth) {
    from = new Date(Date.UTC(year, numMonth - 1, 1, 0, 0, 0));
    to   = new Date(Date.UTC(year, numMonth, 0, 23, 59, 59, 999));
  } else {
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth();
    from = new Date(Date.UTC(curYear, curMonth, 1, 0, 0, 0));
    to   = new Date(Date.UTC(curYear, curMonth + 2, 0, 23, 59, 59, 999));
  }

  let paidTxs: any[];
  if (preloadedTransactions) {
    paidTxs = preloadedTransactions.filter((t: any) => {
      if (t.type !== "EXPENSE" || t.deletedAt) return false;
      if (t.status !== "COMPLETED" && t.status !== "PAID") return false;
      const wType = (t.wallet?.walletType || "").toUpperCase();
      if (wType === "CREDIT_CARD") return false;
      const payD = t.paymentDate ? new Date(t.paymentDate) : null;
      const dueD = t.dueDate ? new Date(t.dueDate) : (t.competenceDate ? new Date(t.competenceDate) : (t.date ? new Date(t.date) : null));
      return (payD && payD >= from && payD <= to) || (dueD && dueD >= from && dueD <= to);
    });
  } else {
    const userId = await getActiveUserId();
    paidTxs = await (prisma.transaction as any).findMany({
      where: {
        wallet: { userId, walletType: { not: "CREDIT_CARD" } },
        type: "EXPENSE",
        status: { in: ["COMPLETED", "PAID"] },
        deletedAt: null,
        paymentDate: { not: null },
        OR: [
          { paymentDate: { gte: from, lte: to } },
          { dueDate: { gte: from, lte: to } },
          { AND: [{ dueDate: null }, { date: { gte: from, lte: to } }] }
        ]
      },
      include: {
        wallet: true,
        category: true,
      },
      orderBy: { paymentDate: "desc" },
    });
  }

  // Filtra para a visão mensal:
  // 1. Despesas pagas dentro do mês visto (saída de caixa no mês)
  // 2. Despesas com vencimento/competência no mês visto que foram pagas antecipadamente
  const filteredTxs = (paidTxs as any[]).filter((t: any) => {
    if (isAnnualView) return true;
    const payD = t.paymentDate ? new Date(t.paymentDate) : null;
    const dueD = t.dueDate ? new Date(t.dueDate) : (t.competenceDate ? new Date(t.competenceDate) : null);

    const paidInMonth = payD && payD >= from && payD <= to;
    if (paidInMonth) return true;

    const dueInMonth = (dueD && dueD >= from && dueD <= to) ||
      (t.competenceMonth === numMonth && (t.competenceYear || year) === year);
    const paidEarlier = payD && payD < from;

    return dueInMonth && paidEarlier;
  });

  return filteredTxs.map((t: any) => {
    const paidD = t.paymentDate || t.date;
    const d = new Date(paidD);
    const dayStr = String(d.getUTCDate()).padStart(2, "0");
    const monthStr = String(d.getUTCMonth() + 1).padStart(2, "0");
    const dateFormatted = `${dayStr}/${monthStr}/${d.getUTCFullYear()}`;

    // Checagem de Pagamento Antecipado
    const dueRaw = t.dueDate || (t.competenceMonth ? new Date(Date.UTC(t.competenceYear || year, t.competenceMonth - 1, 15)) : null);
    let isEarlyPayment = false;
    let paidEarlyText = "";
    let dueDateFormatted = "";

    if (dueRaw && t.paymentDate) {
      const dueD = new Date(dueRaw);
      const dueM = dueD.getUTCMonth() + 1;
      const dueY = dueD.getUTCFullYear();
      const payM = d.getUTCMonth() + 1;
      const payY = d.getUTCFullYear();

      dueDateFormatted = `${String(dueD.getUTCDate()).padStart(2, "0")}/${String(dueM).padStart(2, "0")}/${dueY}`;

      // Se pago em mês anterior ao do vencimento original
      if (payY < dueY || (payY === dueY && payM < dueM)) {
        isEarlyPayment = true;
        paidEarlyText = `Paga em ${monthStr}/${d.getUTCFullYear()}`;
      }
    }

    return {
      id: t.id,
      description: t.description,
      amount: Number(t.amount),
      paidAt: paidD.toISOString(),
      paidAtFormatted: dateFormatted,
      dueDateFormatted,
      dueDateRaw: dueRaw ? new Date(dueRaw).toISOString() : null,
      isEarlyPayment,
      paidEarlyText,
      walletId: t.walletId,
      walletTitle: t.wallet?.title || "Conta",
      bankName: t.wallet?.bankName || t.wallet?.title || "Conta",
      categoryName: t.category?.name || "Outros",
      categoryColor: t.category?.color || "#10B981",
      paymentMethod: t.paymentMethod || "DEBITO",
      isRecurring: !!t.isRecurring,
      month: d.getUTCMonth() + 1,
      year: d.getUTCFullYear(),
      type: "BILL" as const,
    };
  });
}

export async function createNewCard(input: {
  bankName:        string;
  walletType:      string;
  alias:           string;
  holder?:         string;
  agencia?:        string;
  conta?:          string;
  limitOrBalance:  number;
  diaFechamento:   number;
  diaVencimento:   number;
  originType?:     "SALARIO" | "RECARGA" | "FREELANCE" | "INVESTIMENTO" | "APORTE" | "ROLLOVER";
  targetMonth?:    number;
  targetYear?:     number;
}) {
  const userId = await getActiveUserId();

  const normalizedType = input.walletType === "CREDITO" ? "CREDIT_CARD" : input.walletType;
  const isCredit = normalizedType === "CREDIT_CARD";

  const wallet = await prisma.wallet.create({
    data: {
      userId,
      title:          input.alias || input.bankName,
      bankName:       input.bankName,
      walletType:     normalizedType,
      holder:         input.holder || null,
      agencia:        input.agencia || null,
      conta:          input.conta || null,
      vencimento:     Number(input.diaVencimento) || 10,
      diaFechamento:  Number(input.diaFechamento) || 1,
      initialBalance: isCredit ? 0 : (!input.originType || input.originType === "ROLLOVER" ? input.limitOrBalance : 0),
      currentBalance: isCredit ? 0 : (!input.originType || input.originType === "ROLLOVER" ? input.limitOrBalance : 0),
      creditLimit:    isCredit ? input.limitOrBalance : null,
    } as any,
  });

  if (!isCredit && input.limitOrBalance > 0 && input.originType && input.originType !== "ROLLOVER") {
    const now = new Date();
    const month = input.targetMonth || (now.getUTCMonth() + 1);
    const year  = input.targetYear  || now.getUTCFullYear();

    await addCapitalInjectionAction({
      walletId: wallet.id,
      originType: input.originType,
      amount: input.limitOrBalance,
      month,
      year,
      customDescription: "Saldo Inicial de Abertura",
    });
  }

  revalidatePath("/despesas");
  revalidatePath("/cartoes");
  revalidatePath("/contas");
  revalidatePath("/dashboard");
}

export async function updateCardAccount(
  walletId: string,
  input: {
    bankName:       string;
    walletType:     string;
    alias:          string;
    holder?:        string;
    agencia?:       string;
    conta?:         string;
    limitOrBalance: number;
    diaFechamento?: number;
    diaVencimento:  number;
  }
) {
  const userId = await requireActiveUserId();
  const existing = await prisma.wallet.findFirst({
    where: { id: walletId, userId },
  });
  if (!existing) {
    throw new Error("Carteira não encontrada ou não autorizada.");
  }

  const normalizedType = input.walletType === "CREDITO" ? "CREDIT_CARD" : input.walletType;
  const isCredit = normalizedType === "CREDIT_CARD";

  await prisma.wallet.update({
    where: { id: walletId },
    data: {
      title:          input.alias || input.bankName,
      bankName:       input.bankName,
      walletType:     normalizedType,
      holder:         input.holder || null,
      agencia:        input.agencia || null,
      conta:          input.conta || null,
      vencimento:     Number(input.diaVencimento) || 10,
      diaFechamento:  input.diaFechamento ? Number(input.diaFechamento) : 1,
      initialBalance: isCredit ? 0 : input.limitOrBalance,
      creditLimit:    isCredit ? input.limitOrBalance : null,
    } as any,
  });

  revalidatePath("/despesas");
  revalidatePath("/cartoes");
}

export async function deleteCardAccount(walletId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const userId = await requireActiveUserId();
    if (!walletId || typeof walletId !== "string") {
      return { success: false, error: "ID do cartão ou conta bancária inválido." };
    }

    const wallet = await prisma.wallet.findFirst({
      where: { id: walletId, userId },
      select: { id: true, userId: true, title: true, walletType: true },
    });

    if (!wallet) {
      return { success: false, error: "Cartão ou conta bancária não encontrado(a) ou não autorizado(a)." };
    }

    await prisma.$transaction(async (tx) => {
      // 1. Operações de PIX no Crédito (CreditPixOperation) vinculadas como cartão ou conta de destino
      try {
        const creditPixOps = await (tx as any).creditPixOperation?.findMany({
          where: {
            OR: [
              { sourceCardWalletId: walletId },
              { destAccountWalletId: walletId },
            ],
          },
          select: { id: true, installmentGroupId: true, incomeTransactionId: true },
        });

        if (creditPixOps && creditPixOps.length > 0) {
          const opIds = creditPixOps.map((op: any) => op.id);
          const groupIds = creditPixOps.map((op: any) => op.installmentGroupId).filter(Boolean);

          await tx.transaction.updateMany({
            where: {
              OR: [
                { pixCreditOperationId: { in: opIds } },
                { installmentGroupId: { in: groupIds } },
              ],
            },
            data: {
              pixCreditOperationId: null,
            },
          });

          await (tx as any).creditPixOperation.deleteMany({
            where: { id: { in: opIds } },
          });
        }
      } catch (pixErr) {
        console.warn("Aviso ao desvincular PIX no Crédito:", pixErr);
      }

      // 2. Transações vinculadas à carteira (coleta IDs para desvincular chaves dependentes)
      const walletTransactions = await tx.transaction.findMany({
        where: { walletId },
        select: { id: true },
      });
      const txIds = walletTransactions.map((t) => t.id);

      if (txIds.length > 0) {
        // Desvincula EventItem que apontem para transações desta carteira
        try {
          await (tx as any).eventItem?.updateMany({
            where: { transactionId: { in: txIds } },
            data: { transactionId: null },
          });
        } catch (e) {}

        // Desvincula GoalHistory que apontem para transações desta carteira
        try {
          await tx.goalHistory.updateMany({
            where: { transactionId: { in: txIds } },
            data: { transactionId: null },
          });
        } catch (e) {}

        // Desvincula InvoicePayment que apontem para transações pagadoras
        try {
          await (tx as any).invoicePayment?.updateMany({
            where: { paymentTransactionId: { in: txIds } },
            data: { paymentTransactionId: null },
          });
        } catch (e) {}

        // Desvincula SubscriptionPayment que apontem para transações pagadoras
        try {
          await (tx as any).subscriptionPayment?.updateMany({
            where: { paymentTransactionId: { in: txIds } },
            data: { paymentTransactionId: null },
          });
        } catch (e) {}

        // Remove todas as transações da carteira
        await tx.transaction.deleteMany({
          where: { walletId },
        });
      }

      // 3. Faturas de Cartão (InvoicePayment)
      // Se for o próprio cartão: exclui os pagamentos de fatura dele
      try {
        await (tx as any).invoicePayment?.deleteMany({
          where: { walletId },
        });
      } catch (e) {}

      // Se for conta bancária usada para pagar faturas de cartões: desvincula o ID da carteira
      try {
        await (tx as any).invoicePayment?.updateMany({
          where: { paymentWalletId: walletId },
          data: { paymentWalletId: null, paymentTransactionId: null },
        });
      } catch (e) {}

      // 4. Assinaturas e Pagamentos de Assinatura
      try {
        await tx.subscription.updateMany({
          where: { defaultWalletId: walletId },
          data: { defaultWalletId: null },
        });
      } catch (e) {}

      try {
        await (tx as any).subscriptionPayment?.updateMany({
          where: { paymentWalletId: walletId },
          data: { paymentWalletId: null, paymentTransactionId: null },
        });
      } catch (e) {}

      // 5. Metas e Cofrinhos (Goal e GoalHistory)
      // Desvincula a carteira sem apagar as metas ou aportes do usuário
      try {
        await tx.goalHistory.updateMany({
          where: { walletId },
          data: { walletId: null, transactionId: null },
        });
      } catch (e) {}

      try {
        await tx.goal.updateMany({
          where: { walletId },
          data: { walletId: null },
        });
      } catch (e) {}

      // 6. Deletar a Wallet definitivamente
      await tx.wallet.delete({
        where: { id: walletId },
      });
    }, PRISMA_TX_OPTIONS);

    revalidatePath("/despesas");
    revalidatePath("/cartoes");
    revalidatePath("/contas");
    revalidatePath("/dashboard");
    revalidatePath("/historico-pagamentos");
    revalidatePath("/metas");
    revalidatePath("/planejamento");

    return { success: true };
  } catch (error: any) {
    console.error("Erro ao deletar cartão/carteira:", error);
    return {
      success: false,
      error: error?.message || "Erro interno ao processar a exclusão no banco de dados.",
    };
  }
}

export const deleteWalletAccount = deleteCardAccount;
export const deleteWalletAction = deleteCardAccount;
export const deleteBankAccountAction = deleteCardAccount;

// ---------- Busca de Faturas Pendentes a Vencer (Ordenação Cronológica) ----------

export async function getUpcomingCreditCardBills(
  userId: string,
  existingWallets?: any[],
  existingTransactions?: any[],
  existingPaidInvoices?: any[]
) {
  // 1. Busca todos os cartões de crédito do usuário
  let creditCards: any[];
  if (existingWallets) {
    creditCards = existingWallets.filter((w) => w.walletType === "CREDIT_CARD");
  } else {
    creditCards = await prisma.wallet.findMany({
      where: {
        userId,
        walletType: "CREDIT_CARD",
      },
      orderBy: { title: "asc" },
    });
  }

  if (creditCards.length === 0) return [];

  const cardIds = creditCards.map((c) => c.id);

  // 2. Busca todas as transações de despesa em cartões de crédito não deletadas
  let transactions: any[];
  if (existingTransactions) {
    transactions = existingTransactions.filter(
      (t) => cardIds.includes(t.walletId) && t.type === "EXPENSE" && !t.deletedAt
    );
  } else {
    transactions = await prisma.transaction.findMany({
      where: {
        walletId: { in: cardIds },
        wallet: { userId },
        type: "EXPENSE",
        deletedAt: null,
      },
      select: {
        id: true,
        walletId: true,
        amount: true,
        date: true,
        status: true,
      },
      orderBy: { date: "asc" },
    });
  }

  // 3. Busca todos os registros de pagamentos de faturas efetuados
  let paidInvoices: any[];
  if (existingPaidInvoices) {
    paidInvoices = existingPaidInvoices.filter((p) => cardIds.includes(p.walletId));
  } else {
    paidInvoices = await (prisma as any).invoicePayment.findMany({
      where: {
        walletId: { in: cardIds },
      },
    });
  }

  // Mapeia os pagamentos efetuados por walletId e competência/vencimento
  const paidMap = new Map<string, number>();
  paidInvoices.forEach((p: any) => {
    const key = `${p.walletId}-${p.month}-${p.year}`;
    paidMap.set(key, (paidMap.get(key) || 0) + Number(p.amount));
  });

  // 4. Agrupa transações por cartão e competência de vencimento da fatura
  const invoiceGroups = new Map<string, {
    card: typeof creditCards[0];
    month: number;
    year: number;
    totalAmount: number;
    pendingAmount: number;
    hasPendingTxs: boolean;
  }>();

  transactions.forEach((tx) => {
    const card = creditCards.find((c) => c.id === tx.walletId);
    if (!card) return;

    const due = getTransactionCompetence(
      tx,
      (card as any).diaFechamento ?? 1,
      card.vencimento ?? 10
    );
    // month/year = competência (mês das compras); o vencimento real é M+1
    const m = due.month;
    const y = due.year;
    const groupKey = `${tx.walletId}-${m}-${y}`;

    const isTxPaid = tx.status === "COMPLETED" || tx.status === "PAID" || tx.status === "pago" || tx.status === "confirmado";
    const amt = Number(tx.amount || 0);

    const existing = invoiceGroups.get(groupKey);
    if (existing) {
      existing.totalAmount += amt;
      if (!isTxPaid) {
        existing.pendingAmount += amt;
        existing.hasPendingTxs = true;
      }
    } else {
      invoiceGroups.set(groupKey, {
        card,
        month: m,
        year: y,
        totalAmount: amt,
        pendingAmount: isTxPaid ? 0 : amt,
        hasPendingTxs: !isTxPaid,
      });
    }
  });

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const pendingBills = [];

  for (const group of Array.from(invoiceGroups.values())) {
    const { card, month, year, totalAmount, pendingAmount, hasPendingTxs } = group;
    if (totalAmount <= 0) continue;

    // Calcula a data de vencimento da fatura deste mês de competência
    const dueDateInfo = getInvoiceDueDateInfo(
      (card as any).diaFechamento ?? 1,
      card.vencimento ?? 10,
      month,
      year
    );

    // Verifica se essa fatura foi paga (pagamentos são gravados pela competência M)
    const paidByComp = paidMap.get(`${card.id}-${month}-${year}`) || 0;
    const prevMonth = month === 1 ? 12 : month - 1;
    const prevYear = month === 1 ? year - 1 : year;
    const totalPaid = paidByComp;

    const matchedPayment = (paidInvoices || []).find(
      (p: any) => p.walletId === card.id && p.month === month && p.year === year
    );

    // Também verifica se há despesa bancária com tag ou categoria de pagamento de fatura
    const bankPaymentTxs = (existingTransactions || []).filter((t: any) => {
      if (t.type !== "EXPENSE" || t.deletedAt) return false;
      if (!isInvoicePaymentTransaction(t)) return false;
      const d = new Date(t.paymentDate || t.date);
      const payM = d.getUTCMonth() + 1;
      const payY = d.getUTCFullYear();
      return payM === dueDateInfo.billingMonth && payY === dueDateInfo.billingYear;
    });
    const totalBankPaid = bankPaymentTxs.reduce((s: number, t: any) => s + Number(t.amount || 0), 0);

    const effectiveTotalPaid = Math.max(
      totalPaid,
      totalBankPaid,
      matchedPayment ? Number(matchedPayment.amount || 0) : 0
    );

    // Regra 1: Se a fatura foi marcada como PAGA via quitação OU não possui nenhuma transação pendente, ela NÃO entra como pendência
    const isPaid = effectiveTotalPaid >= totalAmount || (!hasPendingTxs && totalAmount > 0);
    if (isPaid) continue;

    const remainingAmount = Math.max(0, pendingAmount > 0 ? pendingAmount : (totalAmount - effectiveTotalPaid));
    if (remainingAmount <= 0) continue;

    const dueDate = new Date(dueDateInfo.dueDate);
    dueDate.setHours(0, 0, 0, 0);

    const timeDiff = dueDate.getTime() - today.getTime();
    const daysDiff = Math.ceil(timeDiff / (1000 * 60 * 60 * 24));
    const isPast = daysDiff < 0;

    let statusLabel = "PENDENTE";
    let statusBadgeVariant: "overdue" | "urgent" | "pending" = "pending";

    if (isPast) {
      const daysOverdue = Math.abs(daysDiff);
      statusLabel = daysOverdue === 1 ? "ATRASADA (1 DIA)" : `ATRASADA (${daysOverdue} DIAS)`;
      statusBadgeVariant = "overdue";
    } else if (daysDiff === 0) {
      statusLabel = "VENCE HOJE";
      statusBadgeVariant = "urgent";
    } else if (daysDiff <= 7) {
      statusLabel = daysDiff === 1 ? "VENCE AMANHÃ" : `VENCE EM ${daysDiff} DIAS`;
      statusBadgeVariant = "urgent";
    }

    pendingBills.push({
      id: `${card.id}-${year}-${month}`,
      cardId: card.id,
      title: card.title || card.bankName || "Cartão de Crédito",
      bankName: card.bankName || card.title,
      month,
      year,
      valor: Math.round(remainingAmount * 100) / 100,
      vencimento: dueDateInfo.dateStr,
      dueDate: dueDate.toISOString(),
      isPast,
      daysDiff,
      statusLabel,
      statusBadgeVariant,
    });
  }

  // Ordenação obrigatória pela data de vencimento mais próxima para a mais distante (crescente)
  pendingBills.sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());

  return pendingBills;
}

export async function getUpcomingBillsAction() {
  const userId = await getActiveUserId();
  return getUpcomingCreditCardBills(userId);
}

// ---------- Actions de Dashboard Principal ----------

export async function getDashboardOverviewData(
  year: number,
  month?: number | null,
  tag?: string | null,
  preloaded?: {
    userId?: string;
    wallets?: any[];
    transactions?: any[];
    paidInvoices?: any[];
    goals?: any[];
  }
) {
  const userId = preloaded?.userId || await getActiveUserId();

  console.log("[getDashboardOverviewData] Início da busca:", { userId, year, month, tag });

  let from: Date;
  let to: Date;

  // Buffer de 24h para cobrir variações de fuso horário (ex: UTC-3 vs UTC)
  if (month && month >= 1 && month <= 12) {
    from = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0) - 24 * 3600 * 1000);
    to   = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999) + 24 * 3600 * 1000);
  } else {
    from = new Date(Date.UTC(year, 0, 1, 0, 0, 0) - 24 * 3600 * 1000);
    to   = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999) + 24 * 3600 * 1000);
  }

  let histFrom: Date;
  let histTo: Date;

  if (!month) {
    histFrom = new Date(Date.UTC(year, 0, 1, 0, 0, 0) - 24 * 3600 * 1000);
    histTo   = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999) + 24 * 3600 * 1000);
  } else {
    let startM = month - 6;
    let startY = year;
    if (startM <= 0) {
      startM += 12;
      startY -= 1;
    }
    histFrom = new Date(Date.UTC(startY, startM - 1, 1, 0, 0, 0) - 24 * 3600 * 1000);
    histTo   = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999) + 24 * 3600 * 1000);
  }

  let rawRangeTransactions: any[];
  let cards: any[];
  let goals: any[];
  let histTransactionsRaw: any[];
  let upcomingBills: any[];
  let commitmentsResult: any;

  if (preloaded?.transactions && preloaded?.wallets) {
    // ⚡ Utiliza o cache unificado em memória (Zero I/O no banco)
    rawRangeTransactions = preloaded.transactions.filter((t: any) => {
      if (t.deletedAt) return false;
      if (tag && (!t.tags || !t.tags.toLowerCase().includes(tag.toLowerCase()))) return false;
      return true;
    });

    cards = await getAllCardsOverview(month ? month : null, year, preloaded);
    goals = preloaded.goals || (await getGoals(userId));

    histTransactionsRaw = preloaded.transactions.filter((t: any) => {
      if (t.deletedAt) return false;
      if (tag && (!t.tags || !t.tags.toLowerCase().includes(tag.toLowerCase()))) return false;
      const d = new Date(t.date);
      return d >= histFrom && d <= histTo;
    });

    upcomingBills = await getUpcomingCreditCardBills(
      userId,
      preloaded.wallets,
      preloaded.transactions,
      preloaded.paidInvoices
    );

    commitmentsResult = await getMonthlyCommitmentsAction("ALL", year, preloaded);
  } else {
    // 1. Busca agregada de todos os blocos de dados do Dashboard em paralelo
    [
      rawRangeTransactions,
      cards,
      goals,
      histTransactionsRaw,
      upcomingBills,
      commitmentsResult
    ] = await Promise.all([
      // Lançamentos filtrados pelo período (Mês ou Ano) com inclusão de tags opcionais e respeito à competência
      prisma.transaction.findMany({
        where: {
          wallet: { userId },
          deletedAt: null,
          OR: [
            ...(month && month >= 1 && month <= 12 ? [{ competenceMonth: month, competenceYear: year }] : [{ competenceYear: year }]),
            { competenceDate: { gte: from, lte: to } },
            { purchaseDate: { gte: from, lte: to } },
            { date: { gte: from, lte: to } }
          ],
          ...(tag ? { tags: { contains: tag, mode: "insensitive" } } : {})
        } as any,
        include: {
          category: true,
          wallet: { select: { walletType: true, title: true, diaFechamento: true, vencimento: true } }
        },
        orderBy: { date: "desc" }
      }),
      // Cartões & Contas Overview
      getAllCardsOverview(month ? month : null, year),
      // Metas Globais
      getGoals(),
      // Histórico Comparativo
      prisma.transaction.findMany({
        where: {
          wallet: { userId },
          deletedAt: null,
          date: { gte: histFrom, lte: histTo },
          ...(tag ? { tags: { contains: tag, mode: "insensitive" } } : {})
        },
        include: {
          wallet: { select: { walletType: true } },
          category: true
        }
      }),
      // Alertas de contas e faturas próximas
      getUpcomingCreditCardBills(userId),
      // Compromissos e Despesas Pendentes (Agenda de Contas)
      getMonthlyCommitmentsAction("ALL", year)
    ]);
  }

  // Critério único de período (competência OU data), idêntico ao de Receitas e Conta Corrente
  const rangeTransactions = (rawRangeTransactions as any[]).filter((t) =>
    isTxInPeriod(t, year, month)
  );

  console.log(`[getDashboardOverviewData] Transações brutas: ${rawRangeTransactions.length}, filtradas no período: ${rangeTransactions.length}`);

  let totalReceitas = 0;
  let totalCreditExpenses = 0;
  let totalDebitExpenses = 0;
  let totalInvoicePayments = 0;

  rangeTransactions.forEach((t) => {
    const amt = Number(t.amount || 0);
    if (isNaN(amt) || amt <= 0) return;

    const isRealized = t.status === "COMPLETED" || t.status === "PAID";
    const wType = (t.wallet?.walletType || "").toUpperCase();
    const isBenefit = ["TICKET", "BENEFICIO", "BENEFÍCIO"].includes(wType);
    const isCredit = wType === "CREDIT_CARD";
    const desc = (t.description || "").toLowerCase();
    const tags = (t.tags || "").toLowerCase();
    const isAdjustment =
      tags.includes("ajuste_saldo") ||
      desc.includes("ajuste para saldo real") ||
      desc.includes("saldo inicial") ||
      desc.includes("abertura");

    if (t.type === "INCOME") {
      if (isRealized && !isBenefit && !isAdjustment) {
        totalReceitas += amt;
      }
    } else if (t.type === "EXPENSE") {
      // APENAS despesas efetivadas (consolidadas) são consideradas no ano/período
      // Despesas com status PENDING / futuras e ajustes de saldo não devem inflar as saídas consolidadas
      if (!isRealized || isAdjustment) return;

      if (isCredit) {
        // Despesas lançadas em cartão de crédito no período
        if (!isTransactionEstorno(t)) {
          totalCreditExpenses += amt;
        }
      } else if (!isBenefit) {
        // Regime de Caixa Efetivado: saídas efetivamente debitadas da conta bancária
        // (inclui pagamentos de fatura de cartão liquidados na conta)
        totalDebitExpenses += amt;
        if (isInvoicePaymentTransaction(t)) {
          totalInvoicePayments += amt;
        }
      }
    }
  });

  // Se estiver em modo mensal e os cartões tiverem cálculo consolidado de fatura via cards overview
  if (month) {
    const creditCardsTotal = cards
      .filter((c: any) => c.walletType === "CREDIT_CARD")
      .reduce((s: number, c: any) => s + Number(c.faturaAtual || 0), 0);
    if (creditCardsTotal > 0 && totalCreditExpenses === 0) {
      totalCreditExpenses = creditCardsTotal;
    }
  }

  totalReceitas = Math.max(0, Math.round(totalReceitas * 100) / 100);
  totalCreditExpenses = Math.max(0, Math.round(totalCreditExpenses * 100) / 100);
  totalDebitExpenses = Math.max(0, Math.round(totalDebitExpenses * 100) / 100);

  // REGIME DE CAIXA EFETIVADO:
  // Considera APENAS saídas efetivamente debitadas da conta bancária (incluindo faturas pagas).
  // Compras/faturas de cartão pendentes não entram no total consolidado para garantir consistência com o saldo em conta.
  const totalGastos = totalDebitExpenses;
  const balanco = Math.round((totalReceitas - totalGastos) * 100) / 100;

  // Metas Globais (Média ponderada ou percentual acumulado sobre objetivos ativos)
  const activeGoals = goals.filter((g: any) => g.status !== "COMPLETED" || g.pct >= 0);
  const totalAcumuladoMetas = activeGoals.reduce((s, g) => s + g.acumulado, 0);
  const totalObjetivoMetas = activeGoals.reduce((s, g) => s + g.objetivo, 0);
  const metasGlobaisPct = totalObjetivoMetas > 0 ? Math.min(100, Math.round((totalAcumuladoMetas / totalObjetivoMetas) * 100)) : 0;

  // 2. Breakdown de Gastos por Categoria - Foco no Cartão de Crédito
  // Filtra as compras do Cartão de Crédito (onde residem as categorias reais: Mercado, Farmácia, Restaurante, etc.)
  const creditCardExpenses = rangeTransactions.filter((e) => {
    if (e.type !== "EXPENSE") return false;
    const wType = (e.wallet?.walletType || "").toUpperCase();
    if (wType !== "CREDIT_CARD") return false;
    if (isInvoicePaymentTransaction(e)) return false;
    return true;
  });

  // Se houver compras de cartão de crédito no período, usa-as; caso contrário, busca despesas com categorias
  const targetCategoryExpenses = creditCardExpenses.length > 0
    ? creditCardExpenses
    : rangeTransactions.filter((e) => {
        if (e.type !== "EXPENSE") return false;
        if (isInvoicePaymentTransaction(e)) return false;
        const wType = (e.wallet?.walletType || "").toUpperCase();
        return !["TICKET", "BENEFICIO", "BENEFÍCIO"].includes(wType);
      });

  console.log(`[getDashboardOverviewData] Despesas para Distribuição por Categoria (Cartão de Crédito): ${targetCategoryExpenses.length}`);

  const categoryMap: Record<string, { name: string; color: string; total: number }> = {};

  targetCategoryExpenses.forEach((exp) => {
    const rawAmt = Number(exp.amount || 0);
    const amt = isNaN(rawAmt) ? 0 : Math.max(0, rawAmt);
    if (amt <= 0) return;

    const catName = exp.category?.name?.trim() || "Outros";
    const catColor = exp.category?.color || getCategoryColor(catName);

    const isEst = isTransactionEstorno(exp);
    if (isEst) return; // Item estornado/cancelado é neutro: não polui categoria

    if (!categoryMap[catName]) {
      categoryMap[catName] = { name: catName, color: catColor, total: 0 };
    }
    categoryMap[catName].total = Math.round((categoryMap[catName].total + amt) * 100) / 100;
  });

  const categoryBreakdown = Object.values(categoryMap).sort((a, b) => b.total - a.total);
  if (categoryBreakdown.length === 0) {
    categoryBreakdown.push({ name: "Sem gastos", color: "#94A3B8", total: 0 });
  }

  // 2.1 Distribuição por Meio de Pagamento (Considera todas as despesas realizadas do período)
  const paymentMethodMap: Record<string, { method: string; name: string; color: string; total: number }> = {
    PIX:     { method: "PIX", name: "PIX", color: "#0d9488", total: 0 },
    CREDITO: { method: "CREDITO", name: "Cartão de Crédito", color: "#6366f1", total: 0 },
    BOLETO:  { method: "BOLETO", name: "Boleto", color: "#f59e0b", total: 0 },
    DEBITO:  { method: "DEBITO", name: "Débito", color: "#3b82f6", total: 0 },
    DINHEIRO:{ method: "DINHEIRO", name: "Dinheiro", color: "#10b981", total: 0 },
  };

  const allRealizedExpenses = rangeTransactions.filter((e) => {
    if (e.type !== "EXPENSE") return false;
    if (isInvoicePaymentTransaction(e)) return false;
    return true;
  });

  allRealizedExpenses.forEach((exp) => {
    const rawAmt = Number(exp.amount || 0);
    const amt = isNaN(rawAmt) ? 0 : Math.max(0, rawAmt);
    if (amt <= 0) return;

    let pm = ((exp as any).paymentMethod || "").toUpperCase();
    if (pm === "CARTAO_CREDITO") pm = "CREDITO";
    if (!pm) {
      pm = exp.wallet?.walletType === "CREDIT_CARD" ? "CREDITO" : "DEBITO";
    }
    if (!paymentMethodMap[pm]) {
      pm = exp.wallet?.walletType === "CREDIT_CARD" ? "CREDITO" : "DEBITO";
    }
    if (paymentMethodMap[pm]) {
      paymentMethodMap[pm].total = Math.round((paymentMethodMap[pm].total + amt) * 100) / 100;
    }
  });

  const paymentMethodBreakdown = Object.values(paymentMethodMap)
    .filter((m) => m.total > 0)
    .sort((a, b) => b.total - a.total);

  // 3. Histórico Comparativo ("Evolução Financeira")
  // No modo anual: exibe todos os 12 meses do ano selecionado.
  // No modo mensal: exibe os últimos 7 meses até o mês selecionado.
  const MONTH_NAMES_SHORT = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];

  const historyMonths: { month: string; receitas: number; gastos: number }[] = [];

  if (!month) {
    // Visão Anual: 12 meses (JAN a DEZ)
    for (let m = 1; m <= 12; m++) {
      const label = MONTH_NAMES_SHORT[m - 1];
      const mTx = (histTransactionsRaw as any[]).filter((t) => {
        const d = new Date(t.date);
        const utcYear = d.getUTCFullYear();
        const utcMonth = d.getUTCMonth() + 1;
        const brt = new Date(d.getTime() - 3 * 3600 * 1000);
        const brtYear = brt.getUTCFullYear();
        const brtMonth = brt.getUTCMonth() + 1;
        return (utcYear === year && utcMonth === m) || (brtYear === year && brtMonth === m);
      });

      const mInc = mTx
        .filter((t) => t.type === "INCOME" && (t.status === "COMPLETED" || t.status === "PAID") && !["TICKET", "BENEFICIO", "BENEFÍCIO"].includes((t.wallet?.walletType || "").toUpperCase()))
        .reduce((sum, t) => sum + Number(t.amount || 0), 0);

      const mExp = mTx
        .filter((t) => {
          if (t.type !== "EXPENSE") return false;
          const isRealized = t.status === "COMPLETED" || t.status === "PAID";
          if (!isRealized) return false;
          const wType = (t.wallet?.walletType || "").toUpperCase();
          if (wType === "CREDIT_CARD" || ["TICKET", "BENEFICIO", "BENEFÍCIO"].includes(wType)) return false;
          return true;
        })
        .reduce((sum, t) => sum + Number(t.amount || 0), 0);

      historyMonths.push({
        month: label,
        receitas: Math.round(mInc * 100) / 100,
        gastos: Math.round(mExp * 100) / 100,
      });
    }
  } else {
    // Visão Mensal: 7 meses até o mês selecionado
    for (let i = 6; i >= 0; i--) {
      let m = month - i;
      let y = year;
      if (m <= 0) {
        m += 12;
        y -= 1;
      }
      const label = MONTH_NAMES_SHORT[m - 1];
      const mTx = (histTransactionsRaw as any[]).filter((t) => {
        const d = new Date(t.date);
        const utcYear = d.getUTCFullYear();
        const utcMonth = d.getUTCMonth() + 1;
        const brt = new Date(d.getTime() - 3 * 3600 * 1000);
        const brtYear = brt.getUTCFullYear();
        const brtMonth = brt.getUTCMonth() + 1;
        return (utcYear === y && utcMonth === m) || (brtYear === y && brtMonth === m);
      });

      const mInc = mTx
        .filter((t) => t.type === "INCOME" && (t.status === "COMPLETED" || t.status === "PAID") && !["TICKET", "BENEFICIO", "BENEFÍCIO"].includes((t.wallet?.walletType || "").toUpperCase()))
        .reduce((sum, t) => sum + Number(t.amount || 0), 0);

      const mExp = mTx
        .filter((t) => {
          if (t.type !== "EXPENSE") return false;
          const isRealized = t.status === "COMPLETED" || t.status === "PAID";
          if (!isRealized) return false;
          const wType = (t.wallet?.walletType || "").toUpperCase();
          if (wType === "CREDIT_CARD" || ["TICKET", "BENEFICIO", "BENEFÍCIO"].includes(wType)) return false;
          return true;
        })
        .reduce((sum, t) => sum + Number(t.amount || 0), 0);

      historyMonths.push({
        month: label,
        receitas: Math.round(mInc * 100) / 100,
        gastos: Math.round(mExp * 100) / 100,
      });
    }
  }

  const totalRealBalance = cards
    .filter((c: any) => c.walletType === "CONTA_CORRENTE" || c.walletType === "CONTA" || c.walletType === "DEBITO")
    .reduce((sum: number, c: any) => sum + (Number(c.currentRealBalance ?? c.saldoAtual ?? 0)), 0);

  console.log("[getDashboardOverviewData] Concluído:", {
    totalRealBalance,
    totalReceitas,
    totalGastos,
    categoryBreakdownCount: categoryBreakdown.length,
    monthlyHistory: historyMonths
  });

  const despesasPendentes = (commitmentsResult?.items || [])
    .filter((item: any) => item.status === "PENDING")
    .map((item: any) => ({
      ...item,
      id: item.id,
      valor: Number(item.amount || item.valor || 0),
      dataVencimento: item.dueDateInput ? `${item.dueDateInput}T12:00:00` : (item.dueDateRaw || item.date),
    }));

  const now = new Date();
  const curMonthNum = now.getMonth() + 1;
  const curYearNum = now.getFullYear();

  const currentMonthIncomesList = (rawRangeTransactions || []).filter((t: any) => {
    if (t.type !== "INCOME" || t.deletedAt) return false;
    const wType = (t.wallet?.walletType || "").toUpperCase();
    if (["TICKET", "BENEFICIO", "BENEFÍCIO"].includes(wType)) return false;
    return isTxInPeriod(t, curYearNum, curMonthNum);
  });

  const pendingMonthIncomes = currentMonthIncomesList
    .filter((t: any) => t.status !== "COMPLETED" && t.status !== "PAID")
    .reduce((s: number, t: any) => s + Number(t.amount || 0), 0);

  const totalMonthIncomes = currentMonthIncomesList
    .reduce((s: number, t: any) => s + Number(t.amount || 0), 0);

  const receitasPrevistasMes = pendingMonthIncomes;

  // ── 4. RESUMO DE COMPROMISSOS RECORRENTES (CUSTO FIXO MENSAL - 100% VISUAL) ─
  // Totalmente isolado das contas bancárias e extrato financeiro
  const recurringCommitments = await getRecurringCommitmentsAction(userId);

  return {
    totalRealBalance,
    totalReceitas,
    totalIncomes: totalReceitas,
    totalCreditExpenses,
    totalDebitExpenses,
    totalGastos,
    balanco,
    metasGlobaisPct,
    cards,
    goals,
    categoryBreakdown,
    paymentMethodBreakdown,
    monthlyHistory: historyMonths,
    upcomingBills,
    recurringCommitments,
    pendingCommitments: despesasPendentes,
    despesasPendentes,
    receitasPrevistasMes: Math.round(receitasPrevistasMes * 100) / 100,
    receitasPendentesMes: Math.round(pendingMonthIncomes * 100) / 100,
    receitasMesAtual: Math.round(totalMonthIncomes * 100) / 100,
  };
}

// ─── ACTIONS DE CONFIGURAÇÃO E CATEGORIAS ──────────────────────────

export async function getAllCategoriesAction() {
  const categories = await prisma.category.findMany({
    orderBy: { name: "asc" }
  });

  if (categories.length === 0) {
    return CATEGORIES.map((c) => ({
      id: c,
      name: c,
      color: getCategoryColor(c),
    }));
  }

  return categories.map((c) => ({
    id: c.id,
    name: c.name,
    color: c.color,
  }));
}

export async function createCategoryAction(name: string, color?: string) {
  await requireActiveUserId();
  const finalColor = color || getCategoryColor(name);
  const created = await prisma.category.create({
    data: {
      name,
      color: finalColor,
    },
  });
  revalidatePath("/configuracoes");
  return { id: created.id, name: created.name, color: created.color };
}

export async function updateCategoryAction(id: string, name: string, color?: string) {
  await requireActiveUserId();
  const finalColor = color || getCategoryColor(name);
  try {
    const updated = await prisma.category.update({
      where: { id },
      data: { name, color: finalColor },
    });
    revalidatePath("/configuracoes");
    return { id: updated.id, name: updated.name, color: updated.color };
  } catch {
    return { id, name, color: finalColor };
  }
}

export async function deleteCategoryAction(id: string) {
  await requireActiveUserId();
  try {
    await prisma.category.delete({
      where: { id },
    });
    revalidatePath("/configuracoes");
  } catch {
    // Ignore error if it's virtual
  }
}

function getExportDateRange(period: "month" | "year" | "all" = "all") {
  const now = new Date();
  if (period === "month") {
    const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    const label = now.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
    return { start, end, label: label.charAt(0).toUpperCase() + label.slice(1) };
  }
  if (period === "year") {
    const start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
    const end = new Date(now.getFullYear(), 11, 31, 23, 59, 59, 999);
    return { start, end, label: `Ano de ${now.getFullYear()}` };
  }
  return { start: null, end: null, label: "Todo o histórico" };
}

export async function exportTransactionsCSVAction(period: "month" | "year" | "all" = "all") {
  const userId = await requireActiveUserId();
  const { start, end } = getExportDateRange(period);

  const transactions = await prisma.transaction.findMany({
    where: {
      deletedAt: null,
      wallet: { userId },
      ...(start && end ? { date: { gte: start, lte: end } } : {}),
    },
    include: { wallet: true, category: true },
    orderBy: { date: "desc" },
  });

  const header = "\uFEFFID,Data,Descricao,Tipo,Valor,Categoria,Conta_Cartao,Fonte\n";
  const rows = transactions.map((t) => {
    const dateStr = t.date.toISOString().split("T")[0];
    const desc = `"${t.description.replace(/"/g, '""')}"`;
    const type = t.type === "INCOME" ? "Entrada" : "Saída";
    const amount = Number(t.amount).toFixed(2);
    const category = `"${(t.category?.name || "Sem Categoria").replace(/"/g, '""')}"`;
    const wallet = `"${(t.wallet?.title || "Conta").replace(/"/g, '""')}"`;
    const source = t.source || "MANUAL";
    return `${t.id},${dateStr},${desc},${type},${amount},${category},${wallet},${source}`;
  });

  return header + rows.join("\n");
}

export async function getFinancialReportDataAction(period: "month" | "year" | "all" = "month") {
  const userId = await requireActiveUserId();
  const { start, end, label } = getExportDateRange(period);

  const [user, wallets, transactions] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { name: true, email: true },
    }),
    prisma.wallet.findMany({
      where: { userId },
      select: {
        id: true,
        title: true,
        walletType: true,
        currentBalance: true,
        initialBalance: true,
        creditLimit: true,
      },
      orderBy: { title: "asc" },
    }),
    prisma.transaction.findMany({
      where: {
        deletedAt: null,
        wallet: { userId },
        ...(start && end ? { date: { gte: start, lte: end } } : {}),
      },
      include: { wallet: true, category: true },
      orderBy: { date: "desc" },
    }),
  ]);

  let totalIncome = 0;
  let totalExpense = 0;

  const items = transactions.map((t) => {
    const amount = Number(t.amount);
    if (t.type === "INCOME") totalIncome += amount;
    else totalExpense += amount;

    return {
      id: t.id,
      date: t.date.toISOString().split("T")[0],
      description: t.description,
      type: t.type,
      amount,
      category: t.category?.name || "Sem categoria",
      wallet: t.wallet?.title || "Conta",
      status: t.status,
    };
  });

  const accounts = wallets
    .filter((w) => w.walletType !== "CREDIT_CARD")
    .map((w) => ({
      title: w.title,
      balance: Number(w.currentBalance ?? w.initialBalance ?? 0),
    }));

  const consolidatedBalance = accounts.reduce((acc, a) => acc + a.balance, 0);

  return {
    generatedAt: new Date().toISOString(),
    periodLabel: label,
    userName: user?.name || "Usuário",
    userEmail: user?.email || "",
    summary: {
      totalIncome,
      totalExpense,
      netPeriod: totalIncome - totalExpense,
      consolidatedBalance,
      count: items.length,
    },
    accounts,
    items,
  };
}

export async function exportFullBackupJSONAction() {
  const userId = await requireActiveUserId();

  const [user, wallets, categories, transactions, goals, anotacoes] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true, role: true, createdAt: true },
    }),
    prisma.wallet.findMany({
      where: { userId },
      orderBy: { title: "asc" },
    }),
    prisma.category.findMany({
      orderBy: { name: "asc" },
    }),
    prisma.transaction.findMany({
      where: { deletedAt: null, wallet: { userId } },
      orderBy: { date: "desc" },
    }),
    prisma.goal.findMany({
      where: { userId },
      include: { history: true },
    }),
    prisma.anotacao.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
    }),
  ]);

  const payload = {
    app: "Kamael Finance",
    exportedAt: new Date().toISOString(),
    version: "1.0",
    user,
    counts: {
      wallets: wallets.length,
      categories: categories.length,
      transactions: transactions.length,
      goals: goals.length,
      notes: anotacoes.length,
    },
    wallets: wallets.map((w) => ({
      ...w,
      initialBalance: Number(w.initialBalance),
      currentBalance: w.currentBalance !== null ? Number(w.currentBalance) : null,
      creditLimit: w.creditLimit !== null ? Number(w.creditLimit) : null,
    })),
    categories: categories.map((c) => ({
      ...c,
      budget: c.budget !== null ? Number(c.budget) : null,
      defaultMaxAmount: c.defaultMaxAmount !== null ? Number(c.defaultMaxAmount) : null,
    })),
    transactions: transactions.map((t) => ({
      ...t,
      amount: Number(t.amount),
    })),
    goals: goals.map((g) => ({
      ...g,
      acumulado: Number(g.acumulado),
      objetivo: Number(g.objetivo),
      history: g.history.map((h) => ({ ...h, amount: Number(h.amount) })),
    })),
    notes: anotacoes,
  };

  return JSON.stringify(payload, null, 2);
}

export async function getUserProfile() {
  let user = null;
  let impersonatedBy = null;

  try {
    const cookieStore = await cookies();
    const sessionVal = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const parsed = verifySessionToken(sessionVal);
    if (parsed?.impersonatedBy) {
      impersonatedBy = parsed.impersonatedBy;
    }

    const userId = await getActiveUserId();
    if (userId) {
      user = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, name: true, email: true, role: true },
      });
    }
  } catch {
    // Nenhum usuário no banco ainda
  }

  return {
    id: user?.id,
    name: user?.name || "Usuário",
    email: user?.email || "",
    role: user?.role || "MEMBRO",
    impersonatedBy,
  };
}

export async function updateUserProfile(name: string, email?: string) {
  const cleanEmail = email ? email.toLowerCase().trim() : undefined;
  const currentProfile = await getUserProfile();
  const userId = currentProfile.id || await getActiveUserId();

  // Verificar se o e-mail informado já pertence a OUTRO usuário
  if (cleanEmail) {
    const existingUserWithEmail = await prisma.user.findFirst({
      where: {
        email: cleanEmail,
        NOT: { id: userId },
      },
    });

    if (existingUserWithEmail) {
      throw new Error("Este endereço de e-mail já está em uso por outro usuário.");
    }
  }

  try {
    const updated = await prisma.user.upsert({
      where: { id: userId },
      update: { name, email: cleanEmail },
      create: { id: userId, name, email: cleanEmail },
    });

    revalidatePath("/");
    revalidatePath("/configuracoes");
    revalidatePath("/usuarios");

    return {
      success: true,
      name: updated.name || name,
      email: updated.email || cleanEmail,
    };
  } catch (error: any) {
    if (error?.code === "P2002") {
      throw new Error("Este e-mail já está cadastrado para outro usuário.");
    }
    throw new Error(error?.message || "Erro ao atualizar perfil.");
  }
}

// ─── INVESTIMENTOS ACTIONS ───────────────────────────────────────────────────

const db = prisma as any;

export type InvestmentItem = {
  id: string;
  titulo: string;
  categoria: string;
  data_inicial: string;
  valor_investido: number;
  valor_atual_bruto: number;
  taxas_acumuladas: number;
  imposto_estimado: number;
  status: "ATIVO" | "RESGATADO";
};

export async function getInvestmentsData(month?: number, year?: number) {
  const userId = await getActiveUserId();
  const endOfMonthDate = (month && year) ? new Date(Date.UTC(year, month, 0, 23, 59, 59, 999)) : null;
  const list = await db.investment.findMany({
    where: {
      userId,
      ...(endOfMonthDate ? { dataInicial: { lte: endOfMonthDate } } : {}),
    },
    orderBy: { createdAt: "desc" }
  });

  const investimentos: InvestmentItem[] = list.map((inv: any) => ({
    id: inv.id,
    titulo: inv.titulo,
    categoria: inv.categoria,
    data_inicial: inv.dataInicial.toISOString().split("T")[0],
    valor_investido: Number(inv.valorInvestido),
    valor_atual_bruto: Number(inv.valorAtualBruto),
    taxas_acumuladas: Number(inv.taxasAcumuladas),
    imposto_estimado: Number(inv.impostoEstimado),
    status: inv.status as "ATIVO" | "RESGATADO"
  }));

  const calcLiquido = (inv: InvestmentItem) =>
    inv.valor_atual_bruto - inv.imposto_estimado - inv.taxas_acumuladas;

  const calcRentPercent = (inv: InvestmentItem) => {
    const lucro = inv.valor_atual_bruto - inv.valor_investido;
    return inv.valor_investido > 0 ? (lucro / inv.valor_investido) * 100 : 0;
  };

  const ativos = investimentos.filter((inv: InvestmentItem) => inv.status === "ATIVO");

  let patrimonioInvestido = 0;
  let patrimonioBruto = 0;
  let patrimonioLiquido = 0;

  ativos.forEach((inv: InvestmentItem) => {
    patrimonioInvestido += inv.valor_investido;
    patrimonioBruto += inv.valor_atual_bruto;
    patrimonioLiquido += calcLiquido(inv);
  });

  const lucroTotal = patrimonioBruto - patrimonioInvestido;
  const rentabilidadeGeral = patrimonioInvestido > 0 ? (lucroTotal / patrimonioInvestido) * 100 : 0;

  // Destaques
  let destaques = null;
  if (ativos.length > 0) {
    let melhorRent = ativos[0];
    let piorRent = ativos[0];
    let maiorLucro = ativos[0];
    let menorLucro = ativos[0];

    ativos.forEach((inv: InvestmentItem) => {
      const rent = calcRentPercent(inv);
      const melhR = calcRentPercent(melhorRent);
      const piorR = calcRentPercent(piorRent);

      if (rent > melhR) melhorRent = inv;
      if (rent < piorR) piorRent = inv;

      const lucro = inv.valor_atual_bruto - inv.valor_investido;
      const maiL = maiorLucro.valor_atual_bruto - maiorLucro.valor_investido;
      const menL = menorLucro.valor_atual_bruto - menorLucro.valor_investido;

      if (lucro > maiL) maiorLucro = inv;
      if (lucro < menL) menorLucro = inv;
    });

    destaques = {
      melhorRentabilidade: {
        titulo: melhorRent.titulo,
        categoria: melhorRent.categoria,
        rentPercent: calcRentPercent(melhorRent),
        lucroRs: melhorRent.valor_atual_bruto - melhorRent.valor_investido,
        valor_atual_bruto: melhorRent.valor_atual_bruto
      },
      piorRentabilidade: {
        titulo: piorRent.titulo,
        categoria: piorRent.categoria,
        rentPercent: calcRentPercent(piorRent),
        lucroRs: piorRent.valor_atual_bruto - piorRent.valor_investido,
        valor_atual_bruto: piorRent.valor_atual_bruto
      },
      maiorLucroRs: {
        titulo: maiorLucro.titulo,
        categoria: maiorLucro.categoria,
        lucroRs: maiorLucro.valor_atual_bruto - maiorLucro.valor_investido,
        rentPercent: calcRentPercent(maiorLucro),
        valor_atual_bruto: maiorLucro.valor_atual_bruto
      },
      menorLucroRs: {
        titulo: menorLucro.titulo,
        categoria: menorLucro.categoria,
        lucroRs: menorLucro.valor_atual_bruto - menorLucro.valor_investido,
        rentPercent: calcRentPercent(menorLucro),
        valor_atual_bruto: menorLucro.valor_atual_bruto
      }
    };
  }

  return {
    investimentos,
    resumo: {
      patrimonioInvestido,
      patrimonioBruto,
      patrimonioLiquido,
      lucroTotal,
      rentabilidadeGeral
    },
    destaques
  };
}

export async function createInvestmentAction(data: {
  titulo: string;
  categoria: string;
  data_inicial: string;
  valor_investido: number;
  valor_atual_bruto: number;
  taxas_acumuladas?: number;
  imposto_estimado?: number;
}) {
  const userId = await requireActiveUserId();
  await db.investment.create({
    data: {
      userId,
      titulo: data.titulo,
      categoria: data.categoria || "Renda Fixa",
      dataInicial: new Date(data.data_inicial),
      valorInvestido: data.valor_investido,
      valorAtualBruto: data.valor_atual_bruto,
      taxasAcumuladas: data.taxas_acumuladas || 0,
      impostoEstimado: data.imposto_estimado || 0,
      status: "ATIVO"
    }
  });
  revalidatePath("/investimentos");
  revalidatePath("/");
}

export async function updateInvestmentAction(id: string, data: {
  titulo: string;
  categoria: string;
  data_inicial: string;
  valor_investido: number;
  valor_atual_bruto: number;
  taxas_acumuladas?: number;
  imposto_estimado?: number;
  status?: string;
}) {
  const userId = await requireActiveUserId();
  const existing = await db.investment.findFirst({ where: { id, userId } });
  if (!existing) throw new Error("Investimento não encontrado ou não autorizado.");

  await db.investment.update({
    where: { id },
    data: {
      titulo: data.titulo,
      categoria: data.categoria,
      dataInicial: new Date(data.data_inicial),
      valorInvestido: data.valor_investido,
      valorAtualBruto: data.valor_atual_bruto,
      taxasAcumuladas: data.taxas_acumuladas || 0,
      impostoEstimado: data.imposto_estimado || 0,
      status: data.status || "ATIVO"
    }
  });
  revalidatePath("/investimentos");
  revalidatePath("/");
}

export async function deleteInvestmentAction(id: string) {
  try {
    const userId = await requireActiveUserId();
    const existing = await db.investment.findFirst({ where: { id, userId } });
    if (!existing) throw new Error("Investimento não encontrado ou não autorizado.");

    await db.investment.delete({ where: { id } });
    revalidatePath("/investimentos");
    revalidatePath("/");
    return { success: true };
  } catch (error: any) {
    console.error("Erro ao excluir investimento:", error);
    throw new Error(error?.message || "Falha ao excluir investimento.");
  }
}

export async function toggleInvestmentStatusAction(id: string, currentStatus: string) {
  const userId = await requireActiveUserId();
  const existing = await db.investment.findFirst({ where: { id, userId } });
  if (!existing) throw new Error("Investimento não encontrado ou não autorizado.");

  const newStatus = currentStatus === "ATIVO" ? "RESGATADO" : "ATIVO";
  await db.investment.update({
    where: { id },
    data: { status: newStatus }
  });
  revalidatePath("/investimentos");
  revalidatePath("/");
}

// ─── RENDA VARIÁVEL ACTIONS ───────────────────────────────────────────────────

export type VariableAssetItem = {
  id: string;
  titulo: string;
  categoria: string;
  cotacaoAtual: number;
  dividendosRecebidos: number;
  quantidadeCotas: number;
  precoMedio: number;
  valorInvestidoLiquido: number;
  valorAtualBruto: number;
  lucroCotistas: number;
  lucroRealizadoVendas: number;
  lucroBruto: number;
  rentabilidade: number;
  status: "ABERTO" | "ENCERRADO";
  lotesAbertos: {
    id: string;
    loteNumero: number;
    data: string;
    quantidadeInicial: number;
    quantidadeRestante: number;
    precoUnitario: number;
    custoUnitarioComTaxas: number;
  }[];
  transacoes: {
    id: string;
    tipo: "COMPRA" | "VENDA";
    data: string;
    quantidade: number;
    precoUnitario: number;
    taxas: number;
    loteNumero?: number;
    loteOrigemId?: string;
    lucroRealizadoVenda?: number;
    lotesOrigemInfo?: string;
  }[];
};

export async function getVariableAssetsData(month?: number, year?: number) {
  const userId = await getActiveUserId();
  const endOfMonthDate = (month && year) ? new Date(Date.UTC(year, month, 0, 23, 59, 59, 999)) : null;
  const list = await db.variableAsset.findMany({
    where: {
      userId,
      ...(endOfMonthDate ? { createdAt: { lte: endOfMonthDate } } : {}),
    },
    include: { transacoes: { orderBy: { data: "asc" } } },
    orderBy: { createdAt: "desc" }
  });

  const assets: VariableAssetItem[] = list.map((asset: any) => {
    type FifoLot = {
      id: string;
      loteNumero: number;
      data: Date;
      quantidadeInicial: number;
      quantidadeRestante: number;
      precoUnitario: number;
      custoUnitarioComTaxas: number;
    };

    const lots: FifoLot[] = [];
    let lucroRealizadoTotalVendas = 0;
    let custoTotalOriginalAportado = 0;
    let compraCounter = 0;

    const rawTxs = endOfMonthDate
      ? asset.transacoes.filter((t: any) => new Date(t.data) <= endOfMonthDate)
      : asset.transacoes;

    const transacoesOrdenadas = [...rawTxs].sort(
      (a: any, b: any) => new Date(a.data).getTime() - new Date(b.data).getTime()
    );

    const processedTransactions = transacoesOrdenadas.map((t: any) => {
      const qtd = Number(t.quantidade);
      const preco = Number(t.precoUnitario);
      const taxas = Number(t.taxas);
      const dataStr = new Date(t.data).toISOString().split("T")[0];

      if (t.tipo === "COMPRA") {
        compraCounter++;
        const taxaUnit = qtd > 0 ? taxas / qtd : 0;
        const custoUnitarioComTaxas = preco + taxaUnit;
        custoTotalOriginalAportado += (qtd * preco) + taxas;

        lots.push({
          id: t.id,
          loteNumero: compraCounter,
          data: new Date(t.data),
          quantidadeInicial: qtd,
          quantidadeRestante: qtd,
          precoUnitario: preco,
          custoUnitarioComTaxas
        });

        return {
          id: t.id,
          tipo: "COMPRA" as const,
          data: dataStr,
          quantidade: qtd,
          precoUnitario: preco,
          taxas,
          loteNumero: compraCounter
        };
      } else {
        // VENDA: se houver loteOrigemId específico, abater dele; senão aplicar FIFO
        let qtdAbater = qtd;
        let lucroVenda = 0;
        const infoLotes: string[] = [];

        if (t.loteOrigemId) {
          const targetLot = lots.find(l => l.id === t.loteOrigemId);
          if (targetLot && targetLot.quantidadeRestante > 0) {
            const qtdDoLote = Math.min(qtdAbater, targetLot.quantidadeRestante);
            targetLot.quantidadeRestante -= qtdDoLote;
            qtdAbater -= qtdDoLote;

            const lucroDaCota = preco - targetLot.custoUnitarioComTaxas;
            lucroVenda += lucroDaCota * qtdDoLote;

            const parts = targetLot.data.toISOString().split("T")[0].split("-");
            const dateFmt = `${parts[2]}/${parts[1]}/${parts[0]}`;
            infoLotes.push(`${qtdDoLote} cotas do Lote #${targetLot.loteNumero} (${dateFmt})`);
          }
        }

        // Se sobrou quantidade não abatida do lote específico, abater do restante por FIFO
        if (qtdAbater > 0) {
          for (const lot of lots) {
            if (qtdAbater <= 0) break;
            if (lot.quantidadeRestante > 0) {
              const qtdDoLote = Math.min(qtdAbater, lot.quantidadeRestante);
              lot.quantidadeRestante -= qtdDoLote;
              qtdAbater -= qtdDoLote;

              const lucroDaCota = preco - lot.custoUnitarioComTaxas;
              lucroVenda += lucroDaCota * qtdDoLote;

              const parts = lot.data.toISOString().split("T")[0].split("-");
              const dateFmt = `${parts[2]}/${parts[1]}/${parts[0]}`;
              infoLotes.push(`${qtdDoLote} cotas do Lote #${lot.loteNumero} (${dateFmt})`);
            }
          }
        }

        // Abater taxas da venda
        lucroVenda -= taxas;
        lucroRealizadoTotalVendas += lucroVenda;

        return {
          id: t.id,
          tipo: "VENDA" as const,
          data: dataStr,
          quantidade: qtd,
          precoUnitario: preco,
          taxas,
          loteOrigemId: t.loteOrigemId,
          lucroRealizadoVenda: lucroVenda,
          lotesOrigemInfo: infoLotes.length > 0 ? infoLotes.join(" • ") : "Baixa de lote inicial"
        };
      }
    });

    let quantidadeCotas = 0;
    let valorInvestidoLiquido = 0;

    const lotesAbertos = lots
      .filter(l => l.quantidadeRestante > 0)
      .map(l => {
        quantidadeCotas += l.quantidadeRestante;
        valorInvestidoLiquido += l.quantidadeRestante * l.custoUnitarioComTaxas;

        return {
          id: l.id,
          loteNumero: l.loteNumero,
          data: l.data.toISOString().split("T")[0],
          quantidadeInicial: l.quantidadeInicial,
          quantidadeRestante: l.quantidadeRestante,
          precoUnitario: l.precoUnitario,
          custoUnitarioComTaxas: l.custoUnitarioComTaxas
        };
      });

    const cotacao = Number(asset.cotacaoAtual);
    const dividendos = Number(asset.dividendosRecebidos);
    const precoMedio = quantidadeCotas > 0 ? valorInvestidoLiquido / quantidadeCotas : 0;
    const valorAtualBruto = quantidadeCotas * cotacao;
    
    // Lucro não realizado das cotas mantidas
    const lucroCotasAbertas = valorAtualBruto - valorInvestidoLiquido;
    const lucroCotistas = lucroRealizadoTotalVendas + lucroCotasAbertas;
    const lucroTotal = lucroCotistas + dividendos;
    
    const baseInvestida = valorInvestidoLiquido > 0 ? valorInvestidoLiquido : custoTotalOriginalAportado;
    const rentabilidade = baseInvestida > 0 ? (lucroTotal / baseInvestida) * 100 : 0;

    let calculatedStatus: "ABERTO" | "ENCERRADO" = asset.status as any || "ABERTO";
    if (asset.transacoes.length > 0 && quantidadeCotas <= 0) {
      calculatedStatus = "ENCERRADO";
    }

    return {
      id: asset.id,
      titulo: asset.titulo,
      categoria: asset.categoria,
      cotacaoAtual: cotacao,
      dividendosRecebidos: dividendos,
      quantidadeCotas,
      precoMedio,
      valorInvestidoLiquido: quantidadeCotas > 0 ? valorInvestidoLiquido : 0,
      valorAtualBruto,
      lucroCotistas,
      lucroRealizadoVendas: lucroRealizadoTotalVendas,
      lucroBruto: lucroTotal,
      rentabilidade,
      status: calculatedStatus,
      lotesAbertos,
      transacoes: processedTransactions
    };
  });

  return assets;
}

export async function createVariableAssetAction(data: {
  titulo: string;
  categoria: string;
  cotacaoAtual: number;
  quantidadeInicial?: number;
  precoInicial?: number;
  dataInicial?: string;
}) {
  const userId = await requireActiveUserId();
  const asset = await db.variableAsset.create({
    data: {
      userId,
      titulo: data.titulo.toUpperCase(),
      categoria: data.categoria || "Ação",
      cotacaoAtual: data.cotacaoAtual,
      dividendosRecebidos: 0,
      status: "ABERTO"
    }
  });

  if (data.quantidadeInicial && data.precoInicial && data.quantidadeInicial > 0) {
    await db.variableTransaction.create({
      data: {
        assetId: asset.id,
        tipo: "COMPRA",
        data: data.dataInicial ? new Date(data.dataInicial) : new Date(),
        quantidade: data.quantidadeInicial,
        precoUnitario: data.precoInicial,
        taxas: 0
      }
    });
  }

  revalidatePath("/investimentos");
}

export async function addVariableTransactionAction(assetId: string, data: {
  tipo: "COMPRA" | "VENDA";
  data: string;
  quantidade: number;
  precoUnitario: number;
  taxas?: number;
  loteOrigemId?: string;
}) {
  const userId = await requireActiveUserId();
  const asset = await db.variableAsset.findFirst({
    where: { id: assetId, userId },
    include: { transacoes: true }
  });
  if (!asset) throw new Error("Ativo não encontrado ou não autorizado.");

  await db.variableTransaction.create({
    data: {
      assetId,
      tipo: data.tipo,
      data: new Date(data.data),
      quantidade: data.quantidade,
      precoUnitario: data.precoUnitario,
      taxas: data.taxas || 0,
      loteOrigemId: data.loteOrigemId || null
    }
  });

  // Verificar se após esta transação a quantidade zerou para atualizar o status do ciclo
  const updatedAsset = await db.variableAsset.findUnique({
    where: { id: assetId },
    include: { transacoes: true }
  });

  if (updatedAsset) {
    let qtd = 0;
    updatedAsset.transacoes.forEach((t: any) => {
      if (t.tipo === "COMPRA") qtd += t.quantidade;
      else if (t.tipo === "VENDA") qtd -= t.quantidade;
    });

    if (qtd <= 0) {
      await db.variableAsset.update({
        where: { id: assetId },
        data: { status: "ENCERRADO" }
      });
    } else if (updatedAsset.status === "ENCERRADO" && qtd > 0) {
      await db.variableAsset.update({
        where: { id: assetId },
        data: { status: "ABERTO" }
      });
    }
  }

  revalidatePath("/investimentos");
}

export async function updateVariableTransactionAction(txId: string, data: {
  tipo: "COMPRA" | "VENDA";
  data: string;
  quantidade: number;
  precoUnitario: number;
  taxas?: number;
  loteOrigemId?: string;
}) {
  const userId = await requireActiveUserId();
  const existingTx = await db.variableTransaction.findUnique({
    where: { id: txId },
    include: { asset: true }
  });
  if (!existingTx || (existingTx.asset.userId && existingTx.asset.userId !== userId)) {
    throw new Error("Transação não encontrada ou não autorizada.");
  }

  const tx = await db.variableTransaction.update({
    where: { id: txId },
    data: {
      tipo: data.tipo,
      data: new Date(data.data),
      quantidade: data.quantidade,
      precoUnitario: data.precoUnitario,
      taxas: data.taxas || 0,
      loteOrigemId: data.loteOrigemId || null
    }
  });

  if (tx.assetId) {
    const asset = await db.variableAsset.findUnique({
      where: { id: tx.assetId },
      include: { transacoes: true }
    });
    if (asset) {
      let qtd = 0;
      asset.transacoes.forEach((t: any) => {
        if (t.tipo === "COMPRA") qtd += t.quantidade;
        else if (t.tipo === "VENDA") qtd -= t.quantidade;
      });
      if (qtd <= 0) {
        await db.variableAsset.update({ where: { id: tx.assetId }, data: { status: "ENCERRADO" } });
      } else if (asset.status === "ENCERRADO" && qtd > 0) {
        await db.variableAsset.update({ where: { id: tx.assetId }, data: { status: "ABERTO" } });
      }
    }
  }

  revalidatePath("/investimentos");
}

export async function updateFullVariableAssetAction(id: string, data: {
  titulo: string;
  categoria: string;
  cotacaoAtual: number;
  dividendosRecebidos: number;
  status?: string;
}) {
  const userId = await requireActiveUserId();
  const existing = await db.variableAsset.findFirst({ where: { id, userId } });
  if (!existing) throw new Error("Ativo não encontrado ou não autorizado.");

  await db.variableAsset.update({
    where: { id },
    data: {
      titulo: data.titulo.toUpperCase(),
      categoria: data.categoria,
      cotacaoAtual: data.cotacaoAtual,
      dividendosRecebidos: data.dividendosRecebidos,
      ...(data.status ? { status: data.status } : {})
    }
  });
  revalidatePath("/investimentos");
}

export async function updateVariableAssetCotacaoAction(id: string, cotacaoAtual: number, dividendosRecebidos?: number) {
  const userId = await requireActiveUserId();
  const existing = await db.variableAsset.findFirst({ where: { id, userId } });
  if (!existing) throw new Error("Ativo não encontrado ou não autorizado.");

  await db.variableAsset.update({
    where: { id },
    data: {
      cotacaoAtual,
      ...(dividendosRecebidos !== undefined ? { dividendosRecebidos } : {})
    }
  });
  revalidatePath("/investimentos");
}

export async function deleteVariableTransactionAction(txId: string) {
  const userId = await requireActiveUserId();
  const tx = await db.variableTransaction.findUnique({
    where: { id: txId },
    include: { asset: true }
  });
  if (!tx || (tx.asset.userId && tx.asset.userId !== userId)) {
    throw new Error("Transação não encontrada ou não autorizada.");
  }

  await db.variableTransaction.delete({
    where: { id: txId }
  });

  if (tx.assetId) {
    const asset = await db.variableAsset.findUnique({
      where: { id: tx.assetId },
      include: { transacoes: true }
    });
    if (asset) {
      let qtd = 0;
      asset.transacoes.forEach((t: any) => {
        if (t.tipo === "COMPRA") qtd += t.quantidade;
        else if (t.tipo === "VENDA") qtd -= t.quantidade;
      });
      if (qtd <= 0 && asset.transacoes.length > 0) {
        await db.variableAsset.update({ where: { id: tx.assetId }, data: { status: "ENCERRADO" } });
      } else if (asset.status === "ENCERRADO" && qtd > 0) {
        await db.variableAsset.update({ where: { id: tx.assetId }, data: { status: "ABERTO" } });
      }
    }
  }

  revalidatePath("/investimentos");
}

export async function toggleVariableAssetStatusAction(id: string, currentStatus: string) {
  const userId = await requireActiveUserId();
  const existing = await db.variableAsset.findFirst({ where: { id, userId } });
  if (!existing) throw new Error("Ativo não encontrado ou não autorizado.");

  const newStatus = currentStatus === "ABERTO" ? "ENCERRADO" : "ABERTO";
  await db.variableAsset.update({
    where: { id },
    data: { status: newStatus }
  });
  revalidatePath("/investimentos");
}

export async function deleteVariableAssetAction(id: string) {
  const userId = await requireActiveUserId();
  const existing = await db.variableAsset.findFirst({ where: { id, userId } });
  if (!existing) throw new Error("Ativo não encontrado ou não autorizado.");

  try {
    await db.$transaction([
      db.variableTransaction.deleteMany({ where: { assetId: id } }),
      db.variableAsset.delete({ where: { id } }),
    ]);
    revalidatePath("/investimentos");
    revalidatePath("/");
    return { success: true };
  } catch (error: any) {
    console.error("Erro ao excluir ativo de renda variável:", error);
    throw new Error(error?.message || "Falha ao excluir ciclo de renda variável.");
  }
}


// ─── CRIPTOMOEDAS ACTIONS ────────────────────────────────────────────────────

export type CryptoAssetItem = {
  id: string;
  token: string;
  nome: string;
  cotacaoAtual: number;
  quantidadeMoedas: number;
  precoMedio: number;
  custoTotalInvestido: number;
  valorAtualBruto: number;
  lucroRealizadoVendas: number;
  lucroReal: number;
  rentabilidade: number;
  status: "ABERTO" | "ENCERRADO";
  lotesAbertos: {
    id: string;
    loteNumero: number;
    data: string;
    quantidadeInicial: number;
    quantidadeRestante: number;
    precoUnitario: number;
    custoUnitarioComTaxas: number;
  }[];
  transacoes: {
    id: string;
    tipo: "COMPRA" | "VENDA";
    data: string;
    quantidade: number;
    precoUnitario: number;
    taxas: number;
    loteNumero?: number;
    loteOrigemId?: string;
    lucroRealizadoVenda?: number;
    lotesOrigemInfo?: string;
  }[];
};

export async function getCryptoAssetsData(month?: number, year?: number) {
  const userId = await requireActiveUserId();
  const endOfMonthDate = (month && year) ? new Date(Date.UTC(year, month, 0, 23, 59, 59, 999)) : null;
  const list = await db.cryptoAsset.findMany({
    where: {
      userId,
      ...(endOfMonthDate ? { createdAt: { lte: endOfMonthDate } } : {})
    },
    include: { transacoes: { orderBy: { data: "asc" } } },
    orderBy: { createdAt: "desc" }
  });

  const cryptos: CryptoAssetItem[] = list.map((c: any) => {
    type FifoLot = {
      id: string;
      loteNumero: number;
      data: Date;
      quantidadeInicial: number;
      quantidadeRestante: number;
      precoUnitario: number;
      custoUnitarioComTaxas: number;
    };

    const lots: FifoLot[] = [];
    let lucroRealizadoTotalVendas = 0;
    let custoTotalOriginalAportado = 0;
    let compraCounter = 0;

    const rawTxs = endOfMonthDate
      ? c.transacoes.filter((t: any) => new Date(t.data) <= endOfMonthDate)
      : c.transacoes;

    const transacoesOrdenadas = [...rawTxs].sort(
      (a: any, b: any) => new Date(a.data).getTime() - new Date(b.data).getTime()
    );

    const processedTransactions = transacoesOrdenadas.map((t: any) => {
      const qtd = Number(t.quantidade);
      const preco = Number(t.precoUnitario);
      const taxas = Number(t.taxas);
      const dataStr = new Date(t.data).toISOString().split("T")[0];

      if (t.tipo === "COMPRA") {
        compraCounter++;
        const taxaUnit = qtd > 0 ? taxas / qtd : 0;
        const custoUnitarioComTaxas = preco + taxaUnit;
        custoTotalOriginalAportado += (qtd * preco) + taxas;

        lots.push({
          id: t.id,
          loteNumero: compraCounter,
          data: new Date(t.data),
          quantidadeInicial: qtd,
          quantidadeRestante: qtd,
          precoUnitario: preco,
          custoUnitarioComTaxas
        });

        return {
          id: t.id,
          tipo: "COMPRA" as const,
          data: dataStr,
          quantidade: qtd,
          precoUnitario: preco,
          taxas,
          loteNumero: compraCounter
        };
      } else {
        let qtdAbater = qtd;
        let lucroVenda = 0;
        const infoLotes: string[] = [];

        if (t.loteOrigemId) {
          const targetLot = lots.find(l => l.id === t.loteOrigemId);
          if (targetLot && targetLot.quantidadeRestante > 0) {
            const qtdDoLote = Math.min(qtdAbater, targetLot.quantidadeRestante);
            targetLot.quantidadeRestante -= qtdDoLote;
            qtdAbater -= qtdDoLote;

            const lucroDaCota = preco - targetLot.custoUnitarioComTaxas;
            lucroVenda += lucroDaCota * qtdDoLote;

            const parts = targetLot.data.toISOString().split("T")[0].split("-");
            const dateFmt = `${parts[2]}/${parts[1]}/${parts[0]}`;
            infoLotes.push(`${qtdDoLote} moedas do Lote #${targetLot.loteNumero} (${dateFmt})`);
          }
        }

        if (qtdAbater > 0) {
          for (const lot of lots) {
            if (qtdAbater <= 0) break;
            if (lot.quantidadeRestante > 0) {
              const qtdDoLote = Math.min(qtdAbater, lot.quantidadeRestante);
              lot.quantidadeRestante -= qtdDoLote;
              qtdAbater -= qtdDoLote;

              const lucroDaCota = preco - lot.custoUnitarioComTaxas;
              lucroVenda += lucroDaCota * qtdDoLote;

              const parts = lot.data.toISOString().split("T")[0].split("-");
              const dateFmt = `${parts[2]}/${parts[1]}/${parts[0]}`;
              infoLotes.push(`${qtdDoLote} moedas do Lote #${lot.loteNumero} (${dateFmt})`);
            }
          }
        }

        lucroVenda -= taxas;
        lucroRealizadoTotalVendas += lucroVenda;

        return {
          id: t.id,
          tipo: "VENDA" as const,
          data: dataStr,
          quantidade: qtd,
          precoUnitario: preco,
          taxas,
          loteOrigemId: t.loteOrigemId,
          lucroRealizadoVenda: lucroVenda,
          lotesOrigemInfo: infoLotes.length > 0 ? infoLotes.join(" • ") : "Baixa de lote inicial"
        };
      }
    });

    let quantidadeMoedas = 0;
    let custoTotalInvestido = 0;

    const lotesAbertos = lots
      .filter(l => l.quantidadeRestante > 0)
      .map(l => {
        quantidadeMoedas += l.quantidadeRestante;
        custoTotalInvestido += l.quantidadeRestante * l.custoUnitarioComTaxas;

        return {
          id: l.id,
          loteNumero: l.loteNumero,
          data: l.data.toISOString().split("T")[0],
          quantidadeInicial: l.quantidadeInicial,
          quantidadeRestante: l.quantidadeRestante,
          precoUnitario: l.precoUnitario,
          custoUnitarioComTaxas: l.custoUnitarioComTaxas
        };
      });

    const cotacao = Number(c.cotacaoAtual);
    const precoMedio = quantidadeMoedas > 0 ? custoTotalInvestido / quantidadeMoedas : 0;
    const valorAtualBruto = quantidadeMoedas * cotacao;

    const lucroMoedasAbertas = valorAtualBruto - custoTotalInvestido;
    const lucroReal = lucroRealizadoTotalVendas + lucroMoedasAbertas;

    const baseInvestida = custoTotalInvestido > 0 ? custoTotalInvestido : custoTotalOriginalAportado;
    const rentabilidade = baseInvestida > 0 ? (lucroReal / baseInvestida) * 100 : 0;

    let calculatedStatus: "ABERTO" | "ENCERRADO" = c.status as any || "ABERTO";
    if (c.transacoes.length > 0 && quantidadeMoedas <= 0) {
      calculatedStatus = "ENCERRADO";
    }

    return {
      id: c.id,
      token: c.token,
      nome: c.nome,
      cotacaoAtual: cotacao,
      quantidadeMoedas,
      precoMedio,
      custoTotalInvestido: quantidadeMoedas > 0 ? custoTotalInvestido : 0,
      valorAtualBruto,
      lucroRealizadoVendas: lucroRealizadoTotalVendas,
      lucroReal,
      rentabilidade,
      status: calculatedStatus,
      lotesAbertos,
      transacoes: processedTransactions
    };
  });

  return cryptos;
}

export async function createCryptoAssetAction(data: {
  token: string;
  nome: string;
  cotacaoAtual: number;
  quantidadeInicial?: number;
  precoInicial?: number;
  dataInicial?: string;
}) {
  const userId = await requireActiveUserId();
  const crypto = await db.cryptoAsset.create({
    data: {
      userId,
      token: data.token.toUpperCase(),
      nome: data.nome,
      cotacaoAtual: data.cotacaoAtual,
      status: "ABERTO"
    }
  });

  if (data.quantidadeInicial && data.precoInicial && data.quantidadeInicial > 0) {
    await db.cryptoTransaction.create({
      data: {
        cryptoId: crypto.id,
        tipo: "COMPRA",
        data: data.dataInicial ? new Date(data.dataInicial) : new Date(),
        quantidade: data.quantidadeInicial,
        precoUnitario: data.precoInicial,
        taxas: 0
      }
    });
  }

  revalidatePath("/investimentos");
}

export async function addCryptoTransactionAction(cryptoId: string, data: {
  tipo: "COMPRA" | "VENDA";
  data: string;
  quantidade: number;
  precoUnitario: number;
  taxas?: number;
  loteOrigemId?: string;
}) {
  const userId = await requireActiveUserId();
  const crypto = await db.cryptoAsset.findFirst({
    where: { id: cryptoId, userId },
    include: { transacoes: true }
  });
  if (!crypto) throw new Error("Ativo de criptomoeda não encontrado ou não autorizado.");

  await db.cryptoTransaction.create({
    data: {
      cryptoId,
      tipo: data.tipo,
      data: new Date(data.data),
      quantidade: data.quantidade,
      precoUnitario: data.precoUnitario,
      taxas: data.taxas || 0,
      loteOrigemId: data.loteOrigemId || null
    }
  });

  const updatedCrypto = await db.cryptoAsset.findUnique({
    where: { id: cryptoId },
    include: { transacoes: true }
  });

  if (updatedCrypto) {
    let qtd = 0;
    updatedCrypto.transacoes.forEach((t: any) => {
      if (t.tipo === "COMPRA") qtd += Number(t.quantidade);
      else if (t.tipo === "VENDA") qtd -= Number(t.quantidade);
    });

    if (qtd <= 0) {
      await db.cryptoAsset.update({ where: { id: cryptoId }, data: { status: "ENCERRADO" } });
    } else if (updatedCrypto.status === "ENCERRADO" && qtd > 0) {
      await db.cryptoAsset.update({ where: { id: cryptoId }, data: { status: "ABERTO" } });
    }
  }

  revalidatePath("/investimentos");
}

export async function updateCryptoTransactionAction(txId: string, data: {
  tipo: "COMPRA" | "VENDA";
  data: string;
  quantidade: number;
  precoUnitario: number;
  taxas?: number;
  loteOrigemId?: string;
}) {
  const userId = await requireActiveUserId();
  const existingTx = await db.cryptoTransaction.findUnique({
    where: { id: txId },
    include: { crypto: true }
  });
  if (!existingTx || (existingTx.crypto.userId && existingTx.crypto.userId !== userId)) {
    throw new Error("Transação não encontrada ou não autorizada.");
  }

  const tx = await db.cryptoTransaction.update({
    where: { id: txId },
    data: {
      tipo: data.tipo,
      data: new Date(data.data),
      quantidade: data.quantidade,
      precoUnitario: data.precoUnitario,
      taxas: data.taxas || 0,
      loteOrigemId: data.loteOrigemId || null
    }
  });

  if (tx.cryptoId) {
    const crypto = await db.cryptoAsset.findUnique({
      where: { id: tx.cryptoId },
      include: { transacoes: true }
    });
    if (crypto) {
      let qtd = 0;
      crypto.transacoes.forEach((t: any) => {
        if (t.tipo === "COMPRA") qtd += Number(t.quantidade);
        else if (t.tipo === "VENDA") qtd -= Number(t.quantidade);
      });
      if (qtd <= 0 && crypto.transacoes.length > 0) {
        await db.cryptoAsset.update({ where: { id: tx.cryptoId }, data: { status: "ENCERRADO" } });
      } else if (crypto.status === "ENCERRADO" && qtd > 0) {
        await db.cryptoAsset.update({ where: { id: tx.cryptoId }, data: { status: "ABERTO" } });
      }
    }
  }

  revalidatePath("/investimentos");
}

export async function deleteCryptoTransactionAction(txId: string) {
  const userId = await requireActiveUserId();
  const existingTx = await db.cryptoTransaction.findUnique({
    where: { id: txId },
    include: { crypto: true }
  });
  if (!existingTx || (existingTx.crypto.userId && existingTx.crypto.userId !== userId)) {
    throw new Error("Transação não encontrada ou não autorizada.");
  }

  const tx = await db.cryptoTransaction.delete({ where: { id: txId } });

  if (tx.cryptoId) {
    const crypto = await db.cryptoAsset.findUnique({
      where: { id: tx.cryptoId },
      include: { transacoes: true }
    });
    if (crypto) {
      let qtd = 0;
      crypto.transacoes.forEach((t: any) => {
        if (t.tipo === "COMPRA") qtd += Number(t.quantidade);
        else if (t.tipo === "VENDA") qtd -= Number(t.quantidade);
      });
      if (qtd <= 0 && crypto.transacoes.length > 0) {
        await db.cryptoAsset.update({ where: { id: tx.cryptoId }, data: { status: "ENCERRADO" } });
      } else if (crypto.status === "ENCERRADO" && qtd > 0) {
        await db.cryptoAsset.update({ where: { id: tx.cryptoId }, data: { status: "ABERTO" } });
      }
    }
  }

  revalidatePath("/investimentos");
}

export async function updateFullCryptoAssetAction(id: string, data: {
  token: string;
  nome: string;
  cotacaoAtual: number;
  status?: string;
  quantidadeAjustada?: number;
  custoTotalAjustado?: number;
}) {
  const userId = await requireActiveUserId();
  const existing = await db.cryptoAsset.findFirst({ where: { id, userId } });
  if (!existing) throw new Error("Ativo não encontrado ou não autorizado.");

  // Update core asset fields
  await db.cryptoAsset.update({
    where: { id },
    data: {
      token: data.token.toUpperCase(),
      nome: data.nome,
      cotacaoAtual: data.cotacaoAtual,
      ...(data.status ? { status: data.status } : {})
    }
  });

  // If user provided manual quantity/cost overrides, adjust the FIRST COMPRA transaction
  // so that downstream FIFO recalculation reflects the correct preço médio and lucro.
  if (data.quantidadeAjustada !== undefined && data.custoTotalAjustado !== undefined &&
      data.quantidadeAjustada > 0 && data.custoTotalAjustado >= 0) {
    const asset = await db.cryptoAsset.findUnique({
      where: { id },
      include: { transacoes: { orderBy: { data: "asc" } } }
    });

    if (asset && asset.transacoes.length > 0) {
      const firstCompra = (asset.transacoes as any[]).find((t: any) => t.tipo === "COMPRA");
      if (firstCompra) {
        const novoPrecoUnitario = data.quantidadeAjustada > 0
          ? data.custoTotalAjustado / data.quantidadeAjustada
          : Number(firstCompra.precoUnitario);

        await db.cryptoTransaction.update({
          where: { id: firstCompra.id },
          data: {
            quantidade: data.quantidadeAjustada,
            precoUnitario: novoPrecoUnitario,
            taxas: 0  // taxas embutidas no custoTotal
          }
        });
      }
    }
  }

  revalidatePath("/investimentos");
}

export async function updateCryptoAssetCotacaoAction(id: string, cotacaoAtual: number) {
  const userId = await requireActiveUserId();
  const existing = await db.cryptoAsset.findFirst({ where: { id, userId } });
  if (!existing) throw new Error("Ativo não encontrado ou não autorizado.");

  await db.cryptoAsset.update({
    where: { id },
    data: { cotacaoAtual }
  });
  revalidatePath("/investimentos");
}

export async function updateInvestmentBrutoAction(id: string, valorAtualBruto: number) {
  const userId = await requireActiveUserId();
  const existing = await db.investment.findFirst({ where: { id, userId } });
  if (!existing) throw new Error("Investimento não encontrado ou não autorizado.");

  await db.investment.update({
    where: { id },
    data: { valorAtualBruto: Math.max(0, Number(valorAtualBruto) || 0) },
  });
  revalidatePath("/investimentos");
  revalidatePath("/");
}

const COINGECKO_SYMBOL_MAP: Record<string, string> = {
  BTC: "bitcoin",
  ETH: "ethereum",
  SOL: "solana",
  USDT: "tether",
  USDC: "usd-coin",
  BNB: "binancecoin",
  XRP: "ripple",
  ADA: "cardano",
  DOGE: "dogecoin",
  MATIC: "matic-network",
  POL: "matic-network",
  AVAX: "avalanche-2",
  DOT: "polkadot",
  LINK: "chainlink",
  LTC: "litecoin",
  SHIB: "shiba-inu",
  TRX: "tron",
  TON: "the-open-network",
  UNI: "uniswap",
  NEAR: "near",
  ARB: "arbitrum",
  OP: "optimism",
  SUI: "sui",
  PEPE: "pepe",
  RNDR: "render-token",
  RENDER: "render-token",
  FET: "fetch-ai",
  AAVE: "aave",
  ATOM: "cosmos",
  XLM: "stellar",
  HBAR: "hedera-hashgraph",
  ALGO: "algorand",
  ICP: "internet-computer",
  APT: "aptos",
  DAI: "dai",
  WBTC: "wrapped-bitcoin",
  LDO: "lido-dao",
  MKR: "maker",
  INJ: "injective-protocol",
  TIA: "celestia",
  SEI: "sei-network",
  WIF: "dogwifcoin",
  BONK: "bonk",
  BCH: "bitcoin-cash",
  ETC: "ethereum-classic",
  FIL: "filecoin",
};

/**
 * Busca cotações atuais em BRL para os ciclos de criptomoedas ABERTOS do usuário
 * via CoinGecko (com fallback para Binance BRL) — gratuito e sem chave de API.
 */
export async function refreshCryptoQuotesBrlAction(): Promise<{
  success: boolean;
  updatedCount: number;
  skippedTokens: string[];
  error?: string;
}> {
  try {
    const userId = await requireActiveUserId();
    const openAssets = await db.cryptoAsset.findMany({
      where: { userId, status: "ABERTO" },
      select: { id: true, token: true },
    });

    if (openAssets.length === 0) {
      return { success: true, updatedCount: 0, skippedTokens: [] };
    }

    const uniqueTokens: string[] = Array.from(
      new Set<string>(
        openAssets
          .map((a: { token?: string | null }) => String(a.token || "").trim().toUpperCase())
          .filter((t: string): t is string => Boolean(t))
      )
    );
    const priceByToken = new Map<string, number>();

    // 1. Consulta em lote no CoinGecko
    const idsToQuery = Array.from(
      new Set(uniqueTokens.map((t) => COINGECKO_SYMBOL_MAP[t]).filter(Boolean))
    );

    if (idsToQuery.length > 0) {
      try {
        const res = await fetch(
          `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(idsToQuery.join(","))}&vs_currencies=brl`,
          { signal: AbortSignal.timeout(7000), cache: "no-store" }
        );
        if (res.ok) {
          const json = (await res.json()) as Record<string, { brl?: number }>;
          for (const tok of uniqueTokens) {
            const cgId = COINGECKO_SYMBOL_MAP[tok];
            const brlPrice = cgId ? Number(json[cgId]?.brl) : NaN;
            if (Number.isFinite(brlPrice) && brlPrice > 0) {
              priceByToken.set(tok, brlPrice);
            }
          }
        }
      } catch (err) {
        console.warn("Aviso ao consultar CoinGecko:", err);
      }
    }

    // 2. Fallback para Binance BRL para tokens ainda sem cotação
    const missingTokens = uniqueTokens.filter((t) => !priceByToken.has(t));
    if (missingTokens.length > 0) {
      await Promise.all(
        missingTokens.map(async (tok) => {
          try {
            const r = await fetch(
              `https://api.binance.com/api/v3/ticker/price?symbol=${encodeURIComponent(tok)}BRL`,
              { signal: AbortSignal.timeout(5000), cache: "no-store" }
            );
            if (r.ok) {
              const data = (await r.json()) as { price?: string };
              const p = Number(data?.price);
              if (Number.isFinite(p) && p > 0) {
                priceByToken.set(tok, p);
              }
            }
          } catch {}
        })
      );
    }

    let updatedCount = 0;
    const skippedSet = new Set<string>();

    for (const asset of openAssets) {
      const tok = String(asset.token || "").trim().toUpperCase();
      const newPrice = priceByToken.get(tok);
      if (newPrice && newPrice > 0) {
        await db.cryptoAsset.update({
          where: { id: asset.id },
          data: { cotacaoAtual: newPrice },
        });
        updatedCount++;
      } else if (tok) {
        skippedSet.add(tok);
      }
    }

    revalidatePath("/investimentos");
    revalidatePath("/");

    return {
      success: true,
      updatedCount,
      skippedTokens: Array.from(skippedSet),
    };
  } catch (error: any) {
    console.error("Erro ao atualizar cotações cripto:", error);
    return {
      success: false,
      updatedCount: 0,
      skippedTokens: [],
      error: error?.message || "Não foi possível consultar as cotações agora.",
    };
  }
}

export async function deleteCryptoAssetAction(id: string) {
  const userId = await requireActiveUserId();
  const existing = await db.cryptoAsset.findFirst({ where: { id, userId } });
  if (!existing) throw new Error("Ativo não encontrado ou não autorizado.");

  try {
    await db.$transaction([
      db.cryptoTransaction.deleteMany({ where: { cryptoId: id } }),
      db.cryptoAsset.delete({ where: { id } }),
    ]);
    revalidatePath("/investimentos");
    revalidatePath("/");
    return { success: true };
  } catch (error: any) {
    console.error("Erro ao excluir crypto asset:", error);
    throw new Error(error?.message || "Falha ao excluir ciclo de criptomoeda no banco de dados.");
  }
}


// ─── APOSTAS & BANCAS ACTIONS ────────────────────────────────────────────────

export type BettingTxTipo = "BANCA_INICIAL" | "DEPOSITO" | "SAQUE" | "LUCRO" | "PREJUIZO";
export type BettingMovementTipo = "DEPOSITO" | "SAQUE" | "LUCRO" | "PREJUIZO";

export type BettingAccountItem = {
  id: string;
  nomePlataforma: string;
  bancaInicial: number;
  dataInicial: string;
  depositosExtras: number;
  totalDepositado: number;
  totalSacado: number;
  lucroAcumulado: number;
  saldoAtualBruto: number;
  lucroReal: number;
  movimentacoes: {
    id: string;
    tipo: BettingMovementTipo;
    data: string;
    valor: number;
    createdAt?: string;
  }[];
};

const BET_TX_ORDER: Record<string, number> = {
  BANCA_INICIAL: 0,
  DEPOSITO: 1,
  LUCRO: 2,
  PREJUIZO: 2,
  SAQUE: 3,
};

function sortBetTransactionsChronologically(movs: any[]) {
  return [...movs].sort((a, b) => {
    const dateA = new Date(a.data).toISOString().split("T")[0];
    const dateB = new Date(b.data).toISOString().split("T")[0];
    if (dateA !== dateB) return dateA.localeCompare(dateB);
    const rankA = BET_TX_ORDER[a.tipo] ?? 2;
    const rankB = BET_TX_ORDER[b.tipo] ?? 2;
    if (rankA !== rankB) return rankA - rankB;
    const createdA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const createdB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return createdA - createdB;
  });
}

function getBetTxSignedImpact(tipo: string, valor: number): number {
  if (tipo === "BANCA_INICIAL" || tipo === "DEPOSITO" || tipo === "LUCRO") return valor;
  if (tipo === "SAQUE" || tipo === "PREJUIZO") return -valor;
  return 0;
}

function computeBettingAccountMetrics(acc: any, rawMovsInput: any[]) {
  const sorted = sortBetTransactionsChronologically(rawMovsInput || []);

  // 1. Identifica a Banca Inicial (explícita ou, para contas legadas, o primeiro depósito cronológico)
  let bancaInicialTx = sorted.find((m: any) => m.tipo === "BANCA_INICIAL") || null;
  if (!bancaInicialTx) {
    bancaInicialTx = sorted.find((m: any) => m.tipo === "DEPOSITO") || null;
  }

  const bancaInicial = bancaInicialTx ? Number(bancaInicialTx.valor || 0) : 0;
  const dataInicial = bancaInicialTx
    ? new Date(bancaInicialTx.data).toISOString().split("T")[0]
    : new Date(acc.createdAt || new Date()).toISOString().split("T")[0];

  const movements = sorted.filter((m: any) => m.id !== bancaInicialTx?.id && m.tipo !== "BANCA_INICIAL");

  let depositosExtras = 0;
  let totalSacado = 0;
  let lucroFromMovs = 0;

  movements.forEach((m: any) => {
    const val = Number(m.valor || 0);
    if (m.tipo === "DEPOSITO") depositosExtras += val;
    else if (m.tipo === "SAQUE") totalSacado += val;
    else if (m.tipo === "LUCRO") lucroFromMovs += val;
    else if (m.tipo === "PREJUIZO") lucroFromMovs -= val;
  });

  const totalDepositado = Math.round((bancaInicial + depositosExtras) * 100) / 100;
  const hasExplicitLedger = sorted.some(
    (m: any) => m.tipo === "BANCA_INICIAL" || m.tipo === "LUCRO" || m.tipo === "PREJUIZO"
  );

  let saldoAtualBruto: number;
  let lucroAcumulado: number;

  if (hasExplicitLedger) {
    lucroAcumulado = Math.round(lucroFromMovs * 100) / 100;
    saldoAtualBruto = Math.round((bancaInicial + lucroAcumulado + depositosExtras - totalSacado) * 100) / 100;
  } else {
    // Retrocompatibilidade para bancas antigas que só tinham saldo manual + depósitos/saques
    saldoAtualBruto = Math.round(Number(acc.saldoAtualBruto || 0) * 100) / 100;
    lucroAcumulado = Math.round((saldoAtualBruto + totalSacado - totalDepositado) * 100) / 100;
  }

  // Lucro Real (Líquido no Bolso) = (Saldo Atual + Total Sacado) - (Banca Inicial + Depósitos Extras)
  const lucroReal = Math.round((saldoAtualBruto + totalSacado - totalDepositado) * 100) / 100;

  return {
    bancaInicialTx,
    bancaInicial: Math.round(bancaInicial * 100) / 100,
    dataInicial,
    depositosExtras: Math.round(depositosExtras * 100) / 100,
    totalDepositado,
    totalSacado: Math.round(totalSacado * 100) / 100,
    lucroAcumulado,
    saldoAtualBruto,
    lucroReal,
    hasExplicitLedger,
    movements,
  };
}

async function syncBettingAccountSaldo(accountId: string) {
  const acc = await db.bettingAccount.findUnique({
    where: { id: accountId },
    include: { movimentacoes: { orderBy: [{ data: "asc" }, { createdAt: "asc" }] } },
  });
  if (!acc) return 0;

  const metrics = computeBettingAccountMetrics(acc, acc.movimentacoes || []);
  if (metrics.hasExplicitLedger) {
    await db.bettingAccount.update({
      where: { id: accountId },
      data: { saldoAtualBruto: metrics.saldoAtualBruto },
    });
    return metrics.saldoAtualBruto;
  }
  return Number(acc.saldoAtualBruto || 0);
}

export async function getBettingAccountsData(month?: number, year?: number) {
  const userId = await requireActiveUserId();
  const endOfMonthDate = (month && year) ? new Date(Date.UTC(year, month, 0, 23, 59, 59, 999)) : null;
  const list = await db.bettingAccount.findMany({
    where: {
      userId,
      ...(endOfMonthDate ? { createdAt: { lte: endOfMonthDate } } : {})
    },
    include: { movimentacoes: { orderBy: [{ data: "asc" }, { createdAt: "asc" }] } },
    orderBy: { createdAt: "desc" }
  });

  const accounts: BettingAccountItem[] = list.map((acc: any) => {
    const rawMovs = endOfMonthDate
      ? acc.movimentacoes.filter((m: any) => new Date(m.data) <= endOfMonthDate)
      : acc.movimentacoes;

    const m = computeBettingAccountMetrics(acc, rawMovs);

    return {
      id: acc.id,
      nomePlataforma: acc.nomePlataforma,
      bancaInicial: m.bancaInicial,
      dataInicial: m.dataInicial,
      depositosExtras: m.depositosExtras,
      totalDepositado: m.totalDepositado,
      totalSacado: m.totalSacado,
      lucroAcumulado: m.lucroAcumulado,
      saldoAtualBruto: m.saldoAtualBruto,
      lucroReal: m.lucroReal,
      movimentacoes: m.movements.map((mov: any) => ({
        id: mov.id,
        tipo: mov.tipo as BettingMovementTipo,
        data: new Date(mov.data).toISOString().split("T")[0],
        valor: Number(mov.valor),
        createdAt: mov.createdAt ? new Date(mov.createdAt).toISOString() : undefined,
      }))
    };
  });

  return accounts;
}

export async function createBettingAccountAction(data: {
  nomePlataforma: string;
  bancaInicial?: number;
  lucroInicial?: number;
  dataInicial?: string;
  saldoAtualBruto?: number;
  depositoInicial?: number;
}) {
  const userId = await requireActiveUserId();
  const bancaInicial = Number(data.bancaInicial ?? data.depositoInicial ?? data.saldoAtualBruto ?? 0);
  const lucroInicial = Number(data.lucroInicial ?? 0);
  const saldoInicial = Math.round((bancaInicial + lucroInicial) * 100) / 100;
  const initDate = data.dataInicial ? parseInputDate(data.dataInicial) : new Date();

  const acc = await db.bettingAccount.create({
    data: {
      userId,
      nomePlataforma: data.nomePlataforma.trim(),
      saldoAtualBruto: saldoInicial
    }
  });

  await db.bettingTransaction.create({
    data: {
      accountId: acc.id,
      tipo: "BANCA_INICIAL",
      data: initDate,
      valor: Math.max(0, bancaInicial),
    }
  });

  if (lucroInicial !== 0) {
    await db.bettingTransaction.create({
      data: {
        accountId: acc.id,
        tipo: lucroInicial > 0 ? "LUCRO" : "PREJUIZO",
        data: initDate,
        valor: Math.abs(lucroInicial),
      }
    });
  }

  revalidatePath("/investimentos");
  revalidatePath("/");
  return { success: true, id: acc.id, saldoAtualBruto: saldoInicial };
}

export async function addBettingTransactionAction(accountId: string, data: {
  tipo: BettingMovementTipo;
  valor: number;
  data: string;
  atualizarSaldoBanca?: boolean;
}) {
  const userId = await requireActiveUserId();
  const acc = await db.bettingAccount.findFirst({
    where: { id: accountId, userId },
    include: { movimentacoes: { orderBy: [{ data: "asc" }, { createdAt: "asc" }] } },
  });
  if (!acc) throw new Error("Banca de apostas não encontrada ou não autorizada.");

  const valorNum = Math.abs(Number(data.valor) || 0);
  if (valorNum <= 0) throw new Error("Informe um valor maior que zero.");

  const hadExplicitLedger = (acc.movimentacoes || []).some(
    (m: any) => m.tipo === "BANCA_INICIAL" || m.tipo === "LUCRO" || m.tipo === "PREJUIZO"
  );

  // Se era conta legada com lucro implícito (ex: saldo 100, dep 100, saque 650) e o usuário lança LUCRO/PREJUIZO,
  // converte a estrutura para o ledger explícito antes de adicionar o novo lançamento.
  if (!hadExplicitLedger && (data.tipo === "LUCRO" || data.tipo === "PREJUIZO")) {
    const legacyMetrics = computeBettingAccountMetrics(acc, acc.movimentacoes || []);
    if (legacyMetrics.bancaInicialTx) {
      await db.bettingTransaction.update({
        where: { id: legacyMetrics.bancaInicialTx.id },
        data: { tipo: "BANCA_INICIAL" },
      });
    } else if (legacyMetrics.bancaInicial > 0) {
      await db.bettingTransaction.create({
        data: {
          accountId,
          tipo: "BANCA_INICIAL",
          data: acc.createdAt || new Date(),
          valor: legacyMetrics.bancaInicial,
        },
      });
    }
  }

  await db.bettingTransaction.create({
    data: {
      accountId,
      tipo: data.tipo,
      data: parseInputDate(data.data),
      valor: valorNum
    }
  });

  const shouldUpdate = data.atualizarSaldoBanca !== false;
  if (shouldUpdate) {
    if (hadExplicitLedger || data.tipo === "LUCRO" || data.tipo === "PREJUIZO") {
      await syncBettingAccountSaldo(accountId);
    } else {
      const current = Number(acc.saldoAtualBruto || 0);
      const delta = getBetTxSignedImpact(data.tipo, valorNum);
      const nextSaldo = Math.round((current + delta) * 100) / 100;
      await db.bettingAccount.update({
        where: { id: accountId },
        data: { saldoAtualBruto: nextSaldo }
      });
    }
  }

  revalidatePath("/investimentos");
  revalidatePath("/");
  return { success: true };
}

export async function updateBettingAccountDetailsAction(id: string, data: {
  nomePlataforma?: string;
  bancaInicial: number;
  lucroAcumulado: number;
  dataInicial?: string;
}) {
  const userId = await requireActiveUserId();
  const acc = await db.bettingAccount.findFirst({
    where: { id, userId },
    include: { movimentacoes: { orderBy: [{ data: "asc" }, { createdAt: "asc" }] } },
  });
  if (!acc) throw new Error("Banca de apostas não encontrada ou não autorizada.");

  const novaBancaInicial = Math.round(Math.max(0, Number(data.bancaInicial) || 0) * 100) / 100;
  const novoLucroTotal = Math.round((Number(data.lucroAcumulado) || 0) * 100) / 100;

  const currentMetrics = computeBettingAccountMetrics(acc, acc.movimentacoes || []);
  const initDate = data.dataInicial
    ? parseInputDate(data.dataInicial)
    : (currentMetrics.bancaInicialTx ? new Date(currentMetrics.bancaInicialTx.data) : new Date(acc.createdAt || new Date()));

  // 1. Atualiza ou cria a linha BANCA_INICIAL
  if (currentMetrics.bancaInicialTx) {
    await db.bettingTransaction.update({
      where: { id: currentMetrics.bancaInicialTx.id },
      data: {
        tipo: "BANCA_INICIAL",
        valor: novaBancaInicial,
        ...(data.dataInicial ? { data: initDate } : {}),
      },
    });
  } else {
    await db.bettingTransaction.create({
      data: {
        accountId: id,
        tipo: "BANCA_INICIAL",
        data: initDate,
        valor: novaBancaInicial,
      },
    });
  }

  // 2. Consolida o lucro/prejuízo editado mantendo intactos os depósitos extras e saques
  await db.bettingTransaction.deleteMany({
    where: {
      accountId: id,
      tipo: { in: ["LUCRO", "PREJUIZO"] },
    },
  });

  if (novoLucroTotal !== 0) {
    // Mantém cronologia coerente: se houver saques, posiciona o lucro na data inicial (ou antes do 1º saque)
    const firstSaque = (acc.movimentacoes || []).find((m: any) => m.tipo === "SAQUE");
    const today = new Date();
    let lucroDate = today;
    if (firstSaque) {
      const saqueDate = new Date(firstSaque.data);
      lucroDate = initDate <= saqueDate ? initDate : saqueDate;
    }

    await db.bettingTransaction.create({
      data: {
        accountId: id,
        tipo: novoLucroTotal > 0 ? "LUCRO" : "PREJUIZO",
        data: lucroDate,
        valor: Math.abs(novoLucroTotal),
      },
    });
  }

  // 3. Recalcula e persiste Saldo Atual = Banca Inicial + Lucro Acumulado + Depósitos Extras - Saques
  const saldoCalculado = Math.round(
    (novaBancaInicial + novoLucroTotal + currentMetrics.depositosExtras - currentMetrics.totalSacado) * 100
  ) / 100;

  await db.bettingAccount.update({
    where: { id },
    data: {
      ...(data.nomePlataforma?.trim() ? { nomePlataforma: data.nomePlataforma.trim() } : {}),
      saldoAtualBruto: saldoCalculado,
    },
  });

  revalidatePath("/investimentos");
  revalidatePath("/");
  return { success: true, saldoAtualBruto: saldoCalculado };
}

export async function updateBettingAccountSaldoAction(id: string, saldoAtualBruto: number) {
  const userId = await requireActiveUserId();
  const acc = await db.bettingAccount.findFirst({ where: { id, userId } });
  if (!acc) throw new Error("Banca de apostas não encontrada ou não autorizada.");

  await db.bettingAccount.update({
    where: { id },
    data: { saldoAtualBruto }
  });
  revalidatePath("/investimentos");
  revalidatePath("/");
  return { success: true };
}

export async function deleteBettingAccountAction(id: string) {
  const userId = await requireActiveUserId();
  const acc = await db.bettingAccount.findFirst({ where: { id, userId } });
  if (!acc) throw new Error("Banca de apostas não encontrada ou não autorizada.");

  try {
    await db.$transaction([
      db.bettingTransaction.deleteMany({ where: { accountId: id } }),
      db.bettingAccount.delete({ where: { id } }),
    ]);
    revalidatePath("/investimentos");
    revalidatePath("/");
    return { success: true };
  } catch (error: any) {
    console.error("Erro ao excluir banca de apostas:", error);
    throw new Error(error?.message || "Falha ao excluir banca no banco de dados.");
  }
}

export async function deleteBettingTransactionAction(txId: string) {
  const userId = await requireActiveUserId();
  const tx = await db.bettingTransaction.findUnique({
    where: { id: txId },
    include: { account: { include: { movimentacoes: true } } }
  });
  if (!tx || (tx.account.userId && tx.account.userId !== userId)) {
    throw new Error("Transação não encontrada ou não autorizada.");
  }

  const hadExplicitLedger = (tx.account.movimentacoes || []).some(
    (m: any) => m.tipo === "BANCA_INICIAL" || m.tipo === "LUCRO" || m.tipo === "PREJUIZO"
  );

  await db.bettingTransaction.delete({ where: { id: txId } });

  if (hadExplicitLedger) {
    await syncBettingAccountSaldo(tx.accountId);
  } else {
    const current = Number(tx.account.saldoAtualBruto || 0);
    const oldImpact = getBetTxSignedImpact(tx.tipo, Number(tx.valor || 0));
    const nextSaldo = Math.round((current - oldImpact) * 100) / 100;
    await db.bettingAccount.update({
      where: { id: tx.accountId },
      data: { saldoAtualBruto: nextSaldo },
    });
  }

  revalidatePath("/investimentos");
  revalidatePath("/");
  return { success: true };
}

export async function updateBettingTransactionAction(txId: string, data: {
  tipo: BettingMovementTipo;
  valor: number;
  data: string;
}) {
  const userId = await requireActiveUserId();
  const tx = await db.bettingTransaction.findUnique({
    where: { id: txId },
    include: { account: { include: { movimentacoes: true } } }
  });
  if (!tx || (tx.account.userId && tx.account.userId !== userId)) {
    throw new Error("Transação não encontrada ou não autorizada.");
  }

  const valorNum = Math.abs(Number(data.valor) || 0);
  if (valorNum <= 0) throw new Error("Informe um valor maior que zero.");

  const hadExplicitLedger = (tx.account.movimentacoes || []).some(
    (m: any) => m.tipo === "BANCA_INICIAL" || m.tipo === "LUCRO" || m.tipo === "PREJUIZO"
  );

  const oldImpact = getBetTxSignedImpact(tx.tipo, Number(tx.valor || 0));
  const newImpact = getBetTxSignedImpact(data.tipo, valorNum);

  await db.bettingTransaction.update({
    where: { id: txId },
    data: {
      tipo: data.tipo,
      valor: valorNum,
      data: parseInputDate(data.data)
    }
  });

  if (hadExplicitLedger || data.tipo === "LUCRO" || data.tipo === "PREJUIZO") {
    await syncBettingAccountSaldo(tx.accountId);
  } else {
    const current = Number(tx.account.saldoAtualBruto || 0);
    const nextSaldo = Math.round((current - oldImpact + newImpact) * 100) / 100;
    await db.bettingAccount.update({
      where: { id: tx.accountId },
      data: { saldoAtualBruto: nextSaldo },
    });
  }

  revalidatePath("/investimentos");
  revalidatePath("/");
  return { success: true };
}

// ─── OUTROS INVESTIMENTOS ACTIONS ─────────────────────────────────────────────

export type OtherInvestmentItem = {
  id: string;
  nome: string;
  data: string;
  totalInvestido: number;
  taxaImposto: number;
  totalSaque: number;
  lucroReal: number;
  lucroPorcentagem: number;
};

export async function getOtherInvestmentsData(month?: number, year?: number): Promise<OtherInvestmentItem[]> {
  const userId = await requireActiveUserId();
  const endOfMonthDate = (month && year) ? new Date(Date.UTC(year, month, 0, 23, 59, 59, 999)) : null;
  const whereClause = {
    userId,
    ...(endOfMonthDate ? {
      OR: [
        { data: { lte: endOfMonthDate } },
        { data: null, createdAt: { lte: endOfMonthDate } }
      ]
    } : {})
  };
  const list = await db.otherInvestment.findMany({
    where: whereClause,
    orderBy: { createdAt: "desc" }
  });

  return list.map((item: any) => {
    const totalInvestido = Number(item.totalInvestido || 0);
    const taxaImposto = Number(item.taxaImposto || 0);
    const totalSaque = Number(item.totalSaque || 0);

    // O cálculo de lucro só é ativado se houver saque realizado (totalSaque > 0)
    const hasSaque = totalSaque > 0;
    const lucroReal = hasSaque ? (totalSaque - totalInvestido - taxaImposto) : 0;
    const lucroPorcentagem = (hasSaque && totalInvestido > 0) ? (lucroReal / totalInvestido) * 100 : 0;

    return {
      id: item.id,
      nome: item.nome || "",
      data: item.data ? new Date(item.data).toISOString().split("T")[0] : "",
      totalInvestido,
      taxaImposto,
      totalSaque,
      lucroReal,
      lucroPorcentagem
    };
  });
}

export async function createOtherInvestmentAction(data: {
  nome: string;
  data?: string;
  totalInvestido?: number;
  taxaImposto?: number;
  totalSaque?: number;
}) {
  const userId = await requireActiveUserId();
  await db.otherInvestment.create({
    data: {
      userId,
      nome: data.nome || "Novo Investimento",
      data: data.data ? new Date(data.data) : null,
      totalInvestido: data.totalInvestido || 0,
      taxaImposto: data.taxaImposto || 0,
      totalSaque: data.totalSaque || 0
    }
  });

  revalidatePath("/investimentos");
}

export async function updateOtherInvestmentAction(id: string, data: {
  nome: string;
  data?: string;
  totalInvestido?: number;
  taxaImposto?: number;
  totalSaque?: number;
}) {
  const userId = await requireActiveUserId();
  const existing = await db.otherInvestment.findFirst({ where: { id, userId } });
  if (!existing) throw new Error("Investimento não encontrado ou não autorizado.");

  await db.otherInvestment.update({
    where: { id },
    data: {
      nome: data.nome || "",
      data: data.data ? new Date(data.data) : null,
      totalInvestido: data.totalInvestido || 0,
      taxaImposto: data.taxaImposto || 0,
      totalSaque: data.totalSaque || 0
    }
  });

  revalidatePath("/investimentos");
}

export async function deleteOtherInvestmentAction(id: string) {
  const userId = await requireActiveUserId();
  const existing = await db.otherInvestment.findFirst({ where: { id, userId } });
  if (!existing) throw new Error("Investimento não encontrado ou não autorizado.");

  await db.otherInvestment.delete({ where: { id } });
  revalidatePath("/investimentos");
}

// ─── NOVO APORTE RÁPIDO COM DÉBITO EM CONTA CORRENTE INTEGRADO ─────────────────

export async function createQuickInvestmentAporteAction(data: {
  classe: "RENDA_FIXA" | "RENDA_VARIAVEL" | "CRIPTO" | "APOSTAS" | "OUTROS";
  titulo: string;
  valor: number;
  data?: string; // YYYY-MM-DD
  debitedWalletId?: string;
  // Campos opcionais por classe
  rfCategoria?: string;
  rvCategoria?: string;
  rvQuantidade?: number;
  cryptoToken?: string;
}) {
  const userId = await requireActiveUserId();
  const valorNum = Math.abs(Number(data.valor) || 0);
  if (valorNum <= 0) {
    throw new Error("O valor do aporte deve ser maior que zero.");
  }
  const dateObj = data.data ? new Date(data.data + "T12:00:00Z") : new Date();

  // 1. Integração Automática com Conta Corrente (Débito da conta de saída)
  if (data.debitedWalletId && data.debitedWalletId.trim() !== "") {
    const wallet = await prisma.wallet.findFirst({
      where: { id: data.debitedWalletId, userId }
    });

    if (wallet) {
      const cat = await prisma.category.findFirst({
        where: { name: { contains: "Investimento", mode: "insensitive" } }
      });

      await prisma.transaction.create({
        data: {
          userId,
          walletId: data.debitedWalletId,
          description: `Aporte Investimento: ${data.titulo}`,
          amount: valorNum,
          type: "EXPENSE",
          status: "COMPLETED",
          date: dateObj,
          categoryId: cat?.id || null,
          paymentMethod: PaymentMethod.DEBITO,
        }
      });

      await prisma.wallet.update({
        where: { id: data.debitedWalletId },
        data: {
          currentBalance: {
            decrement: valorNum
          }
        }
      });
    }
  }

  // 2. Cadastro no módulo correspondente
  if (data.classe === "RENDA_FIXA") {
    await db.investment.create({
      data: {
        userId,
        titulo: data.titulo,
        categoria: data.rfCategoria || "CDB",
        dataInicial: dateObj,
        valorInvestido: valorNum,
        valorAtualBruto: valorNum,
        taxasAcumuladas: 0,
        impostoEstimado: 0,
        status: "ATIVO"
      }
    });
  } else if (data.classe === "RENDA_VARIAVEL") {
    const qtd = Number(data.rvQuantidade) > 0 ? Number(data.rvQuantidade) : 1;
    const precoUnitario = valorNum / qtd;

    const asset = await db.variableAsset.create({
      data: {
        userId,
        titulo: data.titulo.toUpperCase(),
        categoria: data.rvCategoria || "Ação",
        cotacaoAtual: precoUnitario,
        dividendosRecebidos: 0,
        status: "ABERTO"
      }
    });

    await db.variableTransaction.create({
      data: {
        assetId: asset.id,
        tipo: "COMPRA",
        data: dateObj,
        quantidade: qtd,
        precoUnitario: precoUnitario,
        taxas: 0
      }
    });
  } else if (data.classe === "CRIPTO") {
    const token = (data.cryptoToken || data.titulo.split(" ")[0] || "TOKEN").toUpperCase();
    const asset = await db.cryptoAsset.create({
      data: {
        userId,
        token,
        nome: data.titulo,
        cotacaoAtual: valorNum,
        status: "ABERTO"
      }
    });

    await db.cryptoTransaction.create({
      data: {
        cryptoId: asset.id,
        tipo: "COMPRA",
        data: dateObj,
        quantidade: 1,
        precoUnitario: valorNum,
        taxas: 0
      }
    });
  } else if (data.classe === "APOSTAS") {
    const existingBet = await db.bettingAccount.findFirst({
      where: { userId, nomePlataforma: { equals: data.titulo, mode: "insensitive" } }
    });

    if (existingBet) {
      await db.bettingTransaction.create({
        data: {
          accountId: existingBet.id,
          tipo: "DEPOSITO",
          data: dateObj,
          valor: valorNum
        }
      });
      await db.bettingAccount.update({
        where: { id: existingBet.id },
        data: {
          saldoAtualBruto: {
            increment: valorNum
          }
        }
      });
    } else {
      const newAccount = await db.bettingAccount.create({
        data: {
          userId,
          nomePlataforma: data.titulo,
          saldoAtualBruto: valorNum
        }
      });
      await db.bettingTransaction.create({
        data: {
          accountId: newAccount.id,
          tipo: "BANCA_INICIAL",
          data: dateObj,
          valor: valorNum
        }
      });
    }
  } else if (data.classe === "OUTROS") {
    await db.otherInvestment.create({
      data: {
        userId,
        nome: data.titulo,
        data: dateObj,
        totalInvestido: valorNum,
        taxaImposto: 0,
        totalSaque: 0,
      },
    });
  }

  revalidatePath("/investimentos");
  revalidatePath("/contas");
  revalidatePath("/");
  return { success: true };
}

// ─── VISÃO GERAL CONSOLIDADA ───────────────────────────────────────────────────

export async function getConsolidatedInvestmentsOverview(month?: number, year?: number) {
  const userId = await getActiveUserId();
  const rendaFixa = await getInvestmentsData(month, year);
  const rendaVariavel = await getVariableAssetsData(month, year);
  const cripto = await getCryptoAssetsData(month, year);
  const apostas = await getBettingAccountsData(month, year);
  const outros = await getOtherInvestmentsData(month, year);

  // Renda Fixa
  const rfBruto = rendaFixa.resumo.patrimonioBruto;
  const rfLiquido = rendaFixa.resumo.patrimonioLiquido;
  const rfInvestido = rendaFixa.resumo.patrimonioInvestido;
  const rfLucro = rendaFixa.resumo.lucroTotal;

  // Renda Variável
  let rvBruto = 0;
  let rvInvestido = 0;
  let rvLucro = 0;
  let totalDividendosHistorico = 0;
  rendaVariavel.forEach((a: VariableAssetItem) => {
    rvBruto += a.valorAtualBruto;
    rvInvestido += a.valorInvestidoLiquido;
    rvLucro += a.lucroBruto;
    totalDividendosHistorico += Number(a.dividendosRecebidos || 0);
  });

  // Cripto
  let criptoBruto = 0;
  let criptoInvestido = 0;
  let criptoLucro = 0;
  cripto.forEach((c: CryptoAssetItem) => {
    criptoBruto += c.valorAtualBruto;
    criptoInvestido += c.custoTotalInvestido;
    criptoLucro += c.lucroReal;
  });

  // Apostas / Bancas
  let apostasSaldoBruto = 0;
  let apostasDepositado = 0;
  let apostasSacado = 0;
  let apostasLucro = 0;
  apostas.forEach((b: BettingAccountItem) => {
    apostasSaldoBruto += b.saldoAtualBruto;
    apostasDepositado += b.totalDepositado;
    apostasSacado += b.totalSacado;
    apostasLucro += b.lucroReal;
  });

  // Outros Investimentos
  let outrosInvestido = 0;
  let outrosSaque = 0;
  let outrosTaxas = 0;
  let outrosLucro = 0;
  let outrosValorAtual = 0;
  outros.forEach((o: OtherInvestmentItem) => {
    outrosInvestido += o.totalInvestido;
    outrosSaque += o.totalSaque;
    outrosTaxas += o.taxaImposto;
    outrosLucro += o.lucroReal;
    // Se o saque for 0, o ativo continua em andamento (valoriza pelo investido)
    outrosValorAtual += o.totalSaque > 0 ? o.totalSaque : o.totalInvestido;
  });

  // Consolidados Totais
  const patrimonioBruto = rfBruto + rvBruto + criptoBruto + apostasSaldoBruto + outrosValorAtual;
  const patrimonioLiquido = rfLiquido + rvBruto + criptoBruto + apostasSaldoBruto + outrosValorAtual;
  const totalInvestido = rfInvestido + rvInvestido + criptoInvestido + apostasDepositado + outrosInvestido;
  const lucroTotal = rfLucro + rvLucro + criptoLucro + apostasLucro + outrosLucro;
  const rentabilidadeGeral = totalInvestido > 0 ? (lucroTotal / totalInvestido) * 100 : 0;

  // Proventos / Dividendos Recebidos no Mês Selecionado
  const now = new Date();
  const targetYear = year ?? now.getFullYear();
  const targetMonth = month ? month - 1 : now.getMonth();
  const startOfTargetMonth = new Date(targetYear, targetMonth, 1);
  const endOfTargetMonth = new Date(targetYear, targetMonth + 1, 0, 23, 59, 59, 999);

  const dividendTxs = await prisma.transaction.findMany({
    where: {
      wallet: { userId },
      type: "INCOME",
      status: "COMPLETED",
      deletedAt: null,
      date: { gte: startOfTargetMonth, lte: endOfTargetMonth },
      OR: [
        { category: { name: { contains: "Dividendo", mode: "insensitive" } } },
        { category: { name: { contains: "Provento", mode: "insensitive" } } },
        { category: { name: { contains: "Rendimento", mode: "insensitive" } } },
        { category: { name: { contains: "JCP", mode: "insensitive" } } },
        { description: { contains: "Dividendo", mode: "insensitive" } },
        { description: { contains: "Rendimento", mode: "insensitive" } },
        { description: { contains: "Provento", mode: "insensitive" } },
        { description: { contains: "JCP", mode: "insensitive" } },
        { tags: { contains: "PROVENTO", mode: "insensitive" } },
        { tags: { contains: "DIVIDENDO", mode: "insensitive" } },
      ]
    },
    include: { category: true }
  });

  // Filtrar fora transações de saques de bancas/contas ou resgates
  const validIncomeTxs = dividendTxs.filter(t => {
    const desc = (t.description || "").toLowerCase();
    if (desc.includes("saque") || desc.includes("resgate") || desc.includes("retirada") || desc.includes("estorno")) {
      return false;
    }
    return true;
  });

  // Atribuição de proventos por classe de ativo
  let rfProventos = 0;
  let rvProventos = 0;
  let criptoProventos = 0;
  let outrosProventos = 0;

  const rvTickers = rendaVariavel.map(a => a.titulo.toLowerCase());
  const rfTitulos = rendaFixa.investimentos.map(i => i.titulo.toLowerCase());
  const cryptoTokens = cripto.map(c => c.token.toLowerCase());
  const outrosNomes = outros.map(o => o.nome.toLowerCase());

  validIncomeTxs.forEach(t => {
    const desc = (t.description || "").toLowerCase();
    const amount = Number(t.amount || 0);

    // 1. Renda Fixa: cupons ou juros de títulos públicos/privados (somente se houver RF ativa)
    const matchesRf = rfTitulos.some(title => desc.includes(title)) ||
      desc.includes("cdb") || desc.includes("tesouro") || desc.includes("lci") || desc.includes("lca") || desc.includes("cupom");
    if (matchesRf && rfBruto > 0) {
      rfProventos += amount;
      return;
    }

    // 2. Cripto: staking ou recompensas (somente se houver cripto ativa)
    const matchesCrypto = cryptoTokens.some(token => desc.includes(token)) ||
      desc.includes("staking") || desc.includes("airdrop") || desc.includes("cripto");
    if (matchesCrypto && criptoBruto > 0) {
      criptoProventos += amount;
      return;
    }

    // 3. Outros Investimentos: proventos específicos vinculados aos ativos cadastrados em Outros
    const matchesOutros = outrosNomes.some(nome => desc.includes(nome));
    if (matchesOutros && outrosValorAtual > 0) {
      outrosProventos += amount;
      return;
    }

    // 4. Renda Variável (Ações & FIIs): dividendos, JCP, rendimento de FIIs
    const matchesRv = rvTickers.some(ticker => desc.includes(ticker)) ||
      desc.includes("dividendo") || desc.includes("fii") || desc.includes("jcp") || desc.includes("ação") || desc.includes("acoes");
    if (matchesRv && rvBruto > 0) {
      rvProventos += amount;
      return;
    }

    // 5. Transações genéricas de proventos ("Rendimento de Investimentos / Dividendos")
    // Somente aloca se houver classe geradora de renda passiva ativa na carteira
    if (rvBruto > 0) {
      rvProventos += amount;
    } else if (rfBruto > 0) {
      rfProventos += amount;
    }
  });

  const proventosMes = rfProventos + rvProventos + criptoProventos + outrosProventos;

  // Alocação Percentual para o Gráfico Donut/Pizza
  const donutRaw = [
    { name: "Renda Fixa", value: rfBruto, color: "#6366F1" },
    { name: "Ações & FIIs", value: rvBruto, color: "#EC4899" },
    { name: "Criptomoedas", value: criptoBruto, color: "#F59E0B" },
    { name: "Apostas / Bankroll", value: apostasSaldoBruto, color: "#10B981" },
    { name: "Outros Patrimônios", value: outrosValorAtual, color: "#3B82F6" },
  ];

  const allocationDonutData = donutRaw
    .filter(item => item.value > 0)
    .map(item => ({
      ...item,
      pct: patrimonioBruto > 0 ? Math.round((item.value / patrimonioBruto) * 1000) / 10 : 0
    }));

  return {
    patrimonioBruto,
    patrimonioLiquido,
    totalInvestido,
    lucroTotal,
    rentabilidadeGeral,
    proventosMes,
    totalDividendosHistorico,
    allocationDonutData,
    categorias: {
      rendaFixa: { bruto: rfBruto, liquido: rfLiquido, investido: rfInvestido, lucro: rfLucro, qtd: rendaFixa.investimentos.length, proventosMes: rfProventos },
      rendaVariavel: { bruto: rvBruto, investido: rvInvestido, lucro: rvLucro, qtd: rendaVariavel.length, proventosMes: rvProventos },
      cripto: { bruto: criptoBruto, investido: criptoInvestido, lucro: criptoLucro, qtd: cripto.length, proventosMes: criptoProventos },
      apostas: { saldoBruto: apostasSaldoBruto, depositado: apostasDepositado, sacado: apostasSacado, lucro: apostasLucro, qtd: apostas.length, proventosMes: 0 },
      outros: { investido: outrosInvestido, saque: outrosSaque, taxas: outrosTaxas, lucro: outrosLucro, qtd: outros.length, proventosMes: outrosProventos, bruto: outrosValorAtual }
    }
  };
}

export async function getMonthlyNetWorthEvolution(year: number = new Date().getFullYear()) {
  const userId = await requireActiveUserId();

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = year === currentYear ? now.getMonth() + 1 : (year < currentYear ? 12 : 0);

  const monthNames = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
  const timeline: Array<{
    monthLabel: string;
    month: number;
    year: number;
    contas: number;
    investimentos: number;
    passivos: number;
    patrimonioLiquido: number;
    patrimonioBruto: number;
    realizado: number | null;
    projetado: number | null;
    isProjected: boolean;
  }> = [];

  // Buscar dados reais de todas as classes de investimentos do usuário
  const [rfList, rvList, cryptoList, betList, outrosList] = await Promise.all([
    db.investment.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" }
    }),
    db.variableAsset.findMany({
      where: { userId },
      include: { transacoes: { orderBy: { data: "asc" } } },
      orderBy: { createdAt: "desc" }
    }),
    db.cryptoAsset.findMany({
      where: { userId },
      include: { transacoes: { orderBy: { data: "asc" } } },
      orderBy: { createdAt: "desc" }
    }),
    db.bettingAccount.findMany({
      where: { userId },
      include: { movimentacoes: { orderBy: { data: "desc" } } },
      orderBy: { createdAt: "desc" }
    }),
    db.otherInvestment.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" }
    })
  ]);

  const hasAnyInvestment =
    rfList.length > 0 ||
    rvList.length > 0 ||
    cryptoList.length > 0 ||
    betList.length > 0 ||
    outrosList.length > 0;

  // Se o usuário não possui nenhum ativo cadastrado em nenhuma classe
  if (!hasAnyInvestment) {
    for (let m = 1; m <= 12; m++) {
      timeline.push({
        monthLabel: monthNames[m - 1],
        month: m,
        year,
        contas: 0,
        investimentos: 0,
        passivos: 0,
        patrimonioLiquido: 0,
        patrimonioBruto: 0,
        realizado: m <= currentMonth ? 0 : null,
        projetado: null,
        isProjected: m > currentMonth,
      });
    }
    return timeline;
  }

  let currentMonthNetWorth = 0;

  for (let m = 1; m <= 12; m++) {
    const endOfMonthDate = new Date(Date.UTC(year, m, 0, 23, 59, 59, 999));
    const isPastOrCurrent = m <= currentMonth;

    if (isPastOrCurrent) {
      // 1. Renda Fixa: títulos criados até o fim deste mês com status ATIVO
      let rfBruto = 0;
      let rfLiquido = 0;
      rfList.forEach((inv: any) => {
        const d = new Date(inv.dataInicial || inv.createdAt);
        if (d <= endOfMonthDate && inv.status === "ATIVO") {
          const bruto = Number(inv.valorAtualBruto || 0);
          const imposto = Number(inv.impostoEstimado || 0);
          const taxas = Number(inv.taxasAcumuladas || 0);
          rfBruto += bruto;
          rfLiquido += Math.max(0, bruto - imposto - taxas);
        }
      });

      // 2. Renda Variável: transações ocorridas até o fim deste mês
      let rvBruto = 0;
      rvList.forEach((asset: any) => {
        const txs = (asset.transacoes || []).filter((t: any) => new Date(t.data) <= endOfMonthDate);
        let posQtd = 0;
        let custoTotal = 0;
        txs.forEach((t: any) => {
          const qtd = Number(t.quantidade || 0);
          const preco = Number(t.precoUnitario || 0);
          if (t.tipo === "COMPRA") {
            posQtd += qtd;
            custoTotal += qtd * preco;
          } else if (t.tipo === "VENDA") {
            posQtd = Math.max(0, posQtd - qtd);
          }
        });
        if (posQtd > 0) {
          const cotacao = Number(asset.cotacaoAtual || 0);
          rvBruto += posQtd * (cotacao > 0 ? cotacao : (custoTotal / posQtd));
        }
      });

      // 3. Criptomoedas: transações ocorridas até o fim deste mês
      let criptoBruto = 0;
      cryptoList.forEach((asset: any) => {
        const txs = (asset.transacoes || []).filter((t: any) => new Date(t.data) <= endOfMonthDate);
        let posQtd = 0;
        let custoTotal = 0;
        txs.forEach((t: any) => {
          const qtd = Number(t.quantidade || 0);
          const preco = Number(t.precoUnitario || 0);
          if (t.tipo === "COMPRA") {
            posQtd += qtd;
            custoTotal += qtd * preco;
          } else if (t.tipo === "VENDA") {
            posQtd = Math.max(0, posQtd - qtd);
          }
        });
        if (posQtd > 0) {
          const cotacao = Number(asset.cotacaoAtual || 0);
          criptoBruto += posQtd * (cotacao > 0 ? cotacao : (custoTotal / posQtd));
        }
      });

      // 4. Apostas / Bancas: saldo até o fim deste mês
      let apostasBruto = 0;
      betList.forEach((acc: any) => {
        const movs = (acc.movimentacoes || []).filter((mov: any) => new Date(mov.data) <= endOfMonthDate);
        if (movs.length > 0) {
          apostasBruto += Number(acc.saldoAtualBruto || 0);
        }
      });

      // 5. Outros investimentos: cadastrados até o fim deste mês
      let outrosBruto = 0;
      outrosList.forEach((item: any) => {
        const d = item.data ? new Date(item.data) : new Date(item.createdAt);
        if (d <= endOfMonthDate) {
          const investido = Number(item.totalInvestido || 0);
          const saque = Number(item.totalSaque || 0);
          outrosBruto += saque > 0 ? saque : investido;
        }
      });

      const totalMesBruto = Math.round((rfBruto + rvBruto + criptoBruto + apostasBruto + outrosBruto) * 100) / 100;
      const totalMesLiquido = Math.round((rfLiquido + rvBruto + criptoBruto + apostasBruto + outrosBruto) * 100) / 100;

      if (m === currentMonth) {
        currentMonthNetWorth = totalMesBruto;
      }

      timeline.push({
        monthLabel: monthNames[m - 1],
        month: m,
        year,
        contas: 0,
        investimentos: totalMesBruto,
        passivos: 0,
        patrimonioLiquido: totalMesLiquido,
        patrimonioBruto: totalMesBruto,
        realizado: totalMesBruto,
        // No mês atual, conecta com a projeção futura somente se houver patrimônio positivo
        projetado: m === currentMonth && totalMesBruto > 0 ? totalMesBruto : null,
        isProjected: false,
      });
    } else {
      // Meses futuros: projeção de rendimento apenas se houver saldo positivo real no mês atual
      if (currentMonthNetWorth > 0) {
        const monthsAhead = m - currentMonth;
        const growthFactor = Math.pow(1 + 0.0085, monthsAhead);
        const projectedNetWorth = Math.round(currentMonthNetWorth * growthFactor * 100) / 100;

        timeline.push({
          monthLabel: monthNames[m - 1],
          month: m,
          year,
          contas: 0,
          investimentos: projectedNetWorth,
          passivos: 0,
          patrimonioLiquido: projectedNetWorth,
          patrimonioBruto: projectedNetWorth,
          realizado: null,
          projetado: projectedNetWorth,
          isProjected: true,
        });
      } else {
        timeline.push({
          monthLabel: monthNames[m - 1],
          month: m,
          year,
          contas: 0,
          investimentos: 0,
          passivos: 0,
          patrimonioLiquido: 0,
          patrimonioBruto: 0,
          realizado: null,
          projetado: null,
          isProjected: true,
        });
      }
    }
  }

  return timeline;
}

// ─── 1. PROJEÇÃO DE SALDO FUTURO (30 / 60 DIAS) ─────────────────────────────────

export async function getFutureBalanceProjection(days: 30 | 60 = 30) {
  const userId = await getActiveUserId();

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const todayEnd = new Date(today);
  todayEnd.setHours(23, 59, 59, 999);

  const wallets = await prisma.wallet.findMany({
    where: { userId }
  });

  const nonCreditWallets = wallets.filter(w => w.walletType !== "CREDIT_CARD");

  // 1. Saldo Atual (Hoje): Somente transações CONCLUÍDAS até a data de hoje
  let startingBalance = nonCreditWallets.reduce((acc, w) => acc + Number(w.initialBalance || 0), 0);

  const completedTxUntilToday = await prisma.transaction.findMany({
    where: {
      wallet: { userId, walletType: { not: "CREDIT_CARD" } },
      date: { lte: todayEnd },
      status: "COMPLETED",
      deletedAt: null
    }
  });

  for (const t of completedTxUntilToday) {
    if (t.type === "INCOME") {
      startingBalance += Number(t.amount);
    } else if (t.type === "EXPENSE") {
      startingBalance -= Number(t.amount);
    }
  }

  // 2. Transações Futuras ou Pendentes para a Projeção (próximos N dias)
  const futureEndDate = new Date(todayEnd);
  futureEndDate.setDate(futureEndDate.getDate() + days);

  // Entradas Previstas: Receitas pendentes ou futuras no período (exclui cartão e benefícios)
  const futureIncomes = await prisma.transaction.findMany({
    where: {
      wallet: { 
        userId, 
        walletType: { 
          notIn: ["CREDIT_CARD", "TICKET", "BENEFICIO", "BENEFÍCIO", "ticket", "beneficio", "benefício", "Ticket", "Benefício", "Beneficio"] 
        } 
      },
      type: "INCOME",
      deletedAt: null,
      OR: [
        { date: { gt: todayEnd, lte: futureEndDate } },
        { status: "PENDING", date: { lte: futureEndDate } }
      ]
    }
  });

  // Saídas Previstas: Estritamente despesas com status Não Pago (PENDING / Contas a pagar em aberto)
  const unpaidExpenses = await prisma.transaction.findMany({
    where: {
      wallet: { userId, walletType: { not: "CREDIT_CARD" } },
      type: "EXPENSE",
      status: "PENDING",
      deletedAt: null,
      date: { lte: futureEndDate }
    }
  });

  const todayStr = today.toISOString().split("T")[0];
  const dailyIncomeMap: Record<string, number> = {};
  const dailyExpenseMap: Record<string, number> = {};

  for (const t of futureIncomes) {
    let dStr = t.date.toISOString().split("T")[0];
    if (dStr < todayStr) dStr = todayStr;
    const val = Number(t.amount);
    dailyIncomeMap[dStr] = (dailyIncomeMap[dStr] || 0) + val;
  }

  for (const t of unpaidExpenses) {
    let dStr = t.date.toISOString().split("T")[0];
    if (dStr < todayStr) dStr = todayStr;
    const val = Number(t.amount);
    dailyExpenseMap[dStr] = (dailyExpenseMap[dStr] || 0) + val;
  }

  const timeline: Array<{
    date: string;
    label: string;
    projectedBalance: number;
    income: number;
    expense: number;
  }> = [];

  let runningBalance = startingBalance;
  let totalFutureIncome = 0;
  let totalFutureExpense = 0;

  for (let i = 0; i <= days; i++) {
    const curDate = new Date(today);
    curDate.setDate(curDate.getDate() + i);

    const dStr = curDate.toISOString().split("T")[0];
    const dayIncome = dailyIncomeMap[dStr] || 0;
    const dayExpense = dailyExpenseMap[dStr] || 0;

    runningBalance += dayIncome - dayExpense;
    totalFutureIncome += dayIncome;
    totalFutureExpense += dayExpense;

    const dayNum = String(curDate.getDate()).padStart(2, "0");
    const monthNum = String(curDate.getMonth() + 1).padStart(2, "0");

    timeline.push({
      date: dStr,
      label: `${dayNum}/${monthNum}`,
      projectedBalance: runningBalance,
      income: dayIncome,
      expense: dayExpense
    });
  }

  return {
    days,
    currentBalance: startingBalance,
    projectedFinalBalance: runningBalance,
    totalFutureIncome,
    totalFutureExpense,
    timeline
  };
}

// ─── 2. CONCILIAÇÃO BANCÁRIA POR ARQUIVO (.OFX) ───────────────────────────────

export type OFXItem = {
  id: string;
  trntype: string;
  dtposted: string;
  trnamt: number;
  memo: string;
  matchStatus: "MATCHED" | "UNMATCHED" | "ALREADY_CLEARED";
  matchedTransactionId?: string;
  matchedDescription?: string;
};

export async function processOFXImport(walletId: string, ofxContent: string): Promise<OFXItem[]> {
  const userId = await requireActiveUserId();
  const wallet = await prisma.wallet.findFirst({
    where: { id: walletId, userId }
  });
  if (!wallet) throw new Error("Conta não encontrada ou acesso negado.");

  const trnRegex = /<STMTTRN>([\s\S]*?)(?:<\/STMTTRN>|(?=<STMTTRN>)|$)/gi;
  let match;
  const rawItems: Array<{ trntype: string; dtposted: string; trnamt: number; memo: string; fitid: string }> = [];

  while ((match = trnRegex.exec(ofxContent)) !== null) {
    const block = match[1];
    const typeMatch = block.match(/<TRNTYPE>([^<\r\n]+)/i);
    const dateMatch = block.match(/<DTPOSTED>([^<\r\n]+)/i);
    const amtMatch = block.match(/<TRNAMT>([^<\r\n]+)/i);
    const fitidMatch = block.match(/<FITID>([^<\r\n]+)/i);
    const memoMatch = block.match(/<MEMO>([^<\r\n]+)/i) || block.match(/<NAME>([^<\r\n]+)/i);

    if (amtMatch && dateMatch) {
      const trnamt = parseFloat(amtMatch[1].trim());
      const rawDateStr = dateMatch[1].trim();
      const year = rawDateStr.substring(0, 4);
      const month = rawDateStr.substring(4, 6);
      const day = rawDateStr.substring(6, 8);
      const dtposted = `${year}-${month}-${day}`;
      const memo = memoMatch ? memoMatch[1].trim() : "Transação OFX";
      const fitid = fitidMatch ? fitidMatch[1].trim() : `${dtposted}-${Math.random().toString(36).substring(2, 7)}`;
      const trntype = typeMatch ? typeMatch[1].trim() : (trnamt < 0 ? "DEBIT" : "CREDIT");

      rawItems.push({ trntype, dtposted, trnamt, memo, fitid });
    }
  }

  const dbTransactions = await prisma.transaction.findMany({
    where: {
      walletId,
      wallet: { userId },
      deletedAt: null
    }
  });

  const parsedResults: OFXItem[] = [];

  for (const item of rawItems) {
    const ofxAbsAmt = Math.abs(item.trnamt);
    const ofxDateObj = new Date(item.dtposted);

    const matched = dbTransactions.find(t => {
      const dbAbsAmt = Math.abs(Number(t.amount));
      if (Math.abs(dbAbsAmt - ofxAbsAmt) > 0.05) return false;

      const dbDateObj = new Date(t.date.toISOString().split("T")[0]);
      const diffDays = Math.abs((dbDateObj.getTime() - ofxDateObj.getTime()) / (1000 * 3600 * 24));
      return diffDays <= 4;
    });

    let matchStatus: "MATCHED" | "UNMATCHED" | "ALREADY_CLEARED" = "UNMATCHED";
    let matchedTransactionId: string | undefined = undefined;
    let matchedDescription: string | undefined = undefined;

    if (matched) {
      matchedTransactionId = matched.id;
      matchedDescription = matched.description;
      if (matched.status === "COMPLETED" || matched.status === "PAID") {
        matchStatus = "ALREADY_CLEARED";
      } else {
        matchStatus = "MATCHED";
      }
    }

    parsedResults.push({
      id: item.fitid,
      trntype: item.trntype,
      dtposted: item.dtposted,
      trnamt: item.trnamt,
      memo: item.memo,
      matchStatus,
      matchedTransactionId,
      matchedDescription
    });
  }

  return parsedResults;
}

export async function bulkClearTransactions(transactionIds: string[]) {
  if (!transactionIds.length) return;
  const userId = await requireActiveUserId();
  await prisma.transaction.updateMany({
    where: {
      id: { in: transactionIds },
      wallet: { userId }
    },
    data: { status: "COMPLETED" }
  });
  revalidatePath("/dashboard");
  revalidatePath("/despesas");
  revalidatePath("/cartoes");
}

export async function createTransactionFromOFX(
  walletId: string,
  description: string,
  amount: number,
  dateStr: string,
  type: "INCOME" | "EXPENSE",
  categoryName?: string,
  tags?: string
) {
  const userId = await requireActiveUserId();
  const wallet = await prisma.wallet.findFirst({
    where: { id: walletId, userId }
  });
  if (!wallet) throw new Error("Conta não encontrada ou acesso negado.");

  let categoryId: string | undefined = undefined;
  if (categoryName) {
    let cat = await prisma.category.findFirst({ where: { name: categoryName } });
    if (!cat) {
      cat = await prisma.category.create({ data: { name: categoryName, color: getCategoryColor(categoryName) } });
    }
    categoryId = cat.id;
  }

  const newTx = await prisma.transaction.create({
    data: {
      userId,
      walletId,
      categoryId,
      description,
      type,
      amount,
      date: new Date(dateStr),
      status: "COMPLETED",
      source: "OFX_IMPORT",
      tags: tags || null
    } as any
  });

  revalidatePath("/dashboard");
  revalidatePath("/despesas");
  revalidatePath("/cartoes");
  return newTx;
}

// ─── 4. TAGS E CENTRO DE CUSTOS ───────────────────────────────────────────────

export async function getAllTags() {
  const userId = await getActiveUserId();
  const txs = await prisma.transaction.findMany({
    where: {
      wallet: { userId },
      deletedAt: null,
      tags: { not: null }
    },
    select: {
      tags: true
    }
  });

  const tagSet = new Set<string>();
  for (const t of txs) {
    const rawTags = (t as any).tags;
    if (rawTags) {
      const splitted = String(rawTags)
        .split(/[,;\s]+/)
        .map((s: string) => s.trim())
        .filter(Boolean);
      for (const tag of splitted) {
        const formatted = tag.startsWith("#") ? tag : `#${tag}`;
        tagSet.add(formatted);
      }
    }
  }

  return Array.from(tagSet).sort();
}

// ─── 5. EXPURGO / LIMPEZA DE ASSINATURAS DO BANCO DE DADOS ───────────────────

export async function purgeSubscriptionsDataAction() {
  const userId = await requireActiveUserId();
  const terms = ["Futvolei", "Internet", "Google IA"];

  let totalDeletedTx = 0;
  let totalDeletedSubs = 0;

  for (const term of terms) {
    const deletedTx = await prisma.transaction.deleteMany({
      where: {
        wallet: { userId },
        description: {
          contains: term,
          mode: "insensitive"
        }
      }
    });
    totalDeletedTx += deletedTx.count;

    const deletedSubs = await (prisma as any).subscription.deleteMany({
      where: {
        userId,
        name: {
          contains: term,
          mode: "insensitive"
        }
      }
    });
    totalDeletedSubs += deletedSubs.count;
  }

  revalidatePath("/cartoes");
  revalidatePath("/despesas");
  revalidatePath("/dashboard");

  return {
    success: true,
    deletedTransactions: totalDeletedTx,
    deletedSubscriptions: totalDeletedSubs
  };
}

const histCatch = (label: string) => (e: any) => { console.error(`[getPaymentHistoryData] consulta ${label} falhou:`, e?.message || e); return [] as any[]; };
export async function getPaymentHistoryData(month: number, year: number) {
  const numMonth = Number(month) || (new Date().getMonth() + 1);
  const numYear  = Number(year) || new Date().getFullYear();

  try {
    const userId = await getActiveUserId();

    const prevMonth = numMonth === 1 ? 12 : numMonth - 1;
    const prevYear  = numMonth === 1 ? numYear - 1 : numYear;

    const startOfMonth     = new Date(Date.UTC(numYear, numMonth - 1, 1, 0, 0, 0));
    const endOfMonth       = new Date(Date.UTC(numYear, numMonth, 0, 23, 59, 59, 999));
    const startOfPrevMonth = new Date(Date.UTC(prevYear, prevMonth - 1, 1, 0, 0, 0));
    const endOfPrevMonth   = new Date(Date.UTC(prevYear, prevMonth, 0, 23, 59, 59, 999));

    // Garante replicação de compromissos recorrentes para o mês ativo (não trava se falhar)
    await ensureRecurringCommitmentsForMonth(userId, numMonth, numYear).catch((e) => {
      console.warn("Aviso ao replicar compromissos recorrentes:", e);
    });

    // ⚡ Busca todos os dados em paralelo em 1 única rodada com proteção individual por query
    const [
      walletsRaw,
      monthTransactionsRaw,
      allPaidInvoicesRaw,
      prevMonthTransactionsRaw,
      cardsOverviewRaw,
      monthCommitmentsRaw,
      prevPaidInvoicesRaw,
      prevMonthCommitmentsRaw,
    ] = await Promise.all([
      prisma.wallet.findMany({ where: { userId }, orderBy: { title: "asc" } }).catch(histCatch("q1")),
      prisma.transaction.findMany({
        where: { wallet: { userId }, date: { gte: startOfMonth, lte: endOfMonth }, deletedAt: null },
        include: { category: true },
      }).catch(histCatch("q2")),
      (prisma as any).invoicePayment?.findMany
        ? (prisma as any).invoicePayment.findMany({ where: { wallet: { userId }, month: numMonth, year: numYear } }).catch(histCatch("q3"))
        : Promise.resolve([]),
      prisma.transaction.findMany({
        where: { wallet: { userId }, date: { gte: startOfPrevMonth, lte: endOfPrevMonth }, deletedAt: null },
        select: { walletId: true, type: true, amount: true, status: true },
      }).catch(histCatch("q4")),
      getAllCardsOverview(numMonth, numYear).catch(histCatch("q5")),
      prisma.transaction.findMany({
        where: {
          wallet: { userId },
          type: "EXPENSE",
          deletedAt: null,
          OR: [
            { source: "COMMITMENT" },
            { tags: { contains: "#compromisso" } },
            { tags: { contains: "BOLETO" } },
            { tags: { contains: "ASSINATURA" } },
            { paymentMethod: "BOLETO" },
          ],
          AND: [
            {
              OR: [
                { competenceMonth: numMonth, competenceYear: numYear },
                {
                  AND: [
                    { competenceMonth: null },
                    { dueDate: { gte: startOfMonth, lte: endOfMonth } },
                  ],
                },
                {
                  AND: [
                    { competenceMonth: null },
                    { dueDate: null },
                    { date: { gte: startOfMonth, lte: endOfMonth } },
                  ],
                },
              ],
            },
          ],
        },
        include: {
          wallet: true,
          category: true,
        },
        orderBy: [
          { dueDate: "asc" },
          { date: "asc" },
        ],
      }).catch(histCatch("q6")),
      (prisma as any).invoicePayment?.findMany
        ? (prisma as any).invoicePayment.findMany({
            where: { wallet: { userId }, month: prevMonth, year: prevYear },
          }).catch(histCatch("q7"))
        : Promise.resolve([]),
      prisma.transaction.findMany({
        where: {
          wallet: { userId },
          type: "EXPENSE",
          deletedAt: null,
          status: { in: ["COMPLETED", "PAID"] },
          OR: [
            { source: "COMMITMENT" },
            { tags: { contains: "#compromisso" } },
            { tags: { contains: "BOLETO" } },
            { tags: { contains: "ASSINATURA" } },
            { paymentMethod: "BOLETO" },
          ],
          AND: [
            {
              OR: [
                { competenceMonth: prevMonth, competenceYear: prevYear },
                {
                  AND: [
                    { competenceMonth: null },
                    { dueDate: { gte: startOfPrevMonth, lte: endOfPrevMonth } },
                  ],
                },
                {
                  AND: [
                    { competenceMonth: null },
                    { dueDate: null },
                    { date: { gte: startOfPrevMonth, lte: endOfPrevMonth } },
                  ],
                },
              ],
            },
          ],
        },
        select: { amount: true },
      }).catch(histCatch("q8")),
    ]);

    const wallets = Array.isArray(walletsRaw) ? walletsRaw : [];
    const monthTransactions = Array.isArray(monthTransactionsRaw) ? monthTransactionsRaw : [];
    const allPaidInvoices = Array.isArray(allPaidInvoicesRaw) ? allPaidInvoicesRaw : [];
    const prevMonthTransactions = Array.isArray(prevMonthTransactionsRaw) ? prevMonthTransactionsRaw : [];
    const cardsOverview = Array.isArray(cardsOverviewRaw) ? cardsOverviewRaw : [];
    const monthCommitments = Array.isArray(monthCommitmentsRaw) ? monthCommitmentsRaw : [];
    const prevPaidInvoices = Array.isArray(prevPaidInvoicesRaw) ? prevPaidInvoicesRaw : [];
    const prevMonthCommitments = Array.isArray(prevMonthCommitmentsRaw) ? prevMonthCommitmentsRaw : [];

    const paidWalletIds = new Set(allPaidInvoices.map((p: any) => p.walletId));
    const cardsOverviewMap = new Map(cardsOverview.map((c: any) => [c.id, c]));

    const monthName = getMonthName(numMonth);
    const periodStr = `${monthName}/${numYear}`;
    const competenciaStr = `${numYear}-${String(numMonth).padStart(2, "0")}`;

    let totalCreditPaid = 0;
    let totalDebitPix = 0;
    let totalTickets = 0;

    const historyItems: Array<{
      id: string;
      accountName: string;
      bankName: string;
      walletType: string;
      typeLabel: string;
      periodRef: string;
      competencia?: string;
      competenciaFormatada?: string;
      formaPagamento?: "PIX" | "BOLETO" | "SALDO_CONTA" | "DEBITO_CONTA" | "CARTAO_CREDITO" | "DINHEIRO" | "TICKET" | null;
      formaPagamentoFormatada?: string | null;
      bancoOuCartaoUtilizado?: string | null;
      amount: number;
      paidAmount?: number;
      pendingAmount?: number;
      status: "PAGO" | "PENDENTE" | "AGUARDANDO PAGAMENTO" | "LIQUIDADO" | "AGUARDANDO LIQUIDAÇÃO" | "CONCLUÍDO" | "ZERADO";
      statusColor: "emerald" | "amber" | "slate";
      detailsUrl: string;
      cardBrand?: string;
      lastDigits?: string;
      holder?: string;
      dueDateFormatted?: string;
    }> = [];

    for (const w of wallets) {
      const isCredit = w.walletType === "CREDIT_CARD";
      const isTicket = w.walletType === "TICKET";

      if (isCredit) {
        const wOverview = cardsOverviewMap.get(w.id);
        const invoiceAmount = wOverview ? wOverview.faturaAtual : 0;
        const isInvoicePaid = wOverview ? !!wOverview.isPaid : paidWalletIds.has(w.id);

        if (isInvoicePaid) {
          totalCreditPaid += invoiceAmount;
        }

        historyItems.push({
          id: w.id,
          accountName: w.title || w.bankName || "Cartão de Crédito",
          bankName: w.bankName || "Cartão de Crédito",
          walletType: "CREDIT_CARD",
          typeLabel: "Cartão de Crédito",
          periodRef: periodStr,
          competencia: competenciaStr,
          competenciaFormatada: periodStr,
          formaPagamento: "CARTAO_CREDITO",
          formaPagamentoFormatada: "Cartão de Crédito",
          bancoOuCartaoUtilizado: w.title || w.bankName || "Cartão de Crédito",
          amount: invoiceAmount,
          paidAmount: isInvoicePaid ? invoiceAmount : 0,
          pendingAmount: isInvoicePaid ? 0 : invoiceAmount,
          status: isInvoicePaid ? "PAGO" : invoiceAmount <= 0 ? "ZERADO" : "PENDENTE",
          statusColor: isInvoicePaid ? "emerald" : invoiceAmount <= 0 ? "slate" : "amber",
          detailsUrl: `/cartoes/${w.id}`,
          cardBrand: wOverview?.cardBrand || (w as any).cardBrand || undefined,
          lastDigits: wOverview?.lastDigits || (w as any).lastDigits || undefined,
          holder: wOverview?.holder || (w as any).holder || undefined,
        });
      } else if (isTicket) {
        const ticketExpensesList = monthTransactions
          .filter(t => t.walletId === w.id && t.type === "EXPENSE");

        const tExpensesPaid = ticketExpensesList
          .filter(t => t.status !== "PENDING")
          .reduce((sum, t) => sum + Number(t.amount), 0);

        const tExpensesPending = ticketExpensesList
          .filter(t => t.status === "PENDING")
          .reduce((sum, t) => sum + Number(t.amount), 0);

        const tExpensesTotal = tExpensesPaid + tExpensesPending;

        totalTickets += tExpensesPaid;

        const hasPending = tExpensesPending > 0;

        historyItems.push({
          id: w.id,
          accountName: w.title || w.bankName || "Benefício / Ticket",
          bankName: w.bankName || "Vale Refeição / Benefício",
          walletType: "TICKET",
          typeLabel: "Cartão Benefício / Ticket",
          periodRef: periodStr,
          competencia: competenciaStr,
          competenciaFormatada: periodStr,
          formaPagamento: tExpensesPaid > 0 ? "TICKET" : null,
          formaPagamentoFormatada: tExpensesPaid > 0 ? "Cartão Benefício / VR" : null,
          bancoOuCartaoUtilizado: w.title || w.bankName || "Benefício",
          amount: tExpensesTotal,
          paidAmount: tExpensesPaid,
          pendingAmount: tExpensesPending,
          status: tExpensesTotal <= 0 ? "ZERADO" : (hasPending ? "PENDENTE" : "PAGO"),
          statusColor: tExpensesTotal <= 0 ? "slate" : (hasPending ? "amber" : "emerald"),
          detailsUrl: `/cartoes/${w.id}`,
          holder: (w as any).holder || undefined,
        });
      }
    }

    // Compromissos e boletos vinculados estritamente à COMPETÊNCIA cadastrada
    const MONTH_NAMES_FULL = [
      "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
      "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
    ];

    for (const bill of monthCommitments) {
      const isPaid = bill.status === "COMPLETED" || bill.status === "PAID" || (bill.tags && bill.tags.includes("#pago"));
      const billAmount = Number(bill.amount || 0);

      if (isPaid) {
        totalDebitPix += billAmount;
      }

      const cMonth = bill.competenceMonth || (bill.dueDate ? new Date(bill.dueDate).getUTCMonth() + 1 : new Date(bill.date).getUTCMonth() + 1);
      const cYear = bill.competenceYear || (bill.dueDate ? new Date(bill.dueDate).getUTCFullYear() : new Date(bill.date).getUTCFullYear());
      const cMonthFormatted = `${MONTH_NAMES_FULL[cMonth - 1]}/${cYear}`;
      const compStr = `${cYear}-${String(cMonth).padStart(2, "0")}`;

      const due = bill.dueDate || bill.date;
      const dDue = new Date(due);
      const dueDateFormatted = `${String(dDue.getUTCDate()).padStart(2, "0")}/${String(dDue.getUTCMonth() + 1).padStart(2, "0")}/${dDue.getUTCFullYear()}`;

      let cleanDesc = bill.description;
      if (cleanDesc.startsWith("Pagamento Boleto: ")) cleanDesc = cleanDesc.replace("Pagamento Boleto: ", "");
      if (cleanDesc.startsWith("Pagamento: ")) cleanDesc = cleanDesc.replace("Pagamento: ", "");

      const tagStr = (bill.tags || "").toUpperCase();

      let formaPagamento: "PIX" | "BOLETO" | "SALDO_CONTA" | "DEBITO_CONTA" | "CARTAO_CREDITO" | "DINHEIRO" | null = null;
      let formaPagamentoFormatada: string | null = null;
      let bancoOuCartaoUtilizado: string | null = null;

      if (isPaid) {
        if (tagStr.includes("FORMA:PIX") || bill.paymentMethod === "PIX") {
          formaPagamento = "PIX";
          formaPagamentoFormatada = "Pix";
          bancoOuCartaoUtilizado = bill.wallet?.title || bill.wallet?.bankName || "Conta Corrente";
        } else if (tagStr.includes("FORMA:CARTAO_CREDITO") || bill.paymentMethod === "CREDITO") {
          formaPagamento = "CARTAO_CREDITO";
          formaPagamentoFormatada = "Cartão de Crédito";
          bancoOuCartaoUtilizado = bill.wallet?.title || bill.wallet?.bankName || "Cartão de Crédito";
        } else if (tagStr.includes("FORMA:DINHEIRO") || bill.paymentMethod === "DINHEIRO") {
          formaPagamento = "DINHEIRO";
          formaPagamentoFormatada = "Dinheiro";
          bancoOuCartaoUtilizado = "Dinheiro em Espécie";
        } else if (tagStr.includes("FORMA:SALDO_CONTA") || tagStr.includes("FORMA:DEBITO_AUTOMATICO") || bill.paymentMethod === "DEBITO") {
          formaPagamento = "SALDO_CONTA";
          formaPagamentoFormatada = tagStr.includes("FORMA:DEBITO_AUTOMATICO") ? "Débito Automático" : "Saldo da Conta / Débito";
          bancoOuCartaoUtilizado = bill.wallet?.title || bill.wallet?.bankName || "Conta Corrente";
        } else if (tagStr.includes("FORMA:BOLETO") || bill.paymentMethod === "BOLETO") {
          formaPagamento = "BOLETO";
          formaPagamentoFormatada = "Boleto Bancário";
          bancoOuCartaoUtilizado = bill.wallet?.title || bill.wallet?.bankName || "Conta Corrente";
        } else {
          formaPagamento = "SALDO_CONTA";
          formaPagamentoFormatada = "Débito em Conta";
          bancoOuCartaoUtilizado = bill.wallet?.title || bill.wallet?.bankName || "Conta Corrente";
        }
      }

      historyItems.push({
        id: bill.id,
        accountName: cleanDesc,
        bankName: bill.wallet?.bankName || bill.wallet?.title || "Conta Corrente",
        walletType: "CONTA_CORRENTE",
        typeLabel: formaPagamentoFormatada || "— Não definido",
        periodRef: cMonthFormatted,
        competencia: compStr,
        competenciaFormatada: cMonthFormatted,
        amount: billAmount,
        paidAmount: isPaid ? billAmount : 0,
        pendingAmount: isPaid ? 0 : billAmount,
        status: isPaid ? "PAGO" : "PENDENTE",
        statusColor: isPaid ? "emerald" : "amber",
        detailsUrl: "/contas",
        holder: (bill.wallet as any)?.holder || undefined,
        dueDateFormatted,
        formaPagamento,
        formaPagamentoFormatada,
        bancoOuCartaoUtilizado,
      });
    }

    const totalGeral = totalCreditPaid + totalDebitPix + totalTickets;

    const prevCreditPaid = prevPaidInvoices.reduce((s: number, p: any) => s + Number(p.amount || 0), 0);
    const prevDebitPix = prevMonthCommitments.reduce((s: any, t: any) => s + Number(t.amount || 0), 0);

    const prevTickets = prevMonthTransactions
      .filter(t => {
        const w = wallets.find(wall => wall.id === t.walletId);
        return w?.walletType === "TICKET" && t.type === "EXPENSE" && t.status !== "PENDING";
      })
      .reduce((s, t) => s + Number(t.amount || 0), 0);

    const prevTotal = prevCreditPaid + prevDebitPix + prevTickets;

    let economyInsight = "";
    let economyPct = 0;
    let isEconomyPositive = true;

    if (prevTotal > 0) {
      const diff = totalGeral - prevTotal;
      economyPct = Math.abs(Math.round((diff / prevTotal) * 100));
      if (diff < 0) {
        isEconomyPositive = true;
        economyInsight = `Economia de ${economyPct}% em relação a ${getMonthName(prevMonth)}. Ótimo controle de saída!`;
      } else if (diff > 0) {
        isEconomyPositive = false;
        economyInsight = `Aumento de ${economyPct}% em relação a ${getMonthName(prevMonth)}. Monitore despesas variáveis.`;
      } else {
        economyInsight = `Mesmo volume de gastos totais de ${getMonthName(prevMonth)}. Padrão mantido.`;
      }
    } else {
      economyInsight = `Acompanhe seus lançamentos mensais para gerar comparativos automáticos de economia.`;
    }

    return {
      periodStr,
      month: numMonth,
      year: numYear,
      metrics: {
        totalCreditPaid,
        totalDebitPix,
        totalGeral,
        economyInsight,
        economyPct,
        isEconomyPositive,
        prevTotal,
      },
      items: historyItems,
    };
  } catch (error) {
    console.error("Erro ao buscar histórico de pagamentos:", error);
    const monthName = getMonthName(numMonth);
    return {
      periodStr: `${monthName}/${numYear}`,
      month: numMonth,
      year: numYear,
      metrics: {
        totalCreditPaid: 0,
        totalDebitPix: 0,
        totalGeral: 0,
        economyInsight: "Acompanhe seus lançamentos mensais para gerar comparativos automáticos de economia.",
        economyPct: 0,
        isEconomyPositive: true,
        prevTotal: 0,
      },
      items: [],
    };
  }
}

// ---------- 16. PROJEÇÃO DE FLUXO DE CAIXA (D+30 E D+60) ----------

export async function getCashFlowProjectionAction(days: number = 60) {
  const userId = await getActiveUserId();
  const maxDays = Math.min(90, Math.max(7, days));

  const now = new Date();
  const todayStart = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0));
  const curMonth = now.getMonth() + 1;
  const curYear = now.getFullYear();

  // 1. Saldo inicial em contas correntes hoje
  const bankWallets = await prisma.wallet.findMany({
    where: {
      userId,
      walletType: { in: ["CONTA_CORRENTE", "Conta Corrente"] },
    },
  });

  let initialBalanceToday = 0;
  for (const w of bankWallets) {
    const bInfo = await calculateAccountBalance(w.id, curMonth, curYear);
    initialBalanceToday += Number(bInfo?.finalBalance ?? 0);
  }

  // 2. Faturas de cartão de crédito pendentes com suas datas de vencimento
  const upcomingBills = await getUpcomingCreditCardBills(userId);

  // Mapear saídas de faturas por data YYYY-MM-DD
  const cardInvoicesDueByDate = new Map<string, number>();
  const cardInvoicesItemsByDate = new Map<
    string,
    Array<{
      id: string;
      name: string;
      amount: number;
      rawDate: string;
      dateFormatted: string;
      source: string;
      category?: string;
      isBill: boolean;
    }>
  >();

  for (const bill of upcomingBills) {
    if (bill.valor > 0 && bill.dueDate) {
      const d = new Date(bill.dueDate);
      const dateKey = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
      cardInvoicesDueByDate.set(dateKey, (cardInvoicesDueByDate.get(dateKey) || 0) + Number(bill.valor));

      const billItem = {
        id: bill.id,
        name: `Fatura ${bill.title || bill.bankName || "Cartão"}`,
        amount: Number(bill.valor),
        rawDate: bill.dueDate,
        dateFormatted: `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`,
        source: bill.bankName || bill.title || "Cartão de Crédito",
        category: "Fatura de Cartão",
        isBill: true,
      };
      const arr = cardInvoicesItemsByDate.get(dateKey) || [];
      arr.push(billItem);
      cardInvoicesItemsByDate.set(dateKey, arr);
    }
  }

  // 3. Buscar transações futuras ou pendentes (receitas a receber e despesas/boletos a pagar)
  const projectionEndDate = new Date(todayStart.getTime() + (maxDays + 2) * 24 * 3600 * 1000);

  const pendingTransactions = await prisma.transaction.findMany({
    where: {
      wallet: { userId },
      deletedAt: null,
      source: { not: "RECURRING_PROJECTION" },
      OR: [
        {
          date: { gte: todayStart, lte: projectionEndDate },
        },
        {
          dueDate: { gte: todayStart, lte: projectionEndDate },
        },
        {
          competenceDate: { gte: todayStart, lte: projectionEndDate },
        },
        {
          status: "PENDING",
        },
      ],
    },
    include: {
      wallet: { select: { walletType: true, title: true } },
      category: true,
    },
  });

  // Mapear receitas e despesas por dia (YYYY-MM-DD)
  const incomesByDate = new Map<string, number>();
  const expensesByDate = new Map<string, number>();
  const incomesItemsByDate = new Map<
    string,
    Array<{
      id: string;
      name: string;
      amount: number;
      rawDate: string;
      dateFormatted: string;
      source: string;
      category?: string;
      isBill: boolean;
    }>
  >();
  const expensesItemsByDate = new Map<
    string,
    Array<{
      id: string;
      name: string;
      amount: number;
      rawDate: string;
      dateFormatted: string;
      source: string;
      category?: string;
      isBill: boolean;
    }>
  >();

  for (const tx of pendingTransactions) {
    const amt = Number(tx.amount || 0);
    if (amt <= 0) continue;

    const wType = (tx.wallet?.walletType || "").toUpperCase();
    if (["TICKET", "BENEFICIO", "BENEFÍCIO"].includes(wType)) continue;

    // Data de referência do impacto financeiro (dueDate ou date ou competenceDate)
    const targetDate = tx.dueDate || tx.date || tx.competenceDate;
    if (!targetDate) continue;

    const d = new Date(targetDate);
    const dateKey = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
    const dateFormatted = `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;

    if (tx.type === "INCOME") {
      // Receita pendente ou agendada
      const isPendingOrFuture = tx.status === "PENDING" || d >= todayStart;
      if (isPendingOrFuture) {
        incomesByDate.set(dateKey, (incomesByDate.get(dateKey) || 0) + amt);
        const item = {
          id: tx.id,
          name: tx.description || "Receita Prevista",
          amount: amt,
          rawDate: targetDate instanceof Date ? targetDate.toISOString() : String(targetDate),
          dateFormatted,
          source: tx.wallet?.title || "Conta Bancária",
          category: tx.category?.name || "Receita",
          isBill: false,
        };
        const arr = incomesItemsByDate.get(dateKey) || [];
        arr.push(item);
        incomesItemsByDate.set(dateKey, arr);
      }
    } else if (tx.type === "EXPENSE") {
      // Despesa pendente em conta corrente/débito/boleto (não cartão de crédito, pois fatura já foi somada)
      if (wType !== "CREDIT_CARD" && !isInvoicePaymentTransaction(tx)) {
        if (tx.status === "PENDING" || d >= todayStart) {
          expensesByDate.set(dateKey, (expensesByDate.get(dateKey) || 0) + amt);
          const item = {
            id: tx.id,
            name: tx.description || "Despesa / Conta",
            amount: amt,
            rawDate: targetDate instanceof Date ? targetDate.toISOString() : String(targetDate),
            dateFormatted,
            source: tx.wallet?.title || "Conta Bancária",
            category: tx.category?.name || "Despesa",
            isBill: false,
          };
          const arr = expensesItemsByDate.get(dateKey) || [];
          arr.push(item);
          expensesItemsByDate.set(dateKey, arr);
        }
      }
    }
  }

  // 4. Iterar dia a dia de 0 a maxDays e calcular a curva cumulativa
  const points = [];
  let runningBalance = initialBalanceToday;
  let minBalance = runningBalance;
  let negativeCount = 0;
  let firstNegativeDate: string | null = null;
  let balanceD30 = runningBalance;
  let balanceD60 = runningBalance;

  const incomesD30: Array<{
    id: string;
    name: string;
    amount: number;
    rawDate: string;
    dateFormatted: string;
    source: string;
    category?: string;
    isBill: boolean;
  }> = [];
  const expensesD30: Array<{
    id: string;
    name: string;
    amount: number;
    rawDate: string;
    dateFormatted: string;
    source: string;
    category?: string;
    isBill: boolean;
  }> = [];

  const incomesD60: Array<{
    id: string;
    name: string;
    amount: number;
    rawDate: string;
    dateFormatted: string;
    source: string;
    category?: string;
    isBill: boolean;
  }> = [];
  const expensesD60: Array<{
    id: string;
    name: string;
    amount: number;
    rawDate: string;
    dateFormatted: string;
    source: string;
    category?: string;
    isBill: boolean;
  }> = [];

  let sumIncomesD30 = 0;
  let sumExpensesD30 = 0;
  let sumIncomesD60 = 0;
  let sumExpensesD60 = 0;

  const monthShorts = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

  for (let i = 0; i <= maxDays; i++) {
    const dayDate = new Date(todayStart.getTime() + i * 24 * 3600 * 1000);
    const y = dayDate.getUTCFullYear();
    const m = dayDate.getUTCMonth() + 1;
    const d = dayDate.getUTCDate();
    const dateKey = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

    const dayIncome = incomesByDate.get(dateKey) || 0;
    const dayExpensesTrans = expensesByDate.get(dateKey) || 0;
    const dayCardBills = cardInvoicesDueByDate.get(dateKey) || 0;
    const totalDayExpense = dayExpensesTrans + dayCardBills;

    const dayIncomesItems = incomesItemsByDate.get(dateKey) || [];
    const dayExpensesItems = [
      ...(cardInvoicesItemsByDate.get(dateKey) || []),
      ...(expensesItemsByDate.get(dateKey) || []),
    ];

    if (i > 0) {
      runningBalance += dayIncome - totalDayExpense;

      if (i <= 30) {
        sumIncomesD30 += dayIncome;
        sumExpensesD30 += totalDayExpense;
        incomesD30.push(...dayIncomesItems);
        expensesD30.push(...dayExpensesItems);
      }
      if (i <= 60) {
        sumIncomesD60 += dayIncome;
        sumExpensesD60 += totalDayExpense;
        incomesD60.push(...dayIncomesItems);
        expensesD60.push(...dayExpensesItems);
      }
    } else {
      // Dia 0 (Hoje): se houver lançamentos pendentes agendados para hoje, aplicá-los ao saldo para os dias futuros
      if (dayIncome > 0 || totalDayExpense > 0) {
        runningBalance += dayIncome - totalDayExpense;
        sumIncomesD30 += dayIncome;
        sumExpensesD30 += totalDayExpense;
        sumIncomesD60 += dayIncome;
        sumExpensesD60 += totalDayExpense;
        incomesD30.push(...dayIncomesItems);
        expensesD30.push(...dayExpensesItems);
        incomesD60.push(...dayIncomesItems);
        expensesD60.push(...dayExpensesItems);
      }
    }

    if (runningBalance < minBalance) {
      minBalance = runningBalance;
    }

    if (runningBalance < 0) {
      negativeCount++;
      if (!firstNegativeDate) {
        firstNegativeDate = `${String(d).padStart(2, "0")}/${monthShorts[m - 1]}`;
      }
    }

    if (i === 30) {
      balanceD30 = runningBalance;
    }
    if (i === 60) {
      balanceD60 = runningBalance;
    }

    const label = i === 0 ? "Hoje" : `${String(d).padStart(2, "0")}/${monthShorts[m - 1]}`;
    const fullDate = `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;

    points.push({
      dayIndex: i,
      dateKey,
      label,
      fullDate,
      saldo: Math.round(runningBalance * 100) / 100,
      entradas: Math.round(dayIncome * 100) / 100,
      saidas: Math.round(totalDayExpense * 100) / 100,
      isToday: i === 0,
      isNegative: runningBalance < 0,
    });
  }

  // Ordenar itens cronologicamente
  incomesD30.sort((a, b) => new Date(a.rawDate).getTime() - new Date(b.rawDate).getTime());
  expensesD30.sort((a, b) => new Date(a.rawDate).getTime() - new Date(b.rawDate).getTime());
  incomesD60.sort((a, b) => new Date(a.rawDate).getTime() - new Date(b.rawDate).getTime());
  expensesD60.sort((a, b) => new Date(a.rawDate).getTime() - new Date(b.rawDate).getTime());

  return {
    saldoInicialHoje: Math.round(initialBalanceToday * 100) / 100,
    saldoD30: Math.round(balanceD30 * 100) / 100,
    saldoD60: Math.round(balanceD60 * 100) / 100,
    menorSaldo: Math.round(minBalance * 100) / 100,
    hasNegativeBalance: minBalance < 0,
    diasNegativos: negativeCount,
    primeiroDiaNegativo: firstNegativeDate,
    points,
    audit: {
      d30: {
        saldoInicial: Math.round(initialBalanceToday * 100) / 100,
        totalEntradas: Math.round(sumIncomesD30 * 100) / 100,
        totalSaidas: Math.round(sumExpensesD30 * 100) / 100,
        saldoProjetado: Math.round(balanceD30 * 100) / 100,
        incomes: incomesD30,
        expenses: expensesD30,
      },
      d60: {
        saldoInicial: Math.round(initialBalanceToday * 100) / 100,
        totalEntradas: Math.round(sumIncomesD60 * 100) / 100,
        totalSaidas: Math.round(sumExpensesD60 * 100) / 100,
        saldoProjetado: Math.round(balanceD60 * 100) / 100,
        incomes: incomesD60,
        expenses: expensesD60,
      },
    },
  };
}





// ─────────────────────────────────────────────────────────────────────────────
// CENTRAL DE COMPROMISSOS FIXOS E CONTAS A PAGAR DO MÊS
// ─────────────────────────────────────────────────────────────────────────────

function safeRevalidatePath(path: string) {
  try {
    revalidatePath(path);
  } catch {}
}

async function ensureRecurringCommitmentsForMonth(userId: string, targetMonth: number, targetYear: number) {
  // Desativado: criação automática causava duplicações indesejadas no banco e alteração de datas ao editar.
  // A replicação deve ser acionada sob demanda ("Replicar p/ Próximo Mês").
  return;
}


export async function getMonthlyCommitmentsAction(
  month?: number | null | string,
  year: number = 2026,
  preloaded?: { wallets?: any[]; transactions?: any[]; paidInvoices?: any[] }
) {
  const isAnnualView = !month || month === "ALL" || month === "0" || Number.isNaN(Number(month));
  const numMonth = !isAnnualView ? Number(month) : null;
  const targetMonth = numMonth || (new Date().getMonth() + 1);
  const fromMonth = new Date(Date.UTC(year, targetMonth - 1, 1, 0, 0, 0));
  const toMonth = new Date(Date.UTC(year, targetMonth, 0, 23, 59, 59, 999));

  let userWallets: any[];
  let txs: any[];
  let cartoesCredito: any[];
  let contasBancarias: any[];
  let creditCardWallets: any[];
  let creditCardIds: string[];
  let allCardPurchases: any[];
  let allPaidInvoices: any[];

  let from: Date;
  let to: Date;
  if (!isAnnualView && numMonth) {
    from = new Date(Date.UTC(year, numMonth - 1, 1, 0, 0, 0));
    to = new Date(Date.UTC(year, numMonth, 0, 23, 59, 59, 999));
  } else {
    from = new Date(Date.UTC(year, 0, 1, 0, 0, 0));
    to = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));
  }

  if (preloaded?.wallets && preloaded?.transactions) {
    userWallets = preloaded.wallets;
    creditCardWallets = userWallets.filter((w) => w.walletType === "CREDIT_CARD");
    creditCardIds = creditCardWallets.map((w) => w.id);

    allPaidInvoices = preloaded.paidInvoices
      ? preloaded.paidInvoices.filter((p: any) => creditCardIds.includes(p.walletId) && p.year === year)
      : creditCardIds.length > 0
        ? await (prisma as any).invoicePayment.findMany({
            where: {
              walletId: { in: creditCardIds },
              year,
              ...(!isAnnualView && numMonth ? { month: numMonth } : {}),
            },
          })
        : [];

    allCardPurchases = preloaded.transactions.filter(
      (t: any) => creditCardIds.includes(t.walletId) && t.type === "EXPENSE" && !t.deletedAt && t.source !== "RECURRING_PROJECTION"
    );

    const faturaByCardId = new Map<string, number>();
    for (const t of allCardPurchases) {
      const d = new Date(t.competenceDate || t.purchaseDate || t.date);
      const matchComp = t.competenceMonth === targetMonth && t.competenceYear === year;
      const matchDate = d >= fromMonth && d <= toMonth;
      if (matchComp || matchDate) {
        if (!isTransactionEstorno(t)) {
          faturaByCardId.set(t.walletId, (faturaByCardId.get(t.walletId) || 0) + Number(t.amount || 0));
        }
      }
    }

    cartoesCredito = creditCardWallets.map((c) => {
      const totalFatura = faturaByCardId.get(c.id) ?? 0;
      const limiteTotal = Number(c.creditLimit || 0);
      return {
        id: c.id,
        nome: c.title || c.bankName || "Cartão de Crédito",
        limiteDisponivel: Math.max(0, limiteTotal - totalFatura),
        limiteTotal,
        faturaAtual: totalFatura,
      };
    });

    const nowForContas = new Date();
    const curMonthForContas = nowForContas.getUTCMonth() + 1;
    const curYearForContas = nowForContas.getUTCFullYear();

    contasBancarias = await Promise.all(
      userWallets
        .filter((w) => w.walletType !== "CREDIT_CARD" && w.walletType !== "TICKET")
        .map(async (w) => {
          const bInfo = await calculateAccountBalance(w.id, curMonthForContas, curYearForContas, w, preloaded.transactions);
          const saldoAtual = bInfo.currentRealBalance ?? bInfo.finalBalance ?? Number(w.currentBalance || 0);
          return {
            id: w.id,
            banco: w.bankName || w.title,
            saldoAtual,
            balance: saldoAtual,
          };
        })
    );

    txs = preloaded.transactions.filter((t: any) => {
      // Regra 3: Evitar duplicidade — compras individuais no cartão NÃO entram como compromissos avulsos
      if (creditCardIds.includes(t.walletId)) return false;
      if (t.type !== "EXPENSE" || t.deletedAt) return false;
      const tagStr = (t.tags || "").toUpperCase();
      const isComm = t.source === "COMMITMENT" ||
        tagStr.includes("#COMPROMISSO") ||
        tagStr.includes("BOLETO") ||
        tagStr.includes("ASSINATURA") ||
        t.paymentMethod === "BOLETO";
      if (!isComm) return false;

      const due = t.dueDate || t.date;
      if (!due) return false;
      const d = new Date(due);

      if (numMonth) {
        const dMonth = d.getUTCMonth() + 1;
        const dYear = d.getUTCFullYear();
        return dMonth === numMonth && dYear === year;
      } else {
        return d >= from && d <= to;
      }
    });
  } else {
    const userId = await getActiveUserId();
    userWallets = await prisma.wallet.findMany({
      where: { userId },
      select: {
        id: true,
        title: true,
        bankName: true,
        walletType: true,
        currentBalance: true,
        creditLimit: true,
        vencimento: true,
        diaFechamento: true,
      },
      orderBy: { title: "asc" },
    });

    const nowForContas2 = new Date();
    const curMonthForContas2 = nowForContas2.getUTCMonth() + 1;
    const curYearForContas2 = nowForContas2.getUTCFullYear();

    contasBancarias = await Promise.all(
      userWallets
        .filter((w) => w.walletType !== "CREDIT_CARD" && w.walletType !== "TICKET")
        .map(async (w) => {
          const bInfo = await calculateAccountBalance(w.id, curMonthForContas2, curYearForContas2, w);
          const saldoAtual = bInfo.currentRealBalance ?? bInfo.finalBalance ?? Number(w.currentBalance || 0);
          return {
            id: w.id,
            banco: w.bankName || w.title,
            saldoAtual,
            balance: saldoAtual,
          };
        })
    );

    creditCardWallets = userWallets.filter((w) => w.walletType === "CREDIT_CARD");
    creditCardIds = creditCardWallets.map((w) => w.id);

    const cardExpenseAggs = creditCardIds.length > 0
      ? await prisma.transaction.groupBy({
          by: ["walletId"],
          where: {
            walletId: { in: creditCardIds },
            type: "EXPENSE",
            deletedAt: null,
            source: { not: "RECURRING_PROJECTION" },
            OR: [
              { competenceMonth: targetMonth, competenceYear: year },
              { competenceDate: { gte: fromMonth, lte: toMonth } },
              { purchaseDate: { gte: fromMonth, lte: toMonth } },
              { date: { gte: fromMonth, lte: toMonth } },
            ],
          },
          _sum: { amount: true },
        })
      : [];

    const faturaByCardId = new Map(
      cardExpenseAggs.map((a) => [a.walletId, Number(a._sum.amount || 0)])
    );

    cartoesCredito = creditCardWallets.map((c) => {
      const totalFatura = faturaByCardId.get(c.id) ?? 0;
      const limiteTotal = Number(c.creditLimit || 0);
      return {
        id: c.id,
        nome: c.title || c.bankName || "Cartão de Crédito",
        limiteDisponivel: Math.max(0, limiteTotal - totalFatura),
        limiteTotal,
        faturaAtual: totalFatura,
      };
    });

    if (!isAnnualView && numMonth) {
      await ensureRecurringCommitmentsForMonth(userId, numMonth, year);
    }

    allPaidInvoices = creditCardIds.length > 0
      ? await (prisma as any).invoicePayment.findMany({
          where: {
            walletId: { in: creditCardIds },
            wallet: { userId },
            year,
            ...(!isAnnualView && numMonth ? { month: numMonth } : {}),
          },
        })
      : [];

    allCardPurchases = creditCardIds.length > 0
      ? await prisma.transaction.findMany({
          where: {
            walletId: { in: creditCardIds },
            wallet: { userId },
            type: "EXPENSE",
            deletedAt: null,
            source: { not: "RECURRING_PROJECTION" },
            OR: [
              ...(!isAnnualView && numMonth
                ? [{ competenceMonth: numMonth, competenceYear: year }]
                : [{ competenceYear: year }]),
              { competenceDate: { gte: from, lte: to } },
              { purchaseDate: { gte: from, lte: to } },
              { date: { gte: from, lte: to } },
            ],
          },
          select: {
            id: true,
            walletId: true,
            amount: true,
            date: true,
            purchaseDate: true,
            competenceDate: true,
            competenceMonth: true,
            competenceYear: true,
            tags: true,
            source: true,
            description: true,
          },
        })
      : [];

    txs = await prisma.transaction.findMany({
      where: {
        wallet: { userId, walletType: { not: "CREDIT_CARD" } }, // Regra 3: Evitar duplicidade
        type: "EXPENSE",
        deletedAt: null,
        OR: [
          { source: "COMMITMENT" },
          { tags: { contains: "#compromisso" } },
          { tags: { contains: "BOLETO" } },
          { tags: { contains: "ASSINATURA" } },
          { paymentMethod: "BOLETO" },
        ],
        AND: [
          {
            OR: [
              { dueDate: { gte: from, lte: to } },
              {
                AND: [
                  { dueDate: null },
                  { date: { gte: from, lte: to } },
                ],
              },
            ],
          },
        ],
      },
      include: {
        wallet: true,
        category: true,
      },
      orderBy: [
        { dueDate: "asc" },
        { date: "asc" },
      ],
    });
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const MONTH_NAMES_FULL = [
    "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
    "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
  ];
  const MONTH_NAMES_SHORT = [
    "Jan", "Fev", "Mar", "Abr", "Mai", "Jun",
    "Jul", "Ago", "Set", "Out", "Nov", "Dez"
  ];

  const items = txs.map((t) => {
    const due = t.dueDate || t.date;
    const d = new Date(due);
    const dueFormatted = String(d.getUTCDate()).padStart(2, "0") + "/" + String(d.getUTCMonth() + 1).padStart(2, "0") + "/" + d.getUTCFullYear();

    const dMid = new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    const nowMid = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const diffDays = Math.round((dMid.getTime() - nowMid.getTime()) / (1000 * 60 * 60 * 24));

    const isPaid = t.status === "COMPLETED" || t.status === "PAID";

    const cMonth = t.competenceMonth || d.getUTCMonth() + 1;
    const cYear = t.competenceYear || d.getUTCFullYear();
    const competencia = `${cYear}-${String(cMonth).padStart(2, "0")}`;
    const competenciaLabel = `${MONTH_NAMES_FULL[cMonth - 1]}/${cYear}`;
    const competenciaShort = `${MONTH_NAMES_SHORT[cMonth - 1]}/${cYear}`;

    let dueBadge: {
      label: string;
      type: "hoje" | "atrasado" | "restante" | "pago";
      color: string;
    };

    if (isPaid) {
      dueBadge = {
        label: "Pago",
        type: "pago",
        color: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 font-bold",
      };
    } else if (diffDays < 0) {
      dueBadge = {
        label: "Atrasado (" + Math.abs(diffDays) + "d)",
        type: "atrasado",
        color: "bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 font-black",
      };
    } else if (diffDays === 0) {
      dueBadge = {
        label: "Hoje",
        type: "hoje",
        color: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 font-black",
      };
    } else if (diffDays === 1) {
      dueBadge = {
        label: "Amanhã",
        type: "hoje",
        color: "bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/20 font-bold",
      };
    } else if (diffDays >= 2 && diffDays <= 5) {
      dueBadge = {
        label: "Em " + diffDays + " dias",
        type: "restante",
        color: "bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/20 font-semibold",
      };
    } else if (diffDays >= 6 && diffDays <= 7) {
      dueBadge = {
        label: "Em " + diffDays + " dias",
        type: "restante",
        color: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 font-semibold",
      };
    } else {
      dueBadge = {
        label: "Em " + diffDays + " dias",
        type: "restante",
        color: "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 font-medium",
      };
    }

    const tagStr = (t.tags || "").toUpperCase();
    const isAssinatura =
      tagStr.includes("ASSINATURA") ||
      t.description.toLowerCase().includes("assinatura") ||
      t.source === "SUBSCRIPTION";
    const tipo: "BOLETO" | "ASSINATURA" = isAssinatura ? "ASSINATURA" : "BOLETO";
    const tipoLabel = isAssinatura ? "Assinatura / Mensalidade" : "Boleto / Conta Fixa";

    const isMensal = t.isRecurring || tagStr.includes("MENSAL");
    const recorrencia: "MENSAL" | "UNICO" = isMensal ? "MENSAL" : "UNICO";
    const recorrenciaLabel = isMensal ? "Repetir todo mês" : "Apenas neste mês";

    let cleanDesc = t.description;
    if (cleanDesc.startsWith("Pagamento Boleto: ")) {
      cleanDesc = cleanDesc.replace("Pagamento Boleto: ", "");
    } else if (cleanDesc.startsWith("Pagamento: ")) {
      cleanDesc = cleanDesc.replace("Pagamento: ", "");
    }

    let formaPagamentoLabel = "-";
    if (isPaid) {
      if (tagStr.includes("FORMA:SALDO_CONTA")) {
        formaPagamentoLabel = "Saldo Conta • " + (t.wallet?.title || "Santander");
      } else if (tagStr.includes("FORMA:DEBITO_AUTOMATICO")) {
        formaPagamentoLabel = "Débito Automático • " + (t.wallet?.title || "Santander");
      } else if (tagStr.includes("FORMA:PIX") || t.paymentMethod === "PIX") {
        formaPagamentoLabel = "Pix • " + (t.wallet?.title || "Santander");
      } else if (tagStr.includes("FORMA:CARTAO_CREDITO") || t.paymentMethod === "CREDITO") {
        formaPagamentoLabel = "Cartão • " + (t.wallet?.title || "Crédito");
      } else if (tagStr.includes("FORMA:DINHEIRO") || t.paymentMethod === "DINHEIRO") {
        formaPagamentoLabel = "Dinheiro em Espécie";
      } else {
        formaPagamentoLabel = t.wallet?.title ? "Conta • " + t.wallet.title : "Pago";
      }
    }

    return {
      id: t.id,
      description: cleanDesc,
      rawDescription: t.description,
      amount: Number(t.amount),
      competencia,
      competenciaLabel,
      competenciaShort,
      competenceMonth: cMonth,
      competenceYear: cYear,
      dueDateFormatted: dueFormatted,
      dueDateRaw: safeIsoDate(d),
      dueDateInput: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`,
      dueBadge,
      tipo,
      tipoLabel,
      recorrencia,
      recorrenciaLabel,
      status: isPaid ? ("COMPLETED" as const) : ("PENDING" as const),
      statusLabel: isPaid ? "Pago" : "Pendente",
      formaPagamentoLabel,
      walletId: t.walletId,
      walletTitle: t.wallet?.title || t.wallet?.bankName || "Conta",
      wallet: t.wallet ? { id: t.wallet.id, title: t.wallet.title, bankName: t.wallet.bankName } : undefined,
      bank: t.wallet?.bankName || t.wallet?.title || "Santander",
      paidAt: t.paymentDate ? safeIsoDate(t.paymentDate) : null,
    };
  });

  // ── GERAÇÃO / ESPELHAMENTO AUTOMÁTICO DE FATURAS DE CARTÃO DE CRÉDITO ───────
  const monthsToCheck = !isAnnualView && numMonth
    ? [numMonth]
    : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

  const invoiceItems: any[] = [];

  for (const card of (creditCardWallets || [])) {
    const cardPurchases = (allCardPurchases || []).filter((t: any) => t.walletId === card.id);

    for (const m of monthsToCheck) {
      const monthTxs = cardPurchases.filter((t: any) =>
        isTransactionInInvoice(t, m, year, (card as any).diaFechamento ?? 1, card.vencimento ?? 10)
      );

      const totalAmount = monthTxs.reduce((sum: number, t: any) => isTransactionEstorno(t) ? sum : sum + Number(t.amount || 0), 0);

      // Calcula o vencimento correto da fatura respeitando o dia configurado no cartão
      const dueDateInfo = getInvoiceDueDateInfo(
        (card as any).diaFechamento ?? 1,
        card.vencimento ?? 10,
        m,
        year
      );

      const targetVencMonth = dueDateInfo.billingMonth;
      const targetVencYear = dueDateInfo.billingYear;
      const maxDaysInTargetMonth = new Date(targetVencYear, targetVencMonth, 0).getDate();
      const dueDay = Math.min(card.vencimento || 10, maxDaysInTargetMonth);
      const dueDate = new Date(Date.UTC(targetVencYear, targetVencMonth - 1, dueDay, 12, 0, 0));
      const dueFormatted = dueDateInfo.dateStr;

      const paidRecord = (allPaidInvoices || []).find(
        (p: any) => p.walletId === card.id && p.month === m && p.year === year
      );

      const hasPendingPurchases = monthTxs.some(
        (t: any) => t.status !== "COMPLETED" && t.status !== "PAID" && t.status !== "pago" && t.status !== "confirmado"
      );

      // Se não há pagamento registrado e o valor consolidado é zero, não gera compromisso
      if (!paidRecord && totalAmount <= 0) continue;

      const isPaid = Boolean(paidRecord) || (monthTxs.length > 0 && !hasPendingPurchases);
      const invoiceAmount = paidRecord ? Number(paidRecord.amount) : totalAmount;

      const dMid = new Date(targetVencYear, targetVencMonth - 1, dueDay);
      const nowMid = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      const diffDays = Math.round((dMid.getTime() - nowMid.getTime()) / (1000 * 60 * 60 * 24));

      let dueBadge: {
        label: string;
        type: "hoje" | "atrasado" | "restante" | "pago";
        color: string;
      };

      if (isPaid) {
        dueBadge = {
          label: "Pago",
          type: "pago",
          color: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 font-bold",
        };
      } else if (diffDays < 0) {
        dueBadge = {
          label: "Atrasado (" + Math.abs(diffDays) + "d)",
          type: "atrasado",
          color: "bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 font-black",
        };
      } else if (diffDays === 0) {
        dueBadge = {
          label: "Hoje",
          type: "hoje",
          color: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 font-black",
        };
      } else if (diffDays === 1) {
        dueBadge = {
          label: "Amanhã",
          type: "hoje",
          color: "bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/20 font-bold",
        };
      } else if (diffDays >= 2 && diffDays <= 5) {
        dueBadge = {
          label: "Em " + diffDays + " dias",
          type: "restante",
          color: "bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/20 font-semibold",
        };
      } else if (diffDays >= 6 && diffDays <= 7) {
        dueBadge = {
          label: "Em " + diffDays + " dias",
          type: "restante",
          color: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 font-semibold",
        };
      } else {
        dueBadge = {
          label: "Em " + diffDays + " dias",
          type: "restante",
          color: "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 font-medium",
        };
      }

      const cardName = card.title || card.bankName || "Cartão";
      const desc = `Fatura ${cardName} - ${MONTH_NAMES_FULL[m - 1]}/${year}`;

      invoiceItems.push({
        id: `invoice-${card.id}-${m}-${year}`,
        faturaId: `${card.id}:${m}:${year}`,
        cardWalletId: card.id,
        isCardInvoice: true,
        description: desc,
        rawDescription: desc,
        amount: Math.round(invoiceAmount * 100) / 100,
        competencia: `${year}-${String(m).padStart(2, "0")}`,
        competenciaLabel: `${MONTH_NAMES_FULL[m - 1]}/${year}`,
        competenciaShort: `${MONTH_NAMES_SHORT[m - 1]}/${year}`,
        competenceMonth: m,
        competenceYear: year,
        dueDateFormatted: dueFormatted,
        dueDateRaw: safeIsoDate(dueDate),
        dueDateInput: `${targetVencYear}-${String(targetVencMonth).padStart(2, "0")}-${String(dueDay).padStart(2, "0")}`,
        dueBadge,
        tipo: "FATURA_CARTAO" as const,
        tipoLabel: "Fatura de Cartão",
        recorrencia: "MENSAL" as const,
        recorrenciaLabel: "Fatura Mensal",
        status: isPaid ? ("COMPLETED" as const) : ("PENDING" as const),
        statusLabel: isPaid ? "Pago" : "Pendente",
        formaPagamentoLabel: isPaid
          ? `Saldo Conta • ${userWallets?.find((w: any) => w.id === paidRecord?.paymentWalletId)?.title || userWallets?.find((w: any) => w.id === paidRecord?.paymentWalletId)?.bankName || "Conta"}`
          : "-",
        walletId: card.id,
        walletTitle: cardName,
        bank: cardName,
        paidAt: paidRecord?.paidAt ? safeIsoDate(paidRecord.paidAt) : null,
      });
    }
  }

  const allItems = [...items, ...invoiceItems];
  allItems.sort((a, b) => new Date(a.dueDateRaw).getTime() - new Date(b.dueDateRaw).getTime());

  const totalMes = allItems.reduce((s, it) => s + it.amount, 0);
  const totalPendente = allItems.filter((it) => it.status === "PENDING").reduce((s, it) => s + it.amount, 0);
  const totalPago = allItems.filter((it) => it.status === "COMPLETED").reduce((s, it) => s + it.amount, 0);

  return {
    items: allItems,
    totals: {
      totalMes: Math.round(totalMes * 100) / 100,
      totalAno: Math.round(totalMes * 100) / 100,
      totalPendente: Math.round(totalPendente * 100) / 100,
      totalPago: Math.round(totalPago * 100) / 100,
    },
    contasBancarias,
    cartoesCredito,
  };
}

export async function createCommitmentAction(input: {
  description?: string;
  amount?: number;
  dueDate?: string;
  tipo?: "BOLETO" | "ASSINATURA";
  recorrencia?: "MENSAL" | "UNICO";
  competenceMonth?: number;
  competenceYear?: number;
  walletId?: string;
  bank?: string;
  categoryName?: string;
}) {
  const userId = await requireActiveUserId();

  let targetWallet: any = null;
  if (input.walletId) {
    targetWallet = await prisma.wallet.findFirst({
      where: { id: input.walletId, userId },
    });
  } else if (input.bank?.trim()) {
    targetWallet = await prisma.wallet.findFirst({
      where: {
        userId,
        OR: [
          { title: { contains: input.bank.trim(), mode: "insensitive" } },
          { bankName: { contains: input.bank.trim(), mode: "insensitive" } },
        ],
      },
    });
  }

  if (!targetWallet) {
    targetWallet = await prisma.wallet.findFirst({
      where: { userId, walletType: "CONTA_CORRENTE" },
      orderBy: { title: "asc" },
    });
  }
  if (!targetWallet) {
    targetWallet = await prisma.wallet.findFirst({
      where: { userId },
      orderBy: { title: "asc" },
    });
  }
  if (!targetWallet) {
    throw new Error("Nenhuma conta encontrada no sistema para associar o compromisso.");
  }

  let catId: string | undefined;
  if (input.categoryName?.trim()) {
    let cat = await prisma.category.findFirst({
      where: { name: { equals: input.categoryName.trim(), mode: "insensitive" } },
    });
    if (!cat) {
      cat = await prisma.category.create({
        data: { name: input.categoryName.trim(), color: "#6366F1" },
      });
    }
    catId = cat.id;
  }

  const compMonth = input.competenceMonth || (new Date().getMonth() + 1);
  const compYear = input.competenceYear || new Date().getFullYear();
  const dueDateStr = input.dueDate?.trim() || `${compYear}-${String(compMonth).padStart(2, "0")}-10`;
  const due = parseInputDate(dueDateStr);
  const tipo = input.tipo || "BOLETO";
  const recorrencia = input.recorrencia || "MENSAL";
  const isMensal = recorrencia === "MENSAL";
  const dueDay = due.getUTCDate();
  const compDate = new Date(Date.UTC(compYear, compMonth - 1, 1, 12, 0, 0));

  const tags = "#compromisso #" + tipo.toLowerCase() + " #" + recorrencia.toLowerCase();
  const description = input.description?.trim() || "Conta Fixa";
  const amount = Number(input.amount) || 0;

  const created = await prisma.transaction.create({
    data: {
      userId,
      walletId: targetWallet.id,
      categoryId: catId,
      description,
      type: "EXPENSE",
      amount,
      date: due,
      dueDate: due,
      competenceMonth: compMonth,
      competenceYear: compYear,
      competenceDate: compDate,
      status: "PENDING",
      source: "COMMITMENT",
      isRecurring: isMensal,
      recurringDay: dueDay,
      paymentMethod: tipo === "ASSINATURA" ? "CREDITO" : "BOLETO",
      tags,
    },
  });

  if (isMensal) {
    await prisma.transaction.update({
      where: { id: created.id },
      data: { installmentGroupId: created.id },
    });
  }

  safeRevalidatePath("/contas");
  safeRevalidatePath("/despesas");
  safeRevalidatePath("/cartoes");
  safeRevalidatePath("/dashboard");
  safeRevalidatePath("/compromissos");
  safeRevalidatePath("/historico-pagamentos");

  // Retorna objeto plano (sem Prisma.Decimal / Date bruto) para evitar erro de serialização no Next.js
  return {
    success: true,
    id: created.id,
    description: created.description,
    amount: Number(created.amount),
    walletId: created.walletId,
    competenceMonth: created.competenceMonth,
    competenceYear: created.competenceYear,
  };
}

export async function payCommitmentAction(input: {
  commitmentId: string;
  formaPagamento: "SALDO_CONTA" | "DEBITO_AUTOMATICO" | "PIX" | "CARTAO_CREDITO" | "DINHEIRO";
  contaBancariaId?: string;
  cartaoCreditoId?: string;
  dataBaixa: string;
  faturaId?: string;
  deductFromBalance?: boolean;
}) {
  try {
    const userId = await getActiveUserId();
    if (!userId) {
      return { success: false, error: "Sessão expirada. Faça login novamente para confirmar o pagamento." };
    }

    const shouldDeduct = input.deductFromBalance !== false;

    // Se for uma Fatura de Cartão de Crédito
    const isInvoice = Boolean(input.faturaId || input.commitmentId.startsWith("invoice-"));
    if (isInvoice) {
      let cardWalletId = "";
      let month = 0;
      let year = 0;

      if (input.faturaId && input.faturaId.includes(":")) {
        const parts = input.faturaId.split(":");
        cardWalletId = parts[0];
        month = Number(parts[1]);
        year = Number(parts[2]);
      } else if (input.commitmentId.startsWith("invoice-")) {
        const raw = input.commitmentId.replace("invoice-", "");
        const lastDash = raw.lastIndexOf("-");
        const secondLastDash = raw.lastIndexOf("-", lastDash - 1);
        if (secondLastDash !== -1 && lastDash !== -1) {
          cardWalletId = raw.substring(0, secondLastDash);
          month = Number(raw.substring(secondLastDash + 1, lastDash));
          year = Number(raw.substring(lastDash + 1));
        }
      }

      if (!cardWalletId || !month || !year) {
        return { success: false, error: "Identificador da fatura de cartão inválido." };
      }

      const card = await prisma.wallet.findFirst({
        where: { id: cardWalletId, userId },
      });
      if (!card) {
        return { success: false, error: "Cartão de crédito não encontrado." };
      }

      const cardPurchases = await getCardInvoiceTransactions(cardWalletId, month, year);

      const totalInvoiceAmount = cardPurchases.reduce((sum, t) => sum + Number(t.amount || 0), 0);
      const targetWalletId = shouldDeduct ? input.contaBancariaId : undefined;
      if (shouldDeduct && !targetWalletId) {
        return { success: false, error: "Selecione a conta corrente para debitar o pagamento da fatura." };
      }

      await payCardInvoiceAction(
        cardWalletId,
        month,
        year,
        totalInvoiceAmount,
        targetWalletId,
        input.dataBaixa,
        shouldDeduct
      );

      safeRevalidatePath("/contas");
      safeRevalidatePath("/cartoes");
      safeRevalidatePath("/cartoes/" + cardWalletId);
      safeRevalidatePath("/despesas");
      safeRevalidatePath("/dashboard");
      safeRevalidatePath("/compromissos");

      return { success: true };
    }

    const tx = await prisma.transaction.findFirst({
      where: {
        id: input.commitmentId,
        OR: [{ userId }, { wallet: { userId } }],
      },
      include: { wallet: true },
    });

    if (!tx) {
      return { success: false, error: "Compromisso não encontrado no banco de dados. Recarregue a página e tente novamente." };
    }

    const pDate = parseInputDate(input.dataBaixa);

    let cleanDesc = tx.description;
    if (cleanDesc.startsWith("Pagamento Boleto: ")) cleanDesc = cleanDesc.replace("Pagamento Boleto: ", "");
    if (cleanDesc.startsWith("Pagamento: ")) cleanDesc = cleanDesc.replace("Pagamento: ", "");

    const newDesc = "Pagamento Boleto: " + cleanDesc;

    const previousWalletId = tx.walletId;
    let targetWalletId = tx.walletId;
    let pm: PaymentMethod = "DEBITO";

    if (shouldDeduct) {
      if (["SALDO_CONTA", "DEBITO_AUTOMATICO", "PIX"].includes(input.formaPagamento)) {
        if (!input.contaBancariaId) return { success: false, error: "Selecione a conta corrente para debitar." };
        targetWalletId = input.contaBancariaId;
        pm = input.formaPagamento === "PIX" ? "PIX" : "DEBITO";
      } else if (input.formaPagamento === "CARTAO_CREDITO") {
        if (!input.cartaoCreditoId) return { success: false, error: "Selecione o cartão de crédito." };
        targetWalletId = input.cartaoCreditoId;
        pm = "CREDITO";
      } else if (input.formaPagamento === "DINHEIRO") {
        pm = "DINHEIRO";
      }
    }

    const tagParts = [
      "#compromisso",
      "#pago",
      shouldDeduct ? "FORMA:" + input.formaPagamento : "FORMA:SEM_DEBITO",
      "origDesc:" + cleanDesc,
    ];
    if (tx.isRecurring) tagParts.push("#mensal");

    // 1. Atualiza a transação com a data da baixa, novo status e descrição
    await prisma.transaction.update({
      where: { id: tx.id },
      data: {
        userId,
        walletId: targetWalletId,
        description: newDesc,
        status: "COMPLETED",
        paymentDate: pDate,
        date: pDate,
        paymentMethod: pm,
        tags: tagParts.join(" "),
      },
    });

    // 2. Se debitado de conta corrente e shouldDeduct for true, sincroniza o saldo definitivo do banco
    if (shouldDeduct && ["SALDO_CONTA", "DEBITO_AUTOMATICO", "PIX"].includes(input.formaPagamento) && targetWalletId) {
      await syncBankAccountBalance(targetWalletId);
    }
    if (previousWalletId && previousWalletId !== targetWalletId) {
      await syncBankAccountBalance(previousWalletId);
    }

    safeRevalidatePath("/despesas");
    safeRevalidatePath("/cartoes");
    if (targetWalletId) {
      safeRevalidatePath("/cartoes/" + targetWalletId);
      safeRevalidatePath("/contas/" + targetWalletId);
    }
    safeRevalidatePath("/dashboard");
    safeRevalidatePath("/contas");
    safeRevalidatePath("/compromissos");
    safeRevalidatePath("/historico-pagamentos");

    return { success: true };
  } catch (error: any) {
    console.error("Erro em payCommitmentAction:", error);
    return {
      success: false,
      error: error?.message || "Erro interno ao registrar o pagamento do compromisso.",
    };
  }
}

export async function payBatchCommitmentsAction(input: {
  commitmentIds: string[];
  formaPagamento: "SALDO_CONTA" | "DEBITO_AUTOMATICO" | "PIX" | "CARTAO_CREDITO" | "DINHEIRO";
  contaBancariaId?: string;
  cartaoCreditoId?: string;
  dataBaixa: string;
}) {
  const userId = await getActiveUserId();
  if (!input.commitmentIds || input.commitmentIds.length === 0) {
    throw new Error("Nenhum compromisso selecionado.");
  }

  const invoiceIds = input.commitmentIds.filter((id) => id.startsWith("invoice-"));
  const regularIds = input.commitmentIds.filter((id) => !id.startsWith("invoice-"));

  // Liquida faturas de cartão presentes no lote
  for (const invId of invoiceIds) {
    const raw = invId.replace("invoice-", "");
    const lastDash = raw.lastIndexOf("-");
    const secondLastDash = raw.lastIndexOf("-", lastDash - 1);
    if (secondLastDash !== -1 && lastDash !== -1) {
      const cardWalletId = raw.substring(0, secondLastDash);
      const month = Number(raw.substring(secondLastDash + 1, lastDash));
      const year = Number(raw.substring(lastDash + 1));

      const cardPurchases = await getCardInvoiceTransactions(cardWalletId, month, year);

      const totalInvoiceAmount = cardPurchases.reduce((sum, t) => sum + Number(t.amount || 0), 0);
      if (totalInvoiceAmount > 0 && input.contaBancariaId) {
        await payCardInvoiceAction(
          cardWalletId,
          month,
          year,
          totalInvoiceAmount,
          input.contaBancariaId,
          input.dataBaixa
        );
      }
    }
  }

  // Liquida compromissos normais do lote
  if (regularIds.length > 0) {
    const pDate = parseInputDate(input.dataBaixa);

    let targetWalletId: string | undefined;
    let pm: PaymentMethod = "DEBITO";

    if (["SALDO_CONTA", "DEBITO_AUTOMATICO", "PIX"].includes(input.formaPagamento)) {
      if (!input.contaBancariaId) throw new Error("Selecione a conta corrente para debitar.");
      targetWalletId = input.contaBancariaId;
      pm = input.formaPagamento === "PIX" ? "PIX" : "DEBITO";
    } else if (input.formaPagamento === "CARTAO_CREDITO") {
      if (!input.cartaoCreditoId) throw new Error("Selecione o cartão de crédito.");
      targetWalletId = input.cartaoCreditoId;
      pm = "CREDITO";
    } else if (input.formaPagamento === "DINHEIRO") {
      pm = "DINHEIRO";
    }

    const txs = await prisma.transaction.findMany({
      where: {
        id: { in: regularIds },
        wallet: { userId },
        status: "PENDING",
      },
    });

    let totalAmount = 0;

    for (const tx of txs) {
      totalAmount += Number(tx.amount || 0);

      let cleanDesc = tx.description;
      if (cleanDesc.startsWith("Pagamento Boleto: ")) cleanDesc = cleanDesc.replace("Pagamento Boleto: ", "");
      if (cleanDesc.startsWith("Pagamento: ")) cleanDesc = cleanDesc.replace("Pagamento: ", "");

      const newDesc = "Pagamento Boleto: " + cleanDesc;

      const tagParts = [
        "#compromisso",
        "#pago",
        "FORMA:" + input.formaPagamento,
        "origDesc:" + cleanDesc,
      ];
      if (tx.isRecurring) tagParts.push("#mensal");

      await prisma.transaction.update({
        where: { id: tx.id },
        data: {
          userId,
          walletId: targetWalletId || tx.walletId,
          description: newDesc,
          status: "COMPLETED",
          paymentDate: pDate,
          date: pDate,
          paymentMethod: pm,
          tags: tagParts.join(" "),
        },
      });
    }

    if (targetWalletId && ["SALDO_CONTA", "DEBITO_AUTOMATICO", "PIX"].includes(input.formaPagamento) && totalAmount > 0) {
      await syncBankAccountBalance(targetWalletId);
    }
  }

  safeRevalidatePath("/despesas");
  safeRevalidatePath("/cartoes");
  if (input.contaBancariaId) {
    safeRevalidatePath("/cartoes/" + input.contaBancariaId);
    safeRevalidatePath("/contas/" + input.contaBancariaId);
  }
  safeRevalidatePath("/dashboard");
  safeRevalidatePath("/contas");
  safeRevalidatePath("/compromissos");
  safeRevalidatePath("/historico-pagamentos");

  return { success: true };
}

export async function undoCommitmentPaymentAction(commitmentId: string) {
  try {
    if (commitmentId.startsWith("invoice-")) {
      const raw = commitmentId.replace("invoice-", "");
      const lastDash = raw.lastIndexOf("-");
      const secondLastDash = raw.lastIndexOf("-", lastDash - 1);
      if (secondLastDash !== -1 && lastDash !== -1) {
        const cardWalletId = raw.substring(0, secondLastDash);
        const month = Number(raw.substring(secondLastDash + 1, lastDash));
        const year = Number(raw.substring(lastDash + 1));
        return await undoCardInvoicePaymentAction(cardWalletId, month, year);
      }
    }

    const userId = await getActiveUserId();

    const tx = await prisma.transaction.findFirst({
      where: { id: commitmentId, wallet: { userId } },
      include: { wallet: true },
    });

    if (!tx) {
      // Se não encontrou no modelo Transaction, pode ser fatura ou já desfeita
      return { success: true };
    }

    const tagStr = (tx.tags || "").toUpperCase();
    const wasCheckingDebit =
      !tagStr.includes("FORMA:SEM_DEBITO") &&
      (
        tagStr.includes("FORMA:SALDO_CONTA") ||
        tagStr.includes("FORMA:DEBITO_AUTOMATICO") ||
        tagStr.includes("FORMA:PIX") ||
        (tx.wallet && tx.wallet.walletType !== "CREDIT_CARD" && tx.status === "COMPLETED")
      );

    let refundedWalletId: string | null = null;
    let refundedAmount: number = 0;

    let cleanDesc = tx.description;
    if (cleanDesc.startsWith("Pagamento Boleto: ")) cleanDesc = cleanDesc.replace("Pagamento Boleto: ", "");
    if (cleanDesc.startsWith("Pagamento: ")) cleanDesc = cleanDesc.replace("Pagamento: ", "");

    const cleanTags = (tx.tags || "")
      .replace(/#pago/g, "")
      .replace(/FORMA:[A-Z_]+/g, "")
      .replace(/origDesc:[^ ]+/g, "")
      .trim();

    await prisma.transaction.update({
      where: { id: tx.id },
      data: {
        description: cleanDesc,
        status: "PENDING",
        paymentDate: null,
        tags: cleanTags || "#compromisso",
      },
    });

    // Sincroniza o saldo definitivo após reverter o pagamento
    if (wasCheckingDebit && tx.walletId) {
      try {
        await syncBankAccountBalance(tx.walletId);
        refundedWalletId = tx.walletId;
        refundedAmount = Number(tx.amount || 0);
      } catch (err) {
        console.warn("Aviso ao estornar saldo de conta bancária:", err);
      }
    }

    safeRevalidatePath("/despesas");
    safeRevalidatePath("/cartoes");
    if (tx.walletId) {
      safeRevalidatePath("/cartoes/" + tx.walletId);
      safeRevalidatePath("/contas/" + tx.walletId);
    }
    safeRevalidatePath("/dashboard");
    safeRevalidatePath("/contas");
    safeRevalidatePath("/compromissos");
    safeRevalidatePath("/historico-pagamentos");

    return { success: true, refundedWalletId, refundedAmount };
  } catch (error: any) {
    console.error("Erro em undoCommitmentPaymentAction:", error);
    return { success: false, error: error?.message || "Erro ao desfazer pagamento do compromisso." };
  }
}

export async function updateCommitmentAction(input: {
  id: string;
  description: string;
  amount: number;
  dueDate?: string;
  tipo: "BOLETO" | "ASSINATURA";
  recorrencia: "MENSAL" | "UNICO";
  competenceMonth?: number;
  competenceYear?: number;
  walletId?: string;
  categoryName?: string;
}) {
  try {
    if (input.id.startsWith("invoice-")) {
      return {
        success: false,
        error: "Faturas de cartão de crédito são gerenciadas pelo módulo de cartões e não podem ser editadas manualmente aqui.",
      };
    }

    const userId = await getActiveUserId();
    if (!userId) {
      return { success: false, error: "Sessão expirada. Faça login novamente." };
    }

    const tx = await prisma.transaction.findFirst({
      where: {
        id: input.id,
        OR: [{ userId }, { wallet: { userId } }],
      },
    });

    if (!tx) {
      return { success: false, error: "Compromisso não encontrado no banco de dados." };
    }

    const parsedAmount = Number(input.amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      return { success: false, error: "Informe um valor numérico válido." };
    }

    const baseDue = input.dueDate ? parseInputDate(input.dueDate) : (tx.dueDate || tx.date || new Date());
    const isMensal = input.recorrencia === "MENSAL";
    const baseDueMonth = baseDue.getUTCMonth() + 1;
    const baseDueYear = baseDue.getUTCFullYear();
    const compMonth = input.competenceMonth || tx.competenceMonth || baseDueMonth;
    const compYear = input.competenceYear || tx.competenceYear || baseDueYear;
    const compDate = new Date(Date.UTC(compYear, compMonth - 1, 1, 12, 0, 0));

    // Se mês ou ano de competência foi alterado sem dueDate explícito, sincroniza o dueDate para o mês/ano escolhido
    let due = baseDue;
    if (!input.dueDate && (compMonth !== baseDueMonth || compYear !== baseDueYear)) {
      const maxDay = new Date(Date.UTC(compYear, compMonth, 0)).getUTCDate();
      const targetDay = Math.min(baseDue.getUTCDate() || 10, maxDay);
      due = new Date(Date.UTC(compYear, compMonth - 1, targetDay, 12, 0, 0));
    }

    const isPaid = tx.status === "COMPLETED" || tx.status === "PAID";
    // Mantém estritamente a descrição digitada pelo usuário, sem inventar prefixos nem nomes novos
    const newDesc = input.description.trim();

    // Preserva metadados de forma de pagamento caso o compromisso já esteja pago
    const existingFormaMatch = (tx.tags || "").match(/FORMA:[A-Z_]+/i);
    const formaTag = existingFormaMatch ? ` ${existingFormaMatch[0]}` : "";
    const tags =
      "#compromisso #" +
      input.tipo.toLowerCase() +
      " #" +
      input.recorrencia.toLowerCase() +
      (isPaid ? ` #pago${formaTag}` : "");

    const oldWalletId = tx.walletId;
    const targetWalletId = input.walletId || tx.walletId;

    let catId: string | undefined;
    if (input.categoryName?.trim()) {
      let cat = await prisma.category.findFirst({
        where: { name: { equals: input.categoryName.trim(), mode: "insensitive" } },
      });
      if (!cat) {
        cat = await prisma.category.create({
          data: { name: input.categoryName.trim(), color: "#6366F1" },
        });
      }
      catId = cat.id;
    }

    await prisma.transaction.update({
      where: { id: tx.id },
      data: {
        description: newDesc,
        amount: parsedAmount,
        dueDate: due,
        // Se já está pago, preserva a data efetiva do pagamento em vez de sobrescrever pelo vencimento
        date: isPaid ? (tx.paymentDate || tx.date || due) : due,
        competenceMonth: compMonth,
        competenceYear: compYear,
        competenceDate: compDate,
        isRecurring: isMensal,
        recurringDay: due.getUTCDate(),
        installmentGroupId: tx.installmentGroupId || tx.id,
        // Se já está pago, preserva o método real (DEBITO/PIX/etc.) em vez de resetar para BOLETO
        paymentMethod: isPaid ? tx.paymentMethod : (input.tipo === "ASSINATURA" ? "CREDITO" : "BOLETO"),
        ...(input.walletId ? { walletId: input.walletId } : {}),
        ...(catId ? { categoryId: catId } : {}),
        tags,
      },
    });

    // Se o compromisso já foi pago, recalcula o saldo real da conta bancária afetada
    if (isPaid) {
      if (targetWalletId) {
        await syncBankAccountBalance(targetWalletId);
        safeRevalidatePath("/contas/" + targetWalletId);
      }
      if (oldWalletId && oldWalletId !== targetWalletId) {
        await syncBankAccountBalance(oldWalletId);
        safeRevalidatePath("/contas/" + oldWalletId);
      }
    }

    safeRevalidatePath("/despesas");
    safeRevalidatePath("/cartoes");
    safeRevalidatePath("/dashboard");
    safeRevalidatePath("/contas");
    safeRevalidatePath("/compromissos");
    safeRevalidatePath("/historico-pagamentos");

    return { success: true, id: tx.id, amount: parsedAmount };
  } catch (error: any) {
    console.error("Erro em updateCommitmentAction:", error);
    return {
      success: false,
      error: error?.message || "Erro ao atualizar compromisso no banco de dados.",
    };
  }
}

export async function deleteCommitmentAction(commitmentId: string) {
  const userId = await getActiveUserId();

  if (commitmentId.startsWith("invoice-")) {
    const parts = commitmentId.replace("invoice-", "").split("-");
    const yearStr = parts.pop();
    const monthStr = parts.pop();
    const cardId = parts.join("-");
    const month = Number(monthStr);
    const year = Number(yearStr);

    if (cardId && !isNaN(month) && !isNaN(year)) {
      const fromMonth = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0));
      const toMonth = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));

      await prisma.transaction.deleteMany({
        where: {
          wallet: { userId },
          walletId: cardId,
          type: "EXPENSE",
          OR: [
            { competenceMonth: month, competenceYear: year },
            { competenceDate: { gte: fromMonth, lte: toMonth } },
            { purchaseDate: { gte: fromMonth, lte: toMonth } },
            { date: { gte: fromMonth, lte: toMonth } },
          ],
        },
      });

      try {
        await (prisma as any).invoicePayment.deleteMany({
          where: { walletId: cardId, month, year },
        });
      } catch {}

      safeRevalidatePath("/contas");
      safeRevalidatePath("/cartoes");
      safeRevalidatePath("/dashboard");
      return { success: true };
    }

    safeRevalidatePath("/contas");
    return { success: true };
  }

  const tx = await prisma.transaction.findFirst({
    where: { id: commitmentId, wallet: { userId } },
    include: { wallet: true },
  });

  if (!tx) throw new Error("Compromisso não encontrado.");

  const tagStr = (tx.tags || "").toUpperCase();
  const wasCheckingDebit =
    (tagStr.includes("FORMA:SALDO_CONTA") ||
      tagStr.includes("FORMA:DEBITO_AUTOMATICO") ||
      tagStr.includes("FORMA:PIX")) &&
    tx.status === "COMPLETED";

  if (wasCheckingDebit && tx.walletId) {
    await prisma.wallet.update({
      where: { id: tx.walletId },
      data: { currentBalance: { increment: tx.amount } } as any,
    });
    await syncBankAccountBalance(tx.walletId);
    safeRevalidatePath(`/contas/${tx.walletId}`);
  }

  await prisma.transaction.delete({
    where: { id: commitmentId },
  });

  safeRevalidatePath("/despesas");
  safeRevalidatePath("/cartoes");
  safeRevalidatePath("/dashboard");
  safeRevalidatePath("/contas");
  safeRevalidatePath("/compromissos");
  safeRevalidatePath("/historico-pagamentos");

  return { success: true };
}

export async function saveRecurringCommitmentAction(input: {
  id?: string;
  description: string;
  amount: number;
  recurringDay: number;
  tipo: "BOLETO" | "ASSINATURA";
  walletId?: string;
}) {
  const userId = await requireActiveUserId();
  const desc = input.description.trim();
  const amount = Number(input.amount);
  const dueDay = Math.min(31, Math.max(1, Number(input.recurringDay || 10)));
  const tipo = input.tipo || "BOLETO";

  if (!desc || isNaN(amount) || amount <= 0) {
    throw new Error("Preencha descrição e valor válidos.");
  }

  if (input.id) {
    const existing = await prisma.subscription.findFirst({
      where: { id: input.id, userId },
    });
    if (existing) {
      await prisma.subscription.update({
        where: { id: input.id },
        data: {
          name: desc,
          amount,
          dueDay,
          category: tipo,
        },
      });
    } else {
      await prisma.subscription.create({
        data: {
          userId,
          name: desc,
          amount,
          dueDay,
          category: tipo,
        },
      });
    }
  } else {
    // 100% VISUAL: cria apenas na tabela Subscription sem gerar transação financeira e sem alterar saldo
    await prisma.subscription.create({
      data: {
        userId,
        name: desc,
        amount,
        dueDay,
        category: tipo,
      },
    });
  }

  safeRevalidatePath("/dashboard");
  return { success: true };
}

export async function deleteRecurringCommitmentAction(id: string) {
  const userId = await getActiveUserId();

  // 1. Deleta do registro visual em Subscription
  await prisma.subscription.deleteMany({
    where: { id, userId },
  });

  // 2. Fallback de segurança para itens que vieram de Transaction antes da migração:
  // NUNCA deleta a transação bancária do extrato (para não alterar saldos ou extratos)!
  // Apenas remove os marcadores de recorrência.
  try {
    const tx = await prisma.transaction.findFirst({
      where: { id, wallet: { userId } },
    });
    if (tx) {
      let cleanTags = tx.tags || "";
      cleanTags = cleanTags
        .replace(/#recorrente/gi, "")
        .replace(/#mensal/gi, "")
        .replace(/#assinatura/gi, "")
        .trim();

      await prisma.transaction.update({
        where: { id },
        data: {
          isRecurring: false,
          tags: cleanTags || null,
          source: tx.source === "COMMITMENT" ? "MANUAL" : tx.source,
        },
      });
    }
  } catch (err) {}

  safeRevalidatePath("/dashboard");
  return { success: true };
}

export async function getRecurringCommitmentsAction(providedUserId?: string) {
  const userId = providedUserId || (await getActiveUserId());

  // Consulta puramente visual na tabela Subscription (zero acoplamento com saldos bancários)
  const subs = await prisma.subscription.findMany({
    where: { userId },
    orderBy: { dueDay: "asc" },
  });

  const items = subs.map((s) => {
    const tipo = (s.category === "ASSINATURA" ? "ASSINATURA" : "BOLETO") as "BOLETO" | "ASSINATURA";
    return {
      id: s.id,
      description: s.name,
      rawDescription: s.name,
      amount: Number(s.amount),
      recurringDay: s.dueDay,
      tipo,
      icon: getExpenseEmoji(s.name, tipo),
    };
  });

  const totalMonthly = items.reduce((acc, it) => acc + (Number(it.amount) || 0), 0);

  return {
    totalMonthly: Math.round(totalMonthly * 100) / 100,
    items,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// ⚡ ACTION UNIFICADA DO DASHBOARD — resolve userId 1x e executa tudo em paralelo
// Substitui as 3 chamadas separadas (getDashboardOverviewData + getWalletsAction
// + getMonthlyCashFlowRollForwardAction) por 1 única requisição HTTP à Vercel,
// eliminando 2 round-trips de rede e as chamadas duplicadas a getActiveUserId().
// ─────────────────────────────────────────────────────────────────────────────
export async function getDashboardBundleAction(
  year: number,
  month?: number | null,
  tag?: string | null
): Promise<{
  overview: Awaited<ReturnType<typeof getDashboardOverviewData>>;
  wallets: Awaited<ReturnType<typeof getWalletsAction>>;
  cashFlow: MonthlyCashFlowRollForwardResult;
}> {
  const t0 = Date.now();
  try {
    const userId = await getActiveUserId();

    // ⚡ 1 ÚNICO ROUND-TRIP PARALELO AO BANCO DE DADOS:
    // Carrega todas as entidades fundamentais de uma só vez, eliminando 25+ round-trips lentos
    const [wallets, transactions, paidInvoices, goals] = await Promise.all([
      prisma.wallet.findMany({
        where: { userId },
        orderBy: { title: "asc" },
      }),
      prisma.transaction.findMany({
        where: {
          wallet: { userId },
          deletedAt: null,
          ...(tag ? { tags: { contains: tag, mode: "insensitive" } } : {}),
        },
        include: {
          category: true,
          wallet: {
            select: {
              id: true,
              title: true,
              walletType: true,
              initialBalance: true,
              currentBalance: true,
              creditLimit: true,
              bankName: true,
              diaFechamento: true,
              vencimento: true,
            },
          },
        },
        orderBy: { date: "desc" },
      }),
      prisma.invoicePayment.findMany({
        where: { wallet: { userId } },
      }),
      getGoals(userId),
    ]);

    const tDb = Date.now() - t0;
    const preloaded = { userId, wallets, transactions, paidInvoices, goals };

    const [overview, walletsResult, cashFlow] = await Promise.all([
      getDashboardOverviewData(year, month, tag, preloaded).catch(() => ({
        totalRealBalance: 0,
        totalReceitas: 0,
        totalIncomes: 0,
        totalCreditExpenses: 0,
        totalDebitExpenses: 0,
        totalGastos: 0,
        balanco: 0,
        metasGlobaisPct: 0,
        cards: [],
        goals: [],
        categoryBreakdown: [],
        paymentMethodBreakdown: [],
        monthlyHistory: [],
        upcomingBills: [],
        realExpenses: 0,
        pendingExpenses: 0,
        paidExpenses: 0,
        totalExpenses: 0,
        realIncomes: 0,
        pendingIncomes: 0,
        receivedIncomes: 0,
        currentBalance: 0,
        predictedBalance: 0,
        periodCashFlow: 0,
        categoryExpenses: [],
        dailySpending: [],
        creditLimitUsed: 0,
        creditLimitTotal: 0,
        recentTransactions: [],
        activeGoals: [],
        upcomingInvoices: [],
        pendingCommitments: [],
        despesasPendentes: [],
        receitasPrevistasMes: 0,
        receitasPendentesMes: 0,
        receitasMesAtual: 0,
        investmentsSummary: { totalPatrimony: 0, totalInvested: 0, totalProfit: 0, profitPercentage: 0, allocation: [] },
      } as any)),
      getWalletsAction(wallets, transactions).catch(() => []),
      getMonthlyCashFlowRollForwardAction(month, year, wallets, transactions).catch(() => ({
        curMonth: new Date().getMonth() + 1,
        curYear: new Date().getFullYear(),
        targetMonth: month || (new Date().getMonth() + 1),
        targetYear: year,
        isCurrentMonth: true,
        isFutureMonth: false,
        isPastMonth: false,
        isAnnualView: !month,
        saldoAtualContas: 0,
        saldoHerdado: 0,
        saldoPrevisto: 0,
        receitasMes: 0,
        receitasPendentes: 0,
        receitasRealizadas: 0,
        faturasMes: 0,
        faturasPendentes: 0,
        faturasPagas: 0,
        boletosMes: 0,
        boletosPendentes: 0,
        boletosPagos: 0,
        totalDespesasMes: 0,
        sobraMes: 0,
      } as any)),
    ]);

    const total = Date.now() - t0;
    console.log(`[PERF] getDashboardBundleAction: ${total}ms (db: ${tDb}ms, compute: ${total - tDb}ms, txCount: ${transactions.length})`);

    return { overview, wallets: walletsResult || [], cashFlow };
  } catch (err) {
    console.error("Erro crítico em getDashboardBundleAction:", err);
    const now = new Date();
    return {
      overview: {
        totalRealBalance: 0,
        totalReceitas: 0,
        totalIncomes: 0,
        totalCreditExpenses: 0,
        totalDebitExpenses: 0,
        totalGastos: 0,
        balanco: 0,
        metasGlobaisPct: 0,
        cards: [],
        goals: [],
        categoryBreakdown: [],
        paymentMethodBreakdown: [],
        monthlyHistory: [],
        upcomingBills: [],
        realExpenses: 0,
        pendingExpenses: 0,
        paidExpenses: 0,
        totalExpenses: 0,
        realIncomes: 0,
        pendingIncomes: 0,
        receivedIncomes: 0,
        currentBalance: 0,
        predictedBalance: 0,
        periodCashFlow: 0,
        categoryExpenses: [],
        dailySpending: [],
        creditLimitUsed: 0,
        creditLimitTotal: 0,
        recentTransactions: [],
        activeGoals: [],
        upcomingInvoices: [],
        receitasPrevistasMes: 0,
        receitasPendentesMes: 0,
        receitasMesAtual: 0,
        investmentsSummary: { totalPatrimony: 0, totalInvested: 0, totalProfit: 0, profitPercentage: 0, allocation: [] },
      } as any,
      wallets: [],
      cashFlow: {
        curMonth: now.getMonth() + 1,
        curYear: now.getFullYear(),
        targetMonth: month,
        targetYear: year,
        isCurrentMonth: true,
        isFutureMonth: false,
        isPastMonth: false,
        isAnnualView: false,
        saldoAtualContas: 0,
        saldoHerdado: 0,
        saldoPrevisto: 0,
        receitasMes: 0,
        receitasPendentes: 0,
        receitasRealizadas: 0,
        faturasMes: 0,
        faturasPendentes: 0,
        faturasPagas: 0,
        boletosMes: 0,
        boletosPendentes: 0,
        boletosPagos: 0,
        totalDespesasMes: 0,
        sobraMes: 0,
      } as any,
    };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// ⚡ ACTION UNIFICADA DA PÁGINA DESPESAS/COMPROMISSOS
// Substitui as 10 chamadas separadas por 1 única requisição HTTP à Vercel,
// com pré-carregamento compartilhado em lote.
// ─────────────────────────────────────────────────────────────────────────────
export async function getDespesasBundleAction(
  month: number | null | string,
  year: number
): Promise<{
  cards: Awaited<ReturnType<typeof getAllCardsOverview>>;
  paidInvoices: Awaited<ReturnType<typeof getPaidInvoicesAction>>;
  realRevenue: Awaited<ReturnType<typeof getRealRevenueAction>>;
  pendingExpenses: Awaited<ReturnType<typeof getPendingExpensesAction>>;
  paidExpenses: Awaited<ReturnType<typeof getPaidExpensesAction>>;
  recurringExpenses: Awaited<ReturnType<typeof getRecurringExpensesAction>>;
  windowBills: Awaited<ReturnType<typeof getUpcomingBillsWindowAction>>;
  pendingRevenues: Awaited<ReturnType<typeof getPendingRevenuesAction>>;
  commitments: Awaited<ReturnType<typeof getMonthlyCommitmentsAction>>;
  cashFlow: MonthlyCashFlowRollForwardResult;
}> {
  const t0 = Date.now();
  try {
    const userId = await getActiveUserId();

    // ⚡ 1 ÚNICO ROUND-TRIP PARALELO AO BANCO DE DADOS:
    // Carrega todas as carteiras, transações e faturas pagas de uma só vez
    const [wallets, transactions, paidInvoices] = await Promise.all([
      prisma.wallet.findMany({
        where: { userId },
        orderBy: { title: "asc" },
      }),
      prisma.transaction.findMany({
        where: { wallet: { userId }, deletedAt: null },
        include: {
          category: {
            select: { id: true, name: true, color: true },
          },
          wallet: true,
        },
        orderBy: { date: "asc" },
      }),
      (prisma as any).invoicePayment.findMany({
        where: { wallet: { userId } },
      }),
    ]);

    const tDb = Date.now() - t0;
    const preloaded = { userId, wallets, transactions, paidInvoices };

    // ⚡ TODOS OS 9 CÁLCULOS EXECUTADOS 100% EM MEMÓRIA (0ms I/O adicional ao banco)
    const [
      cards, paidInvoicesList, realRevenue, pendingExpenses, paidExpenses,
      recurringExpenses, windowBills, commitments, cashFlow,
    ] = await Promise.all([
      getAllCardsOverview(month, year, preloaded).catch(() => []),
      getPaidInvoicesAction(month, year, { wallets, paidInvoices }).catch(() => []),
      getRealRevenueAction(month, year, transactions).catch(() => ({ total: 0, items: [], byCategory: [] } as any)),
      getPendingExpensesAction(month, year, transactions, wallets).catch(() => ({ total: 0, count: 0, items: [], byCategory: [] } as any)),
      getPaidExpensesAction(month, year, transactions).catch(() => ({ total: 0, count: 0, items: [] } as any)),
      getRecurringExpensesAction(month, year, transactions).catch(() => ({ total: 0, count: 0, items: [] } as any)),
      getUpcomingBillsWindowAction(month, year, preloaded).catch(() => ({
        pendingBills: [],
        paidBills: [],
        upcomingCardInvoices: [],
        paidCardInvoices: [],
        receitasPendentesDoMes: 0,
        pendingRevenues: [],
        totals: { totalPendente: 0, totalPago: 0, receitasPendentes: 0, totalGeral: 0, pctGeralPago: 0 },
      } as any)),
      getMonthlyCommitmentsAction(month, year, { wallets, transactions }).catch(() => ({
        contasPagar: [],
        cartoesCredito: [],
        contasBancarias: [],
        totais: { totalContasPagar: 0, totalFaturas: 0, totalGeral: 0, totalPago: 0, totalPendente: 0 },
      } as any)),
      getMonthlyCashFlowRollForwardAction(month, year, wallets, transactions).catch(() => ({
        curMonth: new Date().getMonth() + 1,
        curYear: new Date().getFullYear(),
        targetMonth: typeof month === "number" ? month : new Date().getMonth() + 1,
        targetYear: year,
        isCurrentMonth: true,
        isFutureMonth: false,
        isPastMonth: false,
        isAnnualView: false,
        saldoAtualContas: 0,
        saldoHerdado: 0,
        saldoPrevisto: 0,
        receitasMes: 0,
        receitasPendentes: 0,
        receitasRealizadas: 0,
        faturasMes: 0,
        faturasPendentes: 0,
        faturasPagas: 0,
        boletosMes: 0,
        boletosPendentes: 0,
        boletosPagos: 0,
        totalDespesasMes: 0,
        sobraMes: 0,
      } as any)),
    ]);

    const pendingRevenues = {
      items: windowBills?.pendingRevenues || [],
      total: windowBills?.receitasPendentesDoMes || 0,
    };

    const total = Date.now() - t0;
    console.log(`[PERF] getDespesasBundleAction: ${total}ms (db: ${tDb}ms, compute: ${total - tDb}ms, txCount: ${transactions.length})`);

    return {
      cards: cards || [],
      paidInvoices: paidInvoicesList || [],
      realRevenue,
      pendingExpenses,
      paidExpenses,
      recurringExpenses,
      windowBills,
      pendingRevenues,
      commitments,
      cashFlow,
    };
  } catch (error) {
    console.error("Erro crítico em getDespesasBundleAction:", error);
    const now = new Date();
    return {
      cards: [],
      paidInvoices: [],
      realRevenue: { total: 0, items: [], byCategory: [] } as any,
      pendingExpenses: { total: 0, count: 0, items: [], byCategory: [] } as any,
      paidExpenses: { total: 0, count: 0, items: [] } as any,
      recurringExpenses: { total: 0, count: 0, items: [] } as any,
      windowBills: {
        pendingBills: [],
        paidBills: [],
        upcomingCardInvoices: [],
        paidCardInvoices: [],
        receitasPendentesDoMes: 0,
        pendingRevenues: [],
        totals: { totalPendente: 0, totalPago: 0, receitasPendentes: 0, totalGeral: 0, pctGeralPago: 0 },
      } as any,
      pendingRevenues: { items: [], total: 0 },
      commitments: {
        contasPagar: [],
        cartoesCredito: [],
        contasBancarias: [],
        totais: { totalContasPagar: 0, totalFaturas: 0, totalGeral: 0, totalPago: 0, totalPendente: 0 },
      } as any,
      cashFlow: {
        curMonth: now.getMonth() + 1,
        curYear: now.getFullYear(),
        targetMonth: typeof month === "number" ? month : now.getMonth() + 1,
        targetYear: year || now.getFullYear(),
        isCurrentMonth: true,
        isFutureMonth: false,
        isPastMonth: false,
        isAnnualView: false,
        saldoAtualContas: 0,
        saldoHerdado: 0,
        saldoPrevisto: 0,
        receitasMes: 0,
        receitasPendentes: 0,
        receitasRealizadas: 0,
        faturasMes: 0,
        faturasPendentes: 0,
        faturasPagas: 0,
        boletosMes: 0,
        boletosPendentes: 0,
        boletosPagos: 0,
        totalDespesasMes: 0,
        sobraMes: 0,
      } as any,
    };
  }
}

export async function getCreditCardsPageDataAction(
  month: number | null | string,
  year: number = 2026
) {
  const userId = await getActiveUserId();
  const isAnnualView = !month || month === "ALL" || month === "0" || Number.isNaN(Number(month));
  const numMonth = !isAnnualView ? Number(month) : null;

  const creditWallets = await prisma.wallet.findMany({
    where: {
      userId,
      walletType: "CREDIT_CARD",
    },
    orderBy: { title: "asc" },
  });

  if (creditWallets.length === 0) {
    return {
      cards: [],
      transactions: [],
      totals: { totalLimit: 0, totalAvailable: 0, totalInvoices: 0 },
    };
  }

  const walletIds = creditWallets.map((w) => w.id);
  const allCards = await getAllCardsOverview(month, year);
  const cards = allCards.filter((c) => c.walletType === "CREDIT_CARD");

  const cardMap = new Map<string, { diaFechamento: number; vencimento: number }>();
  creditWallets.forEach((w) => {
    cardMap.set(w.id, {
      diaFechamento: (w as any).diaFechamento ?? 1,
      vencimento: w.vencimento ?? 10,
    });
  });

  const txs = await prisma.transaction.findMany({
    where: {
      walletId: { in: walletIds },
      wallet: { userId },
      type: "EXPENSE",
      deletedAt: null,
      source: { not: "RECURRING_PROJECTION" },
    },
    include: {
      category: { select: { id: true, name: true, color: true } },
      wallet: { select: { id: true, title: true, bankName: true, diaFechamento: true, vencimento: true } },
    },
    orderBy: [
      { date: "desc" },
      { purchaseDate: "desc" },
    ],
  });

  const filteredTxs = isAnnualView || !numMonth
    ? txs.filter((t) => {
        const cardDef = cardMap.get(t.walletId);
        return getTransactionCompetence(t, cardDef?.diaFechamento ?? 1, cardDef?.vencimento ?? 10).year === year;
      })
    : txs.filter((t) => {
        const cardDef = cardMap.get(t.walletId);
        const closing = cardDef?.diaFechamento ?? 1;
        const due = cardDef?.vencimento ?? 10;
        return isTransactionInInvoice(t, numMonth, year, closing, due);
      });

  const transactions = filteredTxs.map((t) => {
    const isEstorno = isTransactionEstorno(t);
    return {
      id: t.id,
      description: t.description || "Compra no Cartão",
      amount: Number(t.amount || 0),
      date: safeIsoDate(t.date),
      purchaseDate: safeIsoDate(t.purchaseDate || t.date),
      competenceDate: safeIsoDate(t.competenceDate || t.date),
      status: t.status || "COMPLETED",
      category: t.category?.name || "Outros",
      categoryColor: t.category?.color || "#6366f1",
      walletId: t.walletId,
      walletName: t.wallet?.title || t.wallet?.bankName || "Cartão",
      installmentsCount: t.installmentsCount || undefined,
      currentInstallment: (t as any).currentInstallment || undefined,
      installmentGroupId: (t as any).installmentGroupId || undefined,
      isRecurring: Boolean((t as any).isRecurring),
      tags: (t as any).tags || undefined,
      paymentMethod: (t as any).paymentMethod || "CREDITO",
      source: (t as any).source,
      isEstorno,
      tipo: isEstorno ? "ESTORNO" : "DESPESA",
    };
  });

  const totalLimit = cards.reduce((s, c) => s + (c.limitTotal || 0), 0);
  const totalAvailable = cards.reduce((s, c) => s + ((c.limitTotal || 0) - (c.limitUsed || 0)), 0);
  const totalInvoices = cards.reduce((s, c) => s + (c.faturaAtual || 0), 0);

  return {
    cards,
    transactions,
    totals: {
      totalLimit,
      totalAvailable,
      totalInvoices,
    },
  };
}

export async function getBankAccountsPageDataAction(year: number = 2026) {
  const userId = await getActiveUserId();

  const wallets = await prisma.wallet.findMany({
    where: {
      userId,
      walletType: { in: ["CONTA_CORRENTE", "DEBITO", "CONTA"] },
    },
    orderBy: { title: "asc" },
  });

  if (wallets.length === 0) {
    return {
      accounts: [],
      transactions: [],
      totals: { totalRealBalance: 0, totalIncomeYear: 0, totalDebitExpenseYear: 0 },
    };
  }

  const walletIds = wallets.map((w) => w.id);
  const from = new Date(Date.UTC(year, 0, 1, 0, 0, 0));
  const to = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));

  const txs = await prisma.transaction.findMany({
    where: {
      walletId: { in: walletIds },
      wallet: { userId },
      deletedAt: null,
      source: { not: "RECURRING_PROJECTION" },
      AND: [
        {
          OR: [
            { paymentDate: { gte: from, lte: to } },
            { date: { gte: from, lte: to } },
            { competenceDate: { gte: from, lte: to } },
            { competenceYear: year },
          ],
        },
      ],
    },
    include: {
      category: { select: { id: true, name: true, color: true } },
      wallet: { select: { id: true, title: true, bankName: true } },
    },
    orderBy: [
      { date: "desc" },
      { paymentDate: "desc" },
    ],
  });

  const now = new Date();
  const accounts = await Promise.all(
    wallets.map(async (w) => {
      const bInfo = await calculateAccountBalance(w.id, now.getUTCMonth() + 1, now.getUTCFullYear());
      const accountTxs = txs.filter((t) => t.walletId === w.id);
      const entradasAno = accountTxs
        .filter((t) => t.type === "INCOME")
        .reduce((s, t) => s + Number(t.amount || 0), 0);
      const saidasAno = accountTxs
        .filter((t) => t.type === "EXPENSE")
        .reduce((s, t) => s + Number(t.amount || 0), 0);

      const bal = Number(w.currentBalance ?? bInfo.currentRealBalance ?? 0);
      return {
        id: w.id,
        title: w.title,
        bankName: w.bankName || w.title,
        walletType: w.walletType,
        balance: bal,
        saldoAtual: bal,
        entradasAno,
        saidasAno,
        balancoAno: entradasAno - saidasAno,
        movimentacoesCount: accountTxs.length,
      };
    })
  );

  const transactions = txs.map((t) => ({
    id: t.id,
    description: t.description || "Movimentação Bancária",
    amount: Number(t.amount || 0),
    type: t.type as "INCOME" | "EXPENSE",
    date: safeIsoDate(t.date),
    purchaseDate: safeIsoDate(t.purchaseDate || t.date),
    paymentDate: safeIsoDate(t.paymentDate || t.date),
    dueDate: safeIsoDate(t.dueDate || t.date),
    competenceDate: safeIsoDate(t.competenceDate || t.date),
    status: t.status || "COMPLETED",
    category: t.category?.name || (t.type === "INCOME" ? "Entrada" : "Saída"),
    categoryColor: t.category?.color || (t.type === "INCOME" ? "#10B981" : "#EF4444"),
    walletId: t.walletId,
    walletName: t.wallet?.title || t.wallet?.bankName || "Conta",
    tags: (t as any).tags || undefined,
    paymentMethod: (t as any).paymentMethod || (t.type === "INCOME" ? "PIX" : "DEBITO"),
  }));

  const totalRealBalance = accounts.reduce((s, a) => s + (a.saldoAtual || 0), 0);
  const totalIncomeYear = accounts.reduce((s, a) => s + (a.entradasAno || 0), 0);
  const totalDebitExpenseYear = accounts.reduce((s, a) => s + (a.saidasAno || 0), 0);

  return {
    accounts,
    transactions,
    totals: {
      totalRealBalance,
      totalIncomeYear,
      totalDebitExpenseYear,
    },
  };
}

export async function getGestaoCaixaPageDataAction(year: number = 2026) {
  try {
    const userId = await getActiveUserId();
    if (!userId) {
      return {
        accounts: [],
        realizedTransactions: [],
        pendingCommitments: [],
        allCommitments: [],
        contasBancarias: [],
        cartoesCredito: [],
        totals: {
          totalRealBalance: 0,
          totalReceitasAno: 0,
          totalRealizedIncome: 0,
          totalPendingIncome: 0,
          receitasParaProjecao: 0,
          totalPendentesAno: 0,
          saldoProjetado: 0,
          pendingCount: 0,
          realizedCount: 0,
        },
      };
    }

    const wallets = await prisma.wallet.findMany({
      where: {
        userId,
        walletType: { in: ["CONTA_CORRENTE", "Conta Corrente", "DEBITO", "CONTA", "POUPANCA", "CARTEIRA"] },
      },
      include: {
        user: { select: { name: true, email: true } },
      },
      orderBy: { title: "asc" },
    });

    const cardWallets = await prisma.wallet.findMany({
      where: {
        userId,
        walletType: { in: ["CREDIT_CARD", "CARTAO_CREDITO", "CARTAO"] },
      },
      orderBy: { title: "asc" },
    });

    const now = new Date();
    const from = new Date(Date.UTC(year, 0, 1, 0, 0, 0));
    const to = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));
    const walletIds = wallets.map((w) => w.id);

    // 1. Transações do ano nas contas correntes/débito para apuração dos subtotais da conta
    const allYearAccountTxs = walletIds.length > 0
      ? await prisma.transaction.findMany({
          where: {
            walletId: { in: walletIds },
            wallet: { userId },
            deletedAt: null,
            source: { not: "RECURRING_PROJECTION" },
            OR: [
              { competenceYear: year },
              { date: { gte: from, lte: to } },
              { paymentDate: { gte: from, lte: to } },
              { competenceDate: { gte: from, lte: to } },
            ],
          },
          include: {
            category: { select: { id: true, name: true, color: true } },
            wallet: { select: { id: true, title: true, bankName: true } },
          },
          orderBy: [{ date: "desc" }, { paymentDate: "desc" }],
        })
      : [];

    // Contas Bancárias & Saldos Reais com subtotais anuais da conta específica
    const accounts = await Promise.all(
      wallets.map(async (w) => {
        const bInfo = await calculateAccountBalance(w.id, now.getUTCMonth() + 1, now.getUTCFullYear());
        const accountTxs = allYearAccountTxs.filter((t) => t.walletId === w.id);
        const entradasAno = accountTxs
          .filter((t) => t.type === "INCOME")
          .reduce((s, t) => s + Number(t.amount || 0), 0);
        const saidasAno = accountTxs
          .filter((t) => t.type === "EXPENSE")
          .reduce((s, t) => s + Number(t.amount || 0), 0);
        const balancoAno = entradasAno - saidasAno;

        const rawBal = bInfo.currentRealBalance != null
          ? (Number(bInfo.currentRealBalance) === 0 ? 0 : Number(bInfo.currentRealBalance))
          : Number(w.currentBalance || 0);

        return {
          id: w.id,
          title: w.title,
          bankName: w.bankName || w.title,
          walletType: w.walletType,
          holder: w.holder || w.user?.name || "Titular",
          balance: rawBal,
          saldoAtual: rawBal,
          entradasAno,
          saidasAno,
          balancoAno,
          movimentacoesCount: accountTxs.length,
        };
      })
    );

    const totalRealBalance = accounts.reduce((s, a) => s + (a.saldoAtual || 0), 0);

    // 2. Extrato da Conta: Estritamente movimentações que já aconteceram (status != PENDING, data <= hoje)
    const realizedTxs = walletIds.length > 0
      ? await prisma.transaction.findMany({
          where: {
            walletId: { in: walletIds },
            wallet: { userId },
            deletedAt: null,
            source: { not: "RECURRING_PROJECTION" },
            status: { not: "PENDING" },
            date: { lte: now, gte: from },
          },
          include: {
            category: { select: { id: true, name: true, color: true } },
            wallet: { select: { id: true, title: true, bankName: true } },
          },
          orderBy: [{ date: "desc" }, { paymentDate: "desc" }],
        })
      : [];

    const realizedTransactions = realizedTxs.map((t) => ({
      id: t.id,
      description: t.description || "Movimentação Bancária",
      amount: Number(t.amount || 0),
      type: t.type as "INCOME" | "EXPENSE",
      date: safeIsoDate(t.date),
      paymentDate: safeIsoDate(t.paymentDate || t.date),
      status: t.status || "COMPLETED",
      category: t.category?.name || (t.type === "INCOME" ? "Entrada" : "Saída"),
      categoryColor: t.category?.color || (t.type === "INCOME" ? "#10B981" : "#EF4444"),
      walletId: t.walletId,
      walletName: t.wallet?.title || t.wallet?.bankName || "Conta",
      paymentMethod: (t as any).paymentMethod || (t.type === "INCOME" ? "PIX" : "DEBITO"),
      tags: (t as any).tags || undefined,
      notes: (t as any).tags?.includes("#OBS:")
        ? (t as any).tags.split("#OBS:")[1]?.trim()
        : undefined,
      source: (t as any).source,
      isBatchWeekly: Boolean(
        (t as any).source === "BATCH_WEEKLY" ||
        (t as any).tags?.includes("FECHAMENTO_SEMANAL") ||
        (t.description || "").includes("[Semanal]")
      ),
    }));

    // 3. Receitas do Ano / Receitas Previstas no período
    const allYearIncomes = await prisma.transaction.findMany({
      where: {
        wallet: {
          userId,
          walletType: { notIn: ["TICKET", "BENEFICIO", "BENEFÍCIO", "CREDIT_CARD"] },
        },
        type: "INCOME",
        deletedAt: null,
        source: { not: "RECURRING_PROJECTION" },
        OR: [
          { competenceYear: year },
          { date: { gte: from, lte: to } },
          { paymentDate: { gte: from, lte: to } },
          { competenceDate: { gte: from, lte: to } },
        ],
      },
      include: {
        category: { select: { id: true, name: true, color: true } },
        wallet: { select: { id: true, title: true, bankName: true } },
      },
    });

    const totalRealizedIncome = allYearIncomes
      .filter((t) => t.status === "COMPLETED" || t.status === "PAID")
      .reduce((sum, t) => sum + Number(t.amount || 0), 0);

    const totalPendingIncome = allYearIncomes
      .filter((t) => t.status !== "COMPLETED" && t.status !== "PAID")
      .reduce((sum, t) => sum + Number(t.amount || 0), 0);

    const totalReceitasAno = totalRealizedIncome + totalPendingIncome;

    // 4. Agenda de Contas a Pagar: Compromissos do ano selecionado (pendentes e pagos)
    const commitmentsResult = await getMonthlyCommitmentsAction("ALL", year);
    const allCommitments = commitmentsResult.items || [];
    const pendingCommitments = allCommitments.filter(
      (item: any) => item.status === "PENDING"
    );

    const totalPendentesAno = pendingCommitments.reduce(
      (sum: number, it: any) => sum + Number(it.amount || 0),
      0
    );

    // 5. Ajuste no Saldo Projetado:
    // Saldo Projetado = Saldo Real + Receitas Previstas (a receber / ano) - Despesas Pendentes (a pagar)
    const receitasParaProjecao = totalPendingIncome > 0 ? totalPendingIncome : totalReceitasAno;
    const saldoProjetado = totalRealBalance + receitasParaProjecao - totalPendentesAno;

    return {
      accounts,
      realizedTransactions,
      pendingCommitments,
      allCommitments,
      contasBancarias: accounts.map((a) => ({
        id: a.id,
        banco: a.bankName || a.title,
        balance: a.balance ?? a.saldoAtual,
        saldoAtual: a.saldoAtual,
        holder: a.holder,
      })),
      cartoesCredito: cardWallets.map((c) => ({
        id: c.id,
        banco: c.bankName || c.title,
        title: c.title,
        bankName: c.bankName || c.title,
        limiteTotal: Number(c.creditLimit || 0),
        saldoAtual: Number(c.currentBalance || 0),
        faturaAtual: Number(c.currentBalance || 0),
        vencimento: c.vencimento || 10,
        diaFechamento: c.diaFechamento || 1,
        holder: c.holder,
        walletType: c.walletType,
      })),
      totals: {
        totalRealBalance,
        totalReceitasAno,
        totalRealizedIncome,
        totalPendingIncome,
        receitasParaProjecao,
        totalPendentesAno,
        saldoProjetado,
        pendingCount: pendingCommitments.length,
        realizedCount: realizedTransactions.length,
      },
    };
  } catch (err) {
    console.error("Erro crítico em getGestaoCaixaPageDataAction:", err);
    return {
      accounts: [],
      realizedTransactions: [],
      pendingCommitments: [],
      allCommitments: [],
      contasBancarias: [],
      cartoesCredito: [],
      totals: {
        totalRealBalance: 0,
        totalReceitasAno: 0,
        totalRealizedIncome: 0,
        totalPendingIncome: 0,
        receitasParaProjecao: 0,
        totalPendentesAno: 0,
        saldoProjetado: 0,
        pendingCount: 0,
        realizedCount: 0,
      },
    };
  }
}

export async function duplicateCommitmentToNextMonthAction(commitmentId: string) {
  if (commitmentId.startsWith("invoice-")) {
    throw new Error("Faturas de cartão de crédito são geradas automaticamente e não podem ser duplicadas manualmente.");
  }

  const userId = await requireActiveUserId();

  const orig = await prisma.transaction.findFirst({
    where: {
      id: commitmentId,
      wallet: { userId },
    },
    include: {
      wallet: true,
      category: true,
    },
  });

  if (!orig) {
    throw new Error("Compromisso não encontrado.");
  }

  // 1. Data de Vencimento base
  const origDue = orig.dueDate || orig.date;
  const origDate = new Date(origDue);

  const origYear = origDate.getUTCFullYear();
  const origMonth = origDate.getUTCMonth() + 1; // 1-12
  const origDay = origDate.getUTCDate();

  // Avança exatamente 1 mês
  let nextMonth = origMonth + 1;
  let nextYear = origYear;
  if (nextMonth > 12) {
    nextMonth = 1;
    nextYear += 1;
  }

  // Tratamento de final de mês (ex.: 31 de outubro -> 30 de novembro, 31 de janeiro -> 28/29 de fevereiro)
  const maxDaysInNextMonth = new Date(Date.UTC(nextYear, nextMonth, 0)).getUTCDate();
  const nextDay = Math.min(origDay, maxDaysInNextMonth);

  const nextDueDate = new Date(Date.UTC(nextYear, nextMonth - 1, nextDay, 12, 0, 0));

  // 2. Atualizar competência (+1 mês)
  let nextCompMonth = (orig.competenceMonth || origMonth) + 1;
  let nextCompYear = orig.competenceYear || origYear;
  if (nextCompMonth > 12) {
    nextCompMonth = 1;
    nextCompYear += 1;
  }
  const nextCompDate = new Date(Date.UTC(nextCompYear, nextCompMonth - 1, 1, 12, 0, 0));

  // 3. Limpeza de descrição (remover eventuais prefixos de liquidação)
  let cleanDesc = orig.description || "Compromisso";
  if (cleanDesc.startsWith("Pagamento Boleto: ")) cleanDesc = cleanDesc.replace("Pagamento Boleto: ", "");
  if (cleanDesc.startsWith("Pagamento: ")) cleanDesc = cleanDesc.replace("Pagamento: ", "");

  // 4. Tags
  let tipoTag = "boleto";
  if (orig.paymentMethod === "CREDITO" || orig.tags?.toLowerCase().includes("assinatura")) {
    tipoTag = "assinatura";
  }
  const cleanTags = `#compromisso #${tipoTag} ${orig.isRecurring ? "#mensal" : "#unico"}`;

  // 5. Salvar o novo registro com status SEMPRE PENDENTE
  const duplicated = await prisma.transaction.create({
    data: {
      userId,
      walletId: orig.walletId,
      description: cleanDesc,
      type: "EXPENSE",
      amount: orig.amount,
      date: nextDueDate,
      dueDate: nextDueDate,
      competenceMonth: nextCompMonth,
      competenceYear: nextCompYear,
      competenceDate: nextCompDate,
      status: "PENDING",
      source: "COMMITMENT",
      isRecurring: orig.isRecurring,
      recurringDay: nextDay,
      paymentMethod: orig.paymentMethod || "BOLETO",
      categoryId: orig.categoryId,
      tags: cleanTags,
    },
  });

  safeRevalidatePath("/contas");
  safeRevalidatePath("/despesas");
  safeRevalidatePath("/dashboard");
  safeRevalidatePath("/compromissos");

  const monthNames = [
    "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
    "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
  ];
  const targetMonthName = monthNames[nextCompMonth - 1] || `Mês ${nextCompMonth}`;

  return {
    success: true,
    duplicated: {
      id: duplicated.id,
      description: duplicated.description,
      amount: Number(duplicated.amount),
      dueDate: safeIsoDate(duplicated.dueDate),
      competenceMonth: duplicated.competenceMonth,
      competenceYear: duplicated.competenceYear,
    },
    targetMonthName,
    targetYear: nextCompYear,
    formattedTarget: `${targetMonthName}/${nextCompYear}`,
  };
}

// ─── VALORES A RECEBER / COBRANÇAS PARCELADAS ──────────────────────────

export async function getReceivablesAction() {
  const userId = await getActiveUserId();

  const goals = await prisma.goal.findMany({
    where: {
      userId,
      tipo: "RECEIVABLE",
    },
    include: {
      history: {
        include: {
          wallet: true,
        },
        orderBy: { date: "desc" },
      },
    } as any,
    orderBy: { dataInicio: "desc" }
  });

  return (goals as any[]).map((g: any) => {
    const total = Number(g.objetivo);
    const recebido = Number(g.acumulado);
    const restante = Math.max(0, total - recebido);
    const pct = total > 0 ? Math.min(100, Math.round((recebido / total) * 100)) : 0;

    return {
      id: g.id,
      title: g.title,
      startDate: g.dataInicio ? new Date(g.dataInicio).toISOString().split("T")[0] : "",
      dueDate: g.dataFim ? new Date(g.dataFim).toISOString().split("T")[0] : null,
      totalAmount: total,
      receivedAmount: recebido,
      remainingAmount: restante,
      pct,
      status: g.status, // "ACTIVE" | "COMPLETED"
      completedAt: g.completedAt ? new Date(g.completedAt).toISOString().split("T")[0] : null,
      history: ((g.history as any[]) || []).map((h: any) => ({
        id: h.id,
        date: h.date ? new Date(h.date).toISOString().split("T")[0] : "",
        amount: Number(h.amount),
        walletId: h.walletId,
        walletTitle: h.wallet?.title || "Conta Bancária",
        transactionId: h.transactionId,
      })),
    };
  });
}

export async function createReceivableAction(data: {
  description: string;
  debtor?: string;
  totalAmount: number;
  startDate?: string;
  dueDate?: string;
}) {
  const userId = await getActiveUserId();

  const title = data.debtor && data.debtor.trim()
    ? `${data.description.trim()} • ${data.debtor.trim()}`
    : data.description.trim();

  let start = new Date();
  if (data.startDate) {
    const [y, m, d] = data.startDate.split("-").map(Number);
    start = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  }

  let due = new Date(start);
  due.setFullYear(due.getFullYear() + 1);
  if (data.dueDate) {
    const [y, m, d] = data.dueDate.split("-").map(Number);
    due = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  }

  const created = await prisma.goal.create({
    data: {
      userId,
      title,
      objetivo: data.totalAmount,
      acumulado: 0,
      dataInicio: start,
      dataFim: due,
      tipo: "RECEIVABLE",
      status: "ACTIVE",
      iconName: "HandCoins",
    }
  });

  safeRevalidatePath("/metas");
  safeRevalidatePath("/dashboard");
  return created;
}

export async function receiveReceivableInstallmentAction(data: {
  receivableId: string;
  amount: number;
  date?: string;
  walletId: string;
  notes?: string;
}) {
  const userId = await getActiveUserId();

  const receivable = await prisma.goal.findUnique({
    where: { id: data.receivableId }
  });

  if (!receivable || receivable.userId !== userId) {
    throw new Error("Registro de valor a receber não encontrado.");
  }

  const wallet = await prisma.wallet.findUnique({
    where: { id: data.walletId }
  });

  if (!wallet || wallet.userId !== userId) {
    throw new Error("Conta bancária de destino não encontrada.");
  }

  let paymentDate = new Date();
  if (data.date) {
    const [y, m, d] = data.date.split("-").map(Number);
    paymentDate = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  }

  const historyId = crypto.randomUUID();

  await prisma.$transaction(async (tx) => {
    // 1. Localiza ou cria a categoria "Valores a Receber"
    let category = await tx.category.findFirst({
      where: { name: { equals: "Valores a Receber", mode: "insensitive" } }
    });
    if (!category) {
      category = await tx.category.create({
        data: { name: "Valores a Receber", color: "#10B981" }
      });
    }

    // 2. Cria a transação de entrada real (INCOME) na conta bancária selecionada
    const newTx = await tx.transaction.create({
      data: {
        walletId: data.walletId,
        categoryId: category.id,
        type: "INCOME",
        amount: data.amount,
        date: paymentDate,
        competenceDate: paymentDate,
        description: `Recebimento: ${receivable.title}${data.notes ? ` (${data.notes})` : ""}`,
        status: "COMPLETED",
        tags: "#a-receber #cobranca",
        source: "RECEIVABLE",
        goalId: receivable.id,
        goalContributionId: historyId,
      } as any
    });

    // 3. Injeta automaticamente o valor no saldo real da conta bancária
    await tx.wallet.update({
      where: { id: data.walletId },
      data: {
        currentBalance: { increment: data.amount }
      }
    });

    // 4. Cria o registro no histórico de parcelas
    await tx.goalHistory.create({
      data: {
        id: historyId,
        goalId: receivable.id,
        date: paymentDate,
        amount: data.amount,
        walletId: data.walletId,
        transactionId: newTx.id,
      }
    });

    // 5. Atualiza o saldo restante a receber da dívida
    const newAcumulado = Number(receivable.acumulado) + data.amount;
    const isNowCompleted = newAcumulado >= Number(receivable.objetivo);

    await tx.goal.update({
      where: { id: receivable.id },
      data: {
        acumulado: newAcumulado,
        status: isNowCompleted ? "COMPLETED" : "ACTIVE",
        completedAt: isNowCompleted ? new Date() : null,
      }
    });
  });

  safeRevalidatePath("/metas");
  safeRevalidatePath("/contas");
  safeRevalidatePath("/dashboard");
  safeRevalidatePath("/receitas");
  safeRevalidatePath("/extrato");
  safeRevalidatePath("/");

  return { success: true };
}

export async function deleteReceivableInstallmentAction(historyId: string) {
  const userId = await getActiveUserId();

  const history = await prisma.goalHistory.findUnique({
    where: { id: historyId },
    include: { goal: true }
  });

  if (!history || history.goal.userId !== userId) {
    throw new Error("Parcela não encontrada.");
  }

  const amount = Number(history.amount);

  await prisma.$transaction(async (tx) => {
    // 1. Reverte o saldo na conta bancária e remove a transação vinculada
    if (history.transactionId && history.walletId) {
      await tx.wallet.update({
        where: { id: history.walletId },
        data: {
          currentBalance: { decrement: amount }
        }
      }).catch(() => {});

      await tx.transaction.delete({
        where: { id: history.transactionId }
      }).catch(() => {});
    }

    // 2. Remove o registro do histórico
    await tx.goalHistory.delete({
      where: { id: historyId }
    });

    // 3. Atualiza o acumulado e status da cobrança
    const newAcumulado = Math.max(0, Number(history.goal.acumulado) - amount);
    const isCompleted = newAcumulado >= Number(history.goal.objetivo) && Number(history.goal.objetivo) > 0;

    await tx.goal.update({
      where: { id: history.goalId },
      data: {
        acumulado: newAcumulado,
        status: isCompleted ? "COMPLETED" : "ACTIVE",
        completedAt: isCompleted ? history.goal.completedAt : null,
      }
    });
  });

  safeRevalidatePath("/metas");
  safeRevalidatePath("/contas");
  safeRevalidatePath("/dashboard");
  safeRevalidatePath("/");

  return { success: true };
}

export async function deleteReceivableAction(id: string) {
  const userId = await getActiveUserId();

  const receivable = await prisma.goal.findUnique({
    where: { id },
    include: { history: true }
  });

  if (!receivable || receivable.userId !== userId) {
    throw new Error("Registro não encontrado.");
  }

  await prisma.goal.delete({
    where: { id }
  });

  safeRevalidatePath("/metas");
  safeRevalidatePath("/contas");
  safeRevalidatePath("/dashboard");
  safeRevalidatePath("/");

  return { success: true };
}


