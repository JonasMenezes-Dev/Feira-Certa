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
import { CATEGORY_IDS } from '../categories';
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

describe('money.ts — Integridade Financeira (Zero Float)', () => {
  it('converte strings pt-BR para centavos inteiros sem float', () => {
    expect(parseBRLToCentavos('19,99')).toBe(1999);
    expect(parseBRLToCentavos('R$ 1.200,50')).toBe(120_050);
    expect(parseBRLToCentavos('3,40')).toBe(340);
    expect(parseBRLToCentavos('15')).toBe(1500);
    expect(parseBRLToCentavos('0,01')).toBe(1);
    expect(parseBRLToCentavos('1.200')).toBe(120_000);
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
    // 2x creme de leite R$ 3,40
    expect(
      calculateItemTotalCentavos({
        pricingType: 'unit',
        quantity: 2,
        unitPriceCentavos: 340,
      }),
    ).toBe(680);

    // Peso 1,2kg * R$ 79,90/kg = 9588 centavos exatos
    expect(
      calculateItemTotalCentavos({
        pricingType: 'weight',
        weightGrams: 1200,
        unitPriceCentavos: 7990,
      }),
    ).toBe(9588);

    // Etiqueta da balança tem precedência sobre cálculo por kg
    expect(
      calculateItemTotalCentavos({
        pricingType: 'weight',
        weightGrams: 1200,
        unitPriceCentavos: 7990,
        scaleLabelTotalCentavos: 9590,
      }),
    ).toBe(9590);

    // Atacarejo: a partir de 3 unidades sai por R$ 4,90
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

    // Leve 3 Pague 2 com 5 unidades = paga 4
    expect(
      calculateItemTotalCentavos({
        pricingType: 'unit',
        quantity: 5,
        unitPriceCentavos: 1000,
        promoRule: { kind: 'buy_x_pay_y', buyQty: 3, payQty: 2 },
      }),
    ).toBe(4000);

    // Desconto percentual 15% (1500 bps)
    expect(
      calculateItemTotalCentavos({
        pricingType: 'unit',
        quantity: 1,
        unitPriceCentavos: 1000,
        promoRule: { kind: 'percent_off', discountBps: 1500 },
      }),
    ).toBe(850);

    // Brinde sempre 0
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

describe('budgetEngine.ts — Simulações Auditadas do Documento de Apoio', () => {
  it('valida que todos os 6 presets somam exatamente 10.000 bps', () => {
    for (const preset of Object.values(FOCUS_PRESETS)) {
      const sum = CATEGORY_IDS.reduce((acc, id) => acc + preset.weightsBps[id], 0);
      expect(sum).toBe(10_000);
    }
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

  it('Simulação Seção 5.4: R$ 600,00 modo economia (2 pessoas)', () => {
    const res = generateCategoryBudgets(60_000, 'economia', 2);
    expect(sumAllocations(res)).toBe(60_000);
    expect(res.allocations.acougue.allocatedCentavos).toBe(14_400);
    expect(res.allocations.mercearia.allocatedCentavos).toBe(19_200);
    expect(res.allocations.hortifruti.allocatedCentavos).toBe(7_200);
    expect(res.allocations.laticinios.allocatedCentavos).toBe(5_400);
    expect(res.allocations.padaria.allocatedCentavos).toBe(3_000);
    expect(res.allocations.bebidas.allocatedCentavos).toBe(600);
    expect(res.allocations.limpeza.allocatedCentavos).toBe(5_400);
    expect(res.allocations.higiene.allocatedCentavos).toBe(4_200);
    expect(res.allocations.outros.allocatedCentavos).toBe(600);
  });

  it('Simulação Seção 5.4: R$ 1.200,00 modo carnes (2 pessoas)', () => {
    const res = generateCategoryBudgets(120_000, 'carnes', 2);
    expect(sumAllocations(res)).toBe(120_000);
    expect(res.allocations.acougue.allocatedCentavos).toBe(45_600);
    expect(res.allocations.mercearia.allocatedCentavos).toBe(24_000);
    expect(res.allocations.hortifruti.allocatedCentavos).toBe(10_800);
    expect(res.allocations.laticinios.allocatedCentavos).toBe(9_600);
    expect(res.allocations.padaria.allocatedCentavos).toBe(6_000);
    expect(res.allocations.bebidas.allocatedCentavos).toBe(6_000);
    expect(res.allocations.limpeza.allocatedCentavos).toBe(8_400);
    expect(res.allocations.higiene.allocatedCentavos).toBe(7_200);
    expect(res.allocations.outros.allocatedCentavos).toBe(2_400);
  });

  it('Simulação Seção 5.3: R$ 900,00 equilibrado — 2 pessoas vs 4 pessoas (pisos viáveis)', () => {
    const res2p = generateCategoryBudgets(90_000, 'equilibrado', 2);
    expect(res2p.tier).toBe('standard');
    expect(res2p.floorsApplied).toBe(false);
    expect(sumAllocations(res2p)).toBe(90_000);
    expect(res2p.allocations.mercearia.allocatedCentavos).toBe(21_600);
    expect(res2p.allocations.higiene.allocatedCentavos).toBe(5_400);
    expect(res2p.allocations.bebidas.allocatedCentavos).toBe(4_500);
    expect(res2p.allocations.outros.allocatedCentavos).toBe(2_700);

    const res4p = generateCategoryBudgets(90_000, 'equilibrado', 4);
    expect(res4p.tier).toBe('lean');
    expect(res4p.floorsApplied).toBe(true);
    expect(sumAllocations(res4p)).toBe(90_000);
    expect(res4p.allocations.acougue.allocatedCentavos).toBe(23_400);
    expect(res4p.allocations.mercearia.allocatedCentavos).toBe(23_800);
    expect(res4p.allocations.higiene.allocatedCentavos).toBe(6_800);
    expect(res4p.allocations.bebidas.allocatedCentavos).toBe(3_100);
    expect(res4p.allocations.outros.allocatedCentavos).toBe(500);
  });

  it('Prova de borda Seção 5.4: R$ 500,00 com piso viável e R$ 833,33 com Maior Resto (Hamilton)', () => {
    const res500 = generateCategoryBudgets(50_000, 'equilibrado', 2);
    expect(sumAllocations(res500)).toBe(50_000);
    expect(res500.floorsApplied).toBe(true);
    expect(res500.allocations.mercearia.allocatedCentavos).toBe(14_000);
    expect(res500.allocations.higiene.allocatedCentavos).toBe(4_000);
    expect(res500.allocations.bebidas.allocatedCentavos).toBe(500);
    expect(res500.allocations.outros.allocatedCentavos).toBe(500);

    const hamilton = allocateByWeights(
      83_333,
      FOCUS_PRESETS.equilibrado.weightsBps,
    );
    expect(hamilton.acougue).toBe(21_666);
    expect(hamilton.mercearia).toBe(20_000);
    expect(hamilton.hortifruti).toBe(10_000);
    expect(hamilton.laticinios).toBe(8_333);
    expect(hamilton.padaria).toBe(5_000);
    expect(hamilton.bebidas).toBe(4_167);
    expect(hamilton.limpeza).toBe(6_667);
    expect(hamilton.higiene).toBe(5_000);
    expect(hamilton.outros).toBe(2_500);
    const total = CATEGORY_IDS.reduce((acc, id) => acc + hamilton[id], 0);
    expect(total).toBe(83_333);
  });

  it('mantém soma exata === totalCentavos em 100+ valores variados e todos os modos', () => {
    const testValues = [1, 7, 99, 100, 1234, 39_999, 40_000, 50_000, 83_333, 120_000, 250_000];
    for (const total of testValues) {
      for (const household of [1, 2, 4]) {
        const res = generateCategoryBudgets(total, 'equilibrado', household);
        expect(sumAllocations(res)).toBe(total);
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
      mercearia: emptySnap(24_000, 27_000, 0, 0), // estourou R$ 30,00
      hortifruti: emptySnap(10_800, 5_000, 5_800, 2), // comprometido com pendentes -> sobra 0
      laticinios: emptySnap(9_600, 9_000, 0, 0),
      padaria: emptySnap(6_000, 6_000, 0, 0),
      bebidas: emptySnap(6_000, 4_000, 0, 0), // sobra 2000
      limpeza: emptySnap(8_400, 8_400, 0, 0),
      higiene: emptySnap(7_200, 7_200, 0, 0),
      outros: emptySnap(2_400, 400, 0, 0), // sobra 2000
    };

    const suggestion = suggestRebalance('mercearia', 3_000, snapshots, 'carnes');
    expect(suggestion.coveredCentavos).toBe(3_000);
    expect(suggestion.remainingDeficitCentavos).toBe(0);
    expect(suggestion.transfers[0]).toEqual({
      fromCategoryId: 'outros',
      toCategoryId: 'mercearia',
      amountCentavos: 2_000,
    });
    expect(suggestion.transfers[1]).toEqual({
      fromCategoryId: 'bebidas',
      toCategoryId: 'mercearia',
      amountCentavos: 1_000,
    });
  });

  it('gera traduções físicas coerentes para a cesta', () => {
    const res = generateCategoryBudgets(120_000, 'carnes', 2);
    const allocMap = {} as Record<CategoryId, number>;
    for (const id of CATEGORY_IDS) allocMap[id] = res.allocations[id].allocatedCentavos;

    const hints = getPhysicalBasketHints(allocMap, 2);
    expect(hints.length).toBe(4);
    expect(hints[0]?.categoryId).toBe('acougue');
    expect(hints[0]?.summary).toContain('carne bovina de 1ª');
  });
});
