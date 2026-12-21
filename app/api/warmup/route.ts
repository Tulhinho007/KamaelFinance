import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    // Ping mínimo no PostgreSQL para manter a conexão aquecida sem expor métricas ou dados internos
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ status: "ok" });
  } catch (error) {
    console.error("Warmup database ping failed:", error);
    return NextResponse.json({ status: "unavailable" }, { status: 503 });
  }
}
