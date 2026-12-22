import { NextRequest, NextResponse } from "next/server";
import { getActiveUserId } from "@/lib/actions";
import {
  getAllChallengesBundleAction,
  saveSavingsChallengeProgressAction,
  savePresetCopiesListAction,
  saveCustomChallengesListAction,
} from "@/lib/savings-challenge-actions";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const userId = await getActiveUserId();
    if (!userId) {
      return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
    }
    const bundle = await getAllChallengesBundleAction();
    return NextResponse.json(bundle);
  } catch (error) {
    console.error("Erro em GET /api/desafios:", error);
    return NextResponse.json(
      { error: "Não foi possível carregar os desafios." },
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

    if (kind === "preset") {
      const res = await saveSavingsChallengeProgressAction({
        challengeId: body.challengeId,
        customTitle: body.customTitle ?? null,
        marked: Array.isArray(body.marked) ? body.marked : [],
        markedDates: body.markedDates ?? {},
        targetAmount: body.targetAmount ?? null,
        mode: body.mode ?? null,
        totalDays: body.totalDays ?? null,
        walletId: body.walletId ?? null,
        walletLabel: body.walletLabel ?? null,
      });
      return NextResponse.json(res, { status: res.success ? 200 : 400 });
    }

    if (kind === "copies") {
      const res = await savePresetCopiesListAction(
        Array.isArray(body.copies) ? body.copies : []
      );
      return NextResponse.json(res, { status: res.success ? 200 : 400 });
    }

    if (kind === "custom") {
      const res = await saveCustomChallengesListAction(
        Array.isArray(body.custom) ? body.custom : []
      );
      return NextResponse.json(res, { status: res.success ? 200 : 400 });
    }

    return NextResponse.json(
      { success: false, error: "Tipo de operação inválido." },
      { status: 400 }
    );
  } catch (error) {
    console.error("Erro em POST /api/desafios:", error);
    return NextResponse.json(
      { success: false, error: "Não foi possível salvar os dados agora." },
      { status: 500 }
    );
  }
}
