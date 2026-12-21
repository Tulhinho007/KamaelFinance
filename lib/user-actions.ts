"use server";

import { prisma, PRISMA_TX_OPTIONS } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { Prisma } from "@prisma/client";
import crypto from "crypto";
import { sanitizeInputString, validateEmailHygiene } from "@/lib/security-hygiene";
import { hashPassword } from "@/lib/password-crypto";
import { recordAuditLog } from "@/lib/auth-brute-force";
import {
  SESSION_COOKIE_NAME,
  SESSION_COOKIE_OPTIONS,
  signSessionToken,
  verifySessionToken,
} from "@/lib/session-crypto";
import { ensureAccessControlTables } from "@/lib/ensure-access-tables";

export interface UserFilterInput {
  search?: string;
  status?: string;
}

export interface UserInput {
  name: string;
  email: string;
  phone?: string;
  status?: string;
  role?: "MASTER" | "MEMBRO";
  newPassword?: string;
}

async function requireMasterAdmin() {
  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const parsed = verifySessionToken(sessionCookie);
  if (!parsed) {
    throw new Error("Não autorizado: sessão inválida.");
  }
  const masterId = parsed.impersonatedBy?.id || parsed.id;
  const user = await prisma.user.findUnique({
    where: { id: masterId },
    select: { id: true, role: true, status: true, name: true, email: true },
  });
  if (!user || user.role !== "MASTER" || user.status !== "ATIVO") {
    throw new Error("Acesso negado: apenas administradores MASTER podem gerenciar usuários.");
  }
  return user;
}

export async function getUsers(filters?: UserFilterInput) {
  await requireMasterAdmin();

  const where: Prisma.UserWhereInput = {};
  const now = new Date();

  if (filters?.search && filters.search.trim() !== "") {
    const term = sanitizeInputString(filters.search.trim());
    where.OR = [
      { name: { contains: term, mode: "insensitive" } },
      { email: { contains: term, mode: "insensitive" } },
    ];
  }

  if (filters?.status && filters.status !== "TODOS") {
    if (filters.status === "BLOQUEADO") {
      where.lockoutUntil = { gt: now };
    } else {
      where.status = sanitizeInputString(filters.status);
    }
  }

  const users = await prisma.user.findMany({
    where,
    orderBy: { createdAt: "desc" },
  });

  // Busca em 1 única consulta a data do último login de cada usuário
  const userIds = users.map((u) => u.id);
  const lastLoginMap = new Map<string, string>();
  if (userIds.length > 0) {
    try {
      const grouped = await prisma.auditLog.groupBy({
        by: ["userId"],
        where: {
          userId: { in: userIds },
          action: "LOGIN_SUCCESS",
        },
        _max: { createdAt: true },
      });
      for (const row of grouped) {
        if (row.userId && row._max.createdAt) {
          lastLoginMap.set(row.userId, row._max.createdAt.toISOString());
        }
      }
    } catch {
      // Ignora erro transitório na agregação de último acesso
    }
  }

  return users.map((u) => ({
    id: u.id,
    name: u.name || "Sem Nome",
    email: u.email || "",
    phone: u.phone || "",
    status: u.status || "ATIVO",
    role: (u.role === "MASTER" ? "MASTER" : "MEMBRO") as "MASTER" | "MEMBRO",
    isLocked: Boolean(u.lockoutUntil && u.lockoutUntil > now),
    lockoutUntil: u.lockoutUntil ? u.lockoutUntil.toISOString() : null,
    failedAttempts: u.failedAttempts || 0,
    lastLoginAt: lastLoginMap.get(u.id) || null,
    createdAt: u.createdAt.toISOString(),
  }));
}

export async function createUserAction(data: UserInput) {
  try {
    const admin = await requireMasterAdmin();

    // 1. Controller Hygiene Layer
    const emailCheck = validateEmailHygiene(data.email);
    if (!emailCheck.valid) {
      return { success: false, error: emailCheck.error };
    }

    const cleanName = sanitizeInputString(data.name || "");
    if (!cleanName || cleanName.length < 2) {
      return { success: false, error: "Nome completo deve ter no mínimo 2 caracteres." };
    }

    if (data.newPassword && data.newPassword.length < 8) {
      return { success: false, error: "A senha inicial deve ter no mínimo 8 caracteres." };
    }

    const cleanEmail = data.email.toLowerCase().trim();
    const cleanPhone = data.phone ? sanitizeInputString(data.phone) : "";

    const existing = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });
    if (existing) {
      return { success: false, error: "Este e-mail já está cadastrado no sistema." };
    }

    const userRole = data.role === "MASTER" ? "MASTER" : "MEMBRO";

    // Hasha a senha se fornecida pelo administrador (mínimo 8 caracteres)
    const hashedPassword = data.newPassword && data.newPassword.length >= 8
      ? hashPassword(data.newPassword)
      : null;

    const user = await prisma.user.create({
      data: {
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        status: data.status || "ATIVO",
        role: userRole,
        password: hashedPassword,
        tokenVersion: 1,
      },
    });

    // Cria a carteira padrão para o usuário criado pelo MASTER
    await prisma.wallet.create({
      data: {
        userId: user.id,
        title: "Conta Principal",
        walletType: "CONTA_CORRENTE",
        initialBalance: 0,
      },
    });

    await recordAuditLog({
      userId: admin.id,
      action: "USER_CREATED",
      details: `Novo usuário criado (${cleanEmail} · ${userRole}) por ${admin.name || admin.email}.${
        hashedPassword ? " Senha definida." : " Sem senha inicial."
      }`,
    });

    revalidatePath("/usuarios");
    return { success: true, user };
  } catch (error: any) {
    console.error("Erro ao criar usuário:", error);
    return { success: false, error: error.message || "Erro ao criar usuário" };
  }
}

export async function updateUserAction(id: string, data: Partial<UserInput>) {
  try {
    const admin = await requireMasterAdmin();
    const updateData: Prisma.UserUpdateInput = {};

    if (data.name !== undefined) {
      const cleanName = sanitizeInputString(data.name);
      if (!cleanName || cleanName.length < 2) {
        return { success: false, error: "Nome completo é obrigatório." };
      }
      updateData.name = cleanName;
    }

    if (data.email !== undefined) {
      const emailCheck = validateEmailHygiene(data.email);
      if (!emailCheck.valid) {
        return { success: false, error: emailCheck.error };
      }
      const cleanEmail = data.email.toLowerCase().trim();
      const existing = await prisma.user.findFirst({
        where: { email: cleanEmail, NOT: { id } },
      });
      if (existing) {
        return { success: false, error: "Este e-mail já pertence a outro usuário." };
      }
      updateData.email = cleanEmail;
    }

    if (data.phone !== undefined) {
      updateData.phone = sanitizeInputString(data.phone);
    }

    let tokenNeedsBump = false;

    if (data.status !== undefined) {
      const cleanStatus = sanitizeInputString(data.status);
      if (id === admin.id && cleanStatus !== "ATIVO") {
        return { success: false, error: "Você não pode desativar sua própria conta Master." };
      }
      updateData.status = cleanStatus;
      if (cleanStatus === "INATIVO" || cleanStatus === "PENDENTE") {
        tokenNeedsBump = true;
      }
    }

    if (data.role !== undefined) {
      const nextRole = data.role === "MASTER" ? "MASTER" : "MEMBRO";
      if (id === admin.id && nextRole !== "MASTER") {
        return { success: false, error: "Você não pode remover seu próprio cargo de Administrador Master." };
      }
      updateData.role = nextRole;
      tokenNeedsBump = true;
    }

    // Redefinição de senha pelo administrador
    if (data.newPassword) {
      if (data.newPassword.length < 8) {
        return { success: false, error: "A nova senha deve ter no mínimo 8 caracteres." };
      }
      updateData.password = hashPassword(data.newPassword);
      updateData.failedAttempts = 0;
      updateData.lockoutUntil = null;
      tokenNeedsBump = true; // Invalida sessões existentes por segurança
    }

    if (tokenNeedsBump) {
      updateData.tokenVersion = { increment: 1 };
    }

    const user = await prisma.user.update({
      where: { id },
      data: updateData,
    });

    // Se o usuário atualizado for o usuário autenticado da sessão atual, atualiza o tokenVersion no cookie assinado
    try {
      const cookieStore = await cookies();
      const sessionCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value;
      const parsed = verifySessionToken(sessionCookie);
      if (parsed && parsed.id === user.id) {
        parsed.tokenVersion = user.tokenVersion;
        cookieStore.set(SESSION_COOKIE_NAME, signSessionToken(parsed), SESSION_COOKIE_OPTIONS);
      }
    } catch {}

    // Audit Log
    await recordAuditLog({
      userId: user.id,
      action: "USER_UPDATED",
      details: `Usuário atualizado por ${admin.name || admin.email}. Status: ${user.status}, Cargo: ${user.role}${
        data.newPassword ? ". Senha redefinida pelo administrador." : ""
      }`,
    });

    revalidatePath("/usuarios");
    return { success: true, user };
  } catch (error: any) {
    console.error("Erro ao atualizar usuário:", error);
    return { success: false, error: error.message || "Erro ao atualizar usuário" };
  }
}

export async function deleteUserAction(id: string) {
  try {
    const admin = await requireMasterAdmin();
    if (!id || typeof id !== "string") {
      return { success: false, error: "ID de usuário inválido." };
    }

    if (id === admin.id) {
      return { success: false, error: "Você não pode excluir sua própria conta Master." };
    }

    const targetUser = await prisma.user.findUnique({
      where: { id },
      select: { email: true, name: true, role: true },
    });

    if (!targetUser) {
      return { success: false, error: "Usuário não encontrado." };
    }

    if (targetUser.role === "MASTER") {
      return { success: false, error: "Contas com cargo MASTER são protegidas contra exclusão." };
    }

    // Exclusão em cascata dos registros vinculados
    await prisma.$transaction(async (tx) => {
      await tx.transaction.deleteMany({
        where: { wallet: { userId: id } },
      });
      await tx.wallet.deleteMany({
        where: { userId: id },
      });
      await tx.goalHistory.deleteMany({
        where: { goal: { userId: id } },
      });
      await tx.goal.deleteMany({
        where: { userId: id },
      });
      await tx.user.delete({
        where: { id },
      });
    }, PRISMA_TX_OPTIONS);

    // Audit Log
    await recordAuditLog({
      userId: admin.id,
      action: "USER_DELETED",
      details: `Usuário excluído do sistema: ${targetUser.email || id}`,
    });

    revalidatePath("/usuarios");
    return { success: true };
  } catch (error: any) {
    console.error("Erro ao excluir usuário:", error);
    if (error?.code === "P2003") {
      return {
        success: false,
        error: "Não foi possível excluir o usuário pois existem registros vinculados a ele.",
      };
    }
    return {
      success: false,
      error: error?.message || "Erro ao excluir usuário no servidor.",
    };
  }
}

export async function unlockUserAccountAction(id: string) {
  try {
    const admin = await requireMasterAdmin();
    const user = await prisma.user.update({
      where: { id },
      data: { failedAttempts: 0, lockoutUntil: null },
      select: { id: true, email: true },
    });
    await recordAuditLog({
      userId: user.id,
      action: "ACCOUNT_UNLOCKED_BY_ADMIN",
      details: `Conta desbloqueada manualmente pelo administrador ${admin.name || admin.email}.`,
    });
    revalidatePath("/usuarios");
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error?.message || "Erro ao desbloquear conta." };
  }
}

export async function forceLogoutUserAction(id: string) {
  try {
    const admin = await requireMasterAdmin();
    if (id === admin.id) {
      return {
        success: false,
        error: "Para desconectar outros dispositivos da sua própria conta, use Configurações > Perfil e conta.",
      };
    }
    const user = await prisma.user.update({
      where: { id },
      data: { tokenVersion: { increment: 1 } },
      select: { id: true, email: true },
    });
    await recordAuditLog({
      userId: user.id,
      action: "USER_SESSIONS_REVOKED_BY_ADMIN",
      details: `Sessões encerradas remotamente pelo administrador ${admin.name || admin.email}.`,
    });
    revalidatePath("/usuarios");
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error?.message || "Erro ao encerrar sessões do usuário." };
  }
}

export async function toggleUserStatusAction(id: string, nextStatus: "ATIVO" | "INATIVO") {
  try {
    const admin = await requireMasterAdmin();
    if (id === admin.id) {
      return { success: false, error: "Você não pode alterar o status da sua própria conta." };
    }
    const target = await prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true, email: true },
    });
    if (!target) return { success: false, error: "Usuário não encontrado." };
    if (target.role === "MASTER" && nextStatus === "INATIVO") {
      return { success: false, error: "Não é possível desativar uma conta MASTER." };
    }

    await prisma.user.update({
      where: { id },
      data: {
        status: nextStatus,
        ...(nextStatus === "INATIVO" ? { tokenVersion: { increment: 1 } } : {}),
      },
    });
    await recordAuditLog({
      userId: target.id,
      action: "USER_UPDATED",
      details: `Status alterado para ${nextStatus} por ${admin.name || admin.email}.`,
    });
    revalidatePath("/usuarios");
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error?.message || "Erro ao alterar status do usuário." };
  }
}

export async function rejectPendingUserAction(id: string) {
  try {
    const admin = await requireMasterAdmin();
    const target = await prisma.user.findUnique({
      where: { id },
      select: { id: true, status: true, role: true, email: true },
    });
    if (!target) return { success: false, error: "Usuário não encontrado." };
    if (target.status !== "PENDENTE" || target.role === "MASTER") {
      return { success: false, error: "Apenas cadastros pendentes podem ser recusados por esta ação." };
    }

    await prisma.$transaction(async (tx) => {
      await tx.transaction.deleteMany({ where: { wallet: { userId: id } } });
      await tx.wallet.deleteMany({ where: { userId: id } });
      await tx.user.delete({ where: { id } });
    }, PRISMA_TX_OPTIONS);

    await recordAuditLog({
      userId: admin.id,
      action: "USER_REJECTED",
      details: `Cadastro pendente recusado e removido: ${target.email || id}`,
    });
    revalidatePath("/usuarios");
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error?.message || "Erro ao recusar cadastro pendente." };
  }
}

// ── GERENCIAMENTO DE CONVITES (WHITELIST) ───────────────────────────────────

export async function getAllowedEmails() {
  await requireMasterAdmin();
  const entries = await (prisma as any).allowedEmail.findMany({
    orderBy: { createdAt: "desc" },
  });
  return entries;
}

export async function addAllowedEmail(email: string) {
  try {
    await requireMasterAdmin();
    const emailCheck = validateEmailHygiene(email);
    if (!emailCheck.valid) {
      return { success: false, error: emailCheck.error };
    }
    const cleanEmail = email.toLowerCase().trim();

    // Verifica se já está cadastrado como usuário
    const existingUser = await prisma.user.findUnique({ where: { email: cleanEmail } });
    if (existingUser) {
      return { success: false, error: "Este e-mail já tem uma conta ativa no sistema." };
    }

    await (prisma as any).allowedEmail.upsert({
      where: { email: cleanEmail },
      update: { used: false }, // Permite reenvio de convite se necessário
      create: { email: cleanEmail },
    });
    revalidatePath("/usuarios");
    return { success: true };
  } catch (error: any) {
    return { success: false, error: "Erro ao adicionar convite: " + error.message };
  }
}

export async function removeAllowedEmail(id: string) {
  try {
    await requireMasterAdmin();
    await (prisma as any).allowedEmail.delete({ where: { id } });
    revalidatePath("/usuarios");
    return { success: true };
  } catch (error: any) {
    return { success: false, error: "Erro ao remover convite: " + error.message };
  }
}

// ── CONTROLE DE MODO DE CADASTRO & CÓDIGOS DE CONVITE ───────────────────────

export type RegistrationModeSetting = "INVITE_ONLY" | "APPROVAL" | "OPEN";

export async function getRegistrationSettingsAction(): Promise<{
  mode: RegistrationModeSetting;
  dailySignupLimit: number;
  signupsLast24h: number;
}> {
  try {
    await requireMasterAdmin();
    await ensureAccessControlTables();
    const last24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [rows, signupsLast24h] = await Promise.all([
      prisma.systemSetting.findMany({
        where: { key: { in: ["registration_mode", "daily_signup_limit"] } },
      }),
      prisma.user.count({ where: { createdAt: { gte: last24h } } }),
    ]);
    const map = new Map(rows.map((r) => [r.key, r.value]));
    const rawMode = map.get("registration_mode");
    const mode: RegistrationModeSetting =
      rawMode === "APPROVAL" || rawMode === "OPEN" || rawMode === "INVITE_ONLY"
        ? rawMode
        : "INVITE_ONLY";
    const rawLimit = Number(map.get("daily_signup_limit"));
    const dailySignupLimit = Number.isFinite(rawLimit) && rawLimit >= 1 ? rawLimit : 20;

    return { mode, dailySignupLimit, signupsLast24h };
  } catch {
    return { mode: "INVITE_ONLY", dailySignupLimit: 20, signupsLast24h: 0 };
  }
}

export async function updateRegistrationSettingsAction(input: {
  mode: RegistrationModeSetting;
  dailySignupLimit?: number;
}) {
  try {
    const admin = await requireMasterAdmin();
    await ensureAccessControlTables();
    const validMode: RegistrationModeSetting =
      input.mode === "APPROVAL" || input.mode === "OPEN" || input.mode === "INVITE_ONLY"
        ? input.mode
        : "INVITE_ONLY";

    await prisma.systemSetting.upsert({
      where: { key: "registration_mode" },
      update: { value: validMode },
      create: { key: "registration_mode", value: validMode },
    });

    if (input.dailySignupLimit !== undefined) {
      const clampedLimit = Math.max(1, Math.min(500, Math.round(Number(input.dailySignupLimit) || 20)));
      await prisma.systemSetting.upsert({
        where: { key: "daily_signup_limit" },
        update: { value: String(clampedLimit) },
        create: { key: "daily_signup_limit", value: String(clampedLimit) },
      });
    }

    await recordAuditLog({
      userId: admin.id,
      action: "REGISTRATION_MODE_UPDATED",
      details: `Modo de cadastro alterado para ${validMode}${input.dailySignupLimit ? ` (limite diário: ${input.dailySignupLimit})` : ""}.`,
    });

    revalidatePath("/usuarios");
    revalidatePath("/cadastro");
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error?.message || "Erro ao atualizar modo de cadastro." };
  }
}

export async function getInviteCodesAction() {
  try {
    await requireMasterAdmin();
    await ensureAccessControlTables();
    const list = await prisma.inviteCode.findMany({
      orderBy: { createdAt: "desc" },
    });
    return list.map((item) => ({
      id: item.id,
      code: item.code,
      label: item.label || "",
      maxUses: item.maxUses,
      usedCount: item.usedCount,
      expiresAt: item.expiresAt ? item.expiresAt.toISOString() : null,
      isActive: item.isActive,
      createdAt: item.createdAt.toISOString(),
    }));
  } catch {
    return [];
  }
}

function generateRandomInviteCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(6);
  let suffix = "";
  for (let i = 0; i < 6; i++) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `KML-${suffix}`;
}

export async function createInviteCodeAction(input: {
  code?: string;
  label?: string;
  maxUses?: number;
  expiresInDays?: number | null;
}) {
  try {
    const admin = await requireMasterAdmin();
    await ensureAccessControlTables();

    const rawCode = (input.code || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, "");
    const finalCode = rawCode.length >= 4 ? rawCode.slice(0, 24) : generateRandomInviteCode();
    const maxUses = Math.max(1, Math.min(1000, Math.round(Number(input.maxUses) || 10)));
    const label = input.label ? sanitizeInputString(input.label).slice(0, 60) : null;

    let expiresAt: Date | null = null;
    if (input.expiresInDays && Number(input.expiresInDays) > 0) {
      const days = Math.min(365, Math.round(Number(input.expiresInDays)));
      expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    }

    const exists = await prisma.inviteCode.findUnique({ where: { code: finalCode } });
    if (exists) {
      return { success: false, error: `O código "${finalCode}" já existe. Escolha outro ou deixe em branco para gerar automaticamente.` };
    }

    const created = await prisma.inviteCode.create({
      data: {
        code: finalCode,
        label,
        maxUses,
        expiresAt,
        isActive: true,
        createdBy: admin.id,
      },
    });

    await recordAuditLog({
      userId: admin.id,
      action: "INVITE_CODE_CREATED",
      details: `Código de convite criado: ${created.code} (máx. ${maxUses} usos).`,
    });

    revalidatePath("/usuarios");
    return {
      success: true,
      invite: {
        id: created.id,
        code: created.code,
        label: created.label || "",
        maxUses: created.maxUses,
        usedCount: created.usedCount,
        expiresAt: created.expiresAt ? created.expiresAt.toISOString() : null,
        isActive: created.isActive,
        createdAt: created.createdAt.toISOString(),
      },
    };
  } catch (error: any) {
    return { success: false, error: error?.message || "Erro ao criar código de convite." };
  }
}

export async function toggleInviteCodeAction(id: string, isActive: boolean) {
  try {
    await requireMasterAdmin();
    await ensureAccessControlTables();
    await prisma.inviteCode.update({
      where: { id },
      data: { isActive },
    });
    revalidatePath("/usuarios");
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error?.message || "Erro ao atualizar código de convite." };
  }
}

export async function deleteInviteCodeAction(id: string) {
  try {
    await requireMasterAdmin();
    await ensureAccessControlTables();
    await prisma.inviteCode.delete({ where: { id } });
    revalidatePath("/usuarios");
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error?.message || "Erro ao excluir código de convite." };
  }
}

export async function approvePendingUserAction(id: string) {
  try {
    const admin = await requireMasterAdmin();
    const user = await prisma.user.update({
      where: { id },
      data: { status: "ATIVO" },
    });
    await recordAuditLog({
      userId: admin.id,
      action: "USER_APPROVED",
      details: `Cadastro pendente aprovado para ${user.email || user.id}.`,
    });
    revalidatePath("/usuarios");
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error?.message || "Erro ao aprovar usuário." };
  }
}
