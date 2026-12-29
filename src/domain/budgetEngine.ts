import { CATEGORY_IDS, CATEGORY_MAP, FOOD_CATEGORY_IDS } from './categories';
import {
  allocateByWeights,
  assertSafeNonNegativeInt,
  assertValidCentavos,
  assertValidHouseholdSize,
  formatBRL,
} from './money';
import {
  DISCRETIONARY_MIN_RESERVE_CENTAVOS,
  ESSENTIAL_FLOORS_2P_CENTAVOS,
  FOCUS_PRESETS,
  SOFT_CAPS_2P_CENTAVOS,
  TIER_THRESHOLDS_2P_CENTAVOS,
  TOTAL_WEIGHT_BPS,
} from './presets';
import type {
  BasisPoints,
  BudgetGenerationResult,
  BudgetStatus,
  BudgetTier,
  CategoryId,
  Centavos,
  FocusModeId,
  GeneratedCategoryAllocation,
  PhysicalBasketHint,
  RebalanceSuggestion,
  RebalanceTransfer,
} from './types';

/**
 * Escala sublinear inteira por número de pessoas na casa (base 2p = 10_000 bps).
 * 1p: 6000 | 2p: 10000 | 3p: 13500 | 4p: 17000 | n >= 5: 17000 + (n - 4) * 3200
 */
export function getHouseholdScaleBps(householdSize: number): BasisPoints {
  const n = assertValidHouseholdSize(householdSize);
  switch (n) {
    case 1:
      return 6_000;
    case 2:
      return 10_000;
    case 3:
      return 13_500;
    case 4:
      return 17_000;
    default:
      return 17_000 + (n - 4) * 3_200;
  }
}

/**
 * Escala Half-Up em inteiros puros a partir da base de 2 pessoas.
 */
export function scaleByHousehold(
  base2pCentavos: Centavos,
  householdSize: number,
): Centavos {
  assertValidCentavos(base2pCentavos, 'base2pCentavos');
  const scaleBps = getHouseholdScaleBps(householdSize);
  return Math.floor((base2pCentavos * scaleBps + 5_000) / 10_000);
}

export function getBudgetTier(
  totalCentavos: Centavos,
  householdSize: number,
): BudgetTier {
  assertValidCentavos(totalCentavos, 'totalCentavos');
  const partialCutoff = scaleByHousehold(
    TIER_THRESHOLDS_2P_CENTAVOS.partialMaxExclusive,
    householdSize,
  );
  const leanCutoff = scaleByHousehold(
    TIER_THRESHOLDS_2P_CENTAVOS.leanMaxInclusive,
    householdSize,
  );
  const broadCutoff = scaleByHousehold(
    TIER_THRESHOLDS_2P_CENTAVOS.broadMinExclusive,
    householdSize,
  );

  if (totalCentavos < partialCutoff) return 'partial';
  if (totalCentavos <= leanCutoff) return 'lean';
  if (totalCentavos > broadCutoff) return 'broad';
  return 'standard';
}

export interface GenerateBudgetOptions {
  readonly applySoftCaps?: boolean;
}

/**
 * Gera a distribuição das 6 categorias com pisos viáveis dinâmicos (Faixa Enxuta),
 * saturação suave opcional (Faixa Ampla, exceto despensa) e garantia matemática
 * de soma exata === totalCentavos.
 */
export function generateCategoryBudgets(
  totalCentavos: Centavos,
  focusMode: FocusModeId,
  householdSize: number,
  customWeightsBps?: Readonly<Record<CategoryId, BasisPoints>>,
  options?: GenerateBudgetOptions,
): BudgetGenerationResult {
  assertValidCentavos(totalCentavos, 'totalCentavos');
  const validHousehold = assertValidHouseholdSize(householdSize);

  const weightsBps: Readonly<Record<CategoryId, BasisPoints>> =
    customWeightsBps ?? FOCUS_PRESETS[focusMode].weightsBps;

  // Valida que os pesos somam exatamente 10_000 bps
  let weightSum = 0;
  for (const catId of CATEGORY_IDS) {
    weightSum += assertSafeNonNegativeInt(weightsBps[catId], `weightsBps[${catId}]`);
  }
  if (weightSum !== TOTAL_WEIGHT_BPS) {
    throw new RangeError(
      `A soma dos pesos deve ser exatamente ${TOTAL_WEIGHT_BPS} bps (recebido: ${weightSum}).`,
    );
  }

  const tier = getBudgetTier(totalCentavos, validHousehold);
  const allocated = allocateByWeights(totalCentavos, weightsBps);
  const warnings: string[] = [];
  let floorsApplied = false;
  let softCapsApplied = false;

  if (tier === 'partial') {
    warnings.push(
      `Orçamento abaixo da compra mensal completa para ${validHousehold} ${validHousehold === 1 ? 'pessoa' : 'pessoas'} — pisos mensais desativados para manter proporção limpa.`,
    );
  }

  // Faixa Enxuta: aplica Pisos Viáveis escalados (transferência soma-zero)
  if (tier === 'lean' && !customWeightsBps) {
    const scaledFloors = {} as Record<CategoryId, Centavos>;
    let totalDeficit = 0;
    const deficits = {} as Record<CategoryId, Centavos>;

    for (const catId of CATEGORY_IDS) {
      const floor = scaleByHousehold(ESSENTIAL_FLOORS_2P_CENTAVOS[catId], validHousehold);
      scaledFloors[catId] = floor;
      if (floor > 0 && allocated[catId] < floor) {
        const deficit = floor - allocated[catId];
        deficits[catId] = deficit;
        totalDeficit += deficit;
      } else {
        deficits[catId] = 0;
      }
    }

    if (totalDeficit > 0) {
      let remainingToDrain = totalDeficit;
      const drained = {} as Record<CategoryId, Centavos>;
      for (const catId of CATEGORY_IDS) drained[catId] = 0;

      // 1. Drena de outros preservando reserva mínima de R$ 5,00
      const discretionaryOrder: readonly CategoryId[] = ['outros'];
      for (const donor of discretionaryOrder) {
        if (remainingToDrain <= 0) break;
        const reserve = Math.min(allocated[donor], DISCRETIONARY_MIN_RESERVE_CENTAVOS);
        const available = Math.max(0, allocated[donor] - reserve);
        const take = Math.min(available, remainingToDrain);
        if (take > 0) {
          drained[donor] += take;
          remainingToDrain -= take;
        }
      }

      // 2. Se ainda faltar, drena proporcionalmente das categorias acima do próprio piso
      if (remainingToDrain > 0) {
        const excessMap = {} as Record<CategoryId, Centavos>;
        let totalExcess = 0;
        for (const catId of CATEGORY_IDS) {
          if (catId === 'outros') {
            excessMap[catId] = 0;
            continue;
          }
          const excess = Math.max(0, allocated[catId] - scaledFloors[catId]);
          excessMap[catId] = excess;
          totalExcess += excess;
        }

        if (totalExcess > 0) {
          const toDrainFromExcess = Math.min(remainingToDrain, totalExcess);
          const drainShares = allocateByWeights(toDrainFromExcess, excessMap);
          for (const catId of CATEGORY_IDS) {
            const take = Math.min(excessMap[catId], drainShares[catId]);
            drained[catId] += take;
            remainingToDrain -= take;
          }
        }
      }

      const totalDrained = totalDeficit - remainingToDrain;
      if (totalDrained > 0) {
        floorsApplied = true;
        // Aplica débitos dos doadores
        for (const catId of CATEGORY_IDS) {
          allocated[catId] -= drained[catId];
        }
        // Distribui crédito aos deficitários (100% se cobriu tudo, ou proporcional se orçamento muito apertado)
        if (totalDrained === totalDeficit) {
          for (const catId of CATEGORY_IDS) {
            allocated[catId] += deficits[catId];
          }
        } else {
          const creditShares = allocateByWeights(totalDrained, deficits);
          for (const catId of CATEGORY_IDS) {
            allocated[catId] += creditShares[catId];
          }
        }
      }
    }
  }

  // Faixa Ampla: Soft Cap opcional em limpeza e higiene (desativado no modo despensa)
  const shouldApplySoftCaps =
    tier === 'broad' &&
    focusMode !== 'despensa' &&
    !customWeightsBps &&
    (options?.applySoftCaps ?? true);

  if (shouldApplySoftCaps) {
    let excessTotal = 0;
    for (const catId of ['limpeza', 'higiene'] as const) {
      const baseCap = SOFT_CAPS_2P_CENTAVOS[catId];
      if (baseCap == null) continue;
      const scaledCap = scaleByHousehold(baseCap, validHousehold);
      if (allocated[catId] > scaledCap) {
        excessTotal += allocated[catId] - scaledCap;
        allocated[catId] = scaledCap;
      }
    }

    if (excessTotal > 0) {
      softCapsApplied = true;
      const foodWeights = {} as Record<CategoryId, BasisPoints>;
      for (const catId of CATEGORY_IDS) {
        foodWeights[catId] = FOOD_CATEGORY_IDS.includes(catId) ? weightsBps[catId] : 0;
      }
      const redistributed = allocateByWeights(excessTotal, foodWeights);
      for (const catId of FOOD_CATEGORY_IDS) {
        allocated[catId] += redistributed[catId];
      }
    }
  }

  // Aviso transparente se Açougue ficar abaixo do patamar mínimo realista
  const acougueWarnThreshold = scaleByHousehold(
    TIER_THRESHOLDS_2P_CENTAVOS.acougueWarningBelow,
    validHousehold,
  );
  if (allocated.acougue < acougueWarnThreshold && totalCentavos > 0) {
    warnings.push(
      `Açougue ficou em ${formatBRL(allocated.acougue)} — considere focar em ovos e frango ou ajustar o foco.`,
    );
  }

  // Recomputa pesos efetivos em bps (somando exatamente 10_000 quando total > 0)
  const effectiveWeights: Record<CategoryId, BasisPoints> =
    totalCentavos > 0
      ? allocateByWeights(TOTAL_WEIGHT_BPS, allocated)
      : { ...weightsBps };

  // Invariante final
  let finalSum = 0;
  const allocations = {} as Record<CategoryId, GeneratedCategoryAllocation>;
  for (const catId of CATEGORY_IDS) {
    finalSum += allocated[catId];
    allocations[catId] = {
      categoryId: catId,
      weightBps: effectiveWeights[catId],
      allocatedCentavos: allocated[catId],
    };
  }
  if (finalSum !== totalCentavos) {
    throw new Error(
      `Invariante violada em generateCategoryBudgets: soma=${finalSum} !== total=${totalCentavos}`,
    );
  }

  return {
    tier,
    householdSize: validHousehold,
    totalBudgetCentavos: totalCentavos,
    allocations,
    floorsApplied,
    softCapsApplied,
    warnings,
  };
}

/**
 * Limiares semânticos sem sobreposição (Seção 1.2) usando matemática inteira pura:
 * - < 75%: 'healthy'
 * - 75% a 94,99%: 'warning'
 * - 95% a 100%: 'critical'
 * - > 100%: 'over'
 */
export function getBudgetStatus(
  spentCentavos: Centavos,
  limitCentavos: Centavos,
): BudgetStatus {
  assertValidCentavos(spentCentavos, 'spentCentavos');
  assertValidCentavos(limitCentavos, 'limitCentavos');

  if (limitCentavos === 0) {
    return spentCentavos > 0 ? 'over' : 'healthy';
  }
  if (spentCentavos > limitCentavos) {
    return 'over';
  }
  const scaledSpent = spentCentavos * 10_000;
  if (scaledSpent >= limitCentavos * 9_500) {
    return 'critical';
  }
  if (scaledSpent >= limitCentavos * 7_500) {
    return 'warning';
  }
  return 'healthy';
}

export interface CategorySpendSnapshot {
  readonly limitCentavos: Centavos;
  readonly inCartCentavos: Centavos;
  readonly pendingEstimatedCentavos: Centavos;
  readonly pendingCount: number;
  readonly isLocked?: boolean;
}

/**
 * Sugere rebalanceamento soma-zero protegendo itens pendentes.
 * Ordem de doadores: outros -> categorias 100% concluídas com sobra
 * -> demais categorias por maior sobra (protegendo a categoria central do foco).
 */
export function suggestRebalance(
  targetCategoryId: CategoryId,
  neededCentavos: Centavos,
  snapshots: Readonly<Record<CategoryId, CategorySpendSnapshot>>,
  focusMode: FocusModeId,
): RebalanceSuggestion {
  assertValidCentavos(neededCentavos, 'neededCentavos');

  if (neededCentavos === 0) {
    return {
      targetCategoryId,
      neededCentavos: 0,
      coveredCentavos: 0,
      remainingDeficitCentavos: 0,
      transfers: [],
    };
  }

  const primaryFocusCat = FOCUS_PRESETS[focusMode].primaryCategoryId;

  const candidates = CATEGORY_IDS.filter((catId) => catId !== targetCategoryId)
    .map((catId) => {
      const snap = snapshots[catId];
      const committed = snap.inCartCentavos + snap.pendingEstimatedCentavos;
      const freeSurplus = snap.isLocked ? 0 : Math.max(0, snap.limitCentavos - committed);

      let priority: number;
      if (catId === 'outros') priority = 0;
      else if (snap.pendingCount === 0 && catId !== primaryFocusCat) priority = 1;
      else if (catId !== primaryFocusCat) priority = 2;
      else priority = 3;

      return {
        categoryId: catId,
        freeSurplus,
        priority,
        order: CATEGORY_MAP[catId].order,
      };
    })
    .filter((c) => c.freeSurplus > 0)
    .sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      if (b.freeSurplus !== a.freeSurplus) return b.freeSurplus - a.freeSurplus;
      return a.order - b.order;
    });

  let remaining = neededCentavos;
  const transfers: RebalanceTransfer[] = [];

  for (const donor of candidates) {
    if (remaining <= 0) break;
    const take = Math.min(donor.freeSurplus, remaining);
    if (take > 0) {
      transfers.push({
        fromCategoryId: donor.categoryId,
        toCategoryId: targetCategoryId,
        amountCentavos: take,
      });
      remaining -= take;
    }
  }

  return {
    targetCategoryId,
    neededCentavos,
    coveredCentavos: neededCentavos - remaining,
    remainingDeficitCentavos: remaining,
    transfers,
  };
}

/**
 * Traduz a alocação financeira em uma referência física realista do que cabe no carrinho
 * calibrada pelo tamanho da casa (preços Brasil 2025/2026).
 */
export function getPhysicalBasketHints(
  allocations: Readonly<Record<CategoryId, Centavos>>,
  householdSize: number,
): readonly PhysicalBasketHint[] {
  const n = assertValidHouseholdSize(householdSize);
  const hints: PhysicalBasketHint[] = [];

  // Açougue & Proteínas
  const acougue = allocations.acougue;
  const perPersonAcougue = Math.floor(acougue / n);
  let acougueSummary: string;
  if (perPersonAcougue >= 20_000) {
    const kgBovina1 = Math.max(1, Math.floor((acougue * 35) / (100 * 5_400)));
    const kgFrango = Math.max(2, Math.floor((acougue * 25) / (100 * 1_890)));
    const dzOvos = Math.max(2, n + 1);
    acougueSummary = `Cobre ~${kgBovina1} kg de carne bovina de 1ª, ~${kgFrango} kg de frango, cortes suínos/2ª e ${dzOvos} dz de ovos.`;
  } else if (perPersonAcougue >= 10_000) {
    const kgBovina2 = Math.max(1, Math.floor((acougue * 35) / (100 * 3_990)));
    const kgFrango = Math.max(2, Math.floor((acougue * 40) / (100 * 1_890)));
    const dzOvos = Math.max(2, n);
    acougueSummary = `Cobre ~${kgBovina2} kg de carne bovina de 2ª, ~${kgFrango} kg de frango e ${dzOvos} dz de ovos.`;
  } else {
    const kgFrango = Math.max(1, Math.floor((acougue * 65) / (100 * 1_890)));
    const dzOvos = Math.max(1, Math.floor((acougue * 25) / (100 * 850)));
    acougueSummary = `Foco econômico: ~${kgFrango} kg de frango e ${dzOvos} dz de ovos.`;
  }
  hints.push({ categoryId: 'acougue', allocatedCentavos: acougue, summary: acougueSummary });

  // Laticínios & Queijos
  const laticinios = allocations.laticinios;
  const litrosLeite = Math.max(2, Math.min(24, Math.floor((laticinios * 35) / (100 * 550))));
  const laticiniosSummary =
    laticinios >= 12_000
      ? `Cobre 1 peça de queijo, caixa de leite (~${litrosLeite} L), creme de leite, manteiga e frios.`
      : `Cobre ~${litrosLeite} L de leite, queijo fatiado, creme de leite e manteiga/margarina.`;
  hints.push({
    categoryId: 'laticinios',
    allocatedCentavos: laticinios,
    summary: laticiniosSummary,
  });

  // Hortifruti
  const hortifruti = allocations.hortifruti;
  const kgEstimado = Math.max(2, Math.floor(hortifruti / 800));
  hints.push({
    categoryId: 'hortifruti',
    allocatedCentavos: hortifruti,
    summary: `Aproximadamente ${kgEstimado} kg variados entre frutas da estação, tomate, batata e legumes.`,
  });

  // Geral & Extras
  const outros = allocations.outros;
  const arrozPct = Math.max(1, Math.min(4, Math.ceil(n / 2)));
  const feijaoKg = Math.max(2, n);
  hints.push({
    categoryId: 'outros',
    allocatedCentavos: outros,
    summary: `Cobre ${arrozPct} pct de arroz 5kg, ${feijaoKg} kg de feijão, café, pão, bebidas e extras do mês.`,
  });

  return hints;
}
