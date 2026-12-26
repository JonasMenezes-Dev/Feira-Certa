import type {
  CategoryId,
  Centavos,
  FocusModeId,
  PriceHistoryEntry,
  SessionStatus,
  ShoppingItem,
  ShoppingSession,
} from './types';

export interface MonthlyComparisonEntry {
  readonly sessionId: string;
  readonly title: string;
  readonly monthKey: string;
  readonly status: SessionStatus;
  readonly householdSize: number;
  readonly focusMode: FocusModeId;
  readonly budgetCentavos: Centavos;
  readonly spentCentavos: Centavos;
  readonly itemCount: number;
  readonly deltaFromPrevCentavos: number | null;
  readonly deltaFromPrevBps: number | null;
}

export interface ProductPricePoint {
  readonly recordedAt: number;
  readonly unitPriceCentavos: Centavos;
  readonly storeName: string | null;
}

export interface ProductPriceComparison {
  readonly normalizedName: string;
  readonly displayName: string;
  readonly categoryId: CategoryId;
  readonly pricingType: 'unit' | 'weight';
  readonly latestPriceCentavos: Centavos;
  readonly previousPriceCentavos: Centavos | null;
  readonly minPriceCentavos: Centavos;
  readonly maxPriceCentavos: Centavos;
  readonly deltaCentavos: number | null;
  readonly deltaBps: number | null;
  readonly occurrences: number;
  readonly history: readonly ProductPricePoint[];
}

export interface InflationSummary {
  readonly trackedProducts: number;
  readonly repeatedProducts: number;
  readonly wentUpCount: number;
  readonly wentDownCount: number;
  readonly stableCount: number;
  readonly averageDeltaBps: number | null;
}

const MONTH_LABELS_PT_BR: readonly string[] = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
] as const;

/**
 * Calcula variação percentual em pontos-base (bps) inteiros.
 * Ex.: 5190 -> 5490 retorna +578 bps (+5,8%).
 * Retorna null quando o valor anterior é <= 0 (evita divisão por zero).
 */
export function computeDeltaBps(
  previousCentavos: Centavos,
  currentCentavos: Centavos,
): number | null {
  if (!Number.isSafeInteger(previousCentavos) || !Number.isSafeInteger(currentCentavos)) {
    return null;
  }
  if (previousCentavos <= 0) {
    return null;
  }
  return Math.round(((currentCentavos - previousCentavos) * 10_000) / previousCentavos);
}

/**
 * Formata pontos-base inteiros para percentual pt-BR com 1 casa decimal
 * sem utilizar aritmética float (ex.: 578 -> "+5,8%", -720 -> "-7,2%", 0 -> "0,0%").
 */
export function formatDeltaBps(bps: number): string {
  if (!Number.isSafeInteger(bps)) {
    return '0,0%';
  }
  const sign = bps > 0 ? '+' : bps < 0 ? '-' : '';
  const absBps = Math.abs(bps);
  // Arredondamento Half-Up para décimos de ponto percentual (10 bps = 0,1%)
  const tenths = Math.floor((absBps + 5) / 10);
  const intPart = Math.floor(tenths / 10);
  const decPart = tenths % 10;
  return `${sign}${intPart},${decPart}%`;
}

/**
 * Formata "YYYY-MM" para rótulo curto pt-BR (ex.: "2026-04" -> "Abr/2026").
 */
export function formatMonthKeyPtBr(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey.trim());
  if (!match) {
    return monthKey;
  }
  const year = match[1];
  const monthIdx = Number.parseInt(match[2] ?? '', 10) - 1;
  const label = MONTH_LABELS_PT_BR[monthIdx];
  if (!label) {
    return monthKey;
  }
  return `${label}/${year}`;
}

/**
 * Agrupa sessões não deletadas (priorizando concluídas ou com itens no carrinho),
 * ordena cronologicamente (monthKey / createdAt) e calcula evolução mês a mês
 * em centavos e pontos-base inteiros.
 */
export function computeMonthlyComparison(
  sessions: readonly ShoppingSession[],
  items: readonly ShoppingItem[],
): MonthlyComparisonEntry[] {
  const spendBySession = new Map<string, { spentCentavos: Centavos; itemCount: number }>();

  for (const item of items) {
    if (item.deletedAt !== null || item.status !== 'in_cart') {
      continue;
    }
    const current = spendBySession.get(item.sessionId) ?? {
      spentCentavos: 0,
      itemCount: 0,
    };
    current.spentCentavos += item.totalCentavos;
    current.itemCount += 1;
    spendBySession.set(item.sessionId, current);
  }

  const eligibleSessions = sessions
    .filter((session) => {
      if (session.deletedAt !== null) return false;
      const stats = spendBySession.get(session.id);
      const hasItemsInCart = (stats?.itemCount ?? 0) > 0;
      return session.status === 'completed' || hasItemsInCart;
    })
    .sort((a, b) => {
      const monthDiff = a.monthKey.localeCompare(b.monthKey);
      if (monthDiff !== 0) return monthDiff;
      if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
      return a.id.localeCompare(b.id);
    });

  const results: MonthlyComparisonEntry[] = [];

  for (let i = 0; i < eligibleSessions.length; i++) {
    const session = eligibleSessions[i]!;
    const stats = spendBySession.get(session.id) ?? {
      spentCentavos: 0,
      itemCount: 0,
    };
    const prev = i > 0 ? results[i - 1]! : null;

    const deltaFromPrevCentavos =
      prev !== null ? stats.spentCentavos - prev.spentCentavos : null;
    const deltaFromPrevBps =
      prev !== null ? computeDeltaBps(prev.spentCentavos, stats.spentCentavos) : null;

    results.push({
      sessionId: session.id,
      title: session.title,
      monthKey: session.monthKey,
      status: session.status,
      householdSize: session.householdSize,
      focusMode: session.focusMode,
      budgetCentavos: session.totalBudgetCentavos,
      spentCentavos: stats.spentCentavos,
      itemCount: stats.itemCount,
      deltaFromPrevCentavos,
      deltaFromPrevBps,
    });
  }

  return results;
}

/**
 * Agrupa o histórico de preços por normalizedName em ordem cronológica ascendente
 * e calcula o preço mais recente vs. anterior, extremos (min/max) e variação em bps.
 * Ordena priorizando produtos com 2+ registros por maior variação absoluta.
 */
export function computeProductPriceComparisons(
  entries: readonly PriceHistoryEntry[],
): ProductPriceComparison[] {
  const grouped = new Map<string, PriceHistoryEntry[]>();

  for (const entry of entries) {
    const list = grouped.get(entry.normalizedName);
    if (list) {
      list.push(entry);
    } else {
      grouped.set(entry.normalizedName, [entry]);
    }
  }

  const comparisons: ProductPriceComparison[] = [];

  for (const [normalizedName, rawGroup] of grouped.entries()) {
    const sorted = [...rawGroup].sort((a, b) => {
      if (a.recordedAt !== b.recordedAt) return a.recordedAt - b.recordedAt;
      return a.id.localeCompare(b.id);
    });

    const latest = sorted[sorted.length - 1]!;
    const previous = sorted.length >= 2 ? sorted[sorted.length - 2]! : null;

    let minPriceCentavos = sorted[0]!.unitPriceCentavos;
    let maxPriceCentavos = sorted[0]!.unitPriceCentavos;

    const history: ProductPricePoint[] = sorted.map((entry) => {
      if (entry.unitPriceCentavos < minPriceCentavos) {
        minPriceCentavos = entry.unitPriceCentavos;
      }
      if (entry.unitPriceCentavos > maxPriceCentavos) {
        maxPriceCentavos = entry.unitPriceCentavos;
      }
      return {
        recordedAt: entry.recordedAt,
        unitPriceCentavos: entry.unitPriceCentavos,
        storeName: entry.storeName,
      };
    });

    const previousPriceCentavos = previous ? previous.unitPriceCentavos : null;
    const deltaCentavos =
      previousPriceCentavos !== null
        ? latest.unitPriceCentavos - previousPriceCentavos
        : null;
    const deltaBps =
      previousPriceCentavos !== null
        ? computeDeltaBps(previousPriceCentavos, latest.unitPriceCentavos)
        : null;

    comparisons.push({
      normalizedName,
      displayName: latest.displayName,
      categoryId: latest.categoryId,
      pricingType: latest.pricingType,
      latestPriceCentavos: latest.unitPriceCentavos,
      previousPriceCentavos,
      minPriceCentavos,
      maxPriceCentavos,
      deltaCentavos,
      deltaBps,
      occurrences: sorted.length,
      history,
    });
  }

  comparisons.sort((a, b) => {
    const aHasHistory = a.occurrences >= 2 ? 1 : 0;
    const bHasHistory = b.occurrences >= 2 ? 1 : 0;
    if (bHasHistory !== aHasHistory) {
      return bHasHistory - aHasHistory;
    }

    if (aHasHistory === 1) {
      const aAbsBps = Math.abs(a.deltaBps ?? 0);
      const bAbsBps = Math.abs(b.deltaBps ?? 0);
      if (bAbsBps !== aAbsBps) return bAbsBps - aAbsBps;

      const aAbsDelta = Math.abs(a.deltaCentavos ?? 0);
      const bAbsDelta = Math.abs(b.deltaCentavos ?? 0);
      if (bAbsDelta !== aAbsDelta) return bAbsDelta - aAbsDelta;
    } else {
      const aLatestAt = a.history[a.history.length - 1]?.recordedAt ?? 0;
      const bLatestAt = b.history[b.history.length - 1]?.recordedAt ?? 0;
      if (bLatestAt !== aLatestAt) return bLatestAt - aLatestAt;
    }

    return a.displayName.localeCompare(b.displayName, 'pt-BR');
  });

  return comparisons;
}

/**
 * Resume a inflação pessoal a partir da lista de comparações de produtos.
 */
export function computeInflationSummary(
  comparisons: readonly ProductPriceComparison[],
): InflationSummary {
  let repeatedProducts = 0;
  let wentUpCount = 0;
  let wentDownCount = 0;
  let stableCount = 0;
  let sumDeltaBps = 0;
  let countWithBps = 0;

  for (const item of comparisons) {
    if (item.occurrences < 2 || item.deltaCentavos === null) {
      continue;
    }
    repeatedProducts += 1;

    if (item.deltaCentavos > 0) {
      wentUpCount += 1;
    } else if (item.deltaCentavos < 0) {
      wentDownCount += 1;
    } else {
      stableCount += 1;
    }

    if (item.deltaBps !== null) {
      sumDeltaBps += item.deltaBps;
      countWithBps += 1;
    }
  }

  const averageDeltaBps =
    countWithBps > 0 ? Math.round(sumDeltaBps / countWithBps) : null;

  return {
    trackedProducts: comparisons.length,
    repeatedProducts,
    wentUpCount,
    wentDownCount,
    stableCount,
    averageDeltaBps,
  };
}
