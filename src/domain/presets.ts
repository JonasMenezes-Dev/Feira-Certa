import type {
  BasisPoints,
  CategoryId,
  Centavos,
  FocusModeId,
  FocusPreset,
  ReferencePriceItem,
} from './types';

export const TOTAL_WEIGHT_BPS: BasisPoints = 10_000;

export const FOCUS_MODE_IDS: readonly FocusModeId[] = [
  'equilibrado',
  'carnes',
  'saudavel',
  'despensa',
  'economia',
  'personalizado',
] as const;

export const FOCUS_PRESETS: Readonly<Record<FocusModeId, FocusPreset>> = {
  equilibrado: {
    id: 'equilibrado',
    name: 'Equilibrado',
    shortName: 'Equilibrado',
    description: 'Distribuição padrão para uma compra mensal completa sem exageros.',
    primaryCategoryId: null,
    isCustom: false,
    weightsBps: {
      acougue: 2600,
      mercearia: 2400,
      hortifruti: 1200,
      laticinios: 1000,
      padaria: 600,
      bebidas: 500,
      limpeza: 800,
      higiene: 600,
      outros: 300,
    },
  },
  carnes: {
    id: 'carnes',
    name: 'Foco em Carnes',
    shortName: 'Carnes',
    description: 'Prioriza cortes bovinos, frango, suínos e proteínas no mês.',
    primaryCategoryId: 'acougue',
    isCustom: false,
    weightsBps: {
      acougue: 3800,
      mercearia: 2000,
      hortifruti: 900,
      laticinios: 800,
      padaria: 500,
      bebidas: 500,
      limpeza: 700,
      higiene: 600,
      outros: 200,
    },
  },
  saudavel: {
    id: 'saudavel',
    name: 'Mais Saudável',
    shortName: 'Saudável',
    description: 'Reforça frutas, verduras, proteínas magras e reduz bebidas açucaradas.',
    primaryCategoryId: 'hortifruti',
    isCustom: false,
    weightsBps: {
      acougue: 2700,
      mercearia: 1800,
      hortifruti: 2200,
      laticinios: 1100,
      padaria: 500,
      bebidas: 200,
      limpeza: 700,
      higiene: 600,
      outros: 200,
    },
  },
  despensa: {
    id: 'despensa',
    name: 'Reabastecer Despensa',
    shortName: 'Despensa',
    description: 'Ideal para estocar grãos, café, limpeza e itens de casa do mês.',
    primaryCategoryId: 'mercearia',
    isCustom: false,
    weightsBps: {
      acougue: 1800,
      mercearia: 3400,
      hortifruti: 700,
      laticinios: 900,
      padaria: 500,
      bebidas: 400,
      limpeza: 1200,
      higiene: 900,
      outros: 200,
    },
  },
  economia: {
    id: 'economia',
    name: 'Modo Economia',
    shortName: 'Economia',
    description: 'Concentra o orçamento no essencial da cesta e enxuga supérfluos.',
    primaryCategoryId: 'mercearia',
    isCustom: false,
    weightsBps: {
      acougue: 2400,
      mercearia: 3200,
      hortifruti: 1200,
      laticinios: 900,
      padaria: 500,
      bebidas: 100,
      limpeza: 900,
      higiene: 700,
      outros: 100,
    },
  },
  personalizado: {
    id: 'personalizado',
    name: 'Personalizado',
    shortName: 'Personalizado',
    description: 'Ajuste livre de percentuais ou valores fixos por categoria.',
    primaryCategoryId: null,
    isCustom: true,
    weightsBps: {
      acougue: 2600,
      mercearia: 2400,
      hortifruti: 1200,
      laticinios: 1000,
      padaria: 600,
      bebidas: 500,
      limpeza: 800,
      higiene: 600,
      outros: 300,
    },
  },
};

/**
 * Pisos viáveis base para 2 pessoas (em centavos).
 * Soma das 7 essenciais = 48.500 centavos (R$ 485,00).
 */
export const ESSENTIAL_FLOORS_2P_CENTAVOS: Readonly<Record<CategoryId, Centavos>> = {
  acougue: 13_000,
  mercearia: 14_000,
  hortifruti: 6_000,
  laticinios: 5_000,
  padaria: 2_500,
  bebidas: 0,
  limpeza: 4_000,
  higiene: 4_000,
  outros: 0,
};

/** Reserva mínima preservada nas categorias discricionárias ao aplicar pisos viáveis. */
export const DISCRETIONARY_MIN_RESERVE_CENTAVOS: Centavos = 500; // R$ 5,00

/** Soft caps base (2 pessoas) para faixa ampla (> R$ 1.800,00), desativados no modo despensa. */
export const SOFT_CAPS_2P_CENTAVOS: Readonly<Partial<Record<CategoryId, Centavos>>> = {
  limpeza: 16_000,
  higiene: 13_000,
};

/** Limiares base (2 pessoas) das faixas de orçamento (em centavos). */
export const TIER_THRESHOLDS_2P_CENTAVOS = {
  partialMaxExclusive: 40_000, // < R$ 400,00
  leanMaxInclusive: 65_000, // <= R$ 650,00
  broadMinExclusive: 180_000, // > R$ 1.800,00
  acougueWarningBelow: 6_000, // < R$ 60,00 (2p)
} as const;

/** Tabela base de preços reais no Brasil (2025/2026) — Seção 5.1. */
export const REFERENCE_PRICES_BR_2025: readonly ReferencePriceItem[] = [
  { key: 'patinho', name: 'Carne bovina 1ª (Patinho / Coxão Mole)', categoryId: 'acougue', unitLabel: '1 kg', pricingType: 'weight', minCentavos: 4800, maxCentavos: 6000, medianCentavos: 5400 },
  { key: 'acem', name: 'Carne bovina 2ª (Acém / Paleta / Músculo)', categoryId: 'acougue', unitLabel: '1 kg', pricingType: 'weight', minCentavos: 3400, maxCentavos: 4600, medianCentavos: 3990 },
  { key: 'peito de frango', name: 'Peito de frango (filé / bandeja)', categoryId: 'acougue', unitLabel: '1 kg', pricingType: 'weight', minCentavos: 1500, maxCentavos: 2200, medianCentavos: 1890 },
  { key: 'lombo suino', name: 'Lombo / Bisteca suína', categoryId: 'acougue', unitLabel: '1 kg', pricingType: 'weight', minCentavos: 1990, maxCentavos: 2600, medianCentavos: 2290 },
  { key: 'ovos', name: 'Ovos brancos/vermelhos (dúzia)', categoryId: 'acougue', unitLabel: '12 un', pricingType: 'unit', minCentavos: 650, maxCentavos: 1000, medianCentavos: 850 },
  { key: 'arroz', name: 'Arroz Tipo 1 (5 kg)', categoryId: 'mercearia', unitLabel: '5 kg', pricingType: 'unit', minCentavos: 2200, maxCentavos: 2800, medianCentavos: 2500 },
  { key: 'feijao', name: 'Feijão Carioca ou Preto (1 kg)', categoryId: 'mercearia', unitLabel: '1 kg', pricingType: 'unit', minCentavos: 650, maxCentavos: 950, medianCentavos: 800 },
  { key: 'cafe', name: 'Café torrado e moído (500 g)', categoryId: 'mercearia', unitLabel: '500 g', pricingType: 'unit', minCentavos: 1700, maxCentavos: 2500, medianCentavos: 2100 },
  { key: 'oleo de soja', name: 'Óleo de soja (900 ml)', categoryId: 'mercearia', unitLabel: '900 ml', pricingType: 'unit', minCentavos: 750, maxCentavos: 900, medianCentavos: 820 },
  { key: 'acucar', name: 'Açúcar cristal / refinado (1 kg)', categoryId: 'mercearia', unitLabel: '1 kg', pricingType: 'unit', minCentavos: 350, maxCentavos: 450, medianCentavos: 400 },
  { key: 'macarrao', name: 'Macarrão espaguete / com ovos (500 g)', categoryId: 'mercearia', unitLabel: '500 g', pricingType: 'unit', minCentavos: 450, maxCentavos: 650, medianCentavos: 520 },
  { key: 'tomate', name: 'Tomate', categoryId: 'hortifruti', unitLabel: '1 kg', pricingType: 'weight', minCentavos: 700, maxCentavos: 1400, medianCentavos: 950 },
  { key: 'batata', name: 'Batata inglesa lavada', categoryId: 'hortifruti', unitLabel: '1 kg', pricingType: 'weight', minCentavos: 600, maxCentavos: 1050, medianCentavos: 790 },
  { key: 'banana', name: 'Banana (Prata / Nanica)', categoryId: 'hortifruti', unitLabel: '1 kg', pricingType: 'weight', minCentavos: 450, maxCentavos: 800, medianCentavos: 620 },
  { key: 'leite', name: 'Leite integral UHT (1 L)', categoryId: 'laticinios', unitLabel: '1 L', pricingType: 'unit', minCentavos: 500, maxCentavos: 620, medianCentavos: 550 },
  { key: 'creme de leite', name: 'Creme de leite (200 g)', categoryId: 'laticinios', unitLabel: '200 g', pricingType: 'unit', minCentavos: 250, maxCentavos: 380, medianCentavos: 340 },
  { key: 'mussarela', name: 'Queijo Mussarela', categoryId: 'laticinios', unitLabel: '1 kg', pricingType: 'weight', minCentavos: 3800, maxCentavos: 6000, medianCentavos: 4800 },
  { key: 'manteiga', name: 'Manteiga com sal (200 g)', categoryId: 'laticinios', unitLabel: '200 g', pricingType: 'unit', minCentavos: 980, maxCentavos: 1500, medianCentavos: 1200 },
  { key: 'margarina', name: 'Margarina (500 g)', categoryId: 'laticinios', unitLabel: '500 g', pricingType: 'unit', minCentavos: 600, maxCentavos: 950, medianCentavos: 780 },
  { key: 'pao de forma', name: 'Pão de forma tradicional (400–500 g)', categoryId: 'padaria', unitLabel: '500 g', pricingType: 'unit', minCentavos: 700, maxCentavos: 1200, medianCentavos: 890 },
  { key: 'refrigerante', name: 'Refrigerante (2 L)', categoryId: 'bebidas', unitLabel: '2 L', pricingType: 'unit', minCentavos: 750, maxCentavos: 1050, medianCentavos: 900 },
  { key: 'sabao em po', name: 'Sabão em pó (800 g – 1 kg)', categoryId: 'limpeza', unitLabel: '1 kg', pricingType: 'unit', minCentavos: 800, maxCentavos: 1800, medianCentavos: 1250 },
  { key: 'detergente', name: 'Detergente líquido (500 ml)', categoryId: 'limpeza', unitLabel: '500 ml', pricingType: 'unit', minCentavos: 220, maxCentavos: 400, medianCentavos: 280 },
  { key: 'papel higienico', name: 'Papel higiênico folha dupla (12 rolos)', categoryId: 'higiene', unitLabel: '12 rolos', pricingType: 'unit', minCentavos: 1500, maxCentavos: 3000, medianCentavos: 2100 },
  { key: 'creme dental', name: 'Creme dental (90 g)', categoryId: 'higiene', unitLabel: '90 g', pricingType: 'unit', minCentavos: 350, maxCentavos: 700, medianCentavos: 490 },
  { key: 'sabonete', name: 'Sabonete em barra (85–90 g)', categoryId: 'higiene', unitLabel: '90 g', pricingType: 'unit', minCentavos: 200, maxCentavos: 450, medianCentavos: 300 },
] as const;

export function lookupReferencePriceCentavos(normalizedName: string): Centavos | null {
  const lower = normalizedName.toLowerCase();
  for (const ref of REFERENCE_PRICES_BR_2025) {
    if (lower === ref.key || lower.includes(ref.key)) {
      return ref.medianCentavos;
    }
  }
  return null;
}
