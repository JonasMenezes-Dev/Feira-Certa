import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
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

describe('sessionRepo & share — Persistência ACID, Idempotência e Compartilhamento', () => {
  it('cria sessão, adiciona itens com idempotência, rebalanceia soma-zero, encerra e clona', async () => {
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

    expect(budgets).toHaveLength(9);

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
      [{ fromCategoryId: 'outros', toCategoryId: 'mercearia', amountCentavos: 1000 }],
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

  it('persiste e recupera categorias aprendidas localmente (Dexie v2)', async () => {
    testDb = new FeiraCertaDatabase(`test-learned-${Date.now()}`);

    await saveLearnedCategory('2x Ração do Thor 3kg', 'outros', testDb);
    await saveLearnedCategory('Creme de Leite 200g', 'mercearia', testDb);

    const learnedMap = await getLearnedCategoriesMap(testDb);
    expect(learnedMap.get('racao do thor')).toBe('outros');
    expect(learnedMap.get('creme de leite')).toBe('mercearia');

    // Sobrescreve aprendizado existente
    await saveLearnedCategory('Creme de leite', 'laticinios', testDb);
    const updatedMap = await getLearnedCategoriesMap(testDb);
    expect(updatedMap.get('creme de leite')).toBe('laticinios');
  });
});
