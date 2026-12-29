import { generateCategoryBudgets } from '../domain/budgetEngine';
import { CATEGORY_IDS, normalizeCategoryId } from '../domain/categories';
import { normalizeProductKey } from '../domain/categorizer';
import { normalizeItemName } from '../domain/listParser';
import {
  assertValidCentavos,
  assertValidHouseholdSize,
  calculateItemTotalCentavos,
} from '../domain/money';
import type {
  BasisPoints,
  CategoryBudget,
  CategoryId,
  Centavos,
  FocusModeId,
  Grams,
  ItemStatus,
  ParsedListItem,
  PriceHistoryEntry,
  PromoRule,
  RebalanceTransfer,
  ShoppingItem,
  ShoppingSession,
} from '../domain/types';
import { CURRENT_SCHEMA_VERSION, db, type FeiraCertaDatabase } from './db';

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export interface CreateSessionInput {
  readonly title: string;
  readonly monthKey: string; // "YYYY-MM"
  readonly householdSize: number;
  readonly totalBudgetCentavos: Centavos;
  readonly focusMode: FocusModeId;
  readonly storeName?: string | null;
  readonly customWeightsBps?: Readonly<Record<CategoryId, BasisPoints>>;
}

export interface SessionWithDetails {
  readonly session: ShoppingSession;
  readonly budgets: readonly CategoryBudget[];
  readonly items: readonly ShoppingItem[];
}

export async function createSession(
  input: CreateSessionInput,
  database: FeiraCertaDatabase = db,
): Promise<{ session: ShoppingSession; budgets: CategoryBudget[] }> {
  const householdSize = assertValidHouseholdSize(input.householdSize);
  const totalBudgetCentavos = assertValidCentavos(
    input.totalBudgetCentavos,
    'totalBudgetCentavos',
  );

  const generated = generateCategoryBudgets(
    totalBudgetCentavos,
    input.focusMode,
    householdSize,
    input.customWeightsBps,
  );

  const now = Date.now();
  const sessionId = createId();

  const session: ShoppingSession = {
    id: sessionId,
    title: input.title.trim() || `Compra ${input.monthKey}`,
    monthKey: input.monthKey,
    status: 'planning',
    householdSize,
    totalBudgetCentavos,
    focusMode: input.focusMode,
    storeName: input.storeName ?? null,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
    deletedAt: null,
  };

  const budgets: CategoryBudget[] = CATEGORY_IDS.map((categoryId) => {
    const alloc = generated.allocations[categoryId];
    return {
      id: `${sessionId}:${categoryId}`,
      sessionId,
      categoryId,
      weightBps: alloc.weightBps,
      allocatedCentavos: alloc.allocatedCentavos,
      rebalancedDeltaCentavos: 0,
      isLocked: false,
      updatedAt: now,
    };
  });

  await database.transaction(
    'rw',
    database.sessions,
    database.categoryBudgets,
    async () => {
      await database.sessions.add(session);
      await database.categoryBudgets.bulkAdd(budgets);
    },
  );

  return { session, budgets };
}

export interface UpdateSessionPlanInput {
  readonly title?: string;
  readonly householdSize?: number;
  readonly totalBudgetCentavos?: Centavos;
  readonly focusMode?: FocusModeId;
  readonly storeName?: string | null;
  readonly customWeightsBps?: Readonly<Record<CategoryId, BasisPoints>>;
}

export async function updateSessionPlan(
  sessionId: string,
  patch: UpdateSessionPlanInput,
  database: FeiraCertaDatabase = db,
): Promise<{ session: ShoppingSession; budgets: CategoryBudget[] }> {
  return database.transaction(
    'rw',
    database.sessions,
    database.categoryBudgets,
    async () => {
      const existing = await database.sessions.get(sessionId);
      if (!existing) {
        throw new Error(`Sessão não encontrada: ${sessionId}`);
      }

      const householdSize = assertValidHouseholdSize(
        patch.householdSize ?? existing.householdSize,
      );
      const totalBudgetCentavos = assertValidCentavos(
        patch.totalBudgetCentavos ?? existing.totalBudgetCentavos,
        'totalBudgetCentavos',
      );
      const focusMode = patch.focusMode ?? existing.focusMode;

      const generated = generateCategoryBudgets(
        totalBudgetCentavos,
        focusMode,
        householdSize,
        patch.customWeightsBps,
      );

      const now = Date.now();
      const updatedSession: ShoppingSession = {
        ...existing,
        title: patch.title !== undefined ? patch.title.trim() || existing.title : existing.title,
        householdSize,
        totalBudgetCentavos,
        focusMode,
        storeName: patch.storeName !== undefined ? patch.storeName : existing.storeName,
        updatedAt: now,
      };

      const budgets: CategoryBudget[] = CATEGORY_IDS.map((categoryId) => {
        const alloc = generated.allocations[categoryId];
        return {
          id: `${sessionId}:${categoryId}`,
          sessionId,
          categoryId,
          weightBps: alloc.weightBps,
          allocatedCentavos: alloc.allocatedCentavos,
          rebalancedDeltaCentavos: 0,
          isLocked: false,
          updatedAt: now,
        };
      });

      await database.sessions.put(updatedSession);
      await database.categoryBudgets.where('sessionId').equals(sessionId).delete();
      await database.categoryBudgets.bulkPut(budgets);

      return { session: updatedSession, budgets };
    },
  );
}

export interface AddItemInput {
  readonly name: string;
  readonly categoryId: CategoryId;
  readonly pricingType: 'unit' | 'weight';
  readonly quantity?: number;
  readonly weightGrams?: Grams | null;
  readonly unitPriceCentavos?: Centavos | null;
  readonly scaleLabelTotalCentavos?: Centavos | null;
  readonly estimatedPriceCentavos?: Centavos | null;
  readonly packageLabel?: string | null;
  readonly status?: ItemStatus;
  readonly promoRule?: PromoRule | null;
  readonly isFreebie?: boolean;
  readonly rawInput?: string | null;
  readonly idempotencyKey?: string;
}

export async function addItem(
  sessionId: string,
  input: AddItemInput,
  database: FeiraCertaDatabase = db,
): Promise<ShoppingItem> {
  return database.transaction('rw', database.sessions, database.items, async () => {
    const session = await database.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Sessão não encontrada: ${sessionId}`);
    }

    const idempotencyKey =
      input.idempotencyKey ?? `${sessionId}:${createId()}`;

    const duplicate = await database.items
      .where('idempotencyKey')
      .equals(idempotencyKey)
      .first();
    if (duplicate) {
      return duplicate;
    }

    const existingCount = await database.items
      .where('sessionId')
      .equals(sessionId)
      .count();

    const now = Date.now();
    const status: ItemStatus = input.status ?? 'pending';
    const normalizedName = normalizeItemName(input.name);
    const normalizedCategoryId = normalizeCategoryId(input.categoryId);

    let item: ShoppingItem;
    if (input.pricingType === 'weight') {
      const weightGrams = input.weightGrams ?? 1000;
      const unitPriceCentavos = input.unitPriceCentavos ?? null;
      const scaleLabelTotalCentavos = input.scaleLabelTotalCentavos ?? null;
      const totalCentavos = calculateItemTotalCentavos({
        pricingType: 'weight',
        weightGrams,
        unitPriceCentavos,
        scaleLabelTotalCentavos,
        promoRule: input.promoRule ?? null,
        isFreebie: input.isFreebie,
      });

      item = {
        id: createId(),
        sessionId,
        name: input.name.trim(),
        normalizedName,
        packageLabel: input.packageLabel ?? null,
        categoryId: normalizedCategoryId,
        status,
        pricingType: 'weight',
        unitPriceCentavos,
        scaleLabelTotalCentavos,
        quantity: 1,
        weightGrams,
        estimatedPriceCentavos: input.estimatedPriceCentavos ?? unitPriceCentavos,
        totalCentavos,
        promoRule: input.promoRule ?? null,
        isFreebie: input.isFreebie,
        rawInput: input.rawInput ?? null,
        sortOrder: existingCount,
        idempotencyKey,
        createdAt: now,
        updatedAt: now,
        checkedAt: status === 'in_cart' ? now : null,
        deletedAt: null,
      };
    } else {
      const quantity = input.quantity ?? 1;
      const unitPriceCentavos = input.unitPriceCentavos ?? null;
      const totalCentavos = calculateItemTotalCentavos({
        pricingType: 'unit',
        quantity,
        unitPriceCentavos,
        promoRule: input.promoRule ?? null,
        isFreebie: input.isFreebie,
      });

      item = {
        id: createId(),
        sessionId,
        name: input.name.trim(),
        normalizedName,
        packageLabel: input.packageLabel ?? null,
        categoryId: normalizedCategoryId,
        status,
        pricingType: 'unit',
        unitPriceCentavos,
        quantity,
        weightGrams: null,
        estimatedPriceCentavos: input.estimatedPriceCentavos ?? unitPriceCentavos,
        totalCentavos,
        promoRule: input.promoRule ?? null,
        isFreebie: input.isFreebie,
        rawInput: input.rawInput ?? null,
        sortOrder: existingCount,
        idempotencyKey,
        createdAt: now,
        updatedAt: now,
        checkedAt: status === 'in_cart' ? now : null,
        deletedAt: null,
      };
    }

    await database.items.add(item);
    await database.sessions.update(sessionId, {
      status: session.status === 'planning' ? 'shopping' : session.status,
      updatedAt: now,
    });

    return item;
  });
}

export async function addParsedItems(
  sessionId: string,
  parsedItems: readonly ParsedListItem[],
  duplicateStrategy: 'skip' | 'sum' | 'keep' = 'skip',
  database: FeiraCertaDatabase = db,
): Promise<ShoppingItem[]> {
  return database.transaction('rw', database.sessions, database.items, async () => {
    const session = await database.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Sessão não encontrada: ${sessionId}`);
    }

    const existingItems = (
      await database.items.where('sessionId').equals(sessionId).toArray()
    ).filter((i) => i.deletedAt === null);

    const byDedupeKey = new Map<string, ShoppingItem>();
    for (const item of existingItems) {
      byDedupeKey.set(`${item.normalizedName}::${item.packageLabel ?? ''}`, item);
    }

    const now = Date.now();
    let sortOrder = existingItems.length;
    const saved: ShoppingItem[] = [];

    for (const parsed of parsedItems) {
      const existing = byDedupeKey.get(parsed.dedupeKey);

      if (existing) {
        if (duplicateStrategy === 'skip') continue;
        if (
          duplicateStrategy === 'sum' &&
          existing.pricingType === 'unit' &&
          parsed.pricingType === 'unit'
        ) {
          const nextQty = Math.min(999, existing.quantity + parsed.quantity);
          const nextTotal = calculateItemTotalCentavos({
            pricingType: 'unit',
            quantity: nextQty,
            unitPriceCentavos: existing.unitPriceCentavos,
            promoRule: existing.promoRule,
            isFreebie: existing.isFreebie,
          });
          const updated: ShoppingItem = {
            ...existing,
            quantity: nextQty,
            totalCentavos: nextTotal,
            updatedAt: now,
          };
          await database.items.put(updated);
          byDedupeKey.set(parsed.dedupeKey, updated);
          saved.push(updated);
          continue;
        }
      }

      const idempotencyKey = `${sessionId}:parsed:${parsed.dedupeKey}:${sortOrder}`;
      const parsedCategoryId = normalizeCategoryId(parsed.categoryId);
      const newItem: ShoppingItem =
        parsed.pricingType === 'weight'
          ? {
              id: createId(),
              sessionId,
              name: parsed.name,
              normalizedName: parsed.normalizedName,
              packageLabel: parsed.packageLabel,
              categoryId: parsedCategoryId,
              status: 'pending',
              pricingType: 'weight',
              unitPriceCentavos: parsed.unitPriceCentavos,
              scaleLabelTotalCentavos: null,
              quantity: 1,
              weightGrams: parsed.weightGrams ?? 1000,
              estimatedPriceCentavos: parsed.unitPriceCentavos,
              totalCentavos: parsed.estimatedTotalCentavos ?? 0,
              promoRule: null,
              rawInput: parsed.rawInput,
              sortOrder: sortOrder++,
              idempotencyKey,
              createdAt: now,
              updatedAt: now,
              checkedAt: null,
              deletedAt: null,
            }
          : {
              id: createId(),
              sessionId,
              name: parsed.name,
              normalizedName: parsed.normalizedName,
              packageLabel: parsed.packageLabel,
              categoryId: parsedCategoryId,
              status: 'pending',
              pricingType: 'unit',
              unitPriceCentavos: parsed.unitPriceCentavos,
              quantity: parsed.quantity,
              weightGrams: null,
              estimatedPriceCentavos: parsed.unitPriceCentavos,
              totalCentavos: parsed.estimatedTotalCentavos ?? 0,
              promoRule: null,
              rawInput: parsed.rawInput,
              sortOrder: sortOrder++,
              idempotencyKey,
              createdAt: now,
              updatedAt: now,
              checkedAt: null,
              deletedAt: null,
            };

      await database.items.add(newItem);
      byDedupeKey.set(parsed.dedupeKey, newItem);
      saved.push(newItem);
    }

    await database.sessions.update(sessionId, {
      status: session.status === 'planning' ? 'shopping' : session.status,
      updatedAt: now,
    });

    return saved;
  });
}

export interface UpdateItemPatch {
  readonly name?: string;
  readonly categoryId?: CategoryId;
  readonly status?: ItemStatus;
  readonly pricingType?: 'unit' | 'weight';
  readonly quantity?: number;
  readonly weightGrams?: Grams;
  readonly unitPriceCentavos?: Centavos | null;
  readonly scaleLabelTotalCentavos?: Centavos | null;
  readonly packageLabel?: string | null;
  readonly promoRule?: PromoRule | null;
  readonly isFreebie?: boolean;
}

export async function updateItem(
  itemId: string,
  patch: UpdateItemPatch,
  database: FeiraCertaDatabase = db,
): Promise<ShoppingItem> {
  return database.transaction('rw', database.items, database.sessions, async () => {
    const existing = await database.items.get(itemId);
    if (!existing) {
      throw new Error(`Item não encontrado: ${itemId}`);
    }

    const now = Date.now();
    const nextName = patch.name !== undefined ? patch.name.trim() || existing.name : existing.name;
    const nextPricingType = patch.pricingType ?? existing.pricingType;
    const nextStatus = patch.status ?? existing.status;
    const nextPromo = patch.promoRule !== undefined ? patch.promoRule : existing.promoRule;
    const nextFreebie = patch.isFreebie !== undefined ? patch.isFreebie : existing.isFreebie;
    const nextUnitPrice =
      patch.unitPriceCentavos !== undefined
        ? patch.unitPriceCentavos
        : existing.unitPriceCentavos;

    let updated: ShoppingItem;

    if (nextPricingType === 'weight') {
      const nextWeightGrams =
        patch.weightGrams ??
        (existing.pricingType === 'weight' ? existing.weightGrams : 1000);
      const nextScaleLabel =
        patch.scaleLabelTotalCentavos !== undefined
          ? patch.scaleLabelTotalCentavos
          : existing.pricingType === 'weight'
            ? existing.scaleLabelTotalCentavos
            : null;

      const totalCentavos = calculateItemTotalCentavos({
        pricingType: 'weight',
        weightGrams: nextWeightGrams,
        unitPriceCentavos: nextUnitPrice,
        scaleLabelTotalCentavos: nextScaleLabel,
        promoRule: nextPromo,
        isFreebie: nextFreebie,
      });

      updated = {
        ...existing,
        name: nextName,
        normalizedName: normalizeItemName(nextName),
        categoryId: normalizeCategoryId(patch.categoryId ?? existing.categoryId),
        packageLabel:
          patch.packageLabel !== undefined ? patch.packageLabel : existing.packageLabel,
        status: nextStatus,
        pricingType: 'weight',
        unitPriceCentavos: nextUnitPrice,
        scaleLabelTotalCentavos: nextScaleLabel,
        quantity: 1,
        weightGrams: nextWeightGrams,
        totalCentavos,
        promoRule: nextPromo,
        isFreebie: nextFreebie,
        updatedAt: now,
        checkedAt:
          nextStatus === 'in_cart' ? existing.checkedAt ?? now : null,
      };
    } else {
      const nextQty =
        patch.quantity ?? (existing.pricingType === 'unit' ? existing.quantity : 1);
      const totalCentavos = calculateItemTotalCentavos({
        pricingType: 'unit',
        quantity: nextQty,
        unitPriceCentavos: nextUnitPrice,
        promoRule: nextPromo,
        isFreebie: nextFreebie,
      });

      updated = {
        ...existing,
        name: nextName,
        normalizedName: normalizeItemName(nextName),
        categoryId: normalizeCategoryId(patch.categoryId ?? existing.categoryId),
        packageLabel:
          patch.packageLabel !== undefined ? patch.packageLabel : existing.packageLabel,
        status: nextStatus,
        pricingType: 'unit',
        unitPriceCentavos: nextUnitPrice,
        quantity: nextQty,
        weightGrams: null,
        totalCentavos,
        promoRule: nextPromo,
        isFreebie: nextFreebie,
        updatedAt: now,
        checkedAt:
          nextStatus === 'in_cart' ? existing.checkedAt ?? now : null,
      };
    }

    await database.items.put(updated);
    await database.sessions.update(existing.sessionId, { updatedAt: now });
    return updated;
  });
}

export async function toggleItemInCart(
  itemId: string,
  database: FeiraCertaDatabase = db,
): Promise<ShoppingItem> {
  const existing = await database.items.get(itemId);
  if (!existing) throw new Error(`Item não encontrado: ${itemId}`);
  const nextStatus: ItemStatus = existing.status === 'in_cart' ? 'pending' : 'in_cart';
  return updateItem(itemId, { status: nextStatus }, database);
}

export async function skipItem(
  itemId: string,
  database: FeiraCertaDatabase = db,
): Promise<ShoppingItem> {
  return updateItem(itemId, { status: 'skipped' }, database);
}

export async function softDeleteItem(
  itemId: string,
  database: FeiraCertaDatabase = db,
): Promise<void> {
  const now = Date.now();
  await database.items.update(itemId, { deletedAt: now, updatedAt: now });
}

export async function restoreItem(
  itemId: string,
  database: FeiraCertaDatabase = db,
): Promise<void> {
  const now = Date.now();
  await database.items.update(itemId, { deletedAt: null, updatedAt: now });
}

/**
 * Executa rebalanceamento soma-zero atomicamente em única transação ACID.
 * Garante sum(deltas) === 0 e impede alocação negativa.
 */
export async function applyRebalance(
  sessionId: string,
  transfers: readonly RebalanceTransfer[],
  database: FeiraCertaDatabase = db,
): Promise<CategoryBudget[]> {
  if (transfers.length === 0) {
    return database.categoryBudgets.where('sessionId').equals(sessionId).toArray();
  }

  return database.transaction(
    'rw',
    database.sessions,
    database.categoryBudgets,
    async () => {
      const rawBudgets = await database.categoryBudgets
        .where('sessionId')
        .equals(sessionId)
        .toArray();
      if (rawBudgets.length === 0) {
        throw new Error(`Orçamentos não encontrados para a sessão: ${sessionId}`);
      }

      const budgets = consolidateLegacyBudgets(sessionId, rawBudgets);

      const deltaMap = new Map<CategoryId, number>();
      for (const t of transfers) {
        assertValidCentavos(t.amountCentavos, 'amountCentavos');
        const fromCat = normalizeCategoryId(t.fromCategoryId);
        const toCat = normalizeCategoryId(t.toCategoryId);
        if (fromCat === toCat || t.amountCentavos === 0) continue;
        deltaMap.set(fromCat, (deltaMap.get(fromCat) ?? 0) - t.amountCentavos);
        deltaMap.set(toCat, (deltaMap.get(toCat) ?? 0) + t.amountCentavos);
      }

      // Valida invariante soma-zero
      let netSum = 0;
      for (const d of deltaMap.values()) netSum += d;
      if (netSum !== 0) {
        throw new Error(`Transferência viola invariante soma-zero (soma=${netSum}).`);
      }

      const now = Date.now();
      const updatedBudgets: CategoryBudget[] = [];

      for (const b of budgets) {
        const delta = deltaMap.get(b.categoryId) ?? 0;
        const nextAllocated = b.allocatedCentavos + delta;
        if (nextAllocated < 0) {
          throw new RangeError(
            `Rebalanceamento deixaria ${b.categoryId} negativo (${nextAllocated}).`,
          );
        }
        updatedBudgets.push({
          ...b,
          allocatedCentavos: nextAllocated,
          rebalancedDeltaCentavos: b.rebalancedDeltaCentavos + delta,
          updatedAt: now,
        });
      }

      if (rawBudgets.length !== budgets.length) {
        await database.categoryBudgets.where('sessionId').equals(sessionId).delete();
      }
      await database.categoryBudgets.bulkPut(updatedBudgets);
      await database.sessions.update(sessionId, { updatedAt: now });
      return updatedBudgets;
    },
  );
}

/**
 * Encerra a compra como 'completed' e grava histórico imutável de preços
 * (append-only, protegido por idempotencyKey).
 */
export async function completeSession(
  sessionId: string,
  database: FeiraCertaDatabase = db,
): Promise<{ session: ShoppingSession; historyAdded: number }> {
  return database.transaction(
    'rw',
    database.sessions,
    database.items,
    database.priceHistory,
    async () => {
      const session = await database.sessions.get(sessionId);
      if (!session) {
        throw new Error(`Sessão não encontrada: ${sessionId}`);
      }

      const now = Date.now();
      const items = (
        await database.items.where('sessionId').equals(sessionId).toArray()
      ).filter((i) => i.deletedAt === null && i.status === 'in_cart');

      let historyAdded = 0;
      for (const item of items) {
        if (item.isFreebie || item.unitPriceCentavos == null || item.unitPriceCentavos <= 0) {
          continue;
        }
        const historyKey = `hist:${sessionId}:${item.id}`;
        const alreadyRecorded = await database.priceHistory
          .where('idempotencyKey')
          .equals(historyKey)
          .first();
        if (alreadyRecorded) continue;

        const entry: PriceHistoryEntry = {
          id: createId(),
          normalizedName: item.normalizedName,
          displayName: item.name,
          packageLabel: item.packageLabel,
          categoryId: normalizeCategoryId(item.categoryId),
          pricingType: item.pricingType,
          unitPriceCentavos: item.unitPriceCentavos,
          storeName: session.storeName,
          sessionId,
          recordedAt: now,
          idempotencyKey: historyKey,
        };
        await database.priceHistory.add(entry);
        historyAdded++;
      }

      const completedSession: ShoppingSession = {
        ...session,
        status: 'completed',
        completedAt: session.completedAt ?? now,
        updatedAt: now,
      };
      await database.sessions.put(completedSession);

      return { session: completedSession, historyAdded };
    },
  );
}

export async function reopenSession(
  sessionId: string,
  database: FeiraCertaDatabase = db,
): Promise<ShoppingSession> {
  const existing = await database.sessions.get(sessionId);
  if (!existing) throw new Error(`Sessão não encontrada: ${sessionId}`);
  const now = Date.now();
  const updated: ShoppingSession = {
    ...existing,
    status: 'shopping',
    completedAt: null,
    updatedAt: now,
  };
  await database.sessions.put(updated);
  return updated;
}

export interface CloneSessionOptions {
  readonly title: string;
  readonly monthKey: string;
  readonly totalBudgetCentavos?: Centavos;
  readonly householdSize?: number;
  readonly focusMode?: FocusModeId;
}

/**
 * Clona uma compra anterior para o novo mês, mantendo todos os itens ativos
 * como 'pending' e preservando o último preço pago como estimativa.
 */
export async function cloneSessionForNewMonth(
  sourceSessionId: string,
  options: CloneSessionOptions,
  database: FeiraCertaDatabase = db,
): Promise<SessionWithDetails> {
  return database.transaction(
    'rw',
    database.sessions,
    database.categoryBudgets,
    database.items,
    async () => {
      const source = await database.sessions.get(sourceSessionId);
      if (!source) {
        throw new Error(`Sessão de origem não encontrada: ${sourceSessionId}`);
      }

      const sourceItems = (
        await database.items.where('sessionId').equals(sourceSessionId).toArray()
      )
        .filter((i) => i.deletedAt === null)
        .sort((a, b) => a.sortOrder - b.sortOrder);

      const householdSize = assertValidHouseholdSize(
        options.householdSize ?? source.householdSize,
      );
      const totalBudgetCentavos = assertValidCentavos(
        options.totalBudgetCentavos ?? source.totalBudgetCentavos,
        'totalBudgetCentavos',
      );
      const focusMode = options.focusMode ?? source.focusMode;

      const generated = generateCategoryBudgets(
        totalBudgetCentavos,
        focusMode,
        householdSize,
      );

      const now = Date.now();
      const newSessionId = createId();

      const newSession: ShoppingSession = {
        id: newSessionId,
        title: options.title.trim() || `Compra ${options.monthKey}`,
        monthKey: options.monthKey,
        status: 'planning',
        householdSize,
        totalBudgetCentavos,
        focusMode,
        storeName: source.storeName,
        schemaVersion: CURRENT_SCHEMA_VERSION,
        createdAt: now,
        updatedAt: now,
        completedAt: null,
        deletedAt: null,
      };

      const newBudgets: CategoryBudget[] = CATEGORY_IDS.map((categoryId) => {
        const alloc = generated.allocations[categoryId];
        return {
          id: `${newSessionId}:${categoryId}`,
          sessionId: newSessionId,
          categoryId,
          weightBps: alloc.weightBps,
          allocatedCentavos: alloc.allocatedCentavos,
          rebalancedDeltaCentavos: 0,
          isLocked: false,
          updatedAt: now,
        };
      });

      const newItems: ShoppingItem[] = sourceItems.map((item, idx) => {
        const estimated = item.unitPriceCentavos ?? item.estimatedPriceCentavos;
        const base = {
          id: createId(),
          sessionId: newSessionId,
          name: item.name,
          normalizedName: item.normalizedName,
          packageLabel: item.packageLabel,
          categoryId: normalizeCategoryId(item.categoryId),
          status: 'pending' as const,
          estimatedPriceCentavos: estimated,
          totalCentavos: 0,
          promoRule: null,
          rawInput: item.rawInput,
          sortOrder: idx,
          idempotencyKey: `clone:${newSessionId}:${item.id}`,
          createdAt: now,
          updatedAt: now,
          checkedAt: null,
          deletedAt: null,
        };

        if (item.pricingType === 'weight') {
          return {
            ...base,
            pricingType: 'weight' as const,
            unitPriceCentavos: null,
            scaleLabelTotalCentavos: null,
            quantity: 1 as const,
            weightGrams: item.weightGrams,
          };
        }
        return {
          ...base,
          pricingType: 'unit' as const,
          unitPriceCentavos: null,
          quantity: item.quantity,
          weightGrams: null,
        };
      });

      await database.sessions.add(newSession);
      await database.categoryBudgets.bulkAdd(newBudgets);
      if (newItems.length > 0) {
        await database.items.bulkAdd(newItems);
      }

      return { session: newSession, budgets: newBudgets, items: newItems };
    },
  );
}

/**
 * Consolida budgets de sessões legadas (que tinham mercearia/padaria/bebidas)
 * nas 6 categorias canônicas preservando exatamente a soma de centavos e pesos.
 */
function consolidateLegacyBudgets(
  sessionId: string,
  rawBudgets: readonly CategoryBudget[],
): CategoryBudget[] {
  const byCat = new Map<CategoryId, CategoryBudget>();

  for (const b of rawBudgets) {
    const catId = normalizeCategoryId(b.categoryId);
    const existing = byCat.get(catId);
    if (!existing) {
      byCat.set(catId, {
        ...b,
        id: `${sessionId}:${catId}`,
        categoryId: catId,
      });
    } else {
      byCat.set(catId, {
        ...existing,
        weightBps: Math.min(10_000, existing.weightBps + b.weightBps),
        allocatedCentavos: existing.allocatedCentavos + b.allocatedCentavos,
        rebalancedDeltaCentavos:
          existing.rebalancedDeltaCentavos + b.rebalancedDeltaCentavos,
        isLocked: existing.isLocked || b.isLocked,
        updatedAt: Math.max(existing.updatedAt, b.updatedAt),
      });
    }
  }

  return CATEGORY_IDS.map((catId) => {
    const found = byCat.get(catId);
    if (found) return found;
    return {
      id: `${sessionId}:${catId}`,
      sessionId,
      categoryId: catId,
      weightBps: 0,
      allocatedCentavos: 0,
      rebalancedDeltaCentavos: 0,
      isLocked: false,
      updatedAt: Date.now(),
    };
  });
}

export async function getSessionWithDetails(
  sessionId: string,
  database: FeiraCertaDatabase = db,
): Promise<SessionWithDetails | null> {
  const session = await database.sessions.get(sessionId);
  if (!session || session.deletedAt !== null) return null;

  const [rawBudgets, allItems] = await Promise.all([
    database.categoryBudgets.where('sessionId').equals(sessionId).toArray(),
    database.items.where('sessionId').equals(sessionId).toArray(),
  ]);

  const budgets = consolidateLegacyBudgets(sessionId, rawBudgets);

  const items = allItems
    .filter((i) => i.deletedAt === null)
    .map((i) => {
      const normalizedCat = normalizeCategoryId(i.categoryId);
      return normalizedCat === i.categoryId ? i : { ...i, categoryId: normalizedCat };
    })
    .sort((a, b) => a.sortOrder - b.sortOrder);

  return { session, budgets, items };
}

export async function getUserCategoryHistoryMap(
  database: FeiraCertaDatabase = db,
): Promise<Record<string, CategoryId>> {
  const entries = await database.priceHistory.toArray();
  entries.sort((a, b) => a.recordedAt - b.recordedAt);
  const map: Record<string, CategoryId> = {};
  for (const entry of entries) {
    map[entry.normalizedName] = normalizeCategoryId(entry.categoryId);
  }
  return map;
}

/**
 * Grava a preferência manual de categoria do usuário para um produto,
 * permitindo que futuras entradas sejam auto-categorizadas instantaneamente.
 */
export async function saveLearnedCategory(
  productName: string,
  categoryId: CategoryId,
  database: FeiraCertaDatabase = db,
): Promise<void> {
  const normalizedName = normalizeProductKey(productName);
  if (!normalizedName) return;
  await database.learnedCategories.put({
    normalizedName,
    categoryId: normalizeCategoryId(categoryId),
    updatedAt: Date.now(),
  });
}

/**
 * Retorna o mapa completo de categorias aprendidas pelo usuário.
 */
export async function getLearnedCategoriesMap(
  database: FeiraCertaDatabase = db,
): Promise<Map<string, CategoryId>> {
  const entries = await database.learnedCategories.toArray();
  const map = new Map<string, CategoryId>();
  for (const entry of entries) {
    map.set(entry.normalizedName, normalizeCategoryId(entry.categoryId));
  }
  return map;
}
