export type Centavos = number; // Inteiro seguro >= 0 (R$ 3,40 -> 340)
export type BasisPoints = number; // Inteiro 0..10_000 (100% -> 10_000)
export type Grams = number; // Inteiro > 0 (1,5 kg -> 1500)

export type CategoryId =
  | 'acougue'
  | 'mercearia'
  | 'hortifruti'
  | 'laticinios'
  | 'padaria'
  | 'bebidas'
  | 'limpeza'
  | 'higiene'
  | 'outros';

export type FocusModeId =
  | 'equilibrado'
  | 'carnes'
  | 'saudavel'
  | 'despensa'
  | 'economia'
  | 'personalizado';

export type SessionStatus = 'planning' | 'shopping' | 'completed' | 'archived';
export type ItemStatus = 'pending' | 'in_cart' | 'skipped';
export type BudgetStatus = 'healthy' | 'warning' | 'critical' | 'over';
export type BudgetTier = 'partial' | 'lean' | 'standard' | 'broad';

export type PromoRule =
  | { readonly kind: 'buy_x_pay_y'; readonly buyQty: number; readonly payQty: number }
  | {
      readonly kind: 'wholesale_threshold';
      readonly minQty: number;
      readonly wholesaleUnitPriceCentavos: Centavos;
    }
  | { readonly kind: 'percent_off'; readonly discountBps: BasisPoints };

export interface ShoppingSession {
  readonly id: string;
  readonly title: string;
  readonly monthKey: string; // "YYYY-MM"
  readonly status: SessionStatus;
  readonly householdSize: number; // Inteiro 1..20 (padrão sugerido 2)
  readonly totalBudgetCentavos: Centavos;
  readonly focusMode: FocusModeId;
  readonly storeName: string | null;
  readonly schemaVersion: number;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly completedAt: number | null;
  readonly deletedAt: number | null;
}

export interface CategoryBudget {
  readonly id: string; // `${sessionId}:${categoryId}`
  readonly sessionId: string;
  readonly categoryId: CategoryId;
  readonly weightBps: BasisPoints; // Soma das 9 === 10_000
  readonly allocatedCentavos: Centavos; // Soma das 9 === totalBudgetCentavos
  readonly rebalancedDeltaCentavos: Centavos; // Soma dos deltas === 0
  readonly isLocked: boolean;
  readonly updatedAt: number;
}

interface ShoppingItemBase {
  readonly id: string;
  readonly sessionId: string;
  readonly name: string;
  readonly normalizedName: string;
  readonly packageLabel: string | null;
  readonly categoryId: CategoryId;
  readonly status: ItemStatus;
  readonly estimatedPriceCentavos: Centavos | null;
  readonly totalCentavos: Centavos;
  readonly promoRule: PromoRule | null;
  readonly isFreebie?: boolean;
  readonly rawInput: string | null;
  readonly sortOrder: number;
  readonly idempotencyKey: string;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly checkedAt: number | null;
  readonly deletedAt: number | null;
}

export interface UnitShoppingItem extends ShoppingItemBase {
  readonly pricingType: 'unit';
  readonly unitPriceCentavos: Centavos | null;
  readonly quantity: number;
  readonly weightGrams: null;
}

export interface WeightShoppingItem extends ShoppingItemBase {
  readonly pricingType: 'weight';
  readonly unitPriceCentavos: Centavos | null; // Preço por 1 kg
  readonly scaleLabelTotalCentavos: Centavos | null; // Etiqueta da balança (tem precedência)
  readonly quantity: 1;
  readonly weightGrams: Grams;
}

export type ShoppingItem = UnitShoppingItem | WeightShoppingItem;

export interface PriceHistoryEntry {
  readonly id: string;
  readonly normalizedName: string;
  readonly displayName: string;
  readonly packageLabel: string | null;
  readonly categoryId: CategoryId;
  readonly pricingType: 'unit' | 'weight';
  readonly unitPriceCentavos: Centavos;
  readonly storeName: string | null;
  readonly sessionId: string;
  readonly recordedAt: number;
  readonly idempotencyKey: string;
}

export interface LearnedCategoryEntry {
  readonly normalizedName: string;
  readonly categoryId: CategoryId;
  readonly updatedAt: number;
}

export interface FocusPreset {
  readonly id: FocusModeId;
  readonly name: string;
  readonly shortName: string;
  readonly description: string;
  readonly primaryCategoryId: CategoryId | null;
  readonly isCustom: boolean;
  readonly weightsBps: Readonly<Record<CategoryId, BasisPoints>>;
}

export interface CategoryMetadata {
  readonly id: CategoryId;
  readonly name: string;
  readonly shortName: string;
  readonly icon: string; // Nome do ícone Lucide
  readonly color: string;
  readonly bgColor: string;
  readonly order: number;
  readonly isEssential: boolean;
  readonly isFood: boolean;
}

export interface ReferencePriceItem {
  readonly key: string;
  readonly name: string;
  readonly categoryId: CategoryId;
  readonly unitLabel: string;
  readonly pricingType: 'unit' | 'weight';
  readonly minCentavos: Centavos;
  readonly maxCentavos: Centavos;
  readonly medianCentavos: Centavos;
}

export interface GeneratedCategoryAllocation {
  readonly categoryId: CategoryId;
  readonly weightBps: BasisPoints;
  readonly allocatedCentavos: Centavos;
}

export interface BudgetGenerationResult {
  readonly tier: BudgetTier;
  readonly householdSize: number;
  readonly totalBudgetCentavos: Centavos;
  readonly allocations: Readonly<Record<CategoryId, GeneratedCategoryAllocation>>;
  readonly floorsApplied: boolean;
  readonly softCapsApplied: boolean;
  readonly warnings: readonly string[];
}

export interface RebalanceTransfer {
  readonly fromCategoryId: CategoryId;
  readonly toCategoryId: CategoryId;
  readonly amountCentavos: Centavos;
}

export interface RebalanceSuggestion {
  readonly targetCategoryId: CategoryId;
  readonly neededCentavos: Centavos;
  readonly coveredCentavos: Centavos;
  readonly remainingDeficitCentavos: Centavos;
  readonly transfers: readonly RebalanceTransfer[];
}

export interface PhysicalBasketHint {
  readonly categoryId: CategoryId;
  readonly allocatedCentavos: Centavos;
  readonly summary: string;
}

export interface ParsedListItem {
  readonly rawInput: string;
  readonly name: string;
  readonly normalizedName: string;
  readonly packageLabel: string | null;
  readonly categoryId: CategoryId;
  readonly confidence: 'high' | 'medium' | 'low';
  readonly pricingType: 'unit' | 'weight';
  readonly quantity: number;
  readonly weightGrams: Grams | null;
  readonly unitPriceCentavos: Centavos | null;
  readonly estimatedTotalCentavos: Centavos | null;
  readonly priceNeedsConfirmation: boolean;
  readonly dedupeKey: string;
  readonly isDuplicate: boolean;
  readonly duplicateSource: 'batch' | 'session' | null;
}

export interface ParseListResult {
  readonly items: readonly ParsedListItem[];
  readonly ignoredLines: readonly string[];
}
