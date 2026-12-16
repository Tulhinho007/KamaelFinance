-- ==============================================================================
-- MIGRATION: CÓDIGOS DE CONVITE E CONFIGURAÇÕES DE CADASTRO (+ RLS)
-- Execute no SQL Editor do Supabase (uma única vez)
-- ==============================================================================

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
);

CREATE UNIQUE INDEX IF NOT EXISTS "InviteCode_code_key" ON public."InviteCode"("code");

CREATE TABLE IF NOT EXISTS public."SystemSetting" (
  "key" TEXT NOT NULL,
  "value" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SystemSetting_pkey" PRIMARY KEY ("key")
);

-- Configuração inicial padrão (pode ser alterada depois na tela /usuarios)
INSERT INTO public."SystemSetting" ("key", "value")
VALUES
  ('registration_mode', 'INVITE_ONLY'),
  ('daily_signup_limit', '20')
ON CONFLICT ("key") DO NOTHING;

-- Habilita Row-Level Security (RLS) e bloqueia acesso direto via Data API (anon/authenticated)
ALTER TABLE public."InviteCode" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."SystemSetting" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."InviteCode" FROM anon, authenticated;
REVOKE ALL ON TABLE public."SystemSetting" FROM anon, authenticated;
