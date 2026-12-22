export type ChallengeTier = "iniciante" | "intermediario" | "avancado";

export type SavingsChallengeId =
  | "desafio_moedinhas"
  | "desafio_100_reais"
  | "desafio_10_semanal"
  | "desafio_5_reais"
  | "desafio_20_semanal"
  | "desafio_30_depositos"
  | "desafio_progressivo_12s"
  | "desafio_30_dias"
  | "desafio_500_reais"
  | "desafio_mensal_600"
  | "desafio_1000_50dep"
  | "desafio_90_dias"
  | "desafio_52_semanas"
  | "desafio_6_meses"
  | "desafio_100_depositos"
  | "desafio_10k";

export type SixMonthsMode = "progressive" | "fixed";

export type CustomChallengeFrequency =
  | "livre"
  | "diario"
  | "semanal"
  | "quinzenal"
  | "mensal";

export type CustomChallengeMode = "free" | "fixed_grid";

export interface CustomFreeDeposit {
  id: string;
  amount: number;
  date: string;
  note?: string;
}

export interface ChallengeWalletOption {
  id: string;
  title: string;
  bankName?: string | null;
  walletType: string;
}

export interface SavingsChallengeState {
  challengeId: SavingsChallengeId;
  customTitle?: string | null;
  marked: number[];
  markedDates: Record<string, string>;
  targetAmount?: number | null;
  mode?: SixMonthsMode | null;
  totalDays?: number | null;
  walletId?: string | null;
  walletLabel?: string | null;
  updatedAt: string | null;
}

export interface PresetChallengeCopy {
  id: string;
  presetId: SavingsChallengeId;
  label: string;
  marked: number[];
  markedDates: Record<string, string>;
  targetAmount?: number | null;
  mode?: SixMonthsMode | null;
  totalDays?: number | null;
  walletId?: string | null;
  walletLabel?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomChallenge {
  id: string;
  title: string;
  targetAmount: number;
  mode: CustomChallengeMode;
  depositAmount?: number | null;
  frequency: CustomChallengeFrequency;
  startDate?: string | null;
  endDate?: string | null;
  walletId?: string | null;
  walletLabel?: string | null;
  marked: number[];
  markedDates: Record<string, string>;
  deposits: CustomFreeDeposit[];
  createdAt: string;
  updatedAt: string;
}

export interface ChallengeSquareItem {
  id: number;
  amount: number;
  sublabel?: string;
}

export interface MesDesafio6Meses {
  mes: number;
  semanas: { id: number; semana: number; valor: number }[];
  totalMes: number;
}

export interface PresetChallengeConfig {
  id: SavingsChallengeId;
  tier: ChallengeTier;
  title: string;
  shortDesc: string;
  kind: "fixed_unit" | "sequential" | "step_progress" | "daily_custom" | "six_months";
  totalSquares: number;
  maxSquaresAllowed: number;
  unitAmount?: number; // for fixed_unit
  stepStart?: number; // for step_progress
  stepIncrement?: number; // for step_progress
  unitLabel?: string; // e.g., "Dia", "Sem.", "Mês", "Dep."
  paceSubtitle: string;
  gridSubtitle: string;
  howItWorks: string[];
  extraTip: string;
  allowSortRandom?: boolean;
  allowInvert?: boolean;
  iconKey:
    | "coins"
    | "sparkles"
    | "wallet"
    | "flame"
    | "calendar"
    | "calendar_range"
    | "piggy"
    | "trophy"
    | "trending"
    | "target";
}

export const TIER_META: Record<
  ChallengeTier,
  { label: string; range: string; description: string; dotClass: string }
> = {
  iniciante: {
    label: "Iniciante",
    range: "R$ 50 – R$ 300",
    description: "Desafios rápidos e leves para criar o hábito de poupar sem pesar no bolso.",
    dotClass: "bg-emerald-500",
  },
  intermediario: {
    label: "Intermediário",
    range: "R$ 300 – R$ 1.500",
    description: "Desafios para ganhar constância e disciplina mês a mês.",
    dotClass: "bg-amber-500",
  },
  avancado: {
    label: "Avançado",
    range: "R$ 1.500+",
    description: "Desafios maiores para reserva, viagem ou objetivos de médio prazo.",
    dotClass: "bg-sky-500",
  },
};

export const FREQUENCY_LABELS: Record<CustomChallengeFrequency, string> = {
  livre: "Livre (quando puder)",
  diario: "Diário (sem pressão)",
  semanal: "Semanal",
  quinzenal: "Quinzenal",
  mensal: "Mensal",
};

export const PRESET_CHALLENGES: PresetChallengeConfig[] = [
  // ── INICIANTE (R$ 50 – R$ 300) ──────────────────────────────────────────
  {
    id: "desafio_moedinhas",
    tier: "iniciante",
    title: "Desafio das Moedinhas",
    shortDesc: "30 depósitos de R$ 2 · sem pressão",
    kind: "fixed_unit",
    totalSquares: 30,
    maxSquaresAllowed: 30,
    unitAmount: 2,
    unitLabel: "Dep.",
    paceSubtitle: "30 depósitos leves de R$ 2 (no seu ritmo)",
    gridSubtitle:
      "Guarde R$ 2 sempre que puder e marque um quadradinho. Ideal para começar hoje sem pesar nada no orçamento.",
    howItWorks: [
      "A proposta é guardar R$ 2 em 30 momentos diferentes — pode ser todo dia ou sempre que sobrar um troco.",
      "Não existe obrigação diária: o foco é criar o hábito de separar dinheiro com leveza.",
    ],
    extraTip:
      "Juntar R$ 2 parece pouco, mas completar seu primeiro desafio 100% dá o impulso certo para avançar para metas maiores.",
    iconKey: "coins",
  },
  {
    id: "desafio_100_reais",
    tier: "iniciante",
    title: "Desafio dos R$ 100",
    shortDesc: "20 depósitos de R$ 5 · fácil de começar",
    kind: "fixed_unit",
    totalSquares: 20,
    maxSquaresAllowed: 20,
    unitAmount: 5,
    unitLabel: "Dep.",
    paceSubtitle: "20 pequenos depósitos de R$ 5",
    gridSubtitle:
      "Junte seus primeiros R$ 100 realizando 20 depósitos de R$ 5 quando puder.",
    howItWorks: [
      "Cada quadradinho representa R$ 5 guardados. Você pode marcar 1 por dia, vários no fim de semana ou quando sobrar.",
      "Completando os 20 quadradinhos, você fecha R$ 100,00 acumulados.",
    ],
    extraTip:
      "Deixe esses R$ 100 separados em uma caixinha que renda diariamente para começar a ver os juros trabalharem por você.",
    iconKey: "sparkles",
  },
  {
    id: "desafio_10_semanal",
    tier: "iniciante",
    title: "Desafio dos R$ 10",
    shortDesc: "12 semanas guardando R$ 10",
    kind: "fixed_unit",
    totalSquares: 12,
    maxSquaresAllowed: 12,
    unitAmount: 10,
    unitLabel: "Sem.",
    paceSubtitle: "12 semanas (3 meses) · R$ 10 por semana",
    gridSubtitle:
      "Guarde R$ 10 por semana durante 12 semanas e marque cada depósito realizado.",
    howItWorks: [
      "Escolha um dia fixo da semana (ex: sexta ou segunda) para separar R$ 10 e marcar a semana concluída.",
      "Se falhar uma semana, sem culpa — apenas continue na próxima ou marque duas quando sobrar.",
    ],
    extraTip:
      "Em apenas 3 meses você fecha R$ 120,00 com um valor equivalente a um lanche simples por semana.",
    iconKey: "wallet",
  },
  {
    id: "desafio_5_reais",
    tier: "iniciante",
    title: "Desafio dos R$ 5",
    shortDesc: "30 depósitos de R$ 5 · meta R$ 150",
    kind: "fixed_unit",
    totalSquares: 30,
    maxSquaresAllowed: 30,
    unitAmount: 5,
    unitLabel: "Dia",
    paceSubtitle: "30 depósitos de R$ 5 (diário ou livre)",
    gridSubtitle:
      "Guarde R$ 5 por dia durante 30 dias — ou no seu ritmo — e acumule R$ 150,00.",
    howItWorks: [
      "Cada nota ou Pix de R$ 5 que você separar vale 1 quadradinho marcado.",
      "Você não precisa depositar todos os dias sem falta: se um dia apertar, compense em outro momento.",
    ],
    extraTip:
      "Se você repetir o Desafio dos R$ 5 todo mês, em 1 ano junta R$ 1.800,00 quase sem perceber.",
    iconKey: "coins",
  },
  {
    id: "desafio_20_semanal",
    tier: "iniciante",
    title: "Desafio Semanal de R$ 20",
    shortDesc: "10 semanas guardando R$ 20 · meta R$ 200",
    kind: "fixed_unit",
    totalSquares: 10,
    maxSquaresAllowed: 10,
    unitAmount: 20,
    unitLabel: "Sem.",
    paceSubtitle: "10 semanas · R$ 20 por semana",
    gridSubtitle:
      "Separe R$ 20 por semana ao longo de 10 semanas e chegue rapidamente a R$ 200,00.",
    howItWorks: [
      "São apenas 10 depósitos de R$ 20. Ótimo desafio curto para uma compra específica ou reserva inicial.",
      "Marque cada semana concluída para ver a barra chegar a 100%.",
    ],
    extraTip:
      "Experimente transferir os R$ 20 logo que receber seu pagamento da semana antes de gastar com supérfluos.",
    iconKey: "target",
  },
  {
    id: "desafio_30_depositos",
    tier: "iniciante",
    title: "Desafio dos 30 Depósitos",
    shortDesc: "30 depósitos de R$ 10 quando puder · meta R$ 300",
    kind: "fixed_unit",
    totalSquares: 30,
    maxSquaresAllowed: 30,
    unitAmount: 10,
    unitLabel: "Dep.",
    paceSubtitle: "30 depósitos de R$ 10 · frequência livre",
    gridSubtitle:
      "Faça 30 depósitos de R$ 10 quando puder, sem data obrigatória, até completar R$ 300,00.",
    howItWorks: [
      "Sempre que sobrar R$ 10 na conta ou evitar um gasto por impulso, transfira para sua reserva e marque um quadradinho.",
      "Sem pressão de prazo: o importante é manter a constância até fechar os 30 depósitos.",
    ],
    extraTip:
      "Guardar em uma caixinha com liquidez diária ajuda a separar esse dinheiro do saldo do dia a dia e ainda rende juros.",
    iconKey: "piggy",
  },

  // ── INTERMEDIÁRIO (R$ 300 – R$ 1.500) ───────────────────────────────────
  {
    id: "desafio_progressivo_12s",
    tier: "intermediario",
    title: "Desafio Progressivo",
    shortDesc: "12 semanas: começa em R$ 10 e sobe +R$ 5/sem",
    kind: "step_progress",
    totalSquares: 12,
    maxSquaresAllowed: 12,
    stepStart: 10,
    stepIncrement: 5,
    unitLabel: "Sem.",
    paceSubtitle: "12 semanas (3 meses) · +R$ 5 por semana",
    gridSubtitle:
      "Comece leve guardando R$ 10 na 1ª semana e aumente R$ 5 a cada semana (até R$ 65 na 12ª), acumulando R$ 450,00.",
    howItWorks: [
      "Na semana 1 você guarda R$ 10, na semana 2 guarda R$ 15, na semana 3 R$ 20 e assim por diante até R$ 65 na semana 12.",
      "Você pode marcar fora de ordem se quiser: elimine os valores maiores (R$ 55, R$ 60, R$ 65) quando cair o salário.",
    ],
    extraTip:
      "É um excelente treino de 3 meses antes de encarar desafios maiores como o de 6 meses ou 52 semanas.",
    allowSortRandom: true,
    iconKey: "trending",
  },
  {
    id: "desafio_30_dias",
    tier: "intermediario",
    title: "Desafio dos 30 dias",
    shortDesc: "R$ 1 a R$ 30 (ou 10/15/60 dias) · meta R$ 465",
    kind: "daily_custom",
    totalSquares: 30,
    maxSquaresAllowed: 120,
    unitLabel: "Dia",
    paceSubtitle: "Disciplina diária · Comece leve",
    gridSubtitle:
      "No dia 1 guarde R$ 1, no dia 2 guarde R$ 2 e assim por diante. Marque qualquer dia livremente (maiores no salário, menores nos dias de aperto).",
    howItWorks: [
      "Um dos melhores desafios para criar o hábito de juntar dinheiro: exige pouquíssimo no início e treina a disciplina diária sem pesar.",
      "Guarde o valor correspondente ao número do dia — em 30 dias você junta R$ 465,00 (e repetindo todo mês soma R$ 5.580,00 no ano).",
      "Você tem liberdade total: marque fora de ordem e ajuste a duração para 10, 15, 30, 60 ou qualquer número de dias.",
    ],
    extraTip:
      "Repetindo o desafio de 30 dias (R$ 465,00) todos os meses em uma caixinha de liquidez diária, ao final de 1 ano você passa dos R$ 5.580,00.",
    allowSortRandom: true,
    iconKey: "flame",
  },
  {
    id: "desafio_500_reais",
    tier: "intermediario",
    title: "Desafio dos R$ 500",
    shortDesc: "25 depósitos de R$ 20 · no seu ritmo",
    kind: "fixed_unit",
    totalSquares: 25,
    maxSquaresAllowed: 25,
    unitAmount: 20,
    unitLabel: "Dep.",
    paceSubtitle: "25 depósitos de R$ 20 · frequência livre",
    gridSubtitle:
      "Faça 25 depósitos de R$ 20 no seu ritmo (semanal ou quando puder) até atingir R$ 500,00.",
    howItWorks: [
      "Cada quadradinho marcado equivale a R$ 20 guardados. Em 25 depósitos você completa R$ 500,00.",
      "Não há obrigação de fazer todos os dias — faça no ritmo que couber no seu orçamento.",
    ],
    extraTip:
      "Ótima meta para montar o primeiro degrau da sua reserva de emergência ou pagar uma compra à vista com desconto.",
    iconKey: "target",
  },
  {
    id: "desafio_mensal_600",
    tier: "intermediario",
    title: "Desafio Mensal (6 meses)",
    shortDesc: "6 depósitos de R$ 100 (1 por mês) · meta R$ 600",
    kind: "fixed_unit",
    totalSquares: 6,
    maxSquaresAllowed: 6,
    unitAmount: 100,
    unitLabel: "Mês",
    paceSubtitle: "6 meses · R$ 100 por mês",
    gridSubtitle:
      "Guarde R$ 100 por mês durante 6 meses e construa o hábito de se pagar primeiro todo mês.",
    howItWorks: [
      "Assim que receber sua renda mensal, transfira R$ 100 para sua reserva e marque o mês correspondente.",
      "São apenas 6 marcações para fechar R$ 600,00 sem complicação.",
    ],
    extraTip:
      "Automatizar um Pix agendado de R$ 100 no dia seguinte ao salário torna este desafio praticamente automático.",
    iconKey: "calendar",
  },
  {
    id: "desafio_1000_50dep",
    tier: "intermediario",
    title: "Desafio dos R$ 1.000",
    shortDesc: "50 depósitos de R$ 20 · no seu ritmo",
    kind: "fixed_unit",
    totalSquares: 50,
    maxSquaresAllowed: 50,
    unitAmount: 20,
    unitLabel: "Dep.",
    paceSubtitle: "50 depósitos de R$ 20 · semanal ou livre",
    gridSubtitle:
      "Realize 50 depósitos de R$ 20 — semanais, mensais ou sempre que puder — e alcance R$ 1.000,00.",
    howItWorks: [
      "Dividir R$ 1.000 em 50 partes iguais de R$ 20 torna a meta muito mais leve e alcançável.",
      "Guardando 1 depósito por semana você conclui em menos de 1 ano; guardando 2 por semana conclui em 6 meses.",
    ],
    extraTip:
      "Deixando os depósitos em um CDB de liquidez diária (100%+ do CDI), você ultrapassa os R$ 1.000,00 ao concluir os 50 quadradinhos.",
    iconKey: "piggy",
  },
  {
    id: "desafio_90_dias",
    tier: "intermediario",
    title: "Desafio dos 90 Dias",
    shortDesc: "90 depósitos de R$ 15 (3 meses) · meta R$ 1.350",
    kind: "fixed_unit",
    totalSquares: 90,
    maxSquaresAllowed: 90,
    unitAmount: 15,
    unitLabel: "Dia",
    paceSubtitle: "90 depósitos de R$ 15 (3 meses ou livre)",
    gridSubtitle:
      "Guarde R$ 15 por dia durante 3 meses — ou marque no seu ritmo — até completar R$ 1.350,00.",
    howItWorks: [
      "Cada quadradinho representa R$ 15 guardados. Ao completar os 90 depósitos, você soma R$ 1.350,00.",
      "Prefere juntar por semana? Deposite R$ 105 uma vez por semana e marque 7 quadradinhos de uma vez!",
    ],
    extraTip:
      "Se algum dia apertar, não desista — marque nos dias seguintes ou na semana do pagamento. Constância vale mais que perfeição.",
    iconKey: "flame",
  },
  {
    id: "desafio_52_semanas",
    tier: "intermediario",
    title: "Desafio das 52 semanas",
    shortDesc: "R$ 1 a R$ 52 (1 por semana) · meta R$ 1.378",
    kind: "sequential",
    totalSquares: 52,
    maxSquaresAllowed: 52,
    unitLabel: "Sem.",
    paceSubtitle: "1 ano completo (1 depósito por semana)",
    gridSubtitle:
      "Guarde R$ 1 na 1ª semana, R$ 2 na 2ª e assim até R$ 52 na 52ª semana. Você também pode inverter a ordem para começar pelos R$ 52.",
    howItWorks: [
      "Na 1ª semana você guarda R$ 1, na 2ª guarda R$ 2 e assim até R$ 52 na última semana, acumulando R$ 1.378,00 em 1 ano.",
      "Dica de ouro: use o botão 'Inverter (R$ 52 → R$ 1)' para começar pelos valores maiores e chegar em dezembro guardando apenas trocados.",
    ],
    extraTip:
      "Guardando esses depósitos semanais em uma caixinha de liquidez diária, você fecha o ano com mais de R$ 1.378,00.",
    allowSortRandom: true,
    allowInvert: true,
    iconKey: "calendar",
  },

  // ── AVANÇADO (R$ 1.500+) ────────────────────────────────────────────────
  {
    id: "desafio_6_meses",
    tier: "avancado",
    title: "Desafio dos 6 meses",
    shortDesc: "Você escolhe a meta · 24 semanas (progressivo ou fixo)",
    kind: "six_months",
    totalSquares: 24,
    maxSquaresAllowed: 24,
    paceSubtitle: "6 meses · 4 depósitos por mês (24 semanas)",
    gridSubtitle:
      "Escolha o valor que deseja juntar em 6 meses e opte por parcelas progressivas ou fixas.",
    howItWorks: [
      "O objetivo é juntar o valor total escolhido ao longo de 6 meses, fazendo 4 depósitos por mês (um por semana).",
      "No modo Progressivo, os valores aumentam gradualmente a cada mês e alternam entre semanas mais fortes (1ª e 3ª) e mais leves (2ª e 4ª).",
      "No modo Parcelas fixas, o valor é dividido igualmente pelas 24 semanas.",
    ],
    extraTip:
      "Deixando os depósitos em uma caixinha ou CDB de liquidez diária, os juros dos 6 meses garantem um bônus acima da meta escolhida.",
    iconKey: "calendar_range",
  },
  {
    id: "desafio_100_depositos",
    tier: "avancado",
    title: "Desafio dos 100 Depósitos",
    shortDesc: "Grade R$ 1 a R$ 100 · meta R$ 5.050",
    kind: "sequential",
    totalSquares: 100,
    maxSquaresAllowed: 100,
    paceSubtitle: "No seu ritmo (diário, semanal ou quando sobrar)",
    gridSubtitle:
      "Junte R$ 5.050,00 sem sentir tanto no bolso: escolha qualquer número de R$ 1 a R$ 100, transfira o valor e marque.",
    howItWorks: [
      "Escolha a frequência que fizer sentido: todo dia, toda semana ou sempre que sobrar um dinheiro.",
      "Não precisa ir na ordem: nos dias de aperto risque os menores (1 a 10); quando cair salário ou dinheiro extra, elimine os maiores (80, 90, 100).",
    ],
    extraTip:
      "Guarde esse dinheiro em uma conta que renda diariamente (caixinha ou CDB de liquidez diária) para terminar acima dos R$ 5.050,00.",
    allowSortRandom: true,
    iconKey: "piggy",
  },
  {
    id: "desafio_10k",
    tier: "avancado",
    title: "Desafio 10 Mil",
    shortDesc: "Grade R$ 1 a R$ 141 · meta R$ 10.011",
    kind: "sequential",
    totalSquares: 141,
    maxSquaresAllowed: 141,
    paceSubtitle: "Prazo sugerido: 1 ano (52 semanas)",
    gridSubtitle:
      "Grade interativa de R$ 1 a R$ 141 — clique em qualquer quadradinho ao guardar o valor correspondente para pintar de verde.",
    howItWorks: [
      "Escolha um valor disponível de R$ 1 a R$ 141 sempre que separar dinheiro e marque o quadradinho.",
      "Não precisa seguir a ordem: combine dias leves (valores pequenos) com dias de entrada extra (valores maiores).",
    ],
    extraTip:
      "Guardando os depósitos em uma caixinha ou CDB de liquidez diária, os juros fazem você encerrar com ainda mais que R$ 10.011,00.",
    allowSortRandom: true,
    iconKey: "trophy",
  },
];

export const PRESET_CHALLENGES_MAP: Record<
  SavingsChallengeId,
  PresetChallengeConfig
> = PRESET_CHALLENGES.reduce((acc, item) => {
  acc[item.id] = item;
  return acc;
}, {} as Record<SavingsChallengeId, PresetChallengeConfig>);

// Matriz base proporcional à tabela original de 6 meses (Total = R$ 2.000,00)
const BASE_DESAFIO_6M = [
  [80, 55, 80, 55],
  [85, 65, 85, 65],
  [95, 65, 95, 65],
  [105, 60, 105, 60],
  [115, 70, 115, 70],
  [130, 75, 130, 75],
];
const TOTAL_BASE_6M = 2000;

export function gerarDesafio6Meses(
  metaTotal: number,
  mode: SixMonthsMode = "progressive"
): MesDesafio6Meses[] {
  if (!metaTotal || metaTotal <= 0) return [];
  const safeMeta = Math.max(1, Math.min(1000000, metaTotal));

  if (mode === "fixed") {
    const totalWeeks = 24;
    const baseWeek = Number((safeMeta / totalWeeks).toFixed(2));
    let somaAcumulada = 0;

    const resultado: MesDesafio6Meses[] = Array.from({ length: 6 }, (_, mIdx) => {
      const valores = [baseWeek, baseWeek, baseWeek, baseWeek];
      const totalMes = Number(valores.reduce((acc, v) => acc + v, 0).toFixed(2));
      somaAcumulada = Number((somaAcumulada + totalMes).toFixed(2));
      return {
        mes: mIdx + 1,
        semanas: valores.map((valor, sIdx) => ({
          id: mIdx * 4 + sIdx + 1,
          semana: sIdx + 1,
          valor,
        })),
        totalMes,
      };
    });

    const diferenca = Number((safeMeta - somaAcumulada).toFixed(2));
    if (diferenca !== 0) {
      const ultimoMes = resultado[resultado.length - 1];
      ultimoMes.semanas[3].valor = Number(
        (ultimoMes.semanas[3].valor + diferenca).toFixed(2)
      );
      ultimoMes.totalMes = Number((ultimoMes.totalMes + diferenca).toFixed(2));
    }

    return resultado;
  }

  const useIntegers = Number.isInteger(safeMeta) && safeMeta >= 200;
  const fator = safeMeta / TOTAL_BASE_6M;
  let somaAcumulada = 0;

  const resultado: MesDesafio6Meses[] = BASE_DESAFIO_6M.map((semanasBase, mIdx) => {
    const valores = semanasBase.map((valor) =>
      useIntegers ? Math.round(valor * fator) : Number((valor * fator).toFixed(2))
    );
    const totalMes = Number(valores.reduce((acc, v) => acc + v, 0).toFixed(2));
    somaAcumulada = Number((somaAcumulada + totalMes).toFixed(2));

    return {
      mes: mIdx + 1,
      semanas: valores.map((valor, sIdx) => ({
        id: mIdx * 4 + sIdx + 1,
        semana: sIdx + 1,
        valor,
      })),
      totalMes,
    };
  });

  const diferenca = Number((safeMeta - somaAcumulada).toFixed(2));
  if (diferenca !== 0) {
    const ultimoMes = resultado[resultado.length - 1];
    ultimoMes.semanas[3].valor = Number(
      (ultimoMes.semanas[3].valor + diferenca).toFixed(2)
    );
    ultimoMes.totalMes = Number((ultimoMes.totalMes + diferenca).toFixed(2));
  }

  return resultado;
}

export function gerarGradePersonalizada(
  targetAmount: number,
  depositAmount: number
): ChallengeSquareItem[] {
  const safeTarget = Math.max(1, Number(targetAmount || 0));
  const safeDeposit = Math.max(1, Number(depositAmount || 0));
  // Limita a 200 quadradinhos para manter a grade limpa e rápida
  const rawCount = Math.ceil(safeTarget / safeDeposit);
  const count = Math.min(200, Math.max(1, rawCount));
  const effectiveDeposit =
    rawCount > 200 ? Number((safeTarget / count).toFixed(2)) : safeDeposit;

  const items: ChallengeSquareItem[] = [];
  let sum = 0;

  for (let i = 1; i <= count; i++) {
    let val = effectiveDeposit;
    if (i === count) {
      val = Number(Math.max(0.01, safeTarget - sum).toFixed(2));
    } else {
      val = Number(effectiveDeposit.toFixed(2));
    }
    sum = Number((sum + val).toFixed(2));
    items.push({ id: i, amount: val, sublabel: `#${i}` });
  }

  return items;
}

export function getPresetSquares(
  config: PresetChallengeConfig,
  opts?: { totalDays?: number | null; invert?: boolean }
): ChallengeSquareItem[] {
  if (config.kind === "fixed_unit") {
    const amt = config.unitAmount || 1;
    return Array.from({ length: config.totalSquares }, (_, i) => ({
      id: i + 1,
      amount: amt,
      sublabel: config.unitLabel ? `${config.unitLabel} ${i + 1}` : undefined,
    }));
  }

  if (config.kind === "step_progress") {
    const start = config.stepStart || 10;
    const inc = config.stepIncrement || 5;
    return Array.from({ length: config.totalSquares }, (_, i) => ({
      id: i + 1,
      amount: start + i * inc,
      sublabel: config.unitLabel ? `${config.unitLabel} ${i + 1}` : undefined,
    }));
  }

  if (config.kind === "daily_custom") {
    const days = Math.max(5, Math.min(120, Math.round(opts?.totalDays || 30)));
    return Array.from({ length: days }, (_, i) => ({
      id: i + 1,
      amount: i + 1,
      sublabel: `Dia ${i + 1}`,
    }));
  }

  if (config.kind === "sequential") {
    const base = Array.from({ length: config.totalSquares }, (_, i) => i + 1);
    const ordered = opts?.invert ? [...base].reverse() : base;
    return ordered.map((n, idx) => ({
      id: n,
      amount: n,
      sublabel: config.unitLabel ? `${config.unitLabel} ${idx + 1}` : undefined,
    }));
  }

  return [];
}

export function getPresetTotalGoal(
  config: PresetChallengeConfig,
  opts?: { targetAmount?: number | null; totalDays?: number | null }
): number {
  if (config.kind === "six_months") {
    return Math.max(0, Number(opts?.targetAmount || 0));
  }
  const items = getPresetSquares(config, { totalDays: opts?.totalDays });
  return Number(items.reduce((s, it) => s + it.amount, 0).toFixed(2));
}
