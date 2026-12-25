import {
  Apple,
  Beef,
  Croissant,
  CupSoda,
  Milk,
  Package,
  ShoppingBag,
  Sparkles,
  SprayCan,
} from 'lucide-react';
import { CATEGORY_MAP } from '../domain/categories';
import type { CategoryId } from '../domain/types';

interface CategoryIconProps {
  readonly categoryId: CategoryId;
  readonly size?: number;
  readonly className?: string;
}

export function CategoryIcon({
  categoryId,
  size = 18,
  className,
}: CategoryIconProps) {
  const meta = CATEGORY_MAP[categoryId];
  const color = meta.color;

  switch (categoryId) {
    case 'acougue':
      return <Beef size={size} style={{ color }} className={className} aria-hidden="true" />;
    case 'mercearia':
      return <Package size={size} style={{ color }} className={className} aria-hidden="true" />;
    case 'hortifruti':
      return <Apple size={size} style={{ color }} className={className} aria-hidden="true" />;
    case 'laticinios':
      return <Milk size={size} style={{ color }} className={className} aria-hidden="true" />;
    case 'padaria':
      return <Croissant size={size} style={{ color }} className={className} aria-hidden="true" />;
    case 'bebidas':
      return <CupSoda size={size} style={{ color }} className={className} aria-hidden="true" />;
    case 'limpeza':
      return <SprayCan size={size} style={{ color }} className={className} aria-hidden="true" />;
    case 'higiene':
      return <Sparkles size={size} style={{ color }} className={className} aria-hidden="true" />;
    case 'outros':
      return <ShoppingBag size={size} style={{ color }} className={className} aria-hidden="true" />;
  }
}
