"use server";

import { prisma } from "@/lib/prisma";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import crypto from "crypto";
import {
  isHoneypotTriggered,
  sanitizeInputString,
  validateEmailHygiene,
  validatePasswordHygiene,
} from "@/lib/security-hygiene";
import {
  checkLockoutStatus,
  recordFailedAttempt,
  resetFailedAttempts,
  recordAuditLog,
  verifyTokenVersion,
} from "@/lib/auth-brute-force";

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: string;
  tokenVersion?: number;
  impersonatedBy?: {
    id: string;
    name: string;
    email: string;
    role: string;
  };
}

import {
  SESSION_COOKIE_NAME,
  SESSION_COOKIE_OPTIONS,
  signSessionToken,
  verifySessionToken,
} from "@/lib/session-crypto";
import { ensureAccessControlTables } from "@/lib/ensure-access-tables";

const COOKIE_NAME = SESSION_COOKIE_NAME;

function hashPassword(password: string): string {
  const salt = process.env.AUTH_SALT || "kamael_finance_salt_2026";
  return crypto.pbkdf2Sync(password, salt, 10000, 64, "sha512").toString("hex");
}

async function writeSignedSessionCookie(sessionData: SessionUser) {
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, signSessionToken(sessionData), SESSION_COOKIE_OPTIONS);
}

export async function getCurrentUserAction(): Promise<SessionUser | null> {
  try {
    const cookieStore = await cookies();
    const sessionCookie = cookieStore.get(COOKIE_NAME)?.value;
    if (!sessionCookie) return null;

    const parsed = verifySessionToken(sessionCookie);
    if (!parsed?.id) {
      try { cookieStore.delete(COOKIE_NAME); } catch {}
      return null;
    }

    try {
      if (parsed.impersonatedBy?.id) {
        // Valida se a sessão do administrador MASTER que iniciou o gerenciamento continua ativa
        const master = await prisma.user.findUnique({
          where: { id: parsed.impersonatedBy.id },
          select: { id: true, role: true, status: true },
        });
        if (!master || master.role !== "MASTER" || master.status === "INATIVO") {
          try { cookieStore.delete(COOKIE_NAME); } catch {}
          return null;
        }
      } else {
        const isValidToken = await verifyTokenVersion(parsed.id, parsed.tokenVersion || 1);
        if (!isValidToken) {
          try { cookieStore.delete(COOKIE_NAME); } catch {}
          return null;
        }
      }

      const user = await prisma.user.findUnique({
        where: { id: parsed.id },
        select: { id: true, name: true, email: true, role: true, status: true, tokenVersion: true },
      });

      if (user) {
        if (user.status === "INATIVO" || user.status === "PENDENTE") {
          try { cookieStore.delete(COOKIE_NAME); } catch {}
          return null;
        }

        return {
          id: user.id,
          name: user.name || parsed.name || "Usuário",
          email: user.email || parsed.email || "",
          role: user.role || parsed.role || "MEMBRO",
          tokenVersion: user.tokenVersion || parsed.tokenVersion || 1,
          impersonatedBy: parsed.impersonatedBy,
        };
      }
    } catch (dbErr) {
      console.warn("Aviso: Erro ao validar usuário no banco. Utilizando dados de sessão do cookie.", dbErr);
    }

    // Fallback de resiliência: se o cookie de sessão é válido mas o banco falhou temporariamente, mantém a sessão ativa
    return {
      id: parsed.id,
      name: parsed.name || "Usuário",
      email: parsed.email || "",
      role: parsed.role || "MEMBRO",
      tokenVersion: parsed.tokenVersion || 1,
      impersonatedBy: parsed.impersonatedBy,
    };
  } catch (error: any) {
    if (error?.digest === "DYNAMIC_SERVER_USAGE" || error?.message?.includes("DYNAMIC_SERVER_USAGE") || error?.description?.includes("DYNAMIC_SERVER_USAGE")) {
      throw error;
    }
    console.error("Erro inesperado em getCurrentUserAction:", error);
    return null;
  }
}

export async function loginAction(data: {
  email: string;
  password?: string;
  hp_website?: string;
  hp_confirm?: string;
}) {
  try {
    // 1. Controller Layer: Check Honeypot (Proteção de Bot)
    if (isHoneypotTriggered(data)) {
      await recordAuditLog({
        userId: null,
        action: "BOT_ATTACK_PREVENTED",
        details: `Honeypot ativado na tentativa de login para e-mail: ${data.email}`,
      });
      // Rejeição silenciosa para enganar o bot
      return { success: false, error: "Acesso indisponível no momento." };
    }

    // 2. Hygiene Controller: Email
    const emailCheck = validateEmailHygiene(data.email);
    if (!emailCheck.valid) {
      return { success: false, error: emailCheck.error };
    }

    const cleanEmail = data.email.toLowerCase().trim();

    // 3. Service Layer: Brute Force Lockout Check
    const lockoutCheck = await checkLockoutStatus(cleanEmail);
    if (lockoutCheck.isLocked) {
      return { success: false, error: lockoutCheck.message };
    }

    const user = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });

    if (!user) {
      const failedResult = await recordFailedAttempt(cleanEmail);
      return { success: false, error: failedResult.message || "E-mail ou senha incorretos." };
    }

    if (user.status === "INATIVO") {
      return { success: false, error: "Esta conta está inativa. Contate o administrador." };
    }
    if (user.status === "PENDENTE") {
      return { success: false, error: "Sua conta aguarda aprovação do administrador para liberar o acesso." };
    }

    // 4. Verificação de Senha com Hash PBKDF2/Bcrypt
    let isPasswordValid = false;

    if (user.password) {
      const inputHash = hashPassword(data.password || "");
      if (user.password === inputHash || user.password === data.password) {
        isPasswordValid = true;
      }
    } else if (data.password) {
      // Se a conta ainda não possuía senha definida no banco
      const newHash = hashPassword(data.password);
      await prisma.user.update({
        where: { id: user.id },
        data: { password: newHash },
      });
      isPasswordValid = true;
    }

    if (!isPasswordValid) {
      const failedResult = await recordFailedAttempt(cleanEmail);
      return { success: false, error: failedResult.message || "E-mail ou senha incorretos." };
    }

    // Reseta falhas e salva log de sucesso
    await resetFailedAttempts(user.id);
    await recordAuditLog({
      userId: user.id,
      action: "LOGIN_SUCCESS",
      details: "Login efetuado com sucesso.",
    });

    const sessionData: SessionUser = {
      id: user.id,
      name: user.name || "Usuário Executivo",
      email: user.email || cleanEmail,
      role: user.role || "MEMBRO",
      tokenVersion: user.tokenVersion || 1,
    };

    await writeSignedSessionCookie(sessionData);

    return { success: true, user: sessionData };
  } catch (error: any) {
    console.error("Erro no loginAction:", error);
    return { success: false, error: error.message || "Erro ao efetuar login." };
  }
}

export type RegistrationMode = "INVITE_ONLY" | "APPROVAL" | "OPEN";

async function getClientRequestMeta(): Promise<{ ipAddress: string; userAgent: string }> {
  try {
    const h = await headers();
    const xff = h.get("x-forwarded-for") || "";
    const ipAddress =
      xff.split(",")[0]?.trim() ||
      h.get("x-real-ip")?.trim() ||
      "unknown";
    const userAgent = h.get("user-agent") || "unknown";
    return { ipAddress, userAgent };
  } catch {
    return { ipAddress: "unknown", userAgent: "unknown" };
  }
}

async function getRegistrationSettingsInternal(): Promise<{
  mode: RegistrationMode;
  dailySignupLimit: number;
}> {
  try {
    await ensureAccessControlTables();
    const rows = await prisma.systemSetting.findMany({
      where: { key: { in: ["registration_mode", "daily_signup_limit"] } },
    });
    const map = new Map(rows.map((r) => [r.key, r.value]));
    const rawMode = map.get("registration_mode");
    const mode: RegistrationMode =
      rawMode === "APPROVAL" || rawMode === "OPEN" || rawMode === "INVITE_ONLY"
        ? rawMode
        : "INVITE_ONLY";
    const rawLimit = Number(map.get("daily_signup_limit"));
    const dailySignupLimit = Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(500, rawLimit) : 20;
    return { mode, dailySignupLimit };
  } catch {
    return { mode: "INVITE_ONLY", dailySignupLimit: 20 };
  }
}

export async function getPublicRegistrationConfigAction(inviteCode?: string): Promise<{
  mode: RegistrationMode;
  inviteValid: boolean;
  inviteLabel: string | null;
  inviteError: string | null;
}> {
  const { mode } = await getRegistrationSettingsInternal();
  const normalizedCode = (inviteCode || "").trim().toUpperCase();

  if (!normalizedCode) {
    return { mode, inviteValid: false, inviteLabel: null, inviteError: null };
  }

  try {
    const invite = await prisma.inviteCode.findUnique({
      where: { code: normalizedCode },
    });

    if (!invite || !invite.isActive) {
      return {
        mode,
        inviteValid: false,
        inviteLabel: null,
        inviteError: "Código de convite inválido ou desativado.",
      };
    }

    if (invite.expiresAt && invite.expiresAt < new Date()) {
      return {
        mode,
        inviteValid: false,
        inviteLabel: null,
        inviteError: "Este código de convite expirou.",
      };
    }

    if (invite.usedCount >= invite.maxUses) {
      return {
        mode,
        inviteValid: false,
        inviteLabel: null,
        inviteError: "Este código de convite atingiu o limite máximo de usos.",
      };
    }

    return {
      mode,
      inviteValid: true,
      inviteLabel: invite.label || null,
      inviteError: null,
    };
  } catch {
    return { mode, inviteValid: false, inviteLabel: null, inviteError: null };
  }
}

export async function registerAction(data: {
  name?: string;
  email: string;
  password?: string;
  phone?: string;
  inviteCode?: string;
  formLoadedAt?: number;
  hp_website?: string;
  hp_confirm?: string;
}): Promise<{
  success: boolean;
  user?: SessionUser;
  pendingApproval?: boolean;
  message?: string;
  error?: string;
}> {
  try {
    const { ipAddress, userAgent } = await getClientRequestMeta();
    const isDevLocal =
      process.env.NODE_ENV === "development" &&
      (ipAddress === "127.0.0.1" || ipAddress === "::1" || ipAddress === "unknown");

    // 1. Controller Layer: Check Honeypot
    if (isHoneypotTriggered(data)) {
      await recordAuditLog({
        userId: null,
        action: "BOT_ATTACK_PREVENTED",
        details: `Honeypot ativado no cadastro para e-mail: ${data.email}`,
        ipAddress,
        userAgent,
      });
      return { success: false, error: "Registro indisponível." };
    }

    // 1.1 Anti-bot: tempo mínimo de preenchimento (< 1.5s indica script automatizado)
    if (typeof data.formLoadedAt === "number" && data.formLoadedAt > 0) {
      const elapsedMs = Date.now() - data.formLoadedAt;
      if (elapsedMs >= 0 && elapsedMs < 1500) {
        await recordAuditLog({
          userId: null,
          action: "BOT_ATTACK_PREVENTED",
          details: `Envio rápido demais (${elapsedMs}ms) no cadastro para: ${data.email}`,
          ipAddress,
          userAgent,
        });
        return { success: false, error: "Por favor, revise seus dados e tente novamente." };
      }
    }

    // 1.2 Rate Limit por IP (persistido no banco via AuditLog — funciona em Serverless/Vercel)
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    if (!isDevLocal && ipAddress !== "unknown") {
      try {
        const [recentSignupsFromIp, recentBlockedFromIp] = await Promise.all([
          prisma.auditLog.count({
            where: {
              ipAddress,
              action: { in: ["REGISTER_SUCCESS", "REGISTER_PENDING"] },
              createdAt: { gte: oneHourAgo },
            },
          }),
          prisma.auditLog.count({
            where: {
              ipAddress,
              action: { in: ["REGISTER_BLOCKED", "BOT_ATTACK_PREVENTED"] },
              createdAt: { gte: oneHourAgo },
            },
          }),
        ]);

        if (recentSignupsFromIp >= 3 || recentBlockedFromIp >= 12) {
          return {
            success: false,
            error: "Muitas tentativas de cadastro a partir desta rede. Aguarde 1 hora para tentar novamente.",
          };
        }
      } catch {
        // Não bloqueia cadastro legítimo em caso de erro transitório na consulta de log
      }
    }

    // 2. Hygiene Controllers: Email (obrigatório + bloqueio de e-mails descartáveis), Nome (opcional)
    const cleanName = data.name ? sanitizeInputString(data.name) : null;

    const emailCheck = validateEmailHygiene(data.email, { blockDisposable: true });
    if (!emailCheck.valid) {
      return { success: false, error: emailCheck.error };
    }

    const cleanEmail = data.email.toLowerCase().trim();

    if (data.password) {
      const passCheck = validatePasswordHygiene(data.password);
      if (!passCheck.valid) {
        return { success: false, error: passCheck.error };
      }
    }

    const existingUser = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });

    if (existingUser) {
      return { success: false, error: "Este e-mail já está cadastrado. Faça login." };
    }

    // 3. Controle de Acesso: Modo de Cadastro + Código de Convite + Whitelist + Teto Diário
    const countUsers = await prisma.user.count();
    const { mode, dailySignupLimit } = await getRegistrationSettingsInternal();

    let usedWhitelistEntry: { id: string } | null = null;
    let validInviteRecord: { id: string; code: string; maxUses: number } | null = null;
    let willRequireApproval = false;

    if (countUsers > 0) {
      // 3.1 Teto global de cadastros nas últimas 24h (proteção contra cadastro massivo)
      const last24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const signupsToday = await prisma.user.count({
        where: { createdAt: { gte: last24h } },
      });
      if (signupsToday >= dailySignupLimit) {
        await recordAuditLog({
          userId: null,
          action: "REGISTER_BLOCKED",
          details: `Limite diário (${dailySignupLimit}) atingido ao tentar cadastrar: ${cleanEmail}`,
          ipAddress,
          userAgent,
        });
        return {
          success: false,
          error: "Limite diário de novos cadastros atingido. Tente novamente amanhã ou contate o administrador.",
        };
      }

      // 3.2 Verifica Whitelist por e-mail (sempre opcional e aceita em qualquer modo)
      const allowedEntry = await prisma.allowedEmail.findUnique({
        where: { email: cleanEmail },
      });
      if (allowedEntry && !allowedEntry.used) {
        usedWhitelistEntry = { id: allowedEntry.id };
      }

      // 3.3 Verifica Código de Convite (se informado)
      const normalizedCode = (data.inviteCode || "").trim().toUpperCase();
      let inviteSpecificError: string | null = null;

      if (normalizedCode) {
        const invite = await prisma.inviteCode.findUnique({
          where: { code: normalizedCode },
        });
        if (!invite || !invite.isActive) {
          inviteSpecificError = "Código de convite inválido ou desativado.";
        } else if (invite.expiresAt && invite.expiresAt < new Date()) {
          inviteSpecificError = "Este código de convite expirou.";
        } else if (invite.usedCount >= invite.maxUses) {
          inviteSpecificError = "Este código de convite atingiu o limite máximo de usos.";
        } else {
          validInviteRecord = { id: invite.id, code: invite.code, maxUses: invite.maxUses };
        }
      }

      const hasPreAuthorization = Boolean(usedWhitelistEntry || validInviteRecord);

      if (mode === "INVITE_ONLY" && !hasPreAuthorization) {
        await recordAuditLog({
          userId: null,
          action: "REGISTER_BLOCKED",
          details: `Cadastro bloqueado (sem convite válido) para: ${cleanEmail}${normalizedCode ? ` | Código: ${normalizedCode}` : ""}`,
          ipAddress,
          userAgent,
        });
        return {
          success: false,
          error:
            inviteSpecificError ||
            (allowedEntry?.used
              ? "Este convite de e-mail já foi utilizado. Solicite um novo convite."
              : "Cadastro restrito. Informe um código de convite válido ou solicite acesso ao administrador."),
        };
      }

      if (mode === "APPROVAL" && !hasPreAuthorization) {
        // Se digitou um código inválido no modo APPROVAL, avisa antes de jogar na fila
        if (normalizedCode && inviteSpecificError) {
          return { success: false, error: inviteSpecificError };
        }
        willRequireApproval = true;
      }

      // 3.4 Reserva vaga do Código de Convite de forma atômica (evita race condition)
      if (validInviteRecord) {
        const updated = await prisma.inviteCode.updateMany({
          where: {
            id: validInviteRecord.id,
            isActive: true,
            usedCount: { lt: validInviteRecord.maxUses },
          },
          data: { usedCount: { increment: 1 } },
        });
        if (updated.count === 0) {
          return {
            success: false,
            error: "Este código de convite acabou de atingir o limite máximo de usos.",
          };
        }
      }
    }

    // Criptografa a senha com PBKDF2
    const hashedPassword = data.password ? hashPassword(data.password) : null;

    // Primeiro usuário é MASTER, os demais são MEMBRO
    const role = countUsers === 0 ? "MASTER" : "MEMBRO";
    const initialStatus = willRequireApproval ? "PENDENTE" : "ATIVO";

    // Nome: usa o fornecido ou deriva do email (parte antes do @)
    const finalName = cleanName && cleanName.length >= 2
      ? cleanName
      : cleanEmail.split("@")[0];

    const newUser = await prisma.user.create({
      data: {
        name: finalName,
        email: cleanEmail,
        password: hashedPassword,
        phone: data.phone ? sanitizeInputString(data.phone) : null,
        status: initialStatus,
        role: role,
        tokenVersion: 1,
      },
    });

    // Marca o convite de e-mail da whitelist como utilizado, se aplicável
    if (usedWhitelistEntry) {
      await prisma.allowedEmail.update({
        where: { id: usedWhitelistEntry.id },
        data: { used: true },
      });
    }

    // Cria automaticamente a carteira padrão inicial para o novo usuário
    await prisma.wallet.create({
      data: {
        userId: newUser.id,
        title: "Conta Principal",
        walletType: "CONTA_CORRENTE",
        initialBalance: 0,
      },
    });

    const authVia = validInviteRecord
      ? `Código ${validInviteRecord.code}`
      : usedWhitelistEntry
      ? "Whitelist de e-mail"
      : mode === "APPROVAL"
      ? "Fila de aprovação"
      : "Cadastro aberto";

    await recordAuditLog({
      userId: newUser.id,
      action: willRequireApproval ? "REGISTER_PENDING" : "REGISTER_SUCCESS",
      details: `Novo usuário cadastrado (${initialStatus}). Função: ${role} · Origem: ${authVia}`,
      ipAddress,
      userAgent,
    });

    // Se precisa de aprovação manual, não cria sessão ainda
    if (willRequireApproval) {
      return {
        success: true,
        pendingApproval: true,
        message: "Cadastro enviado com sucesso! Sua conta aguarda aprovação do administrador para liberar o acesso.",
      };
    }

    // Define a sessão assinada com HMAC-SHA256 imediatamente
    const sessionData: SessionUser = {
      id: newUser.id,
      name: newUser.name || finalName,
      email: newUser.email || cleanEmail,
      role: newUser.role,
      tokenVersion: newUser.tokenVersion || 1,
    };

    await writeSignedSessionCookie(sessionData);

    return { success: true, user: sessionData };
  } catch (error: any) {
    console.error("Erro no registerAction:", error);
    return { success: false, error: error.message || "Erro ao registrar conta." };
  }
}

export async function logoutAction() {
  const currentUser = await getCurrentUserAction();
  if (currentUser) {
    await recordAuditLog({
      userId: currentUser.id,
      action: "LOGOUT",
      details: "Usuário encerrou a sessão.",
    });
  }

  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
  redirect("/login");
}

export async function changeCurrentUserPasswordAction(data: {
  currentPassword?: string;
  newPassword: string;
}) {
  try {
    const currentUser = await getCurrentUserAction();
    const targetUserId = currentUser?.id;

    if (!targetUserId) {
      return { success: false, error: "Não autorizado: Sessão de usuário inválida ou ausente." };
    }

    const user = await prisma.user.findUnique({
      where: { id: targetUserId },
    });

    if (!user) {
      return { success: false, error: "Usuário não encontrado." };
    }

    // Se o usuário já tem senha definida, valida a senha atual fornecida
    if (user.password) {
      if (!data.currentPassword) {
        return { success: false, error: "Informe sua senha atual." };
      }
      const currentHash = hashPassword(data.currentPassword);
      if (user.password !== currentHash && user.password !== data.currentPassword) {
        return { success: false, error: "Senha atual incorreta." };
      }
    }

    // Validação da nova senha (mínimo de 8 caracteres)
    if (!data.newPassword || data.newPassword.length < 8) {
      return { success: false, error: "A nova senha deve conter no mínimo 8 caracteres." };
    }

    const newHashed = hashPassword(data.newPassword);
    const updatedUser = await prisma.user.update({
      where: { id: user.id },
      data: {
        password: newHashed,
        tokenVersion: { increment: 1 },
      },
    });

    // Atualiza a sessão nos cookies para refletir a nova tokenVersion sem desconectar o usuário atual
    const sessionData: SessionUser = {
      id: updatedUser.id,
      name: updatedUser.name || "Usuário",
      email: updatedUser.email || "",
      role: updatedUser.role || "MEMBRO",
      tokenVersion: updatedUser.tokenVersion,
    };
    await writeSignedSessionCookie(sessionData);

    await recordAuditLog({
      userId: user.id,
      action: "PASSWORD_CHANGED",
      details: "Senha de acesso atualizada pelo próprio usuário.",
    });

    return { success: true };
  } catch (error: any) {
    console.error("Erro ao alterar senha:", error);
    return { success: false, error: error.message || "Erro ao atualizar senha." };
  }
}

export async function checkUserRecoveryStatusAction(email: string) {
  try {
    const cleanEmail = email.toLowerCase().trim();
    const user = await prisma.user.findUnique({
      where: { email: cleanEmail },
      select: { id: true, email: true, role: true, name: true },
    });

    if (!user) {
      return { exists: false, role: null };
    }

    return {
      exists: true,
      role: user.role,
      name: user.name,
    };
  } catch (error: any) {
    console.error("Erro ao verificar status de recuperação:", error);
    return { exists: false, role: null, error: error.message };
  }
}

export async function recoverMasterPasswordAction(data: {
  email: string;
  recoveryKey: string;
  newPassword: string;
}) {
  try {
    const cleanEmail = data.email.toLowerCase().trim();
    const user = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });

    if (!user) {
      return { success: false, error: "Usuário não encontrado." };
    }

    if (user.role !== "MASTER") {
      return {
        success: false,
        error: "Esta recuperação aplica-se apenas a contas Master. Membros devem solicitar a redefinição ao administrador.",
      };
    }

    const expectedKey = process.env.MASTER_RECOVERY_KEY || "Kamael@MasterRecovery2026";
    if (data.recoveryKey.trim() !== expectedKey.trim()) {
      await recordAuditLog({
        userId: user.id,
        action: "RECOVERY_FAILED_INVALID_KEY",
        details: `Tentativa de recuperação com chave de segurança incorreta para o e-mail: ${cleanEmail}`,
      });
      return { success: false, error: "Chave Mestra de Segurança inválida." };
    }

    if (!data.newPassword || data.newPassword.length < 8) {
      return { success: false, error: "A nova senha deve conter no mínimo 8 caracteres." };
    }

    const newHashed = hashPassword(data.newPassword);
    await prisma.user.update({
      where: { id: user.id },
      data: {
        password: newHashed,
        failedAttempts: 0,
        lockoutUntil: null,
        tokenVersion: { increment: 1 },
      },
    });

    await recordAuditLog({
      userId: user.id,
      action: "PASSWORD_RECOVERED_MASTER",
      details: "Senha da conta master redefinida via Chave Mestra de Recuperação.",
    });

    return { success: true };
  } catch (error: any) {
    console.error("Erro ao recuperar senha master:", error);
    return { success: false, error: error.message || "Erro ao recuperar senha master." };
  }
}

export interface ImpersonationResult {
  success: boolean;
  error?: string;
  targetUser?: { id: string; name: string | null; email: string | null };
  masterUser?: SessionUser;
}

/**
 * Permite ao usuário com perfil MASTER gerenciar a conta de qualquer outro usuário
 * sem precisar da senha dele, assumindo a visão completa e podendo navegar/alterar dados.
 */
export async function startImpersonationAction(targetUserId: string): Promise<ImpersonationResult> {
  try {
    const currentUser = await getCurrentUserAction();
    if (!currentUser) {
      return { success: false, error: "Usuário não autenticado." };
    }

    const isMaster = currentUser.role === "MASTER" || currentUser.impersonatedBy?.role === "MASTER";
    if (!isMaster) {
      return { success: false, error: "Acesso negado: Apenas administradores MASTER podem gerenciar outras contas." };
    }

    const masterId = currentUser.impersonatedBy ? currentUser.impersonatedBy.id : currentUser.id;
    const masterUser = await prisma.user.findUnique({
      where: { id: masterId },
      select: { id: true, name: true, email: true, role: true, status: true },
    });

    if (!masterUser || masterUser.role !== "MASTER" || masterUser.status === "INATIVO") {
      return { success: false, error: "Usuário MASTER não autorizado." };
    }

    if (targetUserId === masterUser.id) {
      return stopImpersonationAction();
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, name: true, email: true, role: true, status: true, tokenVersion: true },
    });

    if (!targetUser) {
      return { success: false, error: "Usuário não encontrado." };
    }

    if (targetUser.status === "INATIVO") {
      return { success: false, error: "Esta conta está inativa e não pode ser acessada." };
    }

    const sessionData: SessionUser = {
      id: targetUser.id,
      name: targetUser.name || "Usuário",
      email: targetUser.email || "",
      role: targetUser.role || "MEMBRO",
      tokenVersion: targetUser.tokenVersion || 1,
      impersonatedBy: {
        id: masterUser.id,
        name: masterUser.name || "Master",
        email: masterUser.email || "",
        role: "MASTER",
      },
    };

    await writeSignedSessionCookie(sessionData);

    await recordAuditLog({
      userId: masterUser.id,
      action: "IMPERSONATION_STARTED",
      details: `Administrador MASTER ${masterUser.name} (${masterUser.email}) iniciou gerenciamento da conta de ${targetUser.name} (${targetUser.email}).`,
    });

    return { success: true, targetUser: { id: targetUser.id, name: targetUser.name, email: targetUser.email } };
  } catch (error: any) {
    console.error("Erro em startImpersonationAction:", error);
    return { success: false, error: error.message || "Erro ao iniciar gerenciamento da conta." };
  }
}

/**
 * Encerra o gerenciamento da conta de outro usuário e restaura a sessão original do MASTER.
 */
export async function stopImpersonationAction(): Promise<ImpersonationResult> {
  try {
    const currentUser = await getCurrentUserAction();
    if (!currentUser || !currentUser.impersonatedBy) {
      return { success: false, error: "Nenhum gerenciamento ativo no momento." };
    }

    const masterId = currentUser.impersonatedBy.id;
    const masterUser = await prisma.user.findUnique({
      where: { id: masterId },
      select: { id: true, name: true, email: true, role: true, status: true, tokenVersion: true },
    });

    if (!masterUser || masterUser.role !== "MASTER" || masterUser.status === "INATIVO") {
      const cookieStore = await cookies();
      cookieStore.delete(COOKIE_NAME);
      return { success: false, error: "Sessão MASTER expirada. Faça login novamente." };
    }

    const sessionData: SessionUser = {
      id: masterUser.id,
      name: masterUser.name || "Master",
      email: masterUser.email || "",
      role: masterUser.role || "MASTER",
      tokenVersion: masterUser.tokenVersion || 1,
    };

    await writeSignedSessionCookie(sessionData);

    await recordAuditLog({
      userId: masterUser.id,
      action: "IMPERSONATION_ENDED",
      details: `Administrador MASTER ${masterUser.name} encerrou o gerenciamento da conta de ${currentUser.name}.`,
    });

    return { success: true, masterUser: sessionData };
  } catch (error: any) {
    console.error("Erro em stopImpersonationAction:", error);
    return { success: false, error: error.message || "Erro ao encerrar gerenciamento." };
  }
}


