import Dexie, { type EntityTable } from 'dexie';
import type {
  CategoryBudget,
  FocusPreset,
  LearnedCategoryEntry,
  PriceHistoryEntry,
  ShoppingItem,
  ShoppingSession,
} from '../domain/types';

export const DB_NAME = 'feiracerta-db';
export const CURRENT_SCHEMA_VERSION = 2;

export class FeiraCertaDatabase extends Dexie {
  sessions!: EntityTable<ShoppingSession, 'id'>;
  categoryBudgets!: EntityTable<CategoryBudget, 'id'>;
  items!: EntityTable<ShoppingItem, 'id'>;
  priceHistory!: EntityTable<PriceHistoryEntry, 'id'>;
  focusPresets!: EntityTable<FocusPreset, 'id'>;
  learnedCategories!: EntityTable<LearnedCategoryEntry, 'normalizedName'>;

  constructor(name: string = DB_NAME) {
    super(name);
    this.version(1).stores({
      sessions: 'id, monthKey, status, updatedAt, deletedAt',
      categoryBudgets: 'id, sessionId, [sessionId+categoryId]',
      items:
        'id, sessionId, [sessionId+status], [sessionId+categoryId], normalizedName, &idempotencyKey, deletedAt',
      priceHistory:
        'id, [normalizedName+recordedAt], categoryId, sessionId, &idempotencyKey',
      focusPresets: 'id, isCustom',
    });
    this.version(CURRENT_SCHEMA_VERSION).stores({
      sessions: 'id, monthKey, status, updatedAt, deletedAt',
      categoryBudgets: 'id, sessionId, [sessionId+categoryId]',
      items:
        'id, sessionId, [sessionId+status], [sessionId+categoryId], normalizedName, &idempotencyKey, deletedAt',
      priceHistory:
        'id, [normalizedName+recordedAt], categoryId, sessionId, &idempotencyKey',
      focusPresets: 'id, isCustom',
      learnedCategories: 'normalizedName, categoryId, updatedAt',
    });
  }
}

export const db = new FeiraCertaDatabase();

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return false;
  }
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
