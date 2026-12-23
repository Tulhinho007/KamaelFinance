import { NextRequest, NextResponse } from "next/server";
import { getActiveUserId } from "@/lib/actions";
import {
  getFinancialVisionSnapshot,
  saveVisionExtraDebts,
  saveVisionPreferences,
  saveVisionFairSplit,
} from "@/lib/financial-vision-service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const userId = await getActiveUserId();
    if (!userId) {
      return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
    }
    const snapshot = await getFinancialVisionSnapshot(userId);
    return NextResponse.json(snapshot);
  } catch (error) {
    console.error("Erro em GET /api/visao-financeira:", error);
    return NextResponse.json(
      { error: "Não foi possível carregar os dados da Visão Financeira." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const userId = await getActiveUserId();
    if (!userId) {
      return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
    }

    const body = await request.json();
    const kind = body?.kind;

    if (kind === "extra_debts") {
      const res = await saveVisionExtraDebts(
        userId,
        Array.isArray(body.extraDebts) ? body.extraDebts : []
      );
      return NextResponse.json(res, { status: res.success ? 200 : 400 });
    }

    if (kind === "prefs") {
      const res = await saveVisionPreferences(userId, body.prefs || {});
      return NextResponse.json(res, { status: res.success ? 200 : 400 });
    }

    if (kind === "fair_split") {
      const res = await saveVisionFairSplit(userId, body.fairSplit);
      return NextResponse.json(res, { status: res.success ? 200 : 400 });
    }

    return NextResponse.json(
      { success: false, error: "Operação inválida." },
      { status: 400 }
    );
  } catch (error) {
    console.error("Erro em POST /api/visao-financeira:", error);
    return NextResponse.json(
      { success: false, error: "Não foi possível salvar os dados agora." },
      { status: 500 }
    );
  }
}
