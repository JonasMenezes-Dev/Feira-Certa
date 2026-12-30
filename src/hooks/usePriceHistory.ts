import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { normalizeCategoryId } from '../domain/categories';
import {
  computeInflationSummary,
  computeMonthlyComparison,
  computeProductPriceComparisons,
  type InflationSummary,
  type MonthlyComparisonEntry,
  type ProductPriceComparison,
} from '../domain/priceHistory';
import { db } from '../storage/db';

export interface PriceHistoryData {
  readonly monthly: readonly MonthlyComparisonEntry[];
  readonly productComparisons: readonly ProductPriceComparison[];
  readonly summary: InflationSummary;
  readonly isLoading: boolean;
}

export function usePriceHistory(): PriceHistoryData {
  const raw = useLiveQuery(async () => {
    const [sessions, items, priceHistory] = await Promise.all([
      db.sessions.toArray(),
      db.items.toArray(),
      db.priceHistory.toArray(),
    ]);
    return { sessions, items, priceHistory };
  }, []);

  return useMemo<PriceHistoryData>(() => {
    const isLoading = raw === undefined;
    const sessions = raw?.sessions ?? [];
    const items = (raw?.items ?? []).map((item) => {
      const cat = normalizeCategoryId(item.categoryId);
      return cat === item.categoryId ? item : { ...item, categoryId: cat };
    });
    const priceHistory = (raw?.priceHistory ?? []).map((entry) => {
      const cat = normalizeCategoryId(entry.categoryId);
      return cat === entry.categoryId ? entry : { ...entry, categoryId: cat };
    });

    const monthly = computeMonthlyComparison(sessions, items);
    const productComparisons = computeProductPriceComparisons(priceHistory);
    const summary = computeInflationSummary(productComparisons);

    return {
      monthly,
      productComparisons,
      summary,
      isLoading,
    };
  }, [raw]);
}
