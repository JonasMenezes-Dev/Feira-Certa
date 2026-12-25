import Dexie, { type EntityTable } from 'dexie';
import type {
  CategoryBudget,
  FocusPreset,
  PriceHistoryEntry,
  ShoppingItem,
  ShoppingSession,
} from '../domain/types';

export const DB_NAME = 'feiracerta-db';
export const CURRENT_SCHEMA_VERSION = 1;

export class FeiraCertaDatabase extends Dexie {
  sessions!: EntityTable<ShoppingSession, 'id'>;
  categoryBudgets!: EntityTable<CategoryBudget, 'id'>;
  items!: EntityTable<ShoppingItem, 'id'>;
  priceHistory!: EntityTable<PriceHistoryEntry, 'id'>;
  focusPresets!: EntityTable<FocusPreset, 'id'>;

  constructor(name: string = DB_NAME) {
    super(name);
    this.version(CURRENT_SCHEMA_VERSION).stores({
      sessions: 'id, monthKey, status, updatedAt, deletedAt',
      categoryBudgets: 'id, sessionId, [sessionId+categoryId]',
      items:
        'id, sessionId, [sessionId+status], [sessionId+categoryId], normalizedName, &idempotencyKey, deletedAt',
      priceHistory:
        'id, [normalizedName+recordedAt], categoryId, sessionId, &idempotencyKey',
      focusPresets: 'id, isCustom',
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
