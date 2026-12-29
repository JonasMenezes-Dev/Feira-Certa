import type { CategoryId, CategoryMetadata } from './types';

export const CATEGORY_IDS: readonly CategoryId[] = [
  'acougue',
  'laticinios',
  'hortifruti',
  'limpeza',
  'higiene',
  'outros',
] as const;

export const FOOD_CATEGORY_IDS: readonly CategoryId[] = [
  'acougue',
  'laticinios',
  'hortifruti',
] as const;

const VALID_CATEGORY_ID_SET: ReadonlySet<string> = new Set<string>(CATEGORY_IDS);

/**
 * Helper de migração retrocompatível:
 * Mapeia categorias legadas ('mercearia' | 'padaria' | 'bebidas') e qualquer valor
 * desconhecido/nulo para 'outros', mantendo as 6 categorias canônicas intactas.
 */
export function normalizeCategoryId(raw: string | null | undefined): CategoryId {
  if (!raw) return 'outros';
  const cleaned = raw.trim().toLowerCase();
  if (VALID_CATEGORY_ID_SET.has(cleaned)) {
    return cleaned as CategoryId;
  }
  return 'outros';
}

export const CATEGORIES: readonly CategoryMetadata[] = [
  {
    id: 'acougue',
    name: 'Açougue & Proteínas',
    shortName: 'Açougue',
    icon: 'Beef',
    color: '#991B1B',
    bgColor: '#FEE2E2',
    order: 0,
    isEssential: true,
    isFood: true,
  },
  {
    id: 'laticinios',
    name: 'Laticínios & Queijos',
    shortName: 'Laticínios',
    icon: 'Milk',
    color: '#1E40AF',
    bgColor: '#DBEAFE',
    order: 1,
    isEssential: true,
    isFood: true,
  },
  {
    id: 'hortifruti',
    name: 'Hortifruti',
    shortName: 'Hortifruti',
    icon: 'Apple',
    color: '#166534',
    bgColor: '#DCFCE7',
    order: 2,
    isEssential: true,
    isFood: true,
  },
  {
    id: 'limpeza',
    name: 'Limpeza & Casa',
    shortName: 'Limpeza',
    icon: 'SprayCan',
    color: '#0F766E',
    bgColor: '#CCFBF1',
    order: 3,
    isEssential: true,
    isFood: false,
  },
  {
    id: 'higiene',
    name: 'Higiene Pessoal',
    shortName: 'Higiene',
    icon: 'Sparkles',
    color: '#6D28D9',
    bgColor: '#EDE9FE',
    order: 4,
    isEssential: true,
    isFood: false,
  },
  {
    id: 'outros',
    name: 'Geral & Extras',
    shortName: 'Geral',
    icon: 'ShoppingBag',
    color: '#4B5B56',
    bgColor: '#E5ECE9',
    order: 5,
    isEssential: false,
    isFood: false,
  },
] as const;

export const CATEGORY_MAP: Readonly<Record<CategoryId, CategoryMetadata>> =
  CATEGORIES.reduce(
    (acc, cat) => {
      acc[cat.id] = cat;
      return acc;
    },
    {} as Record<CategoryId, CategoryMetadata>,
  );

export function getCategoryMeta(id: CategoryId): CategoryMetadata {
  return CATEGORY_MAP[normalizeCategoryId(id)];
}
