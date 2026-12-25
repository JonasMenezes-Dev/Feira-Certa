import type { CategoryId, CategoryMetadata } from './types';

export const CATEGORY_IDS: readonly CategoryId[] = [
  'acougue',
  'mercearia',
  'hortifruti',
  'laticinios',
  'padaria',
  'bebidas',
  'limpeza',
  'higiene',
  'outros',
] as const;

export const FOOD_CATEGORY_IDS: readonly CategoryId[] = [
  'acougue',
  'mercearia',
  'hortifruti',
  'laticinios',
  'padaria',
] as const;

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
    id: 'mercearia',
    name: 'Mercearia & Despensa',
    shortName: 'Mercearia',
    icon: 'Package',
    color: '#92400E',
    bgColor: '#FEF3C7',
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
    id: 'laticinios',
    name: 'Laticínios & Frios',
    shortName: 'Laticínios',
    icon: 'Milk',
    color: '#1E40AF',
    bgColor: '#DBEAFE',
    order: 3,
    isEssential: true,
    isFood: true,
  },
  {
    id: 'padaria',
    name: 'Padaria & Matinais',
    shortName: 'Padaria',
    icon: 'Croissant',
    color: '#9A3412',
    bgColor: '#FFEDD5',
    order: 4,
    isEssential: true,
    isFood: true,
  },
  {
    id: 'bebidas',
    name: 'Bebidas',
    shortName: 'Bebidas',
    icon: 'CupSoda',
    color: '#0E7490',
    bgColor: '#CFFAFE',
    order: 5,
    isEssential: false,
    isFood: false,
  },
  {
    id: 'limpeza',
    name: 'Limpeza & Casa',
    shortName: 'Limpeza',
    icon: 'SprayCan',
    color: '#0F766E',
    bgColor: '#CCFBF1',
    order: 6,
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
    order: 7,
    isEssential: true,
    isFood: false,
  },
  {
    id: 'outros',
    name: 'Outros & Extras',
    shortName: 'Outros',
    icon: 'ShoppingBag',
    color: '#4B5B56',
    bgColor: '#E5ECE9',
    order: 8,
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
  return CATEGORY_MAP[id];
}
