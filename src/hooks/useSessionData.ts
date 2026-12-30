import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { getBudgetStatus, type CategorySpendSnapshot } from '../domain/budgetEngine';
import { CATEGORY_IDS, normalizeCategoryId } from '../domain/categories';
import { calculateItemTotalCentavos } from '../domain/money';
import { lookupReferencePriceCentavos } from '../domain/presets';
import type {
  BudgetStatus,
  CategoryBudget,
  CategoryId,
  Centavos,
  ShoppingItem,
  ShoppingSession,
} from '../domain/types';
import { db } from '../storage/db';

export interface CategoryLiveStat {
  readonly categoryId: CategoryId;
  readonly budget: CategoryBudget | null;
  readonly allocatedCentavos: Centavos;
  readonly inCartCentavos: Centavos;
  readonly pendingEstimatedCentavos: Centavos;
  readonly pendingCount: number;
  readonly inCartCount: number;
  readonly skippedCount: number;
  readonly status: BudgetStatus;
  readonly overByCentavos: Centavos;
}

export interface ActiveSessionData {
  readonly isLoading: boolean;
  readonly sessions: readonly ShoppingSession[];
  readonly activeSession: ShoppingSession | null;
  readonly budgets: readonly CategoryBudget[];
  readonly items: readonly ShoppingItem[];
  readonly priceHistoryMap: Readonly<Record<string, Centavos>>;
  readonly categoryHistoryMap: Readonly<Record<string, CategoryId>>;
  readonly learnedCategoriesMap: ReadonlyMap<string, CategoryId>;
  readonly inCartCentavos: Centavos;
  readonly pendingEstimatedCentavos: Centavos;
  readonly pendingWithoutEstimateCount: number;
  readonly projectedTotalCentavos: Centavos;
  readonly remainingCentavos: Centavos;
  readonly budgetStatus: BudgetStatus;
  readonly projectedStatus: BudgetStatus;
  readonly inCartCount: number;
  readonly pendingCount: number;
  readonly totalActiveItemCount: number;
  readonly categoryStats: Readonly<Record<CategoryId, CategoryLiveStat>>;
  readonly categorySnapshots: Readonly<Record<CategoryId, CategorySpendSnapshot>>;
  readonly overBudgetCategories: readonly CategoryLiveStat[];
}

function estimatePendingItemCentavos(
  item: ShoppingItem,
  priceHistoryMap: Readonly<Record<string, Centavos>>,
): Centavos | null {
  // Nível 1: preço já informado ou estimado no próprio item
  const unitCandidate =
    item.unitPriceCentavos ??
    item.estimatedPriceCentavos ??
    priceHistoryMap[item.normalizedName] ??
    lookupReferencePriceCentavos(item.normalizedName);

  if (item.pricingType === 'weight') {
    if (item.scaleLabelTotalCentavos != null) {
      return item.scaleLabelTotalCentavos;
    }
    if (unitCandidate == null) return null;
    return calculateItemTotalCentavos({
      pricingType: 'weight',
      weightGrams: item.weightGrams,
      unitPriceCentavos: unitCandidate,
      promoRule: item.promoRule,
      isFreebie: item.isFreebie,
    });
  }

  if (unitCandidate == null) return null;
  return calculateItemTotalCentavos({
    pricingType: 'unit',
    quantity: item.quantity,
    unitPriceCentavos: unitCandidate,
    promoRule: item.promoRule,
    isFreebie: item.isFreebie,
  });
}

export function useLearnedCategories(): ReadonlyMap<string, CategoryId> {
  const learnedRaw = useLiveQuery(async () => {
    return db.learnedCategories.toArray();
  }, []);

  return useMemo(() => {
    const map = new Map<string, CategoryId>();
    if (!learnedRaw) return map;
    for (const entry of learnedRaw) {
      map.set(entry.normalizedName, normalizeCategoryId(entry.categoryId));
    }
    return map;
  }, [learnedRaw]);
}

export function useSessionData(selectedSessionId: string | null): ActiveSessionData {
  const learnedCategoriesMap = useLearnedCategories();
  const sessionsRaw = useLiveQuery(async () => {
    const all = await db.sessions.toArray();
    return all
      .filter((s) => s.deletedAt === null)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, []);

  const activeSession = useMemo<ShoppingSession | null>(() => {
    if (!sessionsRaw || sessionsRaw.length === 0) return null;
    if (selectedSessionId) {
      const found = sessionsRaw.find((s) => s.id === selectedSessionId);
      if (found) return found;
    }
    return sessionsRaw.find((s) => s.status !== 'archived') ?? sessionsRaw[0] ?? null;
  }, [sessionsRaw, selectedSessionId]);

  const activeId = activeSession?.id ?? null;

  const budgetsRaw = useLiveQuery(async () => {
    if (!activeId) return [] as CategoryBudget[];
    return db.categoryBudgets.where('sessionId').equals(activeId).toArray();
  }, [activeId]);

  const itemsRaw = useLiveQuery(async () => {
    if (!activeId) return [] as ShoppingItem[];
    const all = await db.items.where('sessionId').equals(activeId).toArray();
    return all
      .filter((i) => i.deletedAt === null)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [activeId]);

  const historyRaw = useLiveQuery(async () => {
    const entries = await db.priceHistory.toArray();
    entries.sort((a, b) => a.recordedAt - b.recordedAt);
    return entries;
  }, []);

  return useMemo<ActiveSessionData>(() => {
    const isLoading = sessionsRaw === undefined;
    const sessions = sessionsRaw ?? [];
    const rawBudgets = budgetsRaw ?? [];
    const items: ShoppingItem[] = (itemsRaw ?? []).map((item) => {
      const normalizedCat = normalizeCategoryId(item.categoryId);
      return normalizedCat === item.categoryId ? item : { ...item, categoryId: normalizedCat };
    });
    const history = (historyRaw ?? []).map((entry) => {
      const normalizedCat = normalizeCategoryId(entry.categoryId);
      return normalizedCat === entry.categoryId ? entry : { ...entry, categoryId: normalizedCat };
    });

    const priceHistoryMap: Record<string, Centavos> = {};
    const categoryHistoryMap: Record<string, CategoryId> = {};
    for (const entry of history) {
      priceHistoryMap[entry.normalizedName] = entry.unitPriceCentavos;
      categoryHistoryMap[entry.normalizedName] = entry.categoryId;
    }

    // Consolida budgets legados (ex.: mercearia/padaria/bebidas -> outros) sem perder 1 centavo
    const budgetByCat = new Map<CategoryId, CategoryBudget>();
    for (const b of rawBudgets) {
      const normalizedCat = normalizeCategoryId(b.categoryId);
      const existing = budgetByCat.get(normalizedCat);
      if (!existing) {
        budgetByCat.set(
          normalizedCat,
          normalizedCat === b.categoryId
            ? b
            : { ...b, id: `${b.sessionId}:${normalizedCat}`, categoryId: normalizedCat },
        );
      } else {
        budgetByCat.set(normalizedCat, {
          ...existing,
          weightBps: existing.weightBps + b.weightBps,
          allocatedCentavos: existing.allocatedCentavos + b.allocatedCentavos,
          rebalancedDeltaCentavos: existing.rebalancedDeltaCentavos + b.rebalancedDeltaCentavos,
          isLocked: existing.isLocked || b.isLocked,
          updatedAt: Math.max(existing.updatedAt, b.updatedAt),
        });
      }
    }
    const budgets: CategoryBudget[] = CATEGORY_IDS.map((catId) => budgetByCat.get(catId)).filter(
      (b): b is CategoryBudget => b !== undefined,
    );

    let inCartCentavos = 0;
    let pendingEstimatedCentavos = 0;
    let pendingWithoutEstimateCount = 0;
    let inCartCount = 0;
    let pendingCount = 0;

    const catInCart = {} as Record<CategoryId, Centavos>;
    const catPendingEst = {} as Record<CategoryId, Centavos>;
    const catPendingCnt = {} as Record<CategoryId, number>;
    const catInCartCnt = {} as Record<CategoryId, number>;
    const catSkippedCnt = {} as Record<CategoryId, number>;

    for (const catId of CATEGORY_IDS) {
      catInCart[catId] = 0;
      catPendingEst[catId] = 0;
      catPendingCnt[catId] = 0;
      catInCartCnt[catId] = 0;
      catSkippedCnt[catId] = 0;
    }

    for (const item of items) {
      if (item.status === 'in_cart') {
        inCartCount++;
        inCartCentavos += item.totalCentavos;
        catInCart[item.categoryId] += item.totalCentavos;
        catInCartCnt[item.categoryId] += 1;
      } else if (item.status === 'pending') {
        pendingCount++;
        catPendingCnt[item.categoryId] += 1;
        const est = estimatePendingItemCentavos(item, priceHistoryMap);
        if (est != null) {
          pendingEstimatedCentavos += est;
          catPendingEst[item.categoryId] += est;
        } else {
          pendingWithoutEstimateCount++;
        }
      } else {
        catSkippedCnt[item.categoryId] += 1;
      }
    }

    const totalBudget = activeSession?.totalBudgetCentavos ?? 0;
    const projectedTotalCentavos = inCartCentavos + pendingEstimatedCentavos;
    const remainingCentavos = totalBudget - inCartCentavos;
    const budgetStatus = getBudgetStatus(inCartCentavos, totalBudget);
    const projectedStatus = getBudgetStatus(projectedTotalCentavos, totalBudget);

    const categoryStats = {} as Record<CategoryId, CategoryLiveStat>;
    const categorySnapshots = {} as Record<CategoryId, CategorySpendSnapshot>;
    const overBudgetCategories: CategoryLiveStat[] = [];

    for (const catId of CATEGORY_IDS) {
      const budget = budgetByCat.get(catId) ?? null;
      const allocatedCentavos = budget?.allocatedCentavos ?? 0;
      const spent = catInCart[catId];
      const status = getBudgetStatus(spent, allocatedCentavos);
      const overByCentavos = Math.max(0, spent - allocatedCentavos);

      const stat: CategoryLiveStat = {
        categoryId: catId,
        budget,
        allocatedCentavos,
        inCartCentavos: spent,
        pendingEstimatedCentavos: catPendingEst[catId],
        pendingCount: catPendingCnt[catId],
        inCartCount: catInCartCnt[catId],
        skippedCount: catSkippedCnt[catId],
        status,
        overByCentavos,
      };
      categoryStats[catId] = stat;
      categorySnapshots[catId] = {
        limitCentavos: allocatedCentavos,
        inCartCentavos: spent,
        pendingEstimatedCentavos: catPendingEst[catId],
        pendingCount: catPendingCnt[catId],
        isLocked: budget?.isLocked ?? false,
      };

      if (overByCentavos > 0) {
        overBudgetCategories.push(stat);
      }
    }

    return {
      isLoading,
      sessions,
      activeSession,
      budgets,
      items,
      priceHistoryMap,
      categoryHistoryMap,
      learnedCategoriesMap,
      inCartCentavos,
      pendingEstimatedCentavos,
      pendingWithoutEstimateCount,
      projectedTotalCentavos,
      remainingCentavos,
      budgetStatus,
      projectedStatus,
      inCartCount,
      pendingCount,
      totalActiveItemCount: inCartCount + pendingCount,
      categoryStats,
      categorySnapshots,
      overBudgetCategories,
    };
  }, [sessionsRaw, activeSession, budgetsRaw, itemsRaw, historyRaw, learnedCategoriesMap]);
}
