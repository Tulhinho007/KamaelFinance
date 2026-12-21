import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // ─── Otimização Crítica para Vercel Serverless Function Storage ─────────────
  // O modo standalone rastreia com precisão apenas as dependências mínimas de cada função,
  // impedindo o empacotamento redundante de módulos inteiros da pasta node_modules.
  output: "standalone",

  // ─── Otimização de Pacotes Pesados ──────────────────────────────────────────
  // Transforma automaticamente imports de bibliotecas pesadas de ícones e gráficos
  // para carregar somente os componentes específicos utilizados, reduzindo drasticamente o bundle.
  experimental: {
    optimizePackageImports: ["lucide-react", "recharts"],
  },

  // Mantém o Prisma Client externo ao empacotamento JS das funções,
  // garantindo o compartilhamento seguro e prevenindo duplicação de runtime.
  serverExternalPackages: ["@prisma/client"],

  // ─── Redirects ───────────────────────────────────────────────────────────
  async redirects() {
    return [
      { source: "/despesas", destination: "/contas", permanent: true },
      { source: "/conta-corrente", destination: "/contas", permanent: true },
      { source: "/historico", destination: "/contas", permanent: true },
      { source: "/historico-pagamentos", destination: "/contas", permanent: true },
      { source: "/radar", destination: "/", permanent: false },
      { source: "/radar-de-gastos", destination: "/", permanent: false },
      { source: "/fechamento-mensal", destination: "/", permanent: false },
      { source: "/gestao-financeira/radar-gastos", destination: "/", permanent: false },
      { source: "/pix-credito", destination: "/", permanent: false },
      { source: "/objetivos", destination: "/metas", permanent: false },
      { source: "/viagens", destination: "/planejamento", permanent: false },
      { source: "/orcamentos", destination: "/gestao-financeira/orcamentos", permanent: false },
      { source: "/calculadoras", destination: "/metas", permanent: false },
    ];
  },

  // ─── Headers de Segurança (CSP Permitindo unsafe-eval para bibliotecas/extensões) ──
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self' https: data: blob: 'unsafe-inline' 'unsafe-eval'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval' https: blob:",
              "style-src 'self' 'unsafe-inline' https:",
              "font-src 'self' data: https:",
              "img-src 'self' data: blob: https:",
              "connect-src 'self' https: wss:",
              "frame-src 'self' https://challenges.cloudflare.com",
              "worker-src 'self' blob:",
              "frame-ancestors 'none'",
            ].join("; "),
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
        ],
      },
    ];
  },

  // ─── Otimização de Bundle das Serverless Functions ───────────────────────
  // Remove da function tudo que não é necessário em runtime na Vercel (Linux x64)
  outputFileTracingExcludes: {
    "*": [
      // Binários Prisma para plataformas que NÃO são a Vercel (Linux)
      "node_modules/.prisma/client/query_engine-windows*",
      "node_modules/.prisma/client/query_engine-darwin*",
      "node_modules/.prisma/client/libquery_engine-darwin*",
      "node_modules/.prisma/client/libquery_engine-windows*",
      "node_modules/.prisma/client/*.tmp*",
      // Prisma CLI e Engines auxiliares — só necessários em build time (estão em devDependencies)
      "node_modules/prisma/**",
      "node_modules/@prisma/engines/**",
      "node_modules/@prisma/fetch-engine/**",
      // Binários SWC para plataformas que não são Linux (cada ~30 MB)
      "node_modules/@next/swc-darwin-arm64/**",
      "node_modules/@next/swc-darwin-x64/**",
      "node_modules/@next/swc-win32-arm64-msvc/**",
      "node_modules/@next/swc-win32-ia32-msvc/**",
      "node_modules/@next/swc-win32-x64-msvc/**",
      // lucide-react — exclui bundle CJS (só ESM é necessário com tree-shaking)
      "node_modules/lucide-react/dist/cjs/**",
      // recharts só roda no cliente — não precisa estar na function
      "node_modules/recharts/es/**",
      // Arquivos de teste e desenvolvimento
      "node_modules/**/*.test.js",
      "node_modules/**/*.spec.js",
      "node_modules/**/*.test.ts",
      "node_modules/**/__tests__/**",
      "node_modules/**/test/**",
      "node_modules/**/tests/**",
      // Documentação e metadados desnecessários
      "node_modules/**/*.md",
      "node_modules/**/*.d.ts",
      "node_modules/**/docs/**",
      "node_modules/**/CHANGELOG*",
      "node_modules/**/LICENSE*",
      "node_modules/**/README*",
      // Source maps de node_modules (não necessários em produção)
      "node_modules/**/*.map",
    ],
  },

  // Next.js 16 usa Turbopack por padrão — isolamento de módulos server-only
  // é gerenciado automaticamente pelo App Router, sem necessidade de webpack config.
  turbopack: {},
};

export default nextConfig;
