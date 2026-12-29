import { normalizeCategoryId } from '../domain/categories';
import { classifyProduct, normalizeProductKey } from '../domain/categorizer';
import type { CategoryId, Centavos } from '../domain/types';
import { db } from '../storage/db';

const OPEN_FOOD_FACTS_BASE_URL = 'https://world.openfoodfacts.org/api/v2/product';
const FETCH_TIMEOUT_MS = 5000;
const MAX_APPENDED_QUANTITY_LENGTH = 20;

export interface BarcodeLookupResult {
  found: boolean;
  barcode: string;
  name: string;
  categoryId: CategoryId;
  fromCache: boolean;
  lastPriceCentavos: Centavos | null;
}

interface OpenFoodFactsProduct {
  product_name?: string;
  product_name_pt?: string;
  brands?: string;
  quantity?: string;
}

interface OpenFoodFactsResponse {
  status?: number;
  product?: OpenFoodFactsProduct;
}

function sanitizeBarcode(rawBarcode: string): string {
  return rawBarcode.replace(/\D/g, '');
}

function notFoundResult(barcode: string): BarcodeLookupResult {
  return {
    found: false,
    barcode,
    name: '',
    categoryId: 'outros',
    fromCache: false,
    lastPriceCentavos: null,
  };
}

function buildProductName(product: OpenFoodFactsProduct): string {
  const baseName = (product.product_name_pt || product.product_name || product.brands || '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!baseName) {
    return '';
  }

  const quantity = (product.quantity ?? '').replace(/\s+/g, ' ').trim();
  if (!quantity || quantity.length > MAX_APPENDED_QUANTITY_LENGTH) {
    return baseName;
  }

  const compactBase = baseName.toLowerCase().replace(/\s+/g, '');
  const compactQuantity = quantity.toLowerCase().replace(/\s+/g, '');

  if (compactQuantity && !compactBase.includes(compactQuantity)) {
    return `${baseName} ${quantity}`;
  }

  return baseName;
}

export async function lookupBarcode(
  rawBarcode: string,
  learnedMap?: ReadonlyMap<string, CategoryId>,
): Promise<BarcodeLookupResult> {
  const barcode = sanitizeBarcode(rawBarcode);
  if (!barcode) {
    return notFoundResult('');
  }

  // 1. Cache local offline-first (0ms)
  try {
    const cached = await db.barcodeCatalog.get(barcode);
    if (cached) {
      let categoryId = normalizeCategoryId(cached.categoryId);
      if (learnedMap && learnedMap.size > 0) {
        const directLearned = learnedMap.get(cached.normalizedName);
        if (directLearned) {
          categoryId = normalizeCategoryId(directLearned);
        } else {
          const classified = classifyProduct(cached.name, learnedMap);
          if (classified.source === 'learned') {
            categoryId = normalizeCategoryId(classified.categoryId);
          }
        }
      }

      return {
        found: true,
        barcode,
        name: cached.name,
        categoryId,
        fromCache: true,
        lastPriceCentavos: cached.lastPriceCentavos,
      };
    }
  } catch {
    // Segue para consulta remota se leitura local falhar
  }

  // 2. Consulta gratuita Open Food Facts com timeout curto de 5s
  if (typeof fetch !== 'function') {
    return notFoundResult(barcode);
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, FETCH_TIMEOUT_MS);

  try {
    const url = `${OPEN_FOOD_FACTS_BASE_URL}/${barcode}.json?fields=product_name,product_name_pt,brands,quantity`;
    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      return notFoundResult(barcode);
    }

    const data = (await response.json()) as OpenFoodFactsResponse;
    if (data.status !== 1 || !data.product) {
      return notFoundResult(barcode);
    }

    const name = buildProductName(data.product);
    if (!name) {
      return notFoundResult(barcode);
    }

    const { categoryId } = classifyProduct(name, learnedMap);
    const normalizedName = normalizeProductKey(name);

    try {
      await db.barcodeCatalog.put({
        barcode,
        name,
        normalizedName,
        categoryId,
        lastPriceCentavos: null,
        updatedAt: Date.now(),
      });
    } catch {
      // Não bloqueia retorno caso o cache local falhe
    }

    return {
      found: true,
      barcode,
      name,
      categoryId,
      fromCache: false,
      lastPriceCentavos: null,
    };
  } catch {
    return notFoundResult(barcode);
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function saveBarcodeProduct(
  rawBarcode: string,
  name: string,
  categoryId: CategoryId,
  lastPriceCentavos?: Centavos | null,
): Promise<void> {
  const barcode = sanitizeBarcode(rawBarcode);
  const trimmedName = name.replace(/\s+/g, ' ').trim();
  if (!barcode || !trimmedName) {
    return;
  }

  let resolvedPrice: Centavos | null = lastPriceCentavos ?? null;
  if (lastPriceCentavos === undefined) {
    const existing = await db.barcodeCatalog.get(barcode);
    resolvedPrice = existing?.lastPriceCentavos ?? null;
  }

  await db.barcodeCatalog.put({
    barcode,
    name: trimmedName,
    normalizedName: normalizeProductKey(trimmedName),
    categoryId: normalizeCategoryId(categoryId),
    lastPriceCentavos: resolvedPrice,
    updatedAt: Date.now(),
  });
}
