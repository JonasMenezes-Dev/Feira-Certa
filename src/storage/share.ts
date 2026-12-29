import LZString from 'lz-string';
import { z } from 'zod';
import { CATEGORY_IDS, CATEGORY_MAP, normalizeCategoryId } from '../domain/categories';
import { formatBRL, MAX_HOUSEHOLD_SIZE, MAX_QUANTITY, MAX_UNIT_PRICE_CENTAVOS, MAX_WEIGHT_GRAMS, MIN_HOUSEHOLD_SIZE } from '../domain/money';
import { FOCUS_MODE_IDS, FOCUS_PRESETS } from '../domain/presets';
import type {
  CategoryBudget,
  CategoryId,
  FocusModeId,
  PriceHistoryEntry,
  ShoppingItem,
  ShoppingSession,
} from '../domain/types';
import { CURRENT_SCHEMA_VERSION, db, type FeiraCertaDatabase } from './db';

const ACCEPTED_CATEGORY_IDS: [string, ...string[]] = [
  'outros',
  ...CATEGORY_IDS.filter((id) => id !== 'outros'),
  'mercearia',
  'padaria',
  'bebidas',
];

const CategoryIdSchema = z
  .enum(ACCEPTED_CATEGORY_IDS)
  .transform((raw): CategoryId => normalizeCategoryId(raw));

const FocusModeIdSchema = z.enum(
  FOCUS_MODE_IDS as [FocusModeId, ...FocusModeId[]],
);

const NonNegIntSchema = z.number().int().nonnegative();

// ---------- 1. Link Compacto LZ-String (#/importar?v=1&d=...) ----------

const CompactShareItemSchema = z.object({
  n: z.string().min(1).max(120), // name
  c: CategoryIdSchema, // categoryId
  t: z.enum(['u', 'w']), // unit | weight
  q: z.number().int().min(1).max(MAX_QUANTITY).optional(), // quantity (unit)
  g: z.number().int().min(1).max(MAX_WEIGHT_GRAMS).optional(), // weightGrams (weight)
  p: NonNegIntSchema.max(MAX_UNIT_PRICE_CENTAVOS).nullable().optional(), // unitPriceCentavos
  k: z.string().max(32).nullable().optional(), // packageLabel
});

export const CompactSharePayloadSchema = z.object({
  v: z.literal(1),
  t: z.string().min(1).max(100), // title
  m: z.string().regex(/^\d{4}-\d{2}$/), // monthKey
  h: z.number().int().min(MIN_HOUSEHOLD_SIZE).max(MAX_HOUSEHOLD_SIZE), // householdSize
  b: NonNegIntSchema, // totalBudgetCentavos
  f: FocusModeIdSchema, // focusMode
  i: z.array(CompactShareItemSchema).max(300),
});

export type CompactSharePayload = z.infer<typeof CompactSharePayloadSchema>;

export const MAX_SHARE_URL_LENGTH = 1800;

export function buildCompactSharePayload(
  session: ShoppingSession,
  items: readonly ShoppingItem[],
): CompactSharePayload {
  return {
    v: 1,
    t: session.title,
    m: session.monthKey,
    h: session.householdSize,
    b: session.totalBudgetCentavos,
    f: session.focusMode,
    i: items
      .filter((item) => item.deletedAt === null)
      .map((item) => ({
        n: item.name,
        c: normalizeCategoryId(item.categoryId),
        t: item.pricingType === 'weight' ? 'w' : 'u',
        ...(item.pricingType === 'weight'
          ? { g: item.weightGrams }
          : { q: item.quantity }),
        ...(item.unitPriceCentavos != null ? { p: item.unitPriceCentavos } : {}),
        ...(item.packageLabel ? { k: item.packageLabel } : {}),
      })),
  };
}

export function encodeShareLink(
  session: ShoppingSession,
  items: readonly ShoppingItem[],
  baseUrl = '',
): { encoded: string; url: string; exceedsUrlLimit: boolean } {
  const payload = buildCompactSharePayload(session, items);
  const json = JSON.stringify(payload);
  const encoded = LZString.compressToEncodedURIComponent(json);
  const url = `${baseUrl}#/importar?v=1&d=${encoded}`;
  return {
    encoded,
    url,
    exceedsUrlLimit: url.length > MAX_SHARE_URL_LENGTH,
  };
}

export function decodeSharePayload(encoded: string): CompactSharePayload {
  if (!encoded || encoded.length > 50_000) {
    throw new Error('Link de compartilhamento inválido ou corrompido.');
  }
  const json = LZString.decompressFromEncodedURIComponent(encoded);
  if (!json) {
    throw new Error('Não foi possível descompactar os dados do link.');
  }
  const parsed: unknown = JSON.parse(json);
  return CompactSharePayloadSchema.parse(parsed);
}

// ---------- 2. Export / Import Backup JSON (Zod + ACID + Idempotência) ----------

const PromoRuleSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('buy_x_pay_y'),
    buyQty: z.number().int().min(2),
    payQty: z.number().int().min(1),
  }),
  z.object({
    kind: z.literal('wholesale_threshold'),
    minQty: z.number().int().min(2),
    wholesaleUnitPriceCentavos: NonNegIntSchema.max(MAX_UNIT_PRICE_CENTAVOS),
  }),
  z.object({
    kind: z.literal('percent_off'),
    discountBps: z.number().int().min(0).max(10_000),
  }),
]);

const ShoppingSessionSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  monthKey: z.string().regex(/^\d{4}-\d{2}$/),
  status: z.enum(['planning', 'shopping', 'completed', 'archived']),
  householdSize: z.number().int().min(MIN_HOUSEHOLD_SIZE).max(MAX_HOUSEHOLD_SIZE),
  totalBudgetCentavos: NonNegIntSchema,
  focusMode: FocusModeIdSchema,
  storeName: z.string().nullable(),
  schemaVersion: z.number().int().min(1),
  createdAt: NonNegIntSchema,
  updatedAt: NonNegIntSchema,
  completedAt: NonNegIntSchema.nullable(),
  deletedAt: NonNegIntSchema.nullable(),
});

const CategoryBudgetSchema = z.object({
  id: z.string().min(1),
  sessionId: z.string().min(1),
  categoryId: CategoryIdSchema,
  weightBps: z.number().int().min(0).max(10_000),
  allocatedCentavos: NonNegIntSchema,
  rebalancedDeltaCentavos: z.number().int(),
  isLocked: z.boolean(),
  updatedAt: NonNegIntSchema,
});

const BaseItemSchema = {
  id: z.string().min(1),
  sessionId: z.string().min(1),
  name: z.string().min(1),
  normalizedName: z.string().min(1),
  packageLabel: z.string().nullable(),
  categoryId: CategoryIdSchema,
  status: z.enum(['pending', 'in_cart', 'skipped']),
  estimatedPriceCentavos: NonNegIntSchema.nullable(),
  totalCentavos: NonNegIntSchema,
  promoRule: PromoRuleSchema.nullable(),
  isFreebie: z.boolean().optional(),
  rawInput: z.string().nullable(),
  sortOrder: z.number().int(),
  idempotencyKey: z.string().min(1),
  createdAt: NonNegIntSchema,
  updatedAt: NonNegIntSchema,
  checkedAt: NonNegIntSchema.nullable(),
  deletedAt: NonNegIntSchema.nullable(),
};

const ShoppingItemSchema = z.discriminatedUnion('pricingType', [
  z.object({
    ...BaseItemSchema,
    pricingType: z.literal('unit'),
    unitPriceCentavos: NonNegIntSchema.nullable(),
    quantity: z.number().int().min(1).max(MAX_QUANTITY),
    weightGrams: z.null(),
  }),
  z.object({
    ...BaseItemSchema,
    pricingType: z.literal('weight'),
    unitPriceCentavos: NonNegIntSchema.nullable(),
    scaleLabelTotalCentavos: NonNegIntSchema.nullable(),
    quantity: z.literal(1),
    weightGrams: z.number().int().min(1).max(MAX_WEIGHT_GRAMS),
  }),
]);

const PriceHistoryEntrySchema = z.object({
  id: z.string().min(1),
  normalizedName: z.string().min(1),
  displayName: z.string().min(1),
  packageLabel: z.string().nullable(),
  categoryId: CategoryIdSchema,
  pricingType: z.enum(['unit', 'weight']),
  unitPriceCentavos: NonNegIntSchema,
  storeName: z.string().nullable(),
  sessionId: z.string().min(1),
  recordedAt: NonNegIntSchema,
  idempotencyKey: z.string().min(1),
});

export const BackupFileSchema = z.object({
  app: z.literal('feira-certa'),
  schemaVersion: z.number().int().min(1),
  exportedAt: NonNegIntSchema,
  sessions: z.array(ShoppingSessionSchema),
  categoryBudgets: z.array(CategoryBudgetSchema),
  items: z.array(ShoppingItemSchema),
  priceHistory: z.array(PriceHistoryEntrySchema),
});

export type BackupFile = z.infer<typeof BackupFileSchema>;

export async function exportBackupJson(
  database: FeiraCertaDatabase = db,
): Promise<string> {
  const [sessions, categoryBudgets, items, priceHistory] = await Promise.all([
    database.sessions.toArray(),
    database.categoryBudgets.toArray(),
    database.items.toArray(),
    database.priceHistory.toArray(),
  ]);

  const payload: BackupFile = {
    app: 'feira-certa',
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt: Date.now(),
    sessions,
    categoryBudgets,
    items,
    priceHistory,
  };

  return JSON.stringify(payload, null, 2);
}

export async function importBackupJson(
  jsonString: string,
  database: FeiraCertaDatabase = db,
): Promise<{ sessionsImported: number; itemsImported: number; historyImported: number }> {
  const parsed: unknown = JSON.parse(jsonString);
  const backup = BackupFileSchema.parse(parsed);

  let sessionsImported = 0;
  let itemsImported = 0;
  let historyImported = 0;

  await database.transaction(
    'rw',
    database.sessions,
    database.categoryBudgets,
    database.items,
    database.priceHistory,
    async () => {
      for (const session of backup.sessions as ShoppingSession[]) {
        await database.sessions.put(session);
        sessionsImported++;
      }

      if (backup.categoryBudgets.length > 0) {
        // Consolida budgets legados (mercearia/padaria/bebidas -> outros) por sessão
        const mergedBudgets = new Map<string, CategoryBudget>();
        for (const rawBudget of backup.categoryBudgets as CategoryBudget[]) {
          const catId = normalizeCategoryId(rawBudget.categoryId);
          const mergedId = `${rawBudget.sessionId}:${catId}`;
          const existing = mergedBudgets.get(mergedId);
          if (!existing) {
            mergedBudgets.set(mergedId, {
              ...rawBudget,
              id: mergedId,
              categoryId: catId,
            });
          } else {
            mergedBudgets.set(mergedId, {
              ...existing,
              weightBps: Math.min(10_000, existing.weightBps + rawBudget.weightBps),
              allocatedCentavos: existing.allocatedCentavos + rawBudget.allocatedCentavos,
              rebalancedDeltaCentavos:
                existing.rebalancedDeltaCentavos + rawBudget.rebalancedDeltaCentavos,
              isLocked: existing.isLocked || rawBudget.isLocked,
              updatedAt: Math.max(existing.updatedAt, rawBudget.updatedAt),
            });
          }
        }
        await database.categoryBudgets.bulkPut(Array.from(mergedBudgets.values()));
      }

      for (const item of backup.items as ShoppingItem[]) {
        const existing = await database.items
          .where('idempotencyKey')
          .equals(item.idempotencyKey)
          .first();
        if (!existing) {
          await database.items.put(item);
          itemsImported++;
        }
      }

      for (const entry of backup.priceHistory as PriceHistoryEntry[]) {
        const existing = await database.priceHistory
          .where('idempotencyKey')
          .equals(entry.idempotencyKey)
          .first();
        if (!existing) {
          await database.priceHistory.put(entry);
          historyImported++;
        }
      }
    },
  );

  return { sessionsImported, itemsImported, historyImported };
}

// ---------- 3. Texto Formatado para WhatsApp ----------

export function formatWhatsAppShoppingList(
  session: ShoppingSession,
  items: readonly ShoppingItem[],
): string {
  const active = items.filter((i) => i.deletedAt === null);
  const lines: string[] = [
    `*Feira Certa — ${session.title}*`,
    `Casa: ${session.householdSize} ${session.householdSize === 1 ? 'pessoa' : 'pessoas'} | Meta: ${formatBRL(session.totalBudgetCentavos)} | Foco: ${FOCUS_PRESETS[session.focusMode].shortName}`,
    '',
  ];

  for (const catId of CATEGORY_IDS) {
    const catItems = active.filter((i) => normalizeCategoryId(i.categoryId) === catId);
    if (catItems.length === 0) continue;

    lines.push(`*${CATEGORY_MAP[catId].name}*`);
    for (const item of catItems) {
      const check = item.status === 'in_cart' ? '✅' : item.status === 'skipped' ? '⏭️' : '⬜';
      const measure =
        item.pricingType === 'weight'
          ? `${(item.weightGrams / 1000).toFixed(item.weightGrams % 1000 === 0 ? 0 : 2).replace('.', ',')} kg`
          : `${item.quantity}x${item.packageLabel ? ` (${item.packageLabel})` : ''}`;
      const priceStr =
        item.totalCentavos > 0 ? ` — ${formatBRL(item.totalCentavos)}` : '';
      lines.push(`${check} ${measure} ${item.name}${priceStr}`);
    }
    lines.push('');
  }

  return lines.join('\n').trim();
}

export function formatWhatsAppSummary(
  session: ShoppingSession,
  budgets: readonly CategoryBudget[],
  items: readonly ShoppingItem[],
): string {
  const inCart = items.filter((i) => i.deletedAt === null && i.status === 'in_cart');
  const totalSpent = inCart.reduce((acc, i) => acc + i.totalCentavos, 0);
  const diff = session.totalBudgetCentavos - totalSpent;

  const spentByCat = new Map<CategoryId, number>();
  for (const catId of CATEGORY_IDS) spentByCat.set(catId, 0);
  for (const item of inCart) {
    const catId = normalizeCategoryId(item.categoryId);
    spentByCat.set(catId, (spentByCat.get(catId) ?? 0) + item.totalCentavos);
  }

  const budgetByCat = new Map<CategoryId, number>();
  for (const b of budgets) {
    const catId = normalizeCategoryId(b.categoryId);
    budgetByCat.set(catId, (budgetByCat.get(catId) ?? 0) + b.allocatedCentavos);
  }

  const ranked = [...CATEGORY_IDS]
    .map((catId) => ({
      catId,
      spent: spentByCat.get(catId) ?? 0,
      limit: budgetByCat.get(catId) ?? 0,
    }))
    .filter((r) => r.spent > 0)
    .sort((a, b) => b.spent - a.spent);

  const lines: string[] = [
    `*Raio-X Feira Certa — ${session.title}*`,
    `Casa: ${session.householdSize} ${session.householdSize === 1 ? 'pessoa' : 'pessoas'} | Foco: ${FOCUS_PRESETS[session.focusMode].shortName}`,
    `Total gasto: *${formatBRL(totalSpent)}* (Meta: ${formatBRL(session.totalBudgetCentavos)})`,
    diff >= 0
      ? `✅ Economia de ${formatBRL(diff)}`
      : `⚠️ ${formatBRL(Math.abs(diff))} acima da meta`,
    '',
    '*Onde gastamos mais:*',
  ];

  ranked.forEach((row, index) => {
    const shareTenths =
      totalSpent > 0 ? Math.floor((row.spent * 1000 + Math.floor(totalSpent / 2)) / totalSpent) : 0;
    const shareStr = `${Math.floor(shareTenths / 10)},${shareTenths % 10}%`;
    lines.push(
      `${index + 1}. ${CATEGORY_MAP[row.catId].shortName}: ${formatBRL(row.spent)} (${shareStr})`,
    );
  });

  const topItems = [...inCart]
    .filter((i) => i.totalCentavos > 0)
    .sort((a, b) => b.totalCentavos - a.totalCentavos)
    .slice(0, 5);

  if (topItems.length > 0) {
    lines.push('', '*Top itens que mais pesaram:*');
    topItems.forEach((item, index) => {
      lines.push(`${index + 1}. ${item.name} — ${formatBRL(item.totalCentavos)}`);
    });
  }

  return lines.join('\n').trim();
}
