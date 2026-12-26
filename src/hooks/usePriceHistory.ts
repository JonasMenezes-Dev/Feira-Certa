import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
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
    const items = raw?.items ?? [];
    const priceHistory = raw?.priceHistory ?? [];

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
