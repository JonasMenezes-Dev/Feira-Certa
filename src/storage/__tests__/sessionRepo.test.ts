import 'fake-indexeddb/auto';
import LZString from 'lz-string';
import { afterEach, describe, expect, it } from 'vitest';
import type { CategoryId } from '../../domain/types';
import { FeiraCertaDatabase } from '../db';
import {
  addItem,
  applyRebalance,
  cloneSessionForNewMonth,
  completeSession,
  createSession,
  getLearnedCategoriesMap,
  getSessionWithDetails,
  saveLearnedCategory,
  updateItem,
} from '../sessionRepo';
import {
  decodeSharePayload,
  encodeShareLink,
  exportBackupJson,
  formatWhatsAppSummary,
  importBackupJson,
} from '../share';

let testDb: FeiraCertaDatabase | null = null;

afterEach(async () => {
  if (testDb) {
    await testDb.delete();
    testDb = null;
  }
});

describe('sessionRepo & share — Persistência ACID, Idempotência e Retrocompatibilidade 6 Categorias', () => {
  it('cria sessão com 6 categorias, adiciona itens com idempotência, rebalanceia soma-zero, encerra e clona', async () => {
    testDb = new FeiraCertaDatabase(`test-db-${Date.now()}`);

    const { session, budgets } = await createSession(
      {
        title: 'Compra de Maio',
        monthKey: '2026-05',
        householdSize: 2,
        totalBudgetCentavos: 120_000,
        focusMode: 'carnes',
      },
      testDb,
    );

    expect(budgets).toHaveLength(6);

    // Idempotência: mesma chave retorna mesmo registro sem duplicar
    const item1 = await addItem(
      session.id,
      {
        name: 'Creme de leite',
        categoryId: 'laticinios',
        pricingType: 'unit',
        quantity: 2,
        unitPriceCentavos: 340,
        status: 'in_cart',
        idempotencyKey: 'key-creme-1',
      },
      testDb,
    );
    const item1Dup = await addItem(
      session.id,
      {
        name: 'Creme de leite',
        categoryId: 'laticinios',
        pricingType: 'unit',
        quantity: 2,
        unitPriceCentavos: 340,
        status: 'in_cart',
        idempotencyKey: 'key-creme-1',
      },
      testDb,
    );
    expect(item1Dup.id).toBe(item1.id);
    expect(item1.totalCentavos).toBe(680);

    // Atualização de item
    const updatedItem = await updateItem(item1.id, { quantity: 3 }, testDb);
    expect(updatedItem.totalCentavos).toBe(1020);

    // Rebalanceamento soma-zero
    const rebalanced = await applyRebalance(
      session.id,
      [{ fromCategoryId: 'outros', toCategoryId: 'laticinios', amountCentavos: 1000 }],
      testDb,
    );
    const sumAfter = rebalanced.reduce((acc, b) => acc + b.allocatedCentavos, 0);
    const deltaSum = rebalanced.reduce((acc, b) => acc + b.rebalancedDeltaCentavos, 0);
    expect(sumAfter).toBe(120_000);
    expect(deltaSum).toBe(0);

    // Encerrar compra grava priceHistory uma única vez
    const completed = await completeSession(session.id, testDb);
    expect(completed.session.status).toBe('completed');
    expect(completed.historyAdded).toBe(1);

    const completedAgain = await completeSession(session.id, testDb);
    expect(completedAgain.historyAdded).toBe(0);

    // Clonar para próximo mês
    const cloned = await cloneSessionForNewMonth(
      session.id,
      { title: 'Compra de Junho', monthKey: '2026-06' },
      testDb,
    );
    expect(cloned.session.status).toBe('planning');
    expect(cloned.items).toHaveLength(1);
    expect(cloned.items[0]?.status).toBe('pending');
    expect(cloned.items[0]?.estimatedPriceCentavos).toBe(340);

    // Round-trip de link LZ-String + Backup JSON + WhatsApp summary
    const details = await getSessionWithDetails(session.id, testDb);
    expect(details).not.toBeNull();
    if (!details) return;

    const { encoded, exceedsUrlLimit } = encodeShareLink(
      details.session,
      details.items,
    );
    expect(exceedsUrlLimit).toBe(false);
    const decoded = decodeSharePayload(encoded);
    expect(decoded.h).toBe(2);
    expect(decoded.b).toBe(120_000);
    expect(decoded.i[0]?.n).toBe('Creme de leite');

    const backupStr = await exportBackupJson(testDb);
    const restoreDb = new FeiraCertaDatabase(`restore-db-${Date.now()}`);
    const restored = await importBackupJson(backupStr, restoreDb);
    expect(restored.sessionsImported).toBe(2);
    expect(restored.historyImported).toBe(1);
    await restoreDb.delete();

    const waText = formatWhatsAppSummary(
      details.session,
      details.budgets,
      details.items,
    );
    expect(waText).toContain('Feira Certa');
    expect(waText).toContain('R$ 10,20');
  });

  it('normaliza categorias legadas (mercearia/padaria/bebidas) em links LZ-String, backup JSON e leitura do IndexedDB', async () => {
    testDb = new FeiraCertaDatabase(`test-legacy-${Date.now()}`);

    // 1. Link LZ-String antigo contendo mercearia, padaria e bebidas
    const legacyShareJson = JSON.stringify({
      v: 1,
      t: 'Compra Antiga',
      m: '2026-03',
      h: 2,
      b: 100_000,
      f: 'equilibrado',
      i: [
        { n: 'Arroz 5kg', c: 'mercearia', t: 'u', q: 1, p: 2500 },
        { n: 'Pão francês', c: 'padaria', t: 'u', q: 6, p: 100 },
        { n: 'Refrigerante', c: 'bebidas', t: 'u', q: 2, p: 800 },
        { n: 'Patinho', c: 'acougue', t: 'w', g: 1000, p: 4200 },
      ],
    });
    const legacyEncoded = LZString.compressToEncodedURIComponent(legacyShareJson);
    const decoded = decodeSharePayload(legacyEncoded);
    expect(decoded.i.map((item) => item.c)).toEqual([
      'outros',
      'outros',
      'outros',
      'acougue',
    ]);

    // 2. Backup JSON antigo com 9 budgets e itens legados
    const now = Date.now();
    const legacyBackup = JSON.stringify({
      app: 'feira-certa',
      schemaVersion: 2,
      exportedAt: now,
      sessions: [
        {
          id: 'sess-legacy',
          title: 'Feira Março',
          monthKey: '2026-03',
          status: 'shopping',
          householdSize: 2,
          totalBudgetCentavos: 100_000,
          focusMode: 'equilibrado',
          storeName: null,
          schemaVersion: 2,
          createdAt: now,
          updatedAt: now,
          completedAt: null,
          deletedAt: null,
        },
      ],
      categoryBudgets: [
        { id: 'sess-legacy:acougue', sessionId: 'sess-legacy', categoryId: 'acougue', weightBps: 3000, allocatedCentavos: 30_000, rebalancedDeltaCentavos: 0, isLocked: false, updatedAt: now },
        { id: 'sess-legacy:laticinios', sessionId: 'sess-legacy', categoryId: 'laticinios', weightBps: 1800, allocatedCentavos: 18_000, rebalancedDeltaCentavos: 0, isLocked: false, updatedAt: now },
        { id: 'sess-legacy:hortifruti', sessionId: 'sess-legacy', categoryId: 'hortifruti', weightBps: 1400, allocatedCentavos: 14_000, rebalancedDeltaCentavos: 0, isLocked: false, updatedAt: now },
        { id: 'sess-legacy:limpeza', sessionId: 'sess-legacy', categoryId: 'limpeza', weightBps: 1200, allocatedCentavos: 12_000, rebalancedDeltaCentavos: 0, isLocked: false, updatedAt: now },
        { id: 'sess-legacy:higiene', sessionId: 'sess-legacy', categoryId: 'higiene', weightBps: 1000, allocatedCentavos: 10_000, rebalancedDeltaCentavos: 0, isLocked: false, updatedAt: now },
        { id: 'sess-legacy:mercearia', sessionId: 'sess-legacy', categoryId: 'mercearia', weightBps: 800, allocatedCentavos: 8_000, rebalancedDeltaCentavos: 0, isLocked: false, updatedAt: now },
        { id: 'sess-legacy:padaria', sessionId: 'sess-legacy', categoryId: 'padaria', weightBps: 400, allocatedCentavos: 4_000, rebalancedDeltaCentavos: 0, isLocked: false, updatedAt: now },
        { id: 'sess-legacy:bebidas', sessionId: 'sess-legacy', categoryId: 'bebidas', weightBps: 200, allocatedCentavos: 2_000, rebalancedDeltaCentavos: 0, isLocked: false, updatedAt: now },
        { id: 'sess-legacy:outros', sessionId: 'sess-legacy', categoryId: 'outros', weightBps: 200, allocatedCentavos: 2_000, rebalancedDeltaCentavos: 0, isLocked: false, updatedAt: now },
      ],
      items: [
        {
          id: 'item-legacy-1',
          sessionId: 'sess-legacy',
          name: 'Arroz 5kg',
          normalizedName: 'arroz',
          packageLabel: '5kg',
          categoryId: 'mercearia',
          status: 'in_cart',
          pricingType: 'unit',
          unitPriceCentavos: 2500,
          quantity: 1,
          weightGrams: null,
          estimatedPriceCentavos: 2500,
          totalCentavos: 2500,
          promoRule: null,
          rawInput: 'Arroz 5kg',
          sortOrder: 0,
          idempotencyKey: 'legacy-key-1',
          createdAt: now,
          updatedAt: now,
          checkedAt: now,
          deletedAt: null,
        },
      ],
      priceHistory: [],
    });

    const imported = await importBackupJson(legacyBackup, testDb);
    expect(imported.sessionsImported).toBe(1);
    expect(imported.itemsImported).toBe(1);

    const details = await getSessionWithDetails('sess-legacy', testDb);
    expect(details).not.toBeNull();
    expect(details?.budgets).toHaveLength(6);
    const totalAllocated = details!.budgets.reduce((acc, b) => acc + b.allocatedCentavos, 0);
    expect(totalAllocated).toBe(100_000);
    const outrosBudget = details!.budgets.find((b) => b.categoryId === 'outros');
    expect(outrosBudget?.allocatedCentavos).toBe(16_000); // 8000 + 4000 + 2000 + 2000
    expect(details?.items[0]?.categoryId).toBe('outros');
  });

  it('persiste e recupera categorias aprendidas localmente normalizando legadas (Dexie v2)', async () => {
    testDb = new FeiraCertaDatabase(`test-learned-${Date.now()}`);

    await saveLearnedCategory('2x Ração do Thor 3kg', 'outros', testDb);
    await saveLearnedCategory('Creme de Leite 200g', 'mercearia' as CategoryId, testDb);

    const learnedMap = await getLearnedCategoriesMap(testDb);
    expect(learnedMap.get('racao do thor')).toBe('outros');
    expect(learnedMap.get('creme de leite')).toBe('outros');

    // Sobrescreve aprendizado existente
    await saveLearnedCategory('Creme de leite', 'laticinios', testDb);
    const updatedMap = await getLearnedCategoriesMap(testDb);
    expect(updatedMap.get('creme de leite')).toBe('laticinios');
  });
});
