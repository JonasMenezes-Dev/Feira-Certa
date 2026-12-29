import { describe, expect, it } from 'vitest';
import {
  generateCategoryBudgets,
  getBudgetStatus,
  getHouseholdScaleBps,
  getPhysicalBasketHints,
  scaleByHousehold,
  suggestRebalance,
  type CategorySpendSnapshot,
} from '../budgetEngine';
import { CATEGORY_IDS, getCategoryMeta, normalizeCategoryId } from '../categories';
import {
  allocateByWeights,
  calculateItemTotalCentavos,
  formatBRL,
  parseBRLToCentavos,
} from '../money';
import { FOCUS_PRESETS } from '../presets';
import type { CategoryId } from '../types';

function sumAllocations(
  result: ReturnType<typeof generateCategoryBudgets>,
): number {
  return CATEGORY_IDS.reduce(
    (acc, id) => acc + result.allocations[id].allocatedCentavos,
    0,
  );
}

describe('categories.ts — 6 Categorias Canônicas e Migração Retrocompatível', () => {
  it('expõe exatamente 6 categorias canônicas e normaliza categorias legadas para outros', () => {
    expect(CATEGORY_IDS).toEqual([
      'acougue',
      'laticinios',
      'hortifruti',
      'limpeza',
      'higiene',
      'outros',
    ]);

    expect(normalizeCategoryId('acougue')).toBe('acougue');
    expect(normalizeCategoryId('laticinios')).toBe('laticinios');
    expect(normalizeCategoryId('hortifruti')).toBe('hortifruti');
    expect(normalizeCategoryId('limpeza')).toBe('limpeza');
    expect(normalizeCategoryId('higiene')).toBe('higiene');
    expect(normalizeCategoryId('outros')).toBe('outros');

    // Legadas -> outros
    expect(normalizeCategoryId('mercearia')).toBe('outros');
    expect(normalizeCategoryId('padaria')).toBe('outros');
    expect(normalizeCategoryId('bebidas')).toBe('outros');
    expect(normalizeCategoryId('desconhecida')).toBe('outros');
    expect(normalizeCategoryId(null)).toBe('outros');
    expect(normalizeCategoryId(undefined)).toBe('outros');

    expect(getCategoryMeta('laticinios').name).toBe('Laticínios & Queijos');
    expect(getCategoryMeta('outros').name).toBe('Geral & Extras');
    expect(getCategoryMeta('outros').shortName).toBe('Geral');
  });
});

describe('money.ts — Integridade Financeira (Zero Float)', () => {
  it('converte strings pt-BR para centavos inteiros sem float', () => {
    expect(parseBRLToCentavos('19,99')).toBe(1999);
    expect(parseBRLToCentavos('R$ 1.200,50')).toBe(120_050);
    expect(parseBRLToCentavos('3,40')).toBe(340);
    expect(parseBRLToCentavos('15')).toBe(1500);
    expect(parseBRLToCentavos('0,01')).toBe(1);
    expect(parseBRLToCentavos('1.200')).toBe(120_000);
    expect(parseBRLToCentavos('48,9')).toBe(4890);
    expect(parseBRLToCentavos('2.49')).toBe(249);
  });

  it('rejeita entradas inválidas, negativos, 3 casas e código de barras', () => {
    expect(() => parseBRLToCentavos('-10,00')).toThrow();
    expect(() => parseBRLToCentavos('19,999')).toThrow();
    expect(() => parseBRLToCentavos('abc')).toThrow();
    expect(() => parseBRLToCentavos('')).toThrow();
    expect(() => parseBRLToCentavos('7891000100103')).toThrow();
  });

  it('formata centavos em BRL corretamente incluindo negativos', () => {
    expect(formatBRL(0)).toBe('R$ 0,00');
    expect(formatBRL(340)).toBe('R$ 3,40');
    expect(formatBRL(120_000)).toBe('R$ 1.200,00');
    expect(formatBRL(-1490)).toBe('-R$ 14,90');
  });

  it('calcula totais unitários, peso (half-up), etiqueta da balança e promoções', () => {
    expect(
      calculateItemTotalCentavos({
        pricingType: 'unit',
        quantity: 2,
        unitPriceCentavos: 340,
      }),
    ).toBe(680);

    expect(
      calculateItemTotalCentavos({
        pricingType: 'weight',
        weightGrams: 1200,
        unitPriceCentavos: 7990,
      }),
    ).toBe(9588);

    expect(
      calculateItemTotalCentavos({
        pricingType: 'weight',
        weightGrams: 1200,
        unitPriceCentavos: 7990,
        scaleLabelTotalCentavos: 9590,
      }),
    ).toBe(9590);

    expect(
      calculateItemTotalCentavos({
        pricingType: 'unit',
        quantity: 3,
        unitPriceCentavos: 550,
        promoRule: {
          kind: 'wholesale_threshold',
          minQty: 3,
          wholesaleUnitPriceCentavos: 490,
        },
      }),
    ).toBe(1470);

    expect(
      calculateItemTotalCentavos({
        pricingType: 'unit',
        quantity: 5,
        unitPriceCentavos: 1000,
        promoRule: { kind: 'buy_x_pay_y', buyQty: 3, payQty: 2 },
      }),
    ).toBe(4000);

    expect(
      calculateItemTotalCentavos({
        pricingType: 'unit',
        quantity: 1,
        unitPriceCentavos: 1000,
        promoRule: { kind: 'percent_off', discountBps: 1500 },
      }),
    ).toBe(850);

    expect(
      calculateItemTotalCentavos({
        pricingType: 'unit',
        quantity: 2,
        unitPriceCentavos: 990,
        isFreebie: true,
      }),
    ).toBe(0);
  });
});

describe('budgetEngine.ts — Metas Realistas Recalibradas (6 Categorias)', () => {
  it('valida que todos os 6 presets somam exatamente 10.000 bps', () => {
    for (const preset of Object.values(FOCUS_PRESETS)) {
      const sum = CATEGORY_IDS.reduce((acc, id) => acc + preset.weightsBps[id], 0);
      expect(sum).toBe(10_000);
    }
    expect(FOCUS_PRESETS.despensa.name).toBe('Limpeza & Casa');
  });

  it('calcula escala sublinear householdSize corretamente', () => {
    expect(getHouseholdScaleBps(1)).toBe(6_000);
    expect(getHouseholdScaleBps(2)).toBe(10_000);
    expect(getHouseholdScaleBps(3)).toBe(13_500);
    expect(getHouseholdScaleBps(4)).toBe(17_000);
    expect(getHouseholdScaleBps(5)).toBe(20_200);
    expect(scaleByHousehold(65_000, 4)).toBe(110_500);
    expect(() => getHouseholdScaleBps(0)).toThrow();
    expect(() => getHouseholdScaleBps(21)).toThrow();
  });

  it('Calibração real do usuário: R$ 1.000,00 modo equilibrado (2p) -> Açougue R$ 300 e Laticínios R$ 180', () => {
    const res = generateCategoryBudgets(100_000, 'equilibrado', 2);
    expect(res.tier).toBe('standard');
    expect(res.floorsApplied).toBe(false);
    expect(sumAllocations(res)).toBe(100_000);
    expect(res.allocations.acougue.allocatedCentavos).toBe(30_000);
    expect(res.allocations.laticinios.allocatedCentavos).toBe(18_000);
    expect(res.allocations.hortifruti.allocatedCentavos).toBe(14_000);
    expect(res.allocations.limpeza.allocatedCentavos).toBe(12_000);
    expect(res.allocations.higiene.allocatedCentavos).toBe(10_000);
    expect(res.allocations.outros.allocatedCentavos).toBe(16_000);
  });

  it('Simulação R$ 600,00 modo economia (2 pessoas)', () => {
    const res = generateCategoryBudgets(60_000, 'economia', 2);
    expect(sumAllocations(res)).toBe(60_000);
    expect(res.tier).toBe('lean');
    expect(res.floorsApplied).toBe(true);
    expect(res.allocations.acougue.allocatedCentavos).toBe(16_800);
    expect(res.allocations.laticinios.allocatedCentavos).toBe(10_000); // piso viável
    expect(res.allocations.hortifruti.allocatedCentavos).toBe(8_400);
    expect(res.allocations.limpeza.allocatedCentavos).toBe(6_600);
    expect(res.allocations.higiene.allocatedCentavos).toBe(5_400);
    expect(res.allocations.outros.allocatedCentavos).toBe(12_800); // drenou R$ 4,00 para laticínios
  });

  it('Simulação R$ 1.200,00 modo carnes (2 pessoas)', () => {
    const res = generateCategoryBudgets(120_000, 'carnes', 2);
    expect(sumAllocations(res)).toBe(120_000);
    expect(res.allocations.acougue.allocatedCentavos).toBe(45_600);
    expect(res.allocations.laticinios.allocatedCentavos).toBe(20_400);
    expect(res.allocations.hortifruti.allocatedCentavos).toBe(14_400);
    expect(res.allocations.limpeza.allocatedCentavos).toBe(12_000);
    expect(res.allocations.higiene.allocatedCentavos).toBe(10_800);
    expect(res.allocations.outros.allocatedCentavos).toBe(16_800);
  });

  it('Simulação R$ 900,00 equilibrado — 2 pessoas vs 4 pessoas (pisos viáveis)', () => {
    const res2p = generateCategoryBudgets(90_000, 'equilibrado', 2);
    expect(res2p.tier).toBe('standard');
    expect(res2p.floorsApplied).toBe(false);
    expect(sumAllocations(res2p)).toBe(90_000);
    expect(res2p.allocations.acougue.allocatedCentavos).toBe(27_000);
    expect(res2p.allocations.laticinios.allocatedCentavos).toBe(16_200);
    expect(res2p.allocations.outros.allocatedCentavos).toBe(14_400);

    const res4p = generateCategoryBudgets(90_000, 'equilibrado', 4);
    expect(res4p.tier).toBe('lean');
    expect(res4p.floorsApplied).toBe(true);
    expect(sumAllocations(res4p)).toBe(90_000);
    expect(res4p.allocations.acougue.allocatedCentavos).toBe(27_200);
    expect(res4p.allocations.laticinios.allocatedCentavos).toBe(17_000);
    expect(res4p.allocations.hortifruti.allocatedCentavos).toBe(12_750);
    expect(res4p.allocations.outros.allocatedCentavos).toBe(13_250);
  });

  it('Prova de borda: R$ 500,00 com piso viável e R$ 833,33 com Maior Resto (Hamilton)', () => {
    const res500 = generateCategoryBudgets(50_000, 'equilibrado', 2);
    expect(sumAllocations(res500)).toBe(50_000);
    expect(res500.floorsApplied).toBe(true);
    expect(res500.allocations.acougue.allocatedCentavos).toBe(16_000);
    expect(res500.allocations.laticinios.allocatedCentavos).toBe(10_000);
    expect(res500.allocations.hortifruti.allocatedCentavos).toBe(7_500);
    expect(res500.allocations.limpeza.allocatedCentavos).toBe(6_000);
    expect(res500.allocations.higiene.allocatedCentavos).toBe(5_000);
    expect(res500.allocations.outros.allocatedCentavos).toBe(5_500);

    const hamilton = allocateByWeights(
      83_333,
      FOCUS_PRESETS.equilibrado.weightsBps,
    );
    const total = CATEGORY_IDS.reduce((acc, id) => acc + hamilton[id], 0);
    expect(total).toBe(83_333);
    expect(hamilton.acougue).toBe(25_000);
    expect(hamilton.laticinios).toBe(15_000);
    expect(hamilton.hortifruti).toBe(11_667);
    expect(hamilton.limpeza).toBe(10_000);
    expect(hamilton.higiene).toBe(8_333);
    expect(hamilton.outros).toBe(13_333);
  });

  it('mantém soma exata === totalCentavos em 100+ valores variados e todos os modos', () => {
    const testValues = [1, 7, 99, 100, 1234, 39_999, 40_000, 50_000, 83_333, 100_000, 120_000, 250_000];
    for (const total of testValues) {
      for (const household of [1, 2, 4]) {
        for (const mode of ['equilibrado', 'carnes', 'saudavel', 'despensa', 'economia'] as const) {
          const res = generateCategoryBudgets(total, mode, household);
          expect(sumAllocations(res)).toBe(total);
        }
      }
    }
  });

  it('classifica limiares de status sem sobreposição (<75%, 75-94.99%, 95-100%, >100%)', () => {
    expect(getBudgetStatus(7499, 10_000)).toBe('healthy');
    expect(getBudgetStatus(7500, 10_000)).toBe('warning');
    expect(getBudgetStatus(9499, 10_000)).toBe('warning');
    expect(getBudgetStatus(9500, 10_000)).toBe('critical');
    expect(getBudgetStatus(10_000, 10_000)).toBe('critical');
    expect(getBudgetStatus(10_001, 10_000)).toBe('over');
  });

  it('sugere rebalanceamento zero-sum protegendo itens pendentes', () => {
    const emptySnap = (
      limitCentavos: number,
      inCartCentavos = 0,
      pendingEstimatedCentavos = 0,
      pendingCount = 0,
    ): CategorySpendSnapshot => ({
      limitCentavos,
      inCartCentavos,
      pendingEstimatedCentavos,
      pendingCount,
    });

    const snapshots: Record<CategoryId, CategorySpendSnapshot> = {
      acougue: emptySnap(45_600, 40_000, 5_600, 1),
      laticinios: emptySnap(20_400, 23_400, 0, 0), // estourou R$ 30,00
      hortifruti: emptySnap(14_400, 8_000, 6_400, 2), // comprometido com pendentes -> sobra 0
      limpeza: emptySnap(12_000, 10_000, 0, 0), // concluída, sobra 2000
      higiene: emptySnap(10_800, 10_800, 0, 0),
      outros: emptySnap(16_800, 14_800, 0, 0), // sobra 2000 (prioridade 0)
    };

    const suggestion = suggestRebalance('laticinios', 3_000, snapshots, 'carnes');
    expect(suggestion.coveredCentavos).toBe(3_000);
    expect(suggestion.remainingDeficitCentavos).toBe(0);
    expect(suggestion.transfers[0]).toEqual({
      fromCategoryId: 'outros',
      toCategoryId: 'laticinios',
      amountCentavos: 2_000,
    });
    expect(suggestion.transfers[1]).toEqual({
      fromCategoryId: 'limpeza',
      toCategoryId: 'laticinios',
      amountCentavos: 1_000,
    });
  });

  it('gera traduções físicas coerentes para a cesta (peça de queijo + caixa de leite e carnes)', () => {
    const res = generateCategoryBudgets(100_000, 'equilibrado', 2);
    const allocMap = {} as Record<CategoryId, number>;
    for (const id of CATEGORY_IDS) allocMap[id] = res.allocations[id].allocatedCentavos;

    const hints = getPhysicalBasketHints(allocMap, 2);
    expect(hints.length).toBe(4);
    expect(hints[0]?.categoryId).toBe('acougue');
    expect(hints[0]?.summary).toContain('frango');
    expect(hints[1]?.categoryId).toBe('laticinios');
    expect(hints[1]?.summary).toContain('peça de queijo');
    expect(hints[1]?.summary).toContain('caixa de leite');
  });
});
