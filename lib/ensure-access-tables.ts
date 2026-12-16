import { prisma } from "@/lib/prisma";

let ensuredPromise: Promise<void> | null = null;

/**
 * Garante que as tabelas InviteCode e SystemSetting existam no PostgreSQL/Supabase
 * com Row-Level Security (RLS) ativado, executando no máximo uma vez por instância.
 */
export async function ensureAccessControlTables(): Promise<void> {
  if (ensuredPromise) {
    return ensuredPromise;
  }

  ensuredPromise = (async () => {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS public."InviteCode" (
        "id" TEXT NOT NULL,
        "code" TEXT NOT NULL,
        "label" TEXT,
        "maxUses" INTEGER NOT NULL DEFAULT 10,
        "usedCount" INTEGER NOT NULL DEFAULT 0,
        "expiresAt" TIMESTAMP(3),
        "isActive" BOOLEAN NOT NULL DEFAULT true,
        "createdBy" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "InviteCode_pkey" PRIMARY KEY ("id")
      )
    `);

    await prisma.$executeRawUnsafe(`
      CREATE UNIQUE INDEX IF NOT EXISTS "InviteCode_code_key"
      ON public."InviteCode"("code")
    `);

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS public."SystemSetting" (
        "key" TEXT NOT NULL,
        "value" TEXT NOT NULL,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "SystemSetting_pkey" PRIMARY KEY ("key")
      )
    `);

    await prisma.$executeRawUnsafe(`
      INSERT INTO public."SystemSetting" ("key", "value")
      VALUES
        ('registration_mode', 'INVITE_ONLY'),
        ('daily_signup_limit', '20')
      ON CONFLICT ("key") DO NOTHING
    `);

    // Ativa RLS e revoga acesso direto das roles públicas da Data API do Supabase
    try {
      await prisma.$executeRawUnsafe(`ALTER TABLE public."InviteCode" ENABLE ROW LEVEL SECURITY`);
      await prisma.$executeRawUnsafe(`ALTER TABLE public."SystemSetting" ENABLE ROW LEVEL SECURITY`);
      await prisma.$executeRawUnsafe(`REVOKE ALL ON TABLE public."InviteCode" FROM anon, authenticated`);
      await prisma.$executeRawUnsafe(`REVOKE ALL ON TABLE public."SystemSetting" FROM anon, authenticated`);
    } catch {
      // Ignora se o ambiente não tiver roles anon/authenticated (ex: Postgres local)
    }
  })().catch((err) => {
    ensuredPromise = null;
    throw err;
  });

  return ensuredPromise;
}
