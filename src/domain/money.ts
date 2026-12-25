import { CATEGORY_IDS, CATEGORY_MAP } from './categories';
import { TOTAL_WEIGHT_BPS } from './presets';
import type {
  BasisPoints,
  CategoryId,
  Centavos,
  Grams,
  PromoRule,
} from './types';

export const MAX_UNIT_PRICE_CENTAVOS: Centavos = 5_000_000; // R$ 50.000,00 (evita código de barras)
export const MAX_QUANTITY = 999;
export const MAX_WEIGHT_GRAMS: Grams = 100_000; // 100 kg
export const MIN_HOUSEHOLD_SIZE = 1;
export const MAX_HOUSEHOLD_SIZE = 20;

export function assertSafeNonNegativeInt(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} deve ser um inteiro seguro >= 0 (recebido: ${value}).`);
  }
  return value;
}

export function assertValidCentavos(
  value: Centavos,
  label = 'valorCentavos',
  maxValue: Centavos = Number.MAX_SAFE_INTEGER,
): Centavos {
  assertSafeNonNegativeInt(value, label);
  if (value > maxValue) {
    throw new RangeError(`${label} excede o limite máximo permitido (${maxValue}).`);
  }
  return value;
}

export function assertValidHouseholdSize(householdSize: number): number {
  if (
    !Number.isSafeInteger(householdSize) ||
    householdSize < MIN_HOUSEHOLD_SIZE ||
    householdSize > MAX_HOUSEHOLD_SIZE
  ) {
    throw new RangeError(
      `householdSize deve ser um inteiro entre ${MIN_HOUSEHOLD_SIZE} e ${MAX_HOUSEHOLD_SIZE} (recebido: ${householdSize}).`,
    );
  }
  return householdSize;
}

/**
 * Formata inteiros de centavos em moeda pt-BR ("R$ 1.200,00" ou "-R$ 14,90")
 * sem jamais passar por divisão IEEE 754 em float.
 */
export function formatBRL(centavos: Centavos): string {
  if (!Number.isSafeInteger(centavos)) {
    throw new RangeError(`formatBRL requer inteiro seguro (recebido: ${centavos}).`);
  }
  const isNegative = centavos < 0;
  const abs = Math.abs(centavos);
  const reais = Math.floor(abs / 100);
  const cents = abs % 100;

  const reaisStr = reais
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const centsStr = cents.toString().padStart(2, '0');

  return `${isNegative ? '-' : ''}R$ ${reaisStr},${centsStr}`;
}

/**
 * Converte string monetária brasileira ("R$ 1.200,50", "19,99", "3.40", "15")
 * diretamente para centavos inteiros SEM usar parseFloat.
 * Rejeita negativos, 3+ casas decimais, NaN e valores acima de MAX_UNIT_PRICE_CENTAVOS.
 */
export function parseBRLToCentavos(rawInput: string): Centavos {
  const cleaned = rawInput
    .trim()
    .replace(/^R\$\s*/i, '')
    .replace(/\s+/g, '');

  if (cleaned.length === 0) {
    throw new RangeError('Valor monetário vazio.');
  }
  if (cleaned.startsWith('-')) {
    throw new RangeError(`Valor monetário negativo não permitido: "${rawInput}".`);
  }

  let integerPartStr: string;
  let decimalPartStr = '';

  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');

  if (hasComma) {
    // Formato pt-BR: pontos são milhares, vírgula é decimal
    const parts = cleaned.split(',');
    if (parts.length !== 2) {
      throw new RangeError(`Formato monetário inválido: "${rawInput}".`);
    }
    const intRaw = parts[0] ?? '';
    const decRaw = parts[1] ?? '';

    if (!/^\d{1,3}(\.\d{3})*$|^\d+$/.test(intRaw)) {
      throw new RangeError(`Parte inteira inválida em "${rawInput}".`);
    }
    if (!/^\d{1,2}$/.test(decRaw)) {
      throw new RangeError(
        `Casas decimais inválidas (máximo 2 dígitos) em "${rawInput}".`,
      );
    }
    integerPartStr = intRaw.replace(/\./g, '');
    decimalPartStr = decRaw;
  } else if (hasDot) {
    // Pode ser separador de milhar ("1.200") ou decimal com ponto ("19.99" / "3.5")
    const parts = cleaned.split('.');
    if (parts.length === 2 && /^\d+$/.test(parts[0] ?? '') && /^\d{1,2}$/.test(parts[1] ?? '')) {
      integerPartStr = parts[0] ?? '0';
      decimalPartStr = parts[1] ?? '';
    } else if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
      integerPartStr = cleaned.replace(/\./g, '');
      decimalPartStr = '';
    } else {
      throw new RangeError(`Formato monetário inválido: "${rawInput}".`);
    }
  } else {
    if (!/^\d+$/.test(cleaned)) {
      throw new RangeError(`Formato monetário inválido: "${rawInput}".`);
    }
    integerPartStr = cleaned;
  }

  const paddedCents = decimalPartStr.padEnd(2, '0');
  const reais = Number.parseInt(integerPartStr, 10);
  const cents = Number.parseInt(paddedCents, 10);

  if (!Number.isSafeInteger(reais) || !Number.isSafeInteger(cents)) {
    throw new RangeError(`Valor monetário fora do limite seguro: "${rawInput}".`);
  }

  const total = reais * 100 + cents;
  return assertValidCentavos(total, 'valor monetário', MAX_UNIT_PRICE_CENTAVOS);
}

export type ItemPriceCalculationInput =
  | {
      readonly pricingType: 'unit';
      readonly quantity: number;
      readonly unitPriceCentavos: Centavos | null;
      readonly promoRule?: PromoRule | null;
      readonly isFreebie?: boolean;
    }
  | {
      readonly pricingType: 'weight';
      readonly weightGrams: Grams;
      readonly unitPriceCentavos: Centavos | null;
      readonly scaleLabelTotalCentavos?: Centavos | null;
      readonly promoRule?: PromoRule | null;
      readonly isFreebie?: boolean;
    };

function applyPercentOff(subtotalCentavos: Centavos, discountBps: BasisPoints): Centavos {
  if (!Number.isSafeInteger(discountBps) || discountBps < 0 || discountBps > TOTAL_WEIGHT_BPS) {
    throw new RangeError(`discountBps inválido: ${discountBps}`);
  }
  const discount = Math.floor((subtotalCentavos * discountBps + 5_000) / 10_000);
  return Math.max(0, subtotalCentavos - discount);
}

/**
 * Calcula o total de um item em centavos inteiros puros (zero float):
 * - Freebie -> 0
 * - Peso com etiqueta da balança -> usa scaleLabelTotalCentavos diretamente
 * - Peso sem etiqueta -> Half-Up inteiro: Math.floor((weightGrams * pricePerKg + 500) / 1000)
 * - Unitário -> suporta atacarejo (wholesale_threshold), Leve X Pague Y e desconto percentual.
 */
export function calculateItemTotalCentavos(item: ItemPriceCalculationInput): Centavos {
  if (item.isFreebie) {
    return 0;
  }

  if (item.pricingType === 'weight') {
    if (
      !Number.isSafeInteger(item.weightGrams) ||
      item.weightGrams < 1 ||
      item.weightGrams > MAX_WEIGHT_GRAMS
    ) {
      throw new RangeError(`weightGrams fora do intervalo 1..${MAX_WEIGHT_GRAMS}: ${item.weightGrams}`);
    }

    if (item.scaleLabelTotalCentavos != null) {
      return assertValidCentavos(
        item.scaleLabelTotalCentavos,
        'scaleLabelTotalCentavos',
        MAX_UNIT_PRICE_CENTAVOS,
      );
    }

    if (item.unitPriceCentavos == null) {
      return 0;
    }
    const pricePerKg = assertValidCentavos(
      item.unitPriceCentavos,
      'unitPriceCentavos',
      MAX_UNIT_PRICE_CENTAVOS,
    );
    const subtotal = Math.floor((item.weightGrams * pricePerKg + 500) / 1_000);

    if (item.promoRule?.kind === 'percent_off') {
      return applyPercentOff(subtotal, item.promoRule.discountBps);
    }
    return subtotal;
  }

  // Unitário
  if (
    !Number.isSafeInteger(item.quantity) ||
    item.quantity < 1 ||
    item.quantity > MAX_QUANTITY
  ) {
    throw new RangeError(`quantity fora do intervalo 1..${MAX_QUANTITY}: ${item.quantity}`);
  }

  if (item.unitPriceCentavos == null) {
    return 0;
  }

  const baseUnitPrice = assertValidCentavos(
    item.unitPriceCentavos,
    'unitPriceCentavos',
    MAX_UNIT_PRICE_CENTAVOS,
  );

  const promo = item.promoRule ?? null;
  if (!promo) {
    return item.quantity * baseUnitPrice;
  }

  switch (promo.kind) {
    case 'wholesale_threshold': {
      assertSafeNonNegativeInt(promo.minQty, 'minQty');
      const wholesalePrice = assertValidCentavos(
        promo.wholesaleUnitPriceCentavos,
        'wholesaleUnitPriceCentavos',
        MAX_UNIT_PRICE_CENTAVOS,
      );
      const effectiveUnitPrice =
        item.quantity >= promo.minQty ? wholesalePrice : baseUnitPrice;
      return item.quantity * effectiveUnitPrice;
    }
    case 'buy_x_pay_y': {
      if (
        !Number.isSafeInteger(promo.buyQty) ||
        !Number.isSafeInteger(promo.payQty) ||
        promo.buyQty < 2 ||
        promo.payQty < 1 ||
        promo.payQty >= promo.buyQty
      ) {
        throw new RangeError(
          `Promoção buy_x_pay_y inválida: Leve ${promo.buyQty} Pague ${promo.payQty}`,
        );
      }
      const fullGroups = Math.floor(item.quantity / promo.buyQty);
      const remainder = item.quantity % promo.buyQty;
      const chargedQty = fullGroups * promo.payQty + remainder;
      return chargedQty * baseUnitPrice;
    }
    case 'percent_off': {
      const subtotal = item.quantity * baseUnitPrice;
      return applyPercentOff(subtotal, promo.discountBps);
    }
  }
}

/**
 * Alocação exata pelo Método do Maior Resto (Hamilton) em inteiros puros.
 * Desempate determinístico: maior resto -> maior peso bps -> ordem canônica da categoria.
 * Garante invariante: sum(resultado) === totalCentavos.
 */
export function allocateByWeights(
  totalCentavos: Centavos,
  weightsBps: Readonly<Record<CategoryId, BasisPoints>>,
): Record<CategoryId, Centavos> {
  assertValidCentavos(totalCentavos, 'totalCentavos');

  let weightSum = 0;
  for (const catId of CATEGORY_IDS) {
    const w = weightsBps[catId];
    assertSafeNonNegativeInt(w, `weightBps[${catId}]`);
    weightSum += w;
  }

  if (weightSum <= 0) {
    throw new RangeError('A soma dos pesos deve ser maior que zero.');
  }

  const entries = CATEGORY_IDS.map((categoryId) => {
    const weight = weightsBps[categoryId];
    const numerator = totalCentavos * weight;
    const quotient = Math.floor(numerator / weightSum);
    const remainder = numerator % weightSum;
    return {
      categoryId,
      weight,
      quotient,
      remainder,
      order: CATEGORY_MAP[categoryId].order,
    };
  });

  let allocatedSum = 0;
  const result = {} as Record<CategoryId, Centavos>;
  for (const entry of entries) {
    result[entry.categoryId] = entry.quotient;
    allocatedSum += entry.quotient;
  }

  const leftover = totalCentavos - allocatedSum;
  if (leftover > 0) {
    const sorted = [...entries].sort((a, b) => {
      if (b.remainder !== a.remainder) return b.remainder - a.remainder;
      if (b.weight !== a.weight) return b.weight - a.weight;
      return a.order - b.order;
    });

    for (let i = 0; i < leftover; i++) {
      const winner = sorted[i];
      if (!winner) break;
      result[winner.categoryId] += 1;
    }
  }

  // Asserção final inegociável de integridade
  let finalSum = 0;
  for (const catId of CATEGORY_IDS) {
    finalSum += result[catId];
  }
  if (finalSum !== totalCentavos) {
    throw new Error(
      `Falha na invariante de alocação Hamilton: soma=${finalSum} !== total=${totalCentavos}`,
    );
  }

  return result;
}
