import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CategoryId } from '../../domain/types';
import { db } from '../../storage/db';
import { lookupBarcode, saveBarcodeProduct } from '../barcodeLookup';

describe('barcodeLookup — Leitor Offline-First e Open Food Facts', () => {
  beforeEach(async () => {
    await db.barcodeCatalog.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('retorna instantaneamente do cache offline sem chamar fetch e aplica override do learnedMap', async () => {
    await saveBarcodeProduct('789-1000-100103', 'Leite Integral Italac 1L', 'laticinios', 549);

    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const cachedResult = await lookupBarcode('789 1000 100103');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(cachedResult).toEqual({
      found: true,
      barcode: '7891000100103',
      name: 'Leite Integral Italac 1L',
      categoryId: 'laticinios',
      fromCache: true,
      lastPriceCentavos: 549,
    });

    // Override via learnedMap
    const learnedMap = new Map<string, CategoryId>([['leite integral italac', 'outros']]);
    const overridden = await lookupBarcode('7891000100103', learnedMap);
    expect(overridden.fromCache).toBe(true);
    expect(overridden.categoryId).toBe('outros');
    expect(overridden.lastPriceCentavos).toBe(549);
  });

  it('normaliza categorias legadas (mercearia/padaria/bebidas) gravadas no cache offline para outros', async () => {
    await db.barcodeCatalog.put({
      barcode: '7894900011517',
      name: 'Coca-Cola Original 2L',
      normalizedName: 'coca cola original',
      categoryId: 'bebidas' as CategoryId,
      lastPriceCentavos: 999,
      updatedAt: Date.now(),
    });

    const result = await lookupBarcode('7894900011517');
    expect(result.found).toBe(true);
    expect(result.fromCache).toBe(true);
    expect(result.categoryId).toBe('outros');
  });

  it('busca no Open Food Facts, classifica, anexa quantidade curta e grava automaticamente no cache local', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 1,
        product: {
          product_name: 'Tomato Sauce',
          product_name_pt: 'Molho de Tomate Tradicional',
          brands: 'Heinz',
          quantity: '340g',
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await lookupBarcode('7896102501014');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toContain(
      'https://world.openfoodfacts.org/api/v2/product/7896102501014.json',
    );
    expect(result).toEqual({
      found: true,
      barcode: '7896102501014',
      name: 'Molho de Tomate Tradicional 340g',
      categoryId: 'outros',
      fromCache: false,
      lastPriceCentavos: null,
    });

    // Verifica gravação automática no Dexie para uso offline futuro
    const saved = await db.barcodeCatalog.get('7896102501014');
    expect(saved).toBeDefined();
    expect(saved?.name).toBe('Molho de Tomate Tradicional 340g');
    expect(saved?.categoryId).toBe('outros');

    // Segunda chamada deve vir do cache sem acionar rede
    fetchMock.mockClear();
    const second = await lookupBarcode('7896102501014');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(second.found).toBe(true);
    expect(second.fromCache).toBe(true);
  });

  it('faz fallback silencioso sem lançar erro quando offline, em timeout ou produto inexistente', async () => {
    const networkErrorFetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', networkErrorFetch);

    const offlineResult = await lookupBarcode('7890000000001');
    expect(offlineResult).toEqual({
      found: false,
      barcode: '7890000000001',
      name: '',
      categoryId: 'outros',
      fromCache: false,
      lastPriceCentavos: null,
    });

    const notFoundFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: 0 }),
    });
    vi.stubGlobal('fetch', notFoundFetch);

    const missingResult = await lookupBarcode('7890000000002');
    expect(missingResult).toEqual({
      found: false,
      barcode: '7890000000002',
      name: '',
      categoryId: 'outros',
      fromCache: false,
      lastPriceCentavos: null,
    });
  });

  it('saveBarcodeProduct sanitiza código, salva preço e preserva preço anterior quando omitido', async () => {
    await saveBarcodeProduct('789-4900-01151-7', '  Coca-Cola Original 2L  ', 'outros', 999);

    const first = await db.barcodeCatalog.get('7894900011517');
    expect(first).toMatchObject({
      barcode: '7894900011517',
      name: 'Coca-Cola Original 2L',
      normalizedName: 'coca cola original',
      categoryId: 'outros',
      lastPriceCentavos: 999,
    });

    // Atualiza nome sem passar lastPriceCentavos -> mantém 999
    await saveBarcodeProduct('7894900011517', 'Coca-Cola 2L', 'outros');
    const updated = await db.barcodeCatalog.get('7894900011517');
    expect(updated?.name).toBe('Coca-Cola 2L');
    expect(updated?.lastPriceCentavos).toBe(999);
  });
});
