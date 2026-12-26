import { describe, expect, it } from 'vitest';
import {
  computeDeltaBps,
  computeInflationSummary,
  computeMonthlyComparison,
  computeProductPriceComparisons,
  formatDeltaBps,
  formatMonthKeyPtBr,
} from '../priceHistory';
import type {
  PriceHistoryEntry,
  ShoppingItem,
  ShoppingSession,
} from '../types';

function makeSession(
  overrides: Partial<ShoppingSession> & { id: string; monthKey: string },
): ShoppingSession {
  return {
    title: `Compra ${overrides.monthKey}`,
    status: 'completed',
    householdSize: 2,
    totalBudgetCentavos: 100_000,
    focusMode: 'equilibrado',
    storeName: null,
    schemaVersion: 2,
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    completedAt: 1_700_000_010_000,
    deletedAt: null,
    ...overrides,
  };
}

function makeUnitItem(
  overrides: Partial<Extract<ShoppingItem, { pricingType: 'unit' }>> & {
    id: string;
    sessionId: string;
    totalCentavos: number;
  },
): ShoppingItem {
  return {
    pricingType: 'unit',
    name: 'Arroz 5kg',
    normalizedName: 'arroz',
    packageLabel: '5kg',
    categoryId: 'mercearia',
    status: 'in_cart',
    estimatedPriceCentavos: null,
    unitPriceCentavos: overrides.totalCentavos,
    quantity: 1,
    weightGrams: null,
    promoRule: null,
    rawInput: null,
    sortOrder: 0,
    idempotencyKey: `key-${overrides.id}`,
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    checkedAt: 1_700_000_005_000,
    deletedAt: null,
    ...overrides,
  };
}

function makeHistoryEntry(
  overrides: Partial<PriceHistoryEntry> & {
    id: string;
    normalizedName: string;
    displayName: string;
    unitPriceCentavos: number;
    recordedAt: number;
  },
): PriceHistoryEntry {
  return {
    packageLabel: null,
    categoryId: 'mercearia',
    pricingType: 'unit',
    storeName: null,
    sessionId: 'sess-1',
    idempotencyKey: `ph-${overrides.id}`,
    ...overrides,
  };
}

describe('priceHistory domain (inteiros em centavos e bps)', () => {
  describe('computeDeltaBps e formatDeltaBps', () => {
    it('calcula 5190 -> 5490 como +578 bps (+5,8%) sem drift', () => {
      const bps = computeDeltaBps(5190, 5490);
      expect(bps).toBe(578);
      expect(formatDeltaBps(bps!)).toBe('+5,8%');
    });

    it('calcula quedas e estabilidade corretamente', () => {
      const drop = computeDeltaBps(5000, 4640);
      expect(drop).toBe(-720);
      expect(formatDeltaBps(drop!)).toBe('-7,2%');

      expect(computeDeltaBps(2500, 2500)).toBe(0);
      expect(formatDeltaBps(0)).toBe('0,0%');
    });

    it('retorna null quando valor anterior é zero ou negativo', () => {
      expect(computeDeltaBps(0, 1000)).toBeNull();
      expect(computeDeltaBps(-100, 1000)).toBeNull();
    });

    it('formata monthKey pt-BR corretamente', () => {
      expect(formatMonthKeyPtBr('2026-04')).toBe('Abr/2026');
      expect(formatMonthKeyPtBr('2025-12')).toBe('Dez/2025');
      expect(formatMonthKeyPtBr('invalido')).toBe('invalido');
    });
  });

  describe('computeMonthlyComparison', () => {
    it('ordena cronologicamente, ignora deletadas/vazias e calcula deltas em centavos e bps', () => {
      const sMar = makeSession({
        id: 's-mar',
        title: 'Feira Março',
        monthKey: '2026-03',
        totalBudgetCentavos: 120_000,
        createdAt: 2000,
      });
      const sJan = makeSession({
        id: 's-jan',
        title: 'Feira Janeiro',
        monthKey: '2026-01',
        totalBudgetCentavos: 100_000,
        createdAt: 1000,
      });
      const sFev = makeSession({
        id: 's-fev',
        title: 'Feira Fevereiro',
        monthKey: '2026-02',
        totalBudgetCentavos: 110_000,
        status: 'shopping',
        createdAt: 1500,
      });
      const sDeleted = makeSession({
        id: 's-del',
        monthKey: '2026-02',
        deletedAt: 9999,
      });
      const sEmptyPlanning = makeSession({
        id: 's-plan',
        monthKey: '2026-04',
        status: 'planning',
      });

      const items: ShoppingItem[] = [
        makeUnitItem({ id: 'i1', sessionId: 's-jan', totalCentavos: 51_900 }),
        makeUnitItem({
          id: 'i1-pending',
          sessionId: 's-jan',
          status: 'pending',
          totalCentavos: 9_900,
        }),
        makeUnitItem({ id: 'i2', sessionId: 's-fev', totalCentavos: 54_900 }),
        makeUnitItem({ id: 'i3a', sessionId: 's-mar', totalCentavos: 30_000 }),
        makeUnitItem({ id: 'i3b', sessionId: 's-mar', totalCentavos: 20_000 }),
        makeUnitItem({
          id: 'i3-del',
          sessionId: 's-mar',
          totalCentavos: 15_000,
          deletedAt: 5000,
        }),
        makeUnitItem({ id: 'i-del-sess', sessionId: 's-del', totalCentavos: 80_000 }),
      ];

      const result = computeMonthlyComparison(
        [sMar, sJan, sFev, sDeleted, sEmptyPlanning],
        items,
      );

      expect(result).toHaveLength(3);
      expect(result.map((r) => r.sessionId)).toEqual(['s-jan', 's-fev', 's-mar']);

      expect(result[0]).toMatchObject({
        sessionId: 's-jan',
        spentCentavos: 51_900,
        itemCount: 1,
        deltaFromPrevCentavos: null,
        deltaFromPrevBps: null,
      });

      expect(result[1]).toMatchObject({
        sessionId: 's-fev',
        spentCentavos: 54_900,
        itemCount: 1,
        deltaFromPrevCentavos: 3_000,
        deltaFromPrevBps: 578,
      });

      expect(result[2]).toMatchObject({
        sessionId: 's-mar',
        spentCentavos: 50_000,
        itemCount: 2,
        deltaFromPrevCentavos: -4_900,
        deltaFromPrevBps: -893,
      });
    });

    it('retorna lista vazia quando não há sessões elegíveis', () => {
      expect(computeMonthlyComparison([], [])).toEqual([]);
    });
  });

  describe('computeProductPriceComparisons e computeInflationSummary', () => {
    it('agrupa múltiplos registros, calcula min/max/delta e ordena priorizando 2+ registros por maior variação absoluta', () => {
      const entries: PriceHistoryEntry[] = [
        // Café: subiu +578 bps (5190 -> 5490)
        makeHistoryEntry({
          id: 'c2',
          normalizedName: 'cafe',
          displayName: 'Café 500g',
          unitPriceCentavos: 5490,
          recordedAt: 2000,
        }),
        makeHistoryEntry({
          id: 'c1',
          normalizedName: 'cafe',
          displayName: 'Café 500g',
          unitPriceCentavos: 5190,
          recordedAt: 1000,
        }),
        // Patinho (weight): 3 registros, caiu de 4500 -> 3990 (-1133 bps)
        makeHistoryEntry({
          id: 'p1',
          normalizedName: 'patinho',
          displayName: 'Patinho Moído',
          categoryId: 'acougue',
          pricingType: 'weight',
          unitPriceCentavos: 4200,
          recordedAt: 1000,
        }),
        makeHistoryEntry({
          id: 'p2',
          normalizedName: 'patinho',
          displayName: 'Patinho Moído',
          categoryId: 'acougue',
          pricingType: 'weight',
          unitPriceCentavos: 4500,
          recordedAt: 2000,
        }),
        makeHistoryEntry({
          id: 'p3',
          normalizedName: 'patinho',
          displayName: 'Patinho Moído',
          categoryId: 'acougue',
          pricingType: 'weight',
          unitPriceCentavos: 3990,
          recordedAt: 3000,
          storeName: 'Açougue Central',
        }),
        // Leite: estável (500 -> 500 = 0 bps)
        makeHistoryEntry({
          id: 'l1',
          normalizedName: 'leite',
          displayName: 'Leite Integral',
          categoryId: 'laticinios',
          unitPriceCentavos: 500,
          recordedAt: 1000,
        }),
        makeHistoryEntry({
          id: 'l2',
          normalizedName: 'leite',
          displayName: 'Leite Integral',
          categoryId: 'laticinios',
          unitPriceCentavos: 500,
          recordedAt: 2000,
        }),
        // Azeite: 1 registro apenas
        makeHistoryEntry({
          id: 'a1',
          normalizedName: 'azeite',
          displayName: 'Azeite Extra Virgem',
          unitPriceCentavos: 4290,
          recordedAt: 3500,
        }),
      ];

      const comparisons = computeProductPriceComparisons(entries);

      // Ordem esperada: patinho (|-1133|), cafe (|+578|), leite (|0|), azeite (1 registro)
      expect(comparisons.map((c) => c.normalizedName)).toEqual([
        'patinho',
        'cafe',
        'leite',
        'azeite',
      ]);

      const patinho = comparisons[0]!;
      expect(patinho.latestPriceCentavos).toBe(3990);
      expect(patinho.previousPriceCentavos).toBe(4500);
      expect(patinho.minPriceCentavos).toBe(3990);
      expect(patinho.maxPriceCentavos).toBe(4500);
      expect(patinho.deltaCentavos).toBe(-510);
      expect(patinho.deltaBps).toBe(-1133);
      expect(patinho.occurrences).toBe(3);
      expect(patinho.history).toHaveLength(3);
      expect(patinho.history[2]?.storeName).toBe('Açougue Central');

      const cafe = comparisons[1]!;
      expect(cafe.deltaCentavos).toBe(300);
      expect(cafe.deltaBps).toBe(578);

      const leite = comparisons[2]!;
      expect(leite.deltaCentavos).toBe(0);
      expect(leite.deltaBps).toBe(0);

      const azeite = comparisons[3]!;
      expect(azeite.previousPriceCentavos).toBeNull();
      expect(azeite.deltaCentavos).toBeNull();
      expect(azeite.deltaBps).toBeNull();
      expect(azeite.occurrences).toBe(1);

      const summary = computeInflationSummary(comparisons);
      expect(summary).toEqual({
        trackedProducts: 4,
        repeatedProducts: 3,
        wentUpCount: 1,
        wentDownCount: 1,
        stableCount: 1,
        // (-1133 + 578 + 0) / 3 = -555 / 3 = -185
        averageDeltaBps: -185,
      });
    });

    it('lida corretamente com estado vazio', () => {
      const comparisons = computeProductPriceComparisons([]);
      expect(comparisons).toEqual([]);
      expect(computeInflationSummary(comparisons)).toEqual({
        trackedProducts: 0,
        repeatedProducts: 0,
        wentUpCount: 0,
        wentDownCount: 0,
        stableCount: 0,
        averageDeltaBps: null,
      });
    });
  });
});
