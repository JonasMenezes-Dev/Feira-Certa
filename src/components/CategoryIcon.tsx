import {
  Apple,
  Beef,
  Milk,
  ShoppingBag,
  Sparkles,
  SprayCan,
} from 'lucide-react';
import { normalizeCategoryId } from '../domain/categories';
import type { CategoryId } from '../domain/types';

interface CategoryIconProps {
  readonly categoryId: CategoryId;
  readonly size?: number;
  readonly className?: string;
}

export const CATEGORY_ACCENT_VAR: Readonly<Record<CategoryId, string>> = {
  acougue: 'var(--cat-acougue)',
  laticinios: 'var(--cat-laticinios)',
  hortifruti: 'var(--cat-hortifruti)',
  limpeza: 'var(--cat-limpeza)',
  higiene: 'var(--cat-higiene)',
  outros: 'var(--cat-outros)',
};

export function getCategoryAccentVar(categoryId: CategoryId): string {
  const safeId = normalizeCategoryId(categoryId);
  return CATEGORY_ACCENT_VAR[safeId];
}

export function getCategoryBgVar(categoryId: CategoryId): string {
  const safeId = normalizeCategoryId(categoryId);
  return `var(--cat-${safeId}-bg)`;
}

export function getCategoryInkVar(categoryId: CategoryId): string {
  const safeId = normalizeCategoryId(categoryId);
  return `var(--cat-${safeId}-ink)`;
}

export function CategoryIcon({
  categoryId,
  size = 18,
  className,
}: CategoryIconProps) {
  const safeId = normalizeCategoryId(categoryId);
  const color = getCategoryInkVar(safeId);

  switch (safeId) {
    case 'acougue':
      return <Beef size={size} style={{ color }} className={className} aria-hidden="true" />;
    case 'laticinios':
      return <Milk size={size} style={{ color }} className={className} aria-hidden="true" />;
    case 'hortifruti':
      return <Apple size={size} style={{ color }} className={className} aria-hidden="true" />;
    case 'limpeza':
      return <SprayCan size={size} style={{ color }} className={className} aria-hidden="true" />;
    case 'higiene':
      return <Sparkles size={size} style={{ color }} className={className} aria-hidden="true" />;
    case 'outros':
      return <ShoppingBag size={size} style={{ color }} className={className} aria-hidden="true" />;
  }
}
