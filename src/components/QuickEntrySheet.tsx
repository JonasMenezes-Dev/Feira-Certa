import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Delete,
  Minus,
  Plus,
  Scale,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { getBudgetStatus } from '../domain/budgetEngine';
import { CATEGORIES, CATEGORY_MAP } from '../domain/categories';
import {
  classifyProduct,
  type ClassificationSource,
} from '../domain/categorizer';
import {
  calculateItemTotalCentavos,
  formatBRL,
  MAX_QUANTITY,
  MAX_UNIT_PRICE_CENTAVOS,
  MAX_WEIGHT_GRAMS,
} from '../domain/money';
import type {
  CategoryId,
  Centavos,
  Grams,
  PromoRule,
  ShoppingItem,
} from '../domain/types';
import {
  useLearnedCategories,
  type CategoryLiveStat,
} from '../hooks/useSessionData';
import {
  addItem,
  saveLearnedCategory,
  skipItem,
  softDeleteItem,
  updateItem,
} from '../storage/sessionRepo';
import { CategoryIcon } from './CategoryIcon';

type EntryTab = 'unit' | 'weight' | 'promo';
type PromoKind = 'none' | 'wholesale_threshold' | 'buy_x_pay_y' | 'percent_off';

interface QuickEntrySheetProps {
  readonly sessionId: string;
  readonly item: ShoppingItem | null; // null => novo item
  readonly defaultCategoryId?: CategoryId;
  readonly learnedCategoriesMap?: ReadonlyMap<string, CategoryId>;
  readonly categoryStats: Readonly<Record<CategoryId, CategoryLiveStat>>;
  readonly onClose: () => void;
  readonly onDeleted?: (itemId: string, itemName: string) => void;
}

const KEYPAD_ROWS: readonly (readonly string[])[] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['clear', '0', 'back'],
];

const QUICK_WEIGHTS_GRAMS: readonly { label: string; grams: Grams }[] = [
  { label: '250g', grams: 250 },
  { label: '500g', grams: 500 },
  { label: '1 kg', grams: 1000 },
  { label: '1,5 kg', grams: 1500 },
];

export function QuickEntrySheet({
  sessionId,
  item,
  defaultCategoryId = 'mercearia',
  learnedCategoriesMap,
  categoryStats,
  onClose,
  onDeleted,
}: QuickEntrySheetProps) {
  const isEditing = item !== null;
  const liveLearnedMap = useLearnedCategories();
  const learnedMap = learnedCategoriesMap ?? liveLearnedMap;

  const [name, setName] = useState(item?.name ?? '');
  const [manualCategoryId, setManualCategoryId] = useState<CategoryId | null>(null);
  const [hasEditedName, setHasEditedName] = useState(false);
  const [isCategoryPickerOpen, setIsCategoryPickerOpen] = useState(false);

  const autoClassification = useMemo(() => {
    const trimmed = name.trim();
    if (!trimmed) {
      return {
        categoryId: item?.categoryId ?? defaultCategoryId,
        source: 'fallback' as ClassificationSource,
      };
    }
    return classifyProduct(trimmed, learnedMap);
  }, [name, learnedMap, item?.categoryId, defaultCategoryId]);

  const categoryId: CategoryId =
    manualCategoryId !== null
      ? manualCategoryId
      : isEditing && !hasEditedName
        ? item.categoryId
        : autoClassification.categoryId;

  const categoryBadgeLabel: string =
    manualCategoryId !== null
      ? 'manual'
      : isEditing && !hasEditedName
        ? autoClassification.source === 'learned'
          ? 'aprendido'
          : 'automático'
        : autoClassification.source === 'learned'
          ? 'aprendido'
          : 'automático';
  const [activeTab, setActiveTab] = useState<EntryTab>(
    item?.pricingType === 'weight' ? 'weight' : 'unit',
  );
  const [pricingType, setPricingType] = useState<'unit' | 'weight'>(
    item?.pricingType ?? 'unit',
  );

  // Preço em centavos (digitação centavo-a-centavo no teclado próprio)
  const [priceCentavos, setPriceCentavos] = useState<Centavos>(() => {
    if (!item) return 0;
    if (item.pricingType === 'weight' && item.scaleLabelTotalCentavos != null) {
      return item.scaleLabelTotalCentavos;
    }
    return item.unitPriceCentavos ?? item.estimatedPriceCentavos ?? 0;
  });

  // Unidade
  const [quantity, setQuantity] = useState<number>(
    item?.pricingType === 'unit' ? item.quantity : 1,
  );

  // Peso/kg
  const [weightGrams, setWeightGrams] = useState<Grams>(
    item?.pricingType === 'weight' ? item.weightGrams : 1000,
  );
  const [useScaleLabel, setUseScaleLabel] = useState<boolean>(
    item?.pricingType === 'weight' && item.scaleLabelTotalCentavos != null,
  );

  // Promoção
  const [promoKind, setPromoKind] = useState<PromoKind>(
    item?.promoRule?.kind ?? 'none',
  );
  const [wholesaleMinQty, setWholesaleMinQty] = useState<number>(
    item?.promoRule?.kind === 'wholesale_threshold' ? item.promoRule.minQty : 3,
  );
  const [wholesalePriceCentavos, setWholesalePriceCentavos] = useState<Centavos>(
    item?.promoRule?.kind === 'wholesale_threshold'
      ? item.promoRule.wholesaleUnitPriceCentavos
      : 0,
  );
  const [buyQty, setBuyQty] = useState<number>(
    item?.promoRule?.kind === 'buy_x_pay_y' ? item.promoRule.buyQty : 3,
  );
  const [payQty, setPayQty] = useState<number>(
    item?.promoRule?.kind === 'buy_x_pay_y' ? item.promoRule.payQty : 2,
  );
  const [discountPercent, setDiscountPercent] = useState<number>(
    item?.promoRule?.kind === 'percent_off'
      ? Math.round(item.promoRule.discountBps / 100)
      : 10,
  );
  const [keypadTarget, setKeypadTarget] = useState<'main' | 'wholesale'>('main');

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Fecha com Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const promoRule: PromoRule | null = useMemo(() => {
    if (promoKind === 'none') return null;
    if (promoKind === 'wholesale_threshold') {
      if (pricingType !== 'unit') return null;
      return {
        kind: 'wholesale_threshold',
        minQty: Math.max(2, wholesaleMinQty),
        wholesaleUnitPriceCentavos: wholesalePriceCentavos,
      };
    }
    if (promoKind === 'buy_x_pay_y') {
      if (pricingType !== 'unit') return null;
      const safeBuy = Math.max(2, buyQty);
      const safePay = Math.max(1, Math.min(safeBuy - 1, payQty));
      return { kind: 'buy_x_pay_y', buyQty: safeBuy, payQty: safePay };
    }
    const safePct = Math.max(0, Math.min(100, discountPercent));
    return { kind: 'percent_off', discountBps: safePct * 100 };
  }, [
    promoKind,
    pricingType,
    wholesaleMinQty,
    wholesalePriceCentavos,
    buyQty,
    payQty,
    discountPercent,
  ]);

  const computedTotalCentavos: Centavos = useMemo(() => {
    try {
      if (pricingType === 'weight') {
        if (useScaleLabel) {
          return calculateItemTotalCentavos({
            pricingType: 'weight',
            weightGrams: Math.max(1, weightGrams),
            unitPriceCentavos: null,
            scaleLabelTotalCentavos: priceCentavos > 0 ? priceCentavos : null,
          });
        }
        return calculateItemTotalCentavos({
          pricingType: 'weight',
          weightGrams: Math.max(1, weightGrams),
          unitPriceCentavos: priceCentavos > 0 ? priceCentavos : null,
          promoRule: promoRule?.kind === 'percent_off' ? promoRule : null,
        });
      }
      return calculateItemTotalCentavos({
        pricingType: 'unit',
        quantity: Math.max(1, quantity),
        unitPriceCentavos: priceCentavos > 0 ? priceCentavos : null,
        promoRule,
      });
    } catch {
      return 0;
    }
  }, [pricingType, useScaleLabel, weightGrams, priceCentavos, quantity, promoRule]);

  // Prévia de impacto na categoria antes de confirmar
  const categoryImpact = useMemo(() => {
    const stat = categoryStats[categoryId];
    const previousContribution =
      item && item.status === 'in_cart' && item.categoryId === categoryId
        ? item.totalCentavos
        : 0;
    const currentSpent = stat.inCartCentavos;
    const projectedSpent = Math.max(0, currentSpent - previousContribution + computedTotalCentavos);
    const limit = stat.allocatedCentavos;
    const projectedStatus = getBudgetStatus(projectedSpent, limit);
    return { currentSpent, projectedSpent, limit, projectedStatus };
  }, [categoryStats, categoryId, item, computedTotalCentavos]);

  const handleKeypadPress = (key: string) => {
    const setter =
      keypadTarget === 'wholesale' ? setWholesalePriceCentavos : setPriceCentavos;
    setter((prev) => {
      if (key === 'clear') return 0;
      if (key === 'back') return Math.floor(prev / 10);
      const digit = Number.parseInt(key, 10);
      const next = prev * 10 + digit;
      if (next > MAX_UNIT_PRICE_CENTAVOS) return prev;
      return next;
    });
  };

  const handleSave = async (targetStatus: 'in_cart' | 'pending') => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMsg('Digite o nome do produto para salvar.');
      return;
    }
    setErrorMsg(null);
    setIsSaving(true);
    try {
      const unitPrice =
        pricingType === 'weight' && useScaleLabel
          ? null
          : priceCentavos > 0
            ? priceCentavos
            : null;
      const scaleLabel =
        pricingType === 'weight' && useScaleLabel && priceCentavos > 0
          ? priceCentavos
          : null;

      if (manualCategoryId !== null) {
        await saveLearnedCategory(trimmedName, manualCategoryId);
      }

      if (isEditing && item) {
        await updateItem(item.id, {
          name: trimmedName,
          categoryId,
          status: targetStatus,
          pricingType,
          quantity: pricingType === 'unit' ? quantity : 1,
          weightGrams: pricingType === 'weight' ? weightGrams : undefined,
          unitPriceCentavos: unitPrice,
          scaleLabelTotalCentavos: scaleLabel,
          promoRule,
        });
      } else {
        await addItem(sessionId, {
          name: trimmedName,
          categoryId,
          status: targetStatus,
          pricingType,
          quantity: pricingType === 'unit' ? quantity : 1,
          weightGrams: pricingType === 'weight' ? weightGrams : null,
          unitPriceCentavos: unitPrice,
          scaleLabelTotalCentavos: scaleLabel,
          promoRule,
        });
      }
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao salvar item.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSkip = async () => {
    if (!item) return;
    setIsSaving(true);
    try {
      await skipItem(item.id);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!item) return;
    setIsSaving(true);
    try {
      await softDeleteItem(item.id);
      onDeleted?.(item.id, item.name);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const impactColor =
    categoryImpact.projectedStatus === 'over'
      ? 'text-[var(--status-estouro)] bg-[var(--status-estouro-bg)]'
      : categoryImpact.projectedStatus === 'warning' ||
          categoryImpact.projectedStatus === 'critical'
        ? 'text-[var(--status-atencao)] bg-[var(--status-atencao-bg)]'
        : 'text-[var(--status-saudavel)] bg-[var(--status-saudavel-bg)]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isEditing ? `Editar ${item.name}` : 'Novo item'}
        className="w-full max-w-[430px] max-h-[92dvh] overflow-y-auto rounded-t-2xl border-t border-[var(--border-etiqueta)] bg-[var(--surface-folha)] pb-[calc(1rem+var(--safe-bottom))]"
      >
        {/* Cabeçalho */}
        <div className="sticky top-0 z-10 border-b border-[var(--border-etiqueta)] bg-[var(--surface-folha)] px-4 py-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <input
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setHasEditedName(true);
              }}
              placeholder="Nome do produto (ex.: Creme de leite)"
              autoFocus={!isEditing}
              className="min-h-11 flex-1 rounded-lg border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] px-3 font-medium text-[var(--ink-cupom)] placeholder:text-[var(--ink-apoio)] focus:border-[var(--brand-feira)] focus:outline-none"
            />
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[var(--ink-apoio)] hover:bg-[var(--bg-gondola)]"
            >
              <X size={20} />
            </button>
          </div>

          {/* Pílula discreta de auto-categorização + Trocar sob demanda */}
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] px-2.5 py-1 text-xs text-[var(--ink-cupom)]">
              <CategoryIcon categoryId={categoryId} size={14} />
              <span className="truncate font-medium">
                {CATEGORY_MAP[categoryId].name}
              </span>
              <span className="shrink-0 text-[var(--ink-apoio)]">
                · {categoryBadgeLabel}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsCategoryPickerOpen((open) => !open)}
              aria-expanded={isCategoryPickerOpen}
              className="min-h-8 shrink-0 rounded-lg px-2 text-xs font-semibold text-[var(--brand-feira)] hover:bg-[var(--status-saudavel-bg)]"
            >
              {isCategoryPickerOpen ? 'Fechar' : 'Trocar'}
            </button>
          </div>

          {isCategoryPickerOpen && (
            <div className="grid grid-cols-3 gap-1.5 pt-1">
              {CATEGORIES.map((cat) => {
                const selected = cat.id === categoryId;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setManualCategoryId(cat.id);
                      setIsCategoryPickerOpen(false);
                      const trimmed = name.trim();
                      if (trimmed) {
                        void saveLearnedCategory(trimmed, cat.id);
                      }
                    }}
                    className={`flex min-h-10 items-center justify-center gap-1 rounded-xl border px-2 text-xs font-medium transition-colors ${
                      selected
                        ? 'border-[var(--brand-feira)] bg-[var(--brand-feira)] text-white'
                        : 'border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] text-[var(--ink-cupom)] active:bg-[var(--border-etiqueta)]'
                    }`}
                  >
                    {!selected && <CategoryIcon categoryId={cat.id} size={13} />}
                    <span className="truncate">{cat.shortName}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-4 pt-3 space-y-3">
          {/* Abas Unidade / Peso / Promoção */}
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--bg-gondola)] p-1">
            <button
              type="button"
              onClick={() => {
                setActiveTab('unit');
                setPricingType('unit');
                setKeypadTarget('main');
              }}
              className={`min-h-11 rounded-lg text-sm font-medium transition-colors ${
                activeTab === 'unit'
                  ? 'bg-[var(--surface-folha)] text-[var(--ink-cupom)] shadow-xs'
                  : 'text-[var(--ink-apoio)]'
              }`}
            >
              Unidade
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('weight');
                setPricingType('weight');
                setKeypadTarget('main');
              }}
              className={`min-h-11 rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-1 ${
                activeTab === 'weight'
                  ? 'bg-[var(--surface-folha)] text-[var(--ink-cupom)] shadow-xs'
                  : 'text-[var(--ink-apoio)]'
              }`}
            >
              <Scale size={14} />
              Peso/kg
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('promo')}
              className={`min-h-11 rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-1 ${
                activeTab === 'promo'
                  ? 'bg-[var(--surface-folha)] text-[var(--ink-cupom)] shadow-xs'
                  : 'text-[var(--ink-apoio)]'
              }`}
            >
              <Tag size={14} />
              Promoção
            </button>
          </div>

          {/* Visor de preço + total */}
          <div className="flex items-center justify-between rounded-xl border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] px-3.5 py-2.5">
            <button
              type="button"
              onClick={() => setKeypadTarget('main')}
              className={`text-left ${keypadTarget === 'main' ? 'opacity-100' : 'opacity-65'}`}
            >
              <div className="text-xs text-[var(--ink-apoio)]">
                {pricingType === 'weight'
                  ? useScaleLabel
                    ? 'Valor da etiqueta da balança'
                    : 'Preço por 1 kg'
                  : 'Preço unitário'}
              </div>
              <div className="font-display text-2xl font-bold tabular-nums text-[var(--ink-cupom)]">
                {formatBRL(priceCentavos)}
              </div>
            </button>
            <div className="text-right">
              <div className="text-xs text-[var(--ink-apoio)]">Total do item</div>
              <div className="font-display text-xl font-bold tabular-nums text-[var(--brand-feira)]">
                {formatBRL(computedTotalCentavos)}
              </div>
            </div>
          </div>

          {/* Controles específicos da aba ativa */}
          {activeTab === 'unit' && (
            <div className="flex items-center justify-between rounded-xl border border-[var(--border-etiqueta)] px-3.5 py-2">
              <span className="text-sm font-medium text-[var(--ink-cupom)]">
                Quantidade
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  aria-label="Diminuir quantidade"
                  className="flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] text-[var(--ink-cupom)] active:bg-[var(--border-etiqueta)]"
                >
                  <Minus size={18} />
                </button>
                <span className="w-10 text-center font-display text-xl font-bold tabular-nums">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(MAX_QUANTITY, q + 1))}
                  aria-label="Aumentar quantidade"
                  className="flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] text-[var(--ink-cupom)] active:bg-[var(--border-etiqueta)]"
                >
                  <Plus size={18} />
                </button>
              </div>
            </div>
          )}

          {activeTab === 'weight' && (
            <div className="space-y-2.5 rounded-xl border border-[var(--border-etiqueta)] p-3">
              <label className="flex min-h-11 cursor-pointer items-center justify-between gap-2">
                <span className="text-sm font-medium text-[var(--ink-cupom)]">
                  Digitar valor da etiqueta da balança
                </span>
                <input
                  type="checkbox"
                  checked={useScaleLabel}
                  onChange={(e) => setUseScaleLabel(e.target.checked)}
                  className="h-5 w-5 accent-[var(--brand-feira)]"
                />
              </label>

              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="weight-grams-input"
                  className="text-sm text-[var(--ink-apoio)]"
                >
                  Peso (gramas)
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    id="weight-grams-input"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={MAX_WEIGHT_GRAMS}
                    value={weightGrams}
                    onChange={(e) => {
                      const val = Number.parseInt(e.target.value, 10);
                      if (Number.isSafeInteger(val) && val > 0 && val <= MAX_WEIGHT_GRAMS) {
                        setWeightGrams(val);
                      }
                    }}
                    className="h-11 w-28 rounded-lg border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] px-3 text-right font-medium tabular-nums"
                  />
                  <span className="text-sm text-[var(--ink-apoio)]">g</span>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {QUICK_WEIGHTS_GRAMS.map((preset) => (
                  <button
                    key={preset.grams}
                    type="button"
                    onClick={() => setWeightGrams(preset.grams)}
                    className={`min-h-11 rounded-lg border text-sm font-medium ${
                      weightGrams === preset.grams
                        ? 'border-[var(--brand-feira)] bg-[var(--status-saudavel-bg)] text-[var(--brand-feira)]'
                        : 'border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] text-[var(--ink-cupom)]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'promo' && (
            <div className="space-y-2.5 rounded-xl border border-[var(--border-etiqueta)] p-3">
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'none', label: 'Sem promoção' },
                    { id: 'wholesale_threshold', label: 'Atacado (a partir de)' },
                    { id: 'buy_x_pay_y', label: 'Leve X Pague Y' },
                    { id: 'percent_off', label: '% de desconto' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setPromoKind(opt.id);
                      if (opt.id === 'wholesale_threshold') {
                        setPricingType('unit');
                        setKeypadTarget('wholesale');
                      } else if (opt.id === 'buy_x_pay_y') {
                        setPricingType('unit');
                        setKeypadTarget('main');
                      } else {
                        setKeypadTarget('main');
                      }
                    }}
                    className={`min-h-11 rounded-lg border px-2 text-xs font-medium ${
                      promoKind === opt.id
                        ? 'border-[var(--brand-feira)] bg-[var(--status-saudavel-bg)] text-[var(--brand-feira)]'
                        : 'border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] text-[var(--ink-cupom)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {promoKind === 'wholesale_threshold' && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div>
                    <label className="block text-xs text-[var(--ink-apoio)]">
                      A partir de (un.)
                    </label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={2}
                      max={99}
                      value={wholesaleMinQty}
                      onChange={(e) =>
                        setWholesaleMinQty(Math.max(2, Number.parseInt(e.target.value, 10) || 2))
                      }
                      className="mt-1 h-11 w-full rounded-lg border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] px-3 tabular-nums"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setKeypadTarget('wholesale')}
                    className={`rounded-lg border p-2 text-left ${
                      keypadTarget === 'wholesale'
                        ? 'border-[var(--brand-feira)] bg-[var(--status-saudavel-bg)]'
                        : 'border-[var(--border-etiqueta)] bg-[var(--bg-gondola)]'
                    }`}
                  >
                    <div className="text-xs text-[var(--ink-apoio)]">Preço atacado</div>
                    <div className="font-semibold tabular-nums">
                      {formatBRL(wholesalePriceCentavos)}
                    </div>
                  </button>
                </div>
              )}

              {promoKind === 'buy_x_pay_y' && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div>
                    <label className="block text-xs text-[var(--ink-apoio)]">Leve</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={2}
                      max={20}
                      value={buyQty}
                      onChange={(e) => {
                        const v = Math.max(2, Number.parseInt(e.target.value, 10) || 2);
                        setBuyQty(v);
                        if (payQty >= v) setPayQty(v - 1);
                      }}
                      className="mt-1 h-11 w-full rounded-lg border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] px-3 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[var(--ink-apoio)]">Pague</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={Math.max(1, buyQty - 1)}
                      value={payQty}
                      onChange={(e) =>
                        setPayQty(
                          Math.max(
                            1,
                            Math.min(buyQty - 1, Number.parseInt(e.target.value, 10) || 1),
                          ),
                        )
                      }
                      className="mt-1 h-11 w-full rounded-lg border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] px-3 tabular-nums"
                    />
                  </div>
                </div>
              )}

              {promoKind === 'percent_off' && (
                <div className="flex items-center justify-between gap-3 pt-1">
                  <label className="text-sm text-[var(--ink-apoio)]">
                    Desconto (%)
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={99}
                    value={discountPercent}
                    onChange={(e) =>
                      setDiscountPercent(
                        Math.max(0, Math.min(99, Number.parseInt(e.target.value, 10) || 0)),
                      )
                    }
                    className="h-11 w-24 rounded-lg border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] px-3 text-right tabular-nums"
                  />
                </div>
              )}
            </div>
          )}

          {/* Prévia instantânea de impacto na categoria */}
          <div className={`rounded-xl px-3 py-2 text-xs font-medium tabular-nums ${impactColor}`}>
            {CATEGORY_MAP[categoryId].shortName}: {formatBRL(categoryImpact.currentSpent)} →{' '}
            {formatBRL(categoryImpact.projectedSpent)} de {formatBRL(categoryImpact.limit)}
          </div>

          {/* Teclado numérico próprio (52px, centavo-a-centavo) */}
          <div className="grid grid-cols-3 gap-1.5">
            {KEYPAD_ROWS.flat().map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => handleKeypadPress(key)}
                className="flex h-[52px] items-center justify-center rounded-xl border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] font-display text-xl font-semibold text-[var(--ink-cupom)] active:bg-[var(--border-etiqueta)]"
              >
                {key === 'back' ? (
                  <Delete size={20} aria-label="Apagar dígito" />
                ) : key === 'clear' ? (
                  <span className="font-sans text-sm font-medium text-[var(--ink-apoio)]">
                    Limpar
                  </span>
                ) : (
                  key
                )}
              </button>
            ))}
          </div>

          {errorMsg && (
            <p role="alert" className="text-sm font-medium text-[var(--status-estouro)]">
              {errorMsg}
            </p>
          )}

          {/* Ações */}
          <div className="space-y-2 pt-1">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSave('in_cart')}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand-feira)] px-4 font-medium text-white active:bg-[var(--brand-feira-hover)] disabled:opacity-50"
            >
              <Check size={18} />
              <span>Colocar no carrinho</span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleSave('pending')}
                className="min-h-12 rounded-xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] px-3 text-sm font-medium text-[var(--ink-cupom)] active:bg-[var(--bg-gondola)]"
              >
                Só salvar na lista
              </button>

              {isEditing ? (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleSkip()}
                  className="flex min-h-12 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] px-3 text-sm font-medium text-[var(--ink-apoio)] active:bg-[var(--bg-gondola)]"
                >
                  <Clock size={16} />
                  <span>Deixar pra depois</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-12 rounded-xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] px-3 text-sm font-medium text-[var(--ink-apoio)] active:bg-[var(--bg-gondola)]"
                >
                  Cancelar
                </button>
              )}
            </div>

            {isEditing && (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleDelete()}
                className="flex min-h-12 w-full items-center justify-center gap-1.5 rounded-xl text-sm font-medium text-[var(--status-estouro)] hover:bg-[var(--status-estouro-bg)]"
              >
                <Trash2 size={16} />
                <span>Excluir item</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
