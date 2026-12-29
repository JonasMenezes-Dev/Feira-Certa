import { describe, expect, it } from 'vitest';
import { CATEGORY_IDS } from '../categories';
import { suggestProducts } from '../productSuggestions';
import type { CategoryId, PriceHistoryEntry } from '../types';

function makeHistoryEntry(
  overrides: Partial<PriceHistoryEntry> & Pick<PriceHistoryEntry, 'displayName' | 'unitPriceCentavos'>,
): PriceHistoryEntry {
  const normalizedName =
    overrides.normalizedName ??
    overrides.displayName
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();

  return {
    id: overrides.id ?? `hist-${normalizedName}-${overrides.recordedAt ?? 1000}`,
    normalizedName,
    displayName: overrides.displayName,
    packageLabel: overrides.packageLabel ?? null,
    categoryId: overrides.categoryId ?? 'mercearia',
    pricingType: overrides.pricingType ?? 'unit',
    unitPriceCentavos: overrides.unitPriceCentavos,
    storeName: overrides.storeName ?? null,
    sessionId: overrides.sessionId ?? 'sess-1',
    recordedAt: overrides.recordedAt ?? 1000,
    idempotencyKey: overrides.idempotencyKey ?? `idem-${normalizedName}`,
  };
}

describe('productSuggestions.ts — Autocomplete Offline + Histórico', () => {
  it('retorna lista vazia para query com menos de 2 caracteres ou limit <= 0', () => {
    expect(suggestProducts('', [])).toEqual([]);
    expect(suggestProducts('a', [])).toEqual([]);
    expect(suggestProducts('  c ', [])).toEqual([]);
    expect(suggestProducts('arroz', [], undefined, 0)).toEqual([]);
  });

  it('busca sem acentos a partir de 2 caracteres no catálogo curado offline', () => {
    const results = suggestProducts('acucar', []);
    expect(results.length).toBeGreaterThanOrEqual(2);
    expect(results[0]?.name).toContain('Açúcar');
    expect(results[0]?.categoryId).toBe('mercearia');
    expect(results[0]?.fromHistory).toBe(false);
    expect(results[0]?.lastPriceCentavos).toBeNull();

    const paoResults = suggestProducts('pao', []);
    expect(paoResults.some((r) => r.name === 'Pão francês' && r.categoryId === 'padaria')).toBe(true);
  });

  it('cobre produtos populares de todas as 9 categorias', () => {
    const queries = [
      'patinho', // acougue
      'arroz', // mercearia
      'tomate', // hortifruti
      'creme de leite', // laticinios
      'pao frances', // padaria
      'refrigerante', // bebidas
      'detergente', // limpeza
      'papel higienico', // higiene
      'carvao', // outros
    ];
    const foundCategories = new Set<CategoryId>();
    for (const q of queries) {
      const first = suggestProducts(q, [])[0];
      expect(first).toBeDefined();
      if (first) foundCategories.add(first.categoryId);
    }
    for (const catId of CATEGORY_IDS) {
      expect(foundCategories.has(catId)).toBe(true);
    }
  });

  it('prioriza prefixo sobre substring ("lei" traz Leite antes de Creme de leite)', () => {
    const results = suggestProducts('lei', []);
    const leiteIdx = results.findIndex((r) => r.normalizedName.startsWith('leite'));
    const cremeIdx = results.findIndex((r) => r.normalizedName === 'creme de leite');

    expect(leiteIdx).toBeGreaterThanOrEqual(0);
    expect(cremeIdx).toBeGreaterThan(leiteIdx);
  });

  it('mescla com priceHistory, prioriza itens do histórico, deduplica e traz o preço mais recente', () => {
    const history: PriceHistoryEntry[] = [
      makeHistoryEntry({
        displayName: 'Creme de leite',
        categoryId: 'laticinios',
        unitPriceCentavos: 320,
        recordedAt: 1000,
      }),
      makeHistoryEntry({
        displayName: 'Creme de leite',
        categoryId: 'laticinios',
        unitPriceCentavos: 349,
        recordedAt: 2000, // mais recente
      }),
      makeHistoryEntry({
        displayName: 'Creme de ricota',
        categoryId: 'laticinios',
        unitPriceCentavos: 790,
        recordedAt: 1500,
      }),
    ];

    const results = suggestProducts('creme', history);

    // Dedup: "creme de leite" deve aparecer apenas uma vez
    const cremeDeLeiteMatches = results.filter((r) => r.normalizedName === 'creme de leite');
    expect(cremeDeLeiteMatches).toHaveLength(1);
    expect(cremeDeLeiteMatches[0]).toMatchObject({
      name: 'Creme de leite',
      fromHistory: true,
      lastPriceCentavos: 349,
      categoryId: 'laticinios',
    });

    // Itens do histórico vêm antes dos itens do catálogo com mesmo match de prefixo ("Creme dental")
    expect(results[0]?.fromHistory).toBe(true);
    expect(results[1]?.fromHistory).toBe(true);
    const dentalIdx = results.findIndex((r) => r.normalizedName === 'creme dental');
    expect(dentalIdx).toBeGreaterThan(1);
  });

  it('respeita learnedMap na categoria sugerida e o parâmetro limit', () => {
    const learned = new Map<string, CategoryId>([['creme de leite', 'mercearia']]);
    const results = suggestProducts('creme', [], learned, 2);

    expect(results).toHaveLength(2);
    const creme = results.find((r) => r.normalizedName === 'creme de leite');
    expect(creme?.categoryId).toBe('mercearia');
  });
});
