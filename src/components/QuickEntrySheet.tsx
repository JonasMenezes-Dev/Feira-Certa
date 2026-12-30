import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Camera,
  Check,
  Clock,
  Delete,
  Mic,
  Minus,
  Plus,
  Scale,
  ScanBarcode,
  Sparkles,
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
import {
  suggestProducts,
  type ProductSuggestion,
} from '../domain/productSuggestions';
import type {
  CategoryId,
  Centavos,
  Grams,
  PriceHistoryEntry,
  PromoRule,
  ShoppingItem,
} from '../domain/types';
import type { VoiceParsedDraft } from '../domain/voiceParser';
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
import { saveBarcodeProduct } from '../services/barcodeLookup';
import {
  CategoryIcon,
  getCategoryAccentVar,
  getCategoryBgVar,
  getCategoryInkVar,
} from './CategoryIcon';
import {
  AnimatedMoney,
  EASE_SMOOTH,
  SPRING_BOUNCY,
  SPRING_SHEET,
  SPRING_SNAPPY,
  STAGGER_CONTAINER,
  STAGGER_ITEM,
} from './MotionPrimitives';

type EntryTab = 'unit' | 'weight' | 'promo';
type PromoKind = 'none' | 'wholesale_threshold' | 'buy_x_pay_y' | 'percent_off';

export type QuickEntryMode = 'product' | 'quick_value';

export type QuickEntryDraft = Partial<VoiceParsedDraft> & {
  readonly sourceHint?: 'voice' | 'photo' | 'barcode';
  readonly detectedPriceFromTag?: boolean;
  readonly barcode?: string;
  readonly barcodeFound?: boolean;
  readonly barcodeFromCache?: boolean;
  readonly barcodeLastPriceCentavos?: Centavos | null;
};

interface QuickEntrySheetProps {
  readonly open?: boolean;
  readonly sessionId: string;
  readonly item: ShoppingItem | null; // null => novo item
  readonly defaultCategoryId?: CategoryId;
  readonly learnedCategoriesMap?: ReadonlyMap<string, CategoryId>;
  readonly priceHistory?: readonly PriceHistoryEntry[];
  readonly initialMode?: QuickEntryMode;
  readonly initialDraft?: QuickEntryDraft | null;
  readonly onTriggerBarcode?: () => void;
  readonly onTriggerVoice?: () => void;
  readonly onTriggerPhoto?: () => void;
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
  open = true,
  sessionId,
  item,
  defaultCategoryId = 'outros',
  learnedCategoriesMap,
  priceHistory = [],
  initialMode = 'product',
  initialDraft = null,
  onTriggerBarcode,
  onTriggerVoice,
  onTriggerPhoto,
  categoryStats,
  onClose,
  onDeleted,
}: QuickEntrySheetProps) {
  const isEditing = item !== null;
  const liveLearnedMap = useLearnedCategories();
  const learnedMap = learnedCategoriesMap ?? liveLearnedMap;

  const [entryMode, setEntryMode] = useState<QuickEntryMode>(() =>
    isEditing ? 'product' : (initialMode ?? 'product'),
  );
  const [quickCategoryId, setQuickCategoryId] = useState<CategoryId>(
    defaultCategoryId,
  );

  const [name, setName] = useState(
    () => item?.name ?? initialDraft?.name ?? '',
  );
  const [manualCategoryId, setManualCategoryId] = useState<CategoryId | null>(
    null,
  );
  const [hasEditedName, setHasEditedName] = useState(false);
  const [isCategoryPickerOpen, setIsCategoryPickerOpen] = useState(false);
  const [suggestionsDismissed, setSuggestionsDismissed] = useState<boolean>(
    () => isEditing || Boolean(initialDraft?.name),
  );

  // Garante que ao abrir o sheet, entryMode SEMPRE respeita initialMode ?? 'product'
  useEffect(() => {
    if (open) {
      setEntryMode(isEditing ? 'product' : (initialMode ?? 'product'));
      setErrorMsg(null);
    }
  }, [open, isEditing, initialMode, item?.id]);

  const draftHasPrice = Boolean(
    !isEditing &&
      initialDraft &&
      ((initialDraft.unitPriceCentavos != null &&
        initialDraft.unitPriceCentavos > 0) ||
        (initialDraft.scaleLabelTotalCentavos != null &&
          initialDraft.scaleLabelTotalCentavos > 0)),
  );

  const [highlightKeypad, setHighlightKeypad] = useState<boolean>(
    () =>
      !isEditing &&
      Boolean(initialDraft?.sourceHint) &&
      !draftHasPrice &&
      !(initialDraft?.sourceHint === 'barcode' && initialDraft.barcodeFound === false),
  );
  const highlightTimerRef = useRef<number | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const triggerKeypadHighlight = () => {
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    setHighlightKeypad(true);
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightKeypad(false);
      highlightTimerRef.current = null;
    }, 1400);
  };

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const autoClassification = useMemo(() => {
    const trimmed = name.trim();
    if (!trimmed) {
      return {
        categoryId: item?.categoryId ?? initialDraft?.categoryId ?? defaultCategoryId,
        source: 'fallback' as ClassificationSource,
      };
    }
    return classifyProduct(trimmed, learnedMap);
  }, [name, learnedMap, item?.categoryId, initialDraft?.categoryId, defaultCategoryId]);

  const productCategoryId: CategoryId =
    manualCategoryId !== null
      ? manualCategoryId
      : isEditing && !hasEditedName
        ? item.categoryId
        : !hasEditedName && initialDraft?.categoryId
          ? initialDraft.categoryId
          : autoClassification.categoryId;

  const activeCategoryId: CategoryId =
    entryMode === 'quick_value' ? quickCategoryId : productCategoryId;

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

  const initialPricingType: 'unit' | 'weight' =
    item?.pricingType ?? initialDraft?.pricingType ?? 'unit';

  const [activeTab, setActiveTab] = useState<EntryTab>(
    initialPricingType === 'weight' ? 'weight' : 'unit',
  );
  const [pricingType, setPricingType] = useState<'unit' | 'weight'>(
    initialPricingType,
  );

  // Preço em centavos (digitação centavo-a-centavo no teclado próprio)
  const [priceCentavos, setPriceCentavos] = useState<Centavos>(() => {
    if (item) {
      if (item.pricingType === 'weight' && item.scaleLabelTotalCentavos != null) {
        return item.scaleLabelTotalCentavos;
      }
      return item.unitPriceCentavos ?? item.estimatedPriceCentavos ?? 0;
    }
    if (initialDraft) {
      if (
        initialDraft.pricingType === 'weight' &&
        initialDraft.scaleLabelTotalCentavos != null
      ) {
        return initialDraft.scaleLabelTotalCentavos;
      }
      return initialDraft.unitPriceCentavos ?? 0;
    }
    return 0;
  });

  // Unidade
  const [quantity, setQuantity] = useState<number>(() => {
    if (item) return item.pricingType === 'unit' ? item.quantity : 1;
    if (initialDraft?.quantity && initialDraft.pricingType !== 'weight') {
      return Math.max(1, Math.min(MAX_QUANTITY, Math.trunc(initialDraft.quantity)));
    }
    return 1;
  });

  // Peso/kg
  const [weightGrams, setWeightGrams] = useState<Grams>(() => {
    if (item) return item.pricingType === 'weight' ? item.weightGrams : 1000;
    if (initialDraft?.weightGrams && initialDraft.weightGrams > 0) {
      return Math.max(1, Math.min(MAX_WEIGHT_GRAMS, Math.trunc(initialDraft.weightGrams)));
    }
    return 1000;
  });
  const [useScaleLabel, setUseScaleLabel] = useState<boolean>(() => {
    if (item) {
      return item.pricingType === 'weight' && item.scaleLabelTotalCentavos != null;
    }
    return Boolean(
      initialDraft?.pricingType === 'weight' &&
        initialDraft.scaleLabelTotalCentavos != null,
    );
  });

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

  // Autocomplete offline a partir de 2 caracteres (no modo Produto)
  const suggestions: readonly ProductSuggestion[] = useMemo(() => {
    if (entryMode !== 'product' || suggestionsDismissed) return [];
    const trimmed = name.trim();
    if (trimmed.length < 2) return [];
    return suggestProducts(trimmed, priceHistory, learnedMap, 5);
  }, [entryMode, suggestionsDismissed, name, priceHistory, learnedMap]);

  const handleSelectSuggestion = (suggestion: ProductSuggestion) => {
    setName(suggestion.name);
    setHasEditedName(true);
    setManualCategoryId(suggestion.categoryId);
    setPricingType(suggestion.pricingType);
    setActiveTab(suggestion.pricingType === 'weight' ? 'weight' : 'unit');
    setKeypadTarget('main');
    setSuggestionsDismissed(true);
    setErrorMsg(null);
    nameInputRef.current?.blur();
    triggerKeypadHighlight();
  };

  // Fecha com Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const promoRule: PromoRule | null = useMemo(() => {
    if (entryMode === 'quick_value' || promoKind === 'none') return null;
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
    entryMode,
    promoKind,
    pricingType,
    wholesaleMinQty,
    wholesalePriceCentavos,
    buyQty,
    payQty,
    discountPercent,
  ]);

  const computedTotalCentavos: Centavos = useMemo(() => {
    if (entryMode === 'quick_value') {
      return priceCentavos;
    }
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
  }, [
    entryMode,
    pricingType,
    useScaleLabel,
    weightGrams,
    priceCentavos,
    quantity,
    promoRule,
  ]);

  // Prévia de impacto na categoria antes de confirmar
  const categoryImpact = useMemo(() => {
    const stat = categoryStats[activeCategoryId] ?? categoryStats.outros;
    const previousContribution =
      item && item.status === 'in_cart' && item.categoryId === activeCategoryId
        ? item.totalCentavos
        : 0;
    const currentSpent = stat?.inCartCentavos ?? 0;
    const projectedSpent = Math.max(
      0,
      currentSpent - previousContribution + computedTotalCentavos,
    );
    const limit = stat?.allocatedCentavos ?? 0;
    const projectedStatus = getBudgetStatus(projectedSpent, limit);
    return { currentSpent, projectedSpent, limit, projectedStatus };
  }, [categoryStats, activeCategoryId, item, computedTotalCentavos]);

  const handleKeypadPress = (key: string) => {
    if (highlightKeypad) setHighlightKeypad(false);
    const setter =
      entryMode === 'product' && keypadTarget === 'wholesale'
        ? setWholesalePriceCentavos
        : setPriceCentavos;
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
    if (entryMode === 'quick_value') {
      if (priceCentavos <= 0) {
        setErrorMsg('Digite o valor do item para adicionar.');
        return;
      }
      setErrorMsg(null);
      setIsSaving(true);
      try {
        await addItem(sessionId, {
          name: CATEGORY_MAP[quickCategoryId].shortName,
          categoryId: quickCategoryId,
          status: targetStatus,
          pricingType: 'unit',
          quantity: 1,
          weightGrams: null,
          unitPriceCentavos: priceCentavos,
          scaleLabelTotalCentavos: null,
          promoRule: null,
        });
        onClose();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Erro ao salvar item.');
      } finally {
        setIsSaving(false);
      }
      return;
    }

    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMsg('Digite o nome do produto para salvar.');
      nameInputRef.current?.focus();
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

      if (initialDraft?.barcode) {
        void saveBarcodeProduct(
          initialDraft.barcode,
          trimmedName,
          productCategoryId,
          unitPrice ?? scaleLabel,
        ).catch(() => {
          // Cache local de código de barras é best-effort e não bloqueia o salvamento
        });
      }

      if (isEditing && item) {
        await updateItem(item.id, {
          name: trimmedName,
          categoryId: productCategoryId,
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
          categoryId: productCategoryId,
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

  const tabs: readonly { id: EntryTab; label: string; icon?: typeof Scale }[] = [
    { id: 'unit', label: 'Unidade' },
    { id: 'weight', label: 'Peso/kg', icon: Scale },
    { id: 'promo', label: 'Promo', icon: Tag },
  ];

  const contextBanner = useMemo(() => {
    if (isEditing || entryMode !== 'product' || !initialDraft?.sourceHint) {
      return null;
    }
    if (initialDraft.sourceHint === 'barcode') {
      if (initialDraft.barcodeFound === false) {
        return {
          tone: 'prompt' as const,
          icon: ScanBarcode,
          text: `Código ${initialDraft.barcode ?? ''} lido! Digite o nome só desta vez — da próxima o app já reconhece offline!`,
        };
      }
      const originLabel = initialDraft.barcodeFromCache ? 'offline' : 'catálogo';
      const lastPriceHint =
        initialDraft.barcodeLastPriceCentavos != null &&
        initialDraft.barcodeLastPriceCentavos > 0
          ? ` Último: ${formatBRL(initialDraft.barcodeLastPriceCentavos)}.`
          : '';
      return {
        tone: 'detected' as const,
        icon: ScanBarcode,
        text: `Código reconhecido (${originLabel})!${lastPriceHint} Só digitar o preço!`,
      };
    }
    if (draftHasPrice) {
      return {
        tone: 'detected' as const,
        icon: Sparkles,
        text: 'Preço preenchido automaticamente — confira e confirme!',
      };
    }
    if (initialDraft.sourceHint === 'photo') {
      return {
        tone: 'prompt' as const,
        icon: Camera,
        text: 'Produto identificado pela foto — só digitar o preço!',
      };
    }
    return {
      tone: 'prompt' as const,
      icon: Mic,
      text: 'Entendido por voz — só digitar o preço!',
    };
  }, [
    isEditing,
    entryMode,
    initialDraft?.sourceHint,
    initialDraft?.barcode,
    initialDraft?.barcodeFound,
    initialDraft?.barcodeFromCache,
    initialDraft?.barcodeLastPriceCentavos,
    draftHasPrice,
  ]);

  const sheetContent = (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16, ease: EASE_SMOOTH }}
      className="fixed inset-0 z-[60] flex items-end md:items-center justify-center bg-[#120C08]/55 md:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={isEditing ? `Editar ${item.name}` : 'Adicionar produto'}
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={SPRING_SHEET}
        style={{ willChange: 'transform' }}
        className="flex w-full md:max-w-xl min-h-[84dvh] max-h-[95dvh] md:min-h-0 md:max-h-[88dvh] flex-col rounded-t-3xl md:rounded-3xl border-t md:border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] shadow-warm-hero overflow-hidden"
      >
        {/* Cabeçalho fixo limpo (sempre direto em Produto + atalhos + Fechar) */}
        <div className="shrink-0 border-b border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] px-5 sm:px-6 pt-3 pb-3">
          <div className="mx-auto mb-2.5 h-1.5 w-10 rounded-full bg-[var(--border-etiqueta)] md:hidden" />

          {!isEditing ? (
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[var(--ink-cupom)] truncate">
                Adicionar produto
              </h2>

              <div className="flex shrink-0 items-center gap-1">
                {onTriggerBarcode && (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.9 }}
                    transition={SPRING_SNAPPY}
                    onClick={onTriggerBarcode}
                    aria-label="Ler código de barras"
                    title="Ler código de barras"
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-etiqueta)]/80 bg-[var(--bg-gondola)] text-[var(--ink-cupom)]"
                  >
                    <ScanBarcode size={16} className="text-[var(--gold)]" />
                  </motion.button>
                )}
                {onTriggerVoice && (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.9 }}
                    transition={SPRING_SNAPPY}
                    onClick={onTriggerVoice}
                    aria-label="Falar item por voz"
                    title="Ditar item por voz"
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-etiqueta)]/80 bg-[var(--bg-gondola)] text-[var(--ink-cupom)]"
                  >
                    <Mic size={16} className="text-[var(--market-green)]" />
                  </motion.button>
                )}
                {onTriggerPhoto && (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.9 }}
                    transition={SPRING_SNAPPY}
                    onClick={onTriggerPhoto}
                    aria-label="Identificar produto por foto"
                    title="Foto Express"
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-etiqueta)]/80 bg-[var(--bg-gondola)] text-[var(--ink-cupom)]"
                  >
                    <Camera size={16} className="text-[var(--market-orange)]" />
                  </motion.button>
                )}
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.9 }}
                  transition={SPRING_SNAPPY}
                  onClick={onClose}
                  aria-label="Fechar"
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--ink-apoio)] hover:bg-[var(--surface-secundaria)]"
                >
                  <X size={20} />
                </motion.button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[var(--ink-cupom)] truncate">
                Editar item
              </h2>
              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                transition={SPRING_SNAPPY}
                onClick={onClose}
                aria-label="Fechar"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[var(--ink-apoio)] hover:bg-[var(--surface-secundaria)]"
              >
                <X size={20} />
              </motion.button>
            </div>
          )}
        </div>

        {/* Corpo rolável suave */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 sm:px-6 py-4 space-y-3.5">
          {entryMode === 'product' ? (
            <>
              {/* 1. Campo Nome do Produto logo no topo */}
              <div className="space-y-2">
                <input
                  ref={nameInputRef}
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setHasEditedName(true);
                    setSuggestionsDismissed(false);
                  }}
                  placeholder="Nome do produto (ex.: Creme de leite)"
                  autoFocus={
                    !isEditing &&
                    (!initialDraft ||
                      (initialDraft.sourceHint === 'barcode' &&
                        initialDraft.barcodeFound === false))
                  }
                  className="min-h-12 w-full rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] px-4 text-base font-medium text-[var(--ink-cupom)] placeholder:text-[var(--ink-apoio)] focus:border-[var(--gold)] focus:outline-none"
                />

                {/* Autocomplete Offline Instantâneo (>= 2 letras) em cascata leve */}
                <AnimatePresence>
                  {suggestions.length > 0 && (
                    <motion.div
                      key="autocomplete-suggestions"
                      role="listbox"
                      aria-label="Sugestões de produtos"
                      variants={STAGGER_CONTAINER}
                      initial="hidden"
                      animate="show"
                      exit={{ opacity: 0, y: -4, transition: { duration: 0.12 } }}
                      className="divide-y divide-[var(--border-etiqueta)]/60 overflow-hidden rounded-2xl border border-[var(--gold)]/40 bg-[var(--bg-gondola)] shadow-warm-sm"
                    >
                      {suggestions.map((suggestion) => (
                        <motion.button
                          key={suggestion.normalizedName}
                          type="button"
                          role="option"
                          variants={STAGGER_ITEM}
                          whileTap={{ scale: 0.97 }}
                          transition={SPRING_SNAPPY}
                          onClick={() => handleSelectSuggestion(suggestion)}
                          className="flex min-h-11 w-full items-center justify-between gap-2 px-3.5 py-2 text-left transition-colors hover:bg-[var(--gold-soft)]/50 active:bg-[var(--gold-soft)]"
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <CategoryIcon
                              categoryId={suggestion.categoryId}
                              size={14}
                            />
                            <span className="truncate text-sm font-semibold text-[var(--ink-cupom)]">
                              {suggestion.name}
                            </span>
                            <span className="shrink-0 text-[11px] text-[var(--ink-apoio)]">
                              · {CATEGORY_MAP[suggestion.categoryId].shortName}
                            </span>
                          </span>
                          {suggestion.lastPriceCentavos !== null && (
                            <span className="shrink-0 rounded-lg bg-[var(--gold-soft)] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--gold-soft-ink)]">
                              último {formatBRL(suggestion.lastPriceCentavos)}
                            </span>
                          )}
                        </motion.button>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Banner suave de contexto (Foto Express / Voz / Código) */}
                {contextBanner && (
                  <div
                    className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
                      contextBanner.tone === 'detected'
                        ? 'border-[var(--status-saudavel)]/25 bg-[var(--status-saudavel-bg)] text-[var(--status-saudavel)]'
                        : 'border-[var(--gold)]/45 bg-[var(--gold-soft)] text-[var(--gold-soft-ink)]'
                    }`}
                  >
                    <contextBanner.icon
                      size={14}
                      className={
                        contextBanner.tone === 'detected'
                          ? 'shrink-0 text-[var(--status-saudavel)]'
                          : 'shrink-0 text-[var(--gold)]'
                      }
                    />
                    <span>{contextBanner.text}</span>
                  </div>
                )}
              </div>

              {/* 2. Pílula automática de categoria + Trocar (grade 3x2 das 6 categorias) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2.5">
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                      key={`${productCategoryId}-${categoryBadgeLabel}`}
                      initial={{ opacity: 0, scale: 0.88 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.88 }}
                      transition={SPRING_BOUNCY}
                      style={{
                        backgroundColor: getCategoryBgVar(productCategoryId),
                        color: getCategoryInkVar(productCategoryId),
                      }}
                      className="inline-flex min-w-0 items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold"
                    >
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{
                          backgroundColor: getCategoryAccentVar(productCategoryId),
                        }}
                      />
                      <CategoryIcon categoryId={productCategoryId} size={14} />
                      <span className="truncate font-semibold">
                        {CATEGORY_MAP[productCategoryId].name}
                      </span>
                      <span className="shrink-0 opacity-75">
                        · {categoryBadgeLabel}
                      </span>
                    </motion.div>
                  </AnimatePresence>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    transition={SPRING_SNAPPY}
                    onClick={() => setIsCategoryPickerOpen((o) => !o)}
                    aria-expanded={isCategoryPickerOpen}
                    className="min-h-9 shrink-0 rounded-xl px-3 text-xs font-semibold text-[var(--gold)] hover:bg-[var(--gold-soft)]"
                  >
                    {isCategoryPickerOpen ? 'Fechar' : 'Trocar'}
                  </motion.button>
                </div>

                <AnimatePresence initial={false}>
                  {isCategoryPickerOpen && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.18, ease: EASE_SMOOTH }}
                      className="overflow-hidden"
                    >
                      <div className="grid grid-cols-3 gap-2 pt-1">
                        {CATEGORIES.map((cat) => {
                          const selected = cat.id === productCategoryId;
                          return (
                            <motion.button
                              key={cat.id}
                              type="button"
                              whileTap={{ scale: 0.94 }}
                              transition={SPRING_SNAPPY}
                              onClick={() => {
                                setManualCategoryId(cat.id);
                                setIsCategoryPickerOpen(false);
                                const trimmed = name.trim();
                                if (trimmed) {
                                  void saveLearnedCategory(trimmed, cat.id);
                                }
                              }}
                              style={
                                selected
                                  ? {
                                      backgroundColor: getCategoryBgVar(cat.id),
                                      borderColor: getCategoryAccentVar(cat.id),
                                      color: getCategoryInkVar(cat.id),
                                    }
                                  : undefined
                              }
                              className={`flex min-h-10 items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-semibold transition-colors ${
                                selected
                                  ? 'shadow-warm-sm'
                                  : 'border-[var(--border-etiqueta)]/80 bg-[var(--bg-gondola)] text-[var(--ink-cupom)]'
                              }`}
                            >
                              <CategoryIcon categoryId={cat.id} size={13} />
                              <span className="truncate">{cat.shortName}</span>
                            </motion.button>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* 3. Abas Unidade | Peso/kg | Promo com pílula deslizante SPRING_BOUNCY */}
              <div className="grid grid-cols-3 gap-1 rounded-2xl bg-[var(--surface-secundaria)] p-1">
                {tabs.map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <motion.button
                      key={tab.id}
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      transition={SPRING_SNAPPY}
                      onClick={() => {
                        setActiveTab(tab.id);
                        if (tab.id === 'unit') {
                          setPricingType('unit');
                          setKeypadTarget('main');
                        } else if (tab.id === 'weight') {
                          setPricingType('weight');
                          setKeypadTarget('main');
                        }
                      }}
                      className={`relative flex min-h-9 items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition-colors ${
                        active
                          ? 'text-[var(--ink-cupom)]'
                          : 'text-[var(--ink-apoio)]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="quickEntryTabPill"
                          transition={SPRING_BOUNCY}
                          className="absolute inset-0 rounded-xl bg-[var(--surface-folha)] shadow-warm-sm"
                        />
                      )}
                      {Icon && <Icon size={13} className="relative z-10" />}
                      <span className="relative z-10">{tab.label}</span>
                    </motion.button>
                  );
                })}
              </div>

              {/* 4. Visor de preço + total */}
              <div className="hero-espresso flex items-center justify-between rounded-2xl border border-[var(--gold)]/25 px-4 py-3.5 shadow-warm-sm">
                <button
                  type="button"
                  onClick={() => setKeypadTarget('main')}
                  className={`space-y-0.5 text-left transition-opacity ${
                    keypadTarget === 'main' ? 'opacity-100' : 'opacity-65'
                  }`}
                >
                  <div className="text-[11px] text-[var(--ink-sobre-escuro)]/70">
                    {pricingType === 'weight'
                      ? useScaleLabel
                        ? 'Valor da etiqueta da balança'
                        : 'Preço por 1 kg'
                      : 'Preço unitário'}
                  </div>
                  <motion.div
                    key={priceCentavos}
                    initial={{ scale: 1.04 }}
                    animate={{ scale: 1 }}
                    transition={{ duration: 0.12, ease: EASE_SMOOTH }}
                    className="origin-left font-display text-2xl font-bold tabular-nums text-[var(--ink-sobre-escuro)]"
                  >
                    {formatBRL(priceCentavos)}
                  </motion.div>
                </button>
                <div className="space-y-0.5 text-right">
                  <div className="text-[11px] text-[var(--ink-sobre-escuro)]/70">
                    Total do item
                  </div>
                  <div className="font-display text-xl font-bold tabular-nums text-[var(--gold-bright)]">
                    <AnimatedMoney centavos={computedTotalCentavos} />
                  </div>
                </div>
              </div>

              {/* Controles específicos da aba ativa */}
              {activeTab === 'unit' && (
                <div className="flex items-center justify-between rounded-2xl border border-[var(--border-etiqueta)]/80 bg-[var(--bg-gondola)]/60 px-4 py-2.5">
                  <span className="text-sm font-semibold text-[var(--ink-cupom)]">
                    Quantidade
                  </span>
                  <div className="flex items-center gap-2.5">
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.9 }}
                      transition={SPRING_SNAPPY}
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      aria-label="Diminuir quantidade"
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] text-[var(--ink-cupom)] shadow-warm-sm"
                    >
                      <Minus size={17} />
                    </motion.button>
                    <motion.span
                      key={quantity}
                      initial={{ scale: 1.12 }}
                      animate={{ scale: 1 }}
                      transition={{ duration: 0.12, ease: EASE_SMOOTH }}
                      className="w-9 text-center font-display text-lg font-bold tabular-nums text-[var(--ink-cupom)]"
                    >
                      {quantity}
                    </motion.span>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.9 }}
                      transition={SPRING_SNAPPY}
                      onClick={() =>
                        setQuantity((q) => Math.min(MAX_QUANTITY, q + 1))
                      }
                      aria-label="Aumentar quantidade"
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] text-[var(--ink-cupom)] shadow-warm-sm"
                    >
                      <Plus size={17} />
                    </motion.button>
                  </div>
                </div>
              )}

              {activeTab === 'weight' && (
                <div className="space-y-3 rounded-2xl border border-[var(--border-etiqueta)]/80 bg-[var(--bg-gondola)]/50 p-3.5">
                  <label className="flex min-h-9 cursor-pointer items-center justify-between gap-2">
                    <span className="text-sm font-medium text-[var(--ink-cupom)]">
                      Digitar valor da etiqueta da balança
                    </span>
                    <input
                      type="checkbox"
                      checked={useScaleLabel}
                      onChange={(e) => setUseScaleLabel(e.target.checked)}
                      className="h-5 w-5 accent-[var(--gold)]"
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
                          if (
                            Number.isSafeInteger(val) &&
                            val > 0 &&
                            val <= MAX_WEIGHT_GRAMS
                          ) {
                            setWeightGrams(val);
                          }
                        }}
                        className="h-10 w-28 rounded-xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] px-3 text-right font-semibold tabular-nums"
                      />
                      <span className="text-sm text-[var(--ink-apoio)]">g</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5">
                    {QUICK_WEIGHTS_GRAMS.map((preset) => (
                      <motion.button
                        key={preset.grams}
                        type="button"
                        whileTap={{ scale: 0.94 }}
                        transition={SPRING_SNAPPY}
                        onClick={() => setWeightGrams(preset.grams)}
                        className={`min-h-10 rounded-xl border text-xs font-semibold transition-colors ${
                          weightGrams === preset.grams
                            ? 'border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--gold-soft-ink)]'
                            : 'border-[var(--border-etiqueta)] bg-[var(--surface-folha)] text-[var(--ink-cupom)]'
                        }`}
                      >
                        {preset.label}
                      </motion.button>
                    ))}
                  </div>
                </div>
              )}

              {activeTab === 'promo' && (
                <div className="space-y-2.5 rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)]/50 p-3">
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'none', label: 'Sem promoção' },
                        {
                          id: 'wholesale_threshold',
                          label: 'Atacado (a partir de)',
                        },
                        { id: 'buy_x_pay_y', label: 'Leve X Pague Y' },
                        { id: 'percent_off', label: '% de desconto' },
                      ] as const
                    ).map((opt) => (
                      <motion.button
                        key={opt.id}
                        type="button"
                        whileTap={{ scale: 0.95 }}
                        transition={SPRING_SNAPPY}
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
                        className={`min-h-10 rounded-xl border px-2 text-xs font-semibold transition-colors ${
                          promoKind === opt.id
                            ? 'border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--gold-soft-ink)]'
                            : 'border-[var(--border-etiqueta)] bg-[var(--surface-folha)] text-[var(--ink-cupom)]'
                        }`}
                      >
                        {opt.label}
                      </motion.button>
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
                            setWholesaleMinQty(
                              Math.max(
                                2,
                                Number.parseInt(e.target.value, 10) || 2,
                              ),
                            )
                          }
                          className="mt-1 h-10 w-full rounded-xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] px-3 tabular-nums"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setKeypadTarget('wholesale')}
                        className={`rounded-xl border p-2 text-left ${
                          keypadTarget === 'wholesale'
                            ? 'border-[var(--gold)] bg-[var(--gold-soft)]'
                            : 'border-[var(--border-etiqueta)] bg-[var(--surface-folha)]'
                        }`}
                      >
                        <div className="text-xs text-[var(--ink-apoio)]">
                          Preço atacado
                        </div>
                        <div className="font-bold tabular-nums text-[var(--ink-cupom)]">
                          {formatBRL(wholesalePriceCentavos)}
                        </div>
                      </button>
                    </div>
                  )}

                  {promoKind === 'buy_x_pay_y' && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div>
                        <label className="block text-xs text-[var(--ink-apoio)]">
                          Leve
                        </label>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={2}
                          max={20}
                          value={buyQty}
                          onChange={(e) => {
                            const v = Math.max(
                              2,
                              Number.parseInt(e.target.value, 10) || 2,
                            );
                            setBuyQty(v);
                            if (payQty >= v) setPayQty(v - 1);
                          }}
                          className="mt-1 h-10 w-full rounded-xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] px-3 tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[var(--ink-apoio)]">
                          Pague
                        </label>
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
                                Math.min(
                                  buyQty - 1,
                                  Number.parseInt(e.target.value, 10) || 1,
                                ),
                              ),
                            )
                          }
                          className="mt-1 h-10 w-full rounded-xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] px-3 tabular-nums"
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
                            Math.max(
                              0,
                              Math.min(
                                99,
                                Number.parseInt(e.target.value, 10) || 0,
                              ),
                            ),
                          )
                        }
                        className="h-10 w-24 rounded-xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] px-3 text-right tabular-nums"
                      />
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <>
              {/* Modo Só valor: Visor + Grade 3x2 super limpa das 6 categorias */}
              <div className="hero-espresso flex items-center justify-between rounded-2xl border border-[var(--gold)]/25 px-5 py-4 shadow-warm-sm">
                <div className="space-y-0.5">
                  <div className="text-xs text-[var(--ink-sobre-escuro)]/70">
                    Valor rápido
                  </div>
                  <motion.div
                    key={priceCentavos}
                    initial={{ scale: 1.04 }}
                    animate={{ scale: 1 }}
                    transition={{ duration: 0.12, ease: EASE_SMOOTH }}
                    className="origin-left font-display text-3xl font-bold tabular-nums text-[var(--ink-sobre-escuro)]"
                  >
                    {formatBRL(priceCentavos)}
                  </motion.div>
                </div>
                <div className="space-y-1 text-right">
                  <div className="text-xs text-[var(--ink-sobre-escuro)]/70">
                    Categoria
                  </div>
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-[var(--gold-bright)]">
                    <CategoryIcon categoryId={quickCategoryId} size={13} />
                    <span>{CATEGORY_MAP[quickCategoryId].shortName}</span>
                  </div>
                </div>
              </div>

              {/* Grade 3x2 limpa das 6 categorias */}
              <div className="grid grid-cols-3 gap-2">
                {CATEGORIES.map((cat) => {
                  const selected = cat.id === quickCategoryId;
                  return (
                    <motion.button
                      key={cat.id}
                      type="button"
                      whileTap={{ scale: 0.94 }}
                      transition={SPRING_SNAPPY}
                      onClick={() => setQuickCategoryId(cat.id)}
                      style={
                        selected
                          ? {
                              backgroundColor: getCategoryBgVar(cat.id),
                              borderColor: getCategoryAccentVar(cat.id),
                              color: getCategoryInkVar(cat.id),
                            }
                          : undefined
                      }
                      className={`flex min-h-11 items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-semibold transition-colors ${
                        selected
                          ? 'shadow-warm-sm'
                          : 'border-[var(--border-etiqueta)]/80 bg-[var(--bg-gondola)] text-[var(--ink-cupom)]'
                      }`}
                    >
                      <CategoryIcon categoryId={cat.id} size={14} />
                      <span className="truncate">{cat.shortName}</span>
                    </motion.button>
                  );
                })}
              </div>
            </>
          )}

          {/* Prévia instantânea de impacto na categoria */}
          <div
            className={`rounded-xl px-4 py-2 text-xs font-semibold tabular-nums ${impactColor}`}
          >
            {CATEGORY_MAP[activeCategoryId].shortName}:{' '}
            {formatBRL(categoryImpact.currentSpent)} →{' '}
            {formatBRL(categoryImpact.projectedSpent)} de{' '}
            {formatBRL(categoryImpact.limit)}
          </div>

          {/* Teclado numérico próprio (52px, tátil com mola SPRING_SNAPPY) */}
          <div
            className={`grid grid-cols-3 gap-2 rounded-2xl transition-all ${
              highlightKeypad
                ? 'p-1.5 ring-2 ring-[var(--gold)] bg-[var(--gold-soft)]/35'
                : ''
            }`}
          >
            {KEYPAD_ROWS.flat().map((key) => {
              const isActionKey = key === 'clear' || key === 'back';
              return (
                <motion.button
                  key={key}
                  type="button"
                  whileTap={{ scale: 0.9 }}
                  transition={SPRING_SNAPPY}
                  onClick={() => handleKeypadPress(key)}
                  className={`flex h-[52px] items-center justify-center rounded-2xl border font-display text-xl font-bold shadow-warm-sm transition-colors ${
                    isActionKey
                      ? 'border-[var(--market-orange)]/30 bg-[var(--market-orange-soft)]/70 text-[var(--market-orange-ink)] active:bg-[var(--market-orange-soft)]'
                      : 'border-[var(--border-etiqueta)]/80 bg-[var(--bg-gondola)] text-[var(--ink-cupom)] active:bg-[var(--surface-secundaria)]'
                  }`}
                >
                  {key === 'back' ? (
                    <Delete size={20} aria-label="Apagar dígito" />
                  ) : key === 'clear' ? (
                    <span className="font-sans text-sm font-semibold">
                      Limpar
                    </span>
                  ) : (
                    key
                  )}
                </motion.button>
              );
            })}
          </div>
        </div>

        {/* Rodapé fixo: Colocar no carrinho sempre visível e nunca cortado */}
        <div className="shrink-0 border-t border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] px-5 sm:px-6 pt-3 pb-[calc(0.85rem+var(--safe-bottom))] md:pb-4 space-y-2">
          {errorMsg && (
            <p
              role="alert"
              className="text-xs font-semibold text-[var(--status-estouro)]"
            >
              {errorMsg}
            </p>
          )}

          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            transition={SPRING_SNAPPY}
            disabled={isSaving}
            onClick={() => void handleSave('in_cart')}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--market-green)] px-4 font-semibold text-[var(--market-green-on)] shadow-warm-md active:opacity-90 disabled:opacity-50"
          >
            <Check size={18} strokeWidth={2.5} />
            <span>Colocar no carrinho</span>
          </motion.button>

          <div className="flex items-center gap-2">
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              transition={SPRING_SNAPPY}
              disabled={isSaving}
              onClick={() => void handleSave('pending')}
              className="min-h-10 flex-1 rounded-xl border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] px-3 text-xs font-semibold text-[var(--ink-cupom)]"
            >
              Só salvar na lista
            </motion.button>

            {isEditing ? (
              <>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  transition={SPRING_SNAPPY}
                  disabled={isSaving}
                  onClick={() => void handleSkip()}
                  className="flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] px-3 text-xs font-medium text-[var(--ink-apoio)]"
                >
                  <Clock size={14} />
                  <span>Depois</span>
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.9 }}
                  transition={SPRING_SNAPPY}
                  disabled={isSaving}
                  onClick={() => void handleDelete()}
                  aria-label="Remover item"
                  title="Remover item"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--status-estouro)]/30 bg-[var(--status-estouro-bg)] text-[var(--status-estouro)] disabled:opacity-50"
                >
                  <Trash2 size={16} />
                </motion.button>
              </>
            ) : (
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                transition={SPRING_SNAPPY}
                onClick={onClose}
                className="min-h-10 flex-1 rounded-xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] px-3 text-xs font-medium text-[var(--ink-apoio)]"
              >
                Cancelar
              </motion.button>
            )}
          </div>
        </div>
      </motion.div>
    </motion.div>
  );

  return typeof document !== 'undefined'
    ? createPortal(sheetContent, document.body)
    : sheetContent;
}
