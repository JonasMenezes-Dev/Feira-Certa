import {
  Suspense,
  lazy,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Camera,
  Check,
  ChevronDown,
  ClipboardList,
  Loader2,
  Mic,
  Plus,
  Scale,
  ScanBarcode,
  Search,
  SlidersHorizontal,
  Sparkles,
  Square,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { CATEGORIES, CATEGORY_MAP } from '../domain/categories';
import { formatBRL } from '../domain/money';
import type {
  BudgetStatus,
  CategoryId,
  PriceHistoryEntry,
  ShoppingItem,
} from '../domain/types';
import { parseVoiceInput } from '../domain/voiceParser';
import type { ActiveSessionData } from '../hooks/useSessionData';
import { useVoiceInput } from '../hooks/useVoiceInput';
import { useWakeLock } from '../hooks/useWakeLock';
import {
  getStoredGeminiKey,
  identifySingleProductFromImage,
} from '../services/geminiAi';
import { lookupBarcode } from '../services/barcodeLookup';
import {
  softDeleteItem,
  toggleItemInCart,
  updateItem,
} from '../storage/sessionRepo';
import type { AiTab } from './AiAssistantSheet';
import {
  CategoryIcon,
  getCategoryAccentVar,
  getCategoryBgVar,
  getCategoryInkVar,
} from './CategoryIcon';
import {
  AnimatedCheck,
  AnimatedMoney,
  AnimatedProgressBar,
  EASE_SMOOTH,
  SPRING_BOUNCY,
  SPRING_SHEET,
  SPRING_SNAPPY,
  STAGGER_CONTAINER,
  STAGGER_ITEM,
} from './MotionPrimitives';
import { PasteListModal } from './PasteListModal';
import {
  QuickEntrySheet,
  type QuickEntryDraft,
  type QuickEntryMode,
} from './QuickEntrySheet';
import { RebalanceSheet } from './RebalanceSheet';

const BarcodeScannerModal = lazy(() =>
  import('./BarcodeScannerModal').then((m) => ({
    default: m.BarcodeScannerModal,
  })),
);

const EXPRESS_PHOTO_MAX_SIDE = 960;
const EXPRESS_PHOTO_JPEG_QUALITY = 0.78;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Não foi possível ler a imagem selecionada.'));
      }
    };
    reader.onerror = () => reject(new Error('Erro ao ler a imagem.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error('Formato de imagem não suportado pelo navegador.'));
    img.src = src;
  });
}

async function compressExpressPhoto(
  file: File,
): Promise<{ base64Data: string; mimeType: string }> {
  const dataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(dataUrl);

  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;
  const longestSide = Math.max(width, height);
  const scale =
    longestSide > EXPRESS_PHOTO_MAX_SIDE
      ? EXPRESS_PHOTO_MAX_SIDE / longestSide
      : 1;
  const targetWidth = Math.max(1, Math.round(width * scale));
  const targetHeight = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      base64Data: dataUrl.replace(/^data:[^;]+;base64,/i, ''),
      mimeType: file.type || 'image/jpeg',
    };
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const compressedUrl = canvas.toDataURL('image/jpeg', EXPRESS_PHOTO_JPEG_QUALITY);
  return {
    base64Data: compressedUrl.replace(/^data:image\/jpeg;base64,/i, ''),
    mimeType: 'image/jpeg',
  };
}

interface MarketViewProps {
  readonly data: ActiveSessionData;
  readonly priceHistory?: readonly PriceHistoryEntry[];
  readonly onGoToPlan: () => void;
  readonly onItemDeleted: (itemId: string, itemName: string) => void;
  readonly onOpenAi: (tab: AiTab) => void;
}

function getHeroProgressColor(status: BudgetStatus): string {
  switch (status) {
    case 'healthy':
      return 'bg-gradient-to-r from-[var(--market-green)] to-[var(--market-green-bright)]';
    case 'warning':
    case 'critical':
      return 'bg-gradient-to-r from-[var(--market-orange)] to-[var(--market-orange-bright)]';
    case 'over':
      return 'bg-[#E0554B]';
  }
}

function getHeroRemainingColor(status: BudgetStatus): string {
  switch (status) {
    case 'healthy':
      return 'text-[var(--market-green-bright)]';
    case 'warning':
    case 'critical':
      return 'text-[var(--market-orange-bright)]';
    case 'over':
      return 'text-[#FF9A92]';
  }
}

function getStatusTextColor(status: BudgetStatus): string {
  switch (status) {
    case 'healthy':
      return 'text-[var(--status-saudavel)]';
    case 'warning':
    case 'critical':
      return 'text-[var(--status-atencao)]';
    case 'over':
      return 'text-[var(--status-estouro)]';
  }
}

function formatItemMeasure(item: ShoppingItem): string {
  if (item.pricingType === 'weight') {
    const kg = (item.weightGrams / 1000)
      .toFixed(item.weightGrams % 1000 === 0 ? 0 : 2)
      .replace('.', ',');
    return `${kg} kg`;
  }
  return `${item.quantity}x${item.packageLabel ? ` · ${item.packageLabel}` : ''}`;
}

interface MarketItemCardProps {
  readonly item: ShoppingItem;
  readonly variant: 'pending' | 'in_cart';
  readonly onToggleOrEdit: (item: ShoppingItem) => void;
  readonly onEdit: (item: ShoppingItem) => void;
  readonly onDelete: (item: ShoppingItem) => void;
}

const DOCK_BUTTON_VARIANTS = {
  rest: { scale: 1 },
  tap: { scale: 0.91 },
};

const DOCK_ICON_LEFT_VARIANTS = {
  rest: { scale: 1, rotate: 0, y: 0 },
  tap: { scale: 1.15, rotate: -10, y: -1 },
};

const DOCK_ICON_RIGHT_VARIANTS = {
  rest: { scale: 1, rotate: 0, y: 0 },
  tap: { scale: 1.15, rotate: 10, y: -1 },
};

const MarketItemCard = memo(function MarketItemCard({
  item,
  variant,
  onToggleOrEdit,
  onEdit,
  onDelete,
}: MarketItemCardProps) {
  const isInCart = variant === 'in_cart';
  const accentColor = getCategoryAccentVar(item.categoryId);
  const badgeBg = getCategoryBgVar(item.categoryId);
  const badgeInk = getCategoryInkVar(item.categoryId);

  return (
    <motion.li
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: EASE_SMOOTH }}
      whileTap={{ scale: 0.985 }}
      className={`relative overflow-hidden flex items-center gap-2.5 rounded-2xl border border-[var(--border-etiqueta)]/80 pl-4 pr-3.5 py-3.5 ${
        isInCart
          ? 'bg-[var(--market-green-soft)]/40'
          : 'bg-[var(--surface-folha)] shadow-warm-sm'
      }`}
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 w-[3.5px]"
        style={{ backgroundColor: accentColor }}
      />

      <motion.button
        type="button"
        aria-label={
          isInCart
            ? `Remover ${item.name} do carrinho`
            : `Marcar ${item.name} no carrinho`
        }
        initial={isInCart ? { scale: 0.82 } : false}
        animate={{ scale: 1 }}
        whileTap={{ scale: 0.86 }}
        transition={SPRING_BOUNCY}
        onClick={(e) => {
          e.stopPropagation();
          onToggleOrEdit(item);
        }}
        className={
          isInCart
            ? 'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--market-green)] text-[var(--market-green-on)] ring-1 ring-[var(--market-green)]/35 shadow-warm-sm'
            : 'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-[var(--check-pending-border)] bg-[var(--bg-gondola)]/70 text-[var(--market-green-on)] transition-colors hover:border-[var(--market-green)] hover:bg-[var(--market-green-soft)]/45'
        }
      >
        <AnimatedCheck checked={isInCart} size={18} />
      </motion.button>

      <button
        type="button"
        onClick={() => onEdit(item)}
        className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2.5 text-left"
      >
        <div className="min-w-0 space-y-1">
          <div
            className={
              isInCart
                ? 'truncate font-medium text-[var(--ink-apoio)] line-through decoration-[var(--ink-apoio)]/60'
                : 'truncate font-medium text-[var(--ink-cupom)]'
            }
          >
            {item.name}
          </div>
          <div className="flex items-center gap-2 text-xs text-[var(--ink-apoio)]">
            <span className="tabular-nums">{formatItemMeasure(item)}</span>
            <span
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                isInCart ? 'opacity-80' : ''
              }`}
              style={{
                backgroundColor: badgeBg,
                color: badgeInk,
              }}
            >
              <CategoryIcon categoryId={item.categoryId} size={11} />
              <span>{CATEGORY_MAP[item.categoryId]?.shortName ?? 'Outros'}</span>
            </span>
          </div>
        </div>

        <div className="shrink-0 text-right tabular-nums">
          {isInCart || item.totalCentavos > 0 ? (
            <div className="text-sm font-bold text-[var(--ink-cupom)]">
              {formatBRL(item.totalCentavos)}
            </div>
          ) : (
            <span className="inline-flex items-center rounded-xl bg-[var(--market-orange-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--market-orange-ink)]">
              + Preço
            </span>
          )}
        </div>
      </button>

      <motion.button
        type="button"
        whileTap={{ scale: 0.88 }}
        transition={SPRING_SNAPPY}
        aria-label="Remover item"
        title={`Remover ${item.name}`}
        onClick={(e) => {
          e.stopPropagation();
          onDelete(item);
        }}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[var(--ink-apoio)]/70 transition-colors hover:bg-[var(--status-estouro-bg)] hover:text-[var(--status-estouro)] active:bg-[var(--status-estouro-bg)] active:text-[var(--status-estouro)]"
      >
        <Trash2 size={16} />
      </motion.button>
    </motion.li>
  );
});

export function MarketView({
  data,
  priceHistory = [],
  onGoToPlan,
  onItemDeleted,
  onOpenAi,
}: MarketViewProps) {
  const { activeSession, items, categoryStats, overBudgetCategories } = data;
  const wakeLock = useWakeLock();

  const [selectedCategory, setSelectedCategory] = useState<CategoryId | 'all'>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [projectionExpanded, setProjectionExpanded] = useState(false);
  const [inCartCollapsed, setInCartCollapsed] = useState(false);
  const [skippedCollapsed, setSkippedCollapsed] = useState(true);

  const [sheetState, setSheetState] = useState<{
    open: boolean;
    item: ShoppingItem | null;
    mode: QuickEntryMode;
    draft: QuickEntryDraft | null;
  }>({ open: false, item: null, mode: 'product', draft: null });
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [rebalanceTarget, setRebalanceTarget] = useState<{
    categoryId: CategoryId;
    neededCentavos: number;
  } | null>(null);
  const [barcodeScannerOpen, setBarcodeScannerOpen] = useState(false);
  const [hasOpenedScanner, setHasOpenedScanner] = useState(false);
  const [isLookingUpBarcode, setIsLookingUpBarcode] = useState(false);

  const handleQuickDeleteItem = useCallback(
    (item: ShoppingItem) => {
      void softDeleteItem(item.id).then(() => {
        onItemDeleted(item.id, item.name);
      });
    },
    [onItemDeleted],
  );

  const handleOpenEditItem = useCallback((item: ShoppingItem) => {
    setSheetState({
      open: true,
      item,
      mode: 'product',
      draft: null,
    });
  }, []);

  const handlePendingCheck = useCallback((item: ShoppingItem) => {
    if (item.totalCentavos > 0) {
      void toggleItemInCart(item.id);
    } else {
      setSheetState({
        open: true,
        item,
        mode: 'product',
        draft: null,
      });
    }
  }, []);

  const handleInCartUncheck = useCallback((item: ShoppingItem) => {
    void toggleItemInCart(item.id);
  }, []);

  // Toast amigável (ou erro visível) para captura por voz / foto express / código
  const [captureToast, setCaptureToast] = useState<{
    message: string;
    tone: 'info' | 'error';
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showCaptureToast = useCallback(
    (message: string, tone: 'info' | 'error' = 'info') => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      setCaptureToast({ message, tone });
      toastTimerRef.current = window.setTimeout(
        () => {
          setCaptureToast(null);
          toastTimerRef.current = null;
        },
        tone === 'error' ? 7000 : 4500,
      );
    },
    [],
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Captura por Voz (pt-BR)
  const handleVoiceResult = useCallback(
    (finalTranscript: string) => {
      const parsed = parseVoiceInput(finalTranscript, data.learnedCategoriesMap);
      if (!parsed) {
        showCaptureToast(
          'Não consegui entender o produto. Tente falar ex.: "2 creme de leite 3 e 40".',
        );
        return;
      }
      setSheetState({
        open: true,
        item: null,
        mode: 'product',
        draft: {
          ...parsed,
          sourceHint: 'voice',
        },
      });
    },
    [data.learnedCategoriesMap, showCaptureToast],
  );

  const voice = useVoiceInput({ onResult: handleVoiceResult });

  useEffect(() => {
    if (voice.error) {
      showCaptureToast(voice.error, 'error');
    }
  }, [voice.error, showCaptureToast]);

  const triggerVoiceCapture = useCallback(() => {
    if (!voice.isSupported) {
      showCaptureToast(
        'Seu navegador não suporta ditado por voz. Tente usar o Chrome ou Safari.',
      );
      return;
    }
    if (voice.isListening) {
      voice.stopListening();
      return;
    }
    setSheetState((prev) => (prev.open ? { ...prev, open: false } : prev));
    voice.startListening();
  }, [voice, showCaptureToast]);

  // Captura por Código de Barras (Offline-first + Open Food Facts)
  const triggerBarcodeCapture = useCallback(() => {
    setSheetState((prev) => (prev.open ? { ...prev, open: false } : prev));
    setHasOpenedScanner(true);
    setBarcodeScannerOpen(true);
  }, []);

  const handleBarcodeDetected = useCallback(
    async (rawBarcode: string) => {
      setBarcodeScannerOpen(false);
      setIsLookingUpBarcode(true);
      try {
        const result = await lookupBarcode(rawBarcode, data.learnedCategoriesMap);
        if (result.found) {
          setSheetState({
            open: true,
            item: null,
            mode: 'product',
            draft: {
              name: result.name,
              categoryId: result.categoryId,
              pricingType: 'unit',
              quantity: 1,
              weightGrams: null,
              unitPriceCentavos: null,
              scaleLabelTotalCentavos: null,
              barcode: result.barcode,
              barcodeFound: true,
              barcodeFromCache: result.fromCache,
              barcodeLastPriceCentavos: result.lastPriceCentavos,
              sourceHint: 'barcode',
            },
          });
        } else {
          setSheetState({
            open: true,
            item: null,
            mode: 'product',
            draft: {
              name: '',
              categoryId:
                selectedCategory === 'all' ? 'outros' : selectedCategory,
              pricingType: 'unit',
              quantity: 1,
              weightGrams: null,
              unitPriceCentavos: null,
              scaleLabelTotalCentavos: null,
              barcode: result.barcode,
              barcodeFound: false,
              barcodeFromCache: false,
              barcodeLastPriceCentavos: null,
              sourceHint: 'barcode',
            },
          });
        }
      } catch {
        showCaptureToast(
          'Não foi possível consultar o código agora. Você pode digitar o nome do item.',
        );
      } finally {
        setIsLookingUpBarcode(false);
      }
    },
    [data.learnedCategoriesMap, selectedCategory, showCaptureToast],
  );

  // Captura por Foto Express (1 produto)
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [isIdentifyingPhoto, setIsIdentifyingPhoto] = useState(false);

  const triggerPhotoCapture = useCallback(() => {
    const apiKey = getStoredGeminiKey();
    if (!apiKey) {
      setSheetState((prev) => (prev.open ? { ...prev, open: false } : prev));
      showCaptureToast(
        'Configure sua chave gratuita do Gemini para usar a Foto Express.',
      );
      onOpenAi('settings');
      return;
    }
    setSheetState((prev) => (prev.open ? { ...prev, open: false } : prev));
    photoInputRef.current?.click();
  }, [onOpenAi, showCaptureToast]);

  const handleExpressPhotoSelected = async (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const apiKey = getStoredGeminiKey();
    if (!apiKey) {
      showCaptureToast(
        'Configure sua chave gratuita do Gemini para usar a Foto Express.',
      );
      onOpenAi('settings');
      return;
    }

    setIsIdentifyingPhoto(true);
    try {
      const { base64Data, mimeType } = await compressExpressPhoto(file);
      const draft = await identifySingleProductFromImage(
        apiKey,
        base64Data,
        mimeType,
        data.learnedCategoriesMap,
      );
      setSheetState({
        open: true,
        item: null,
        mode: 'product',
        draft: {
          name: draft.name,
          categoryId: draft.categoryId,
          pricingType: draft.pricingType,
          quantity: draft.quantity,
          weightGrams: draft.weightGrams,
          unitPriceCentavos: draft.unitPriceCentavos,
          scaleLabelTotalCentavos: null,
          sourceHint: 'photo',
          detectedPriceFromTag: draft.detectedPriceFromTag,
        },
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível identificar o produto pela foto.';
      showCaptureToast(msg, 'error');
    } finally {
      setIsIdentifyingPhoto(false);
    }
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (selectedCategory !== 'all' && item.categoryId !== selectedCategory) {
        return false;
      }
      if (q && !item.name.toLowerCase().includes(q) && !item.normalizedName.includes(q)) {
        return false;
      }
      return true;
    });
  }, [items, selectedCategory, searchQuery]);

  const pendingItems = useMemo(
    () => filteredItems.filter((i) => i.status === 'pending'),
    [filteredItems],
  );
  const inCartItems = useMemo(
    () => filteredItems.filter((i) => i.status === 'in_cart'),
    [filteredItems],
  );
  const skippedItems = useMemo(
    () => filteredItems.filter((i) => i.status === 'skipped'),
    [filteredItems],
  );

  // Ordena categorias com itens primeiro dentro do drawer de filtro
  const categoriesForFilter = useMemo(() => {
    const withItems = CATEGORIES.filter((cat) => {
      const s = categoryStats[cat.id];
      return s.pendingCount + s.inCartCount > 0;
    });
    const empty = CATEGORIES.filter((cat) => {
      const s = categoryStats[cat.id];
      return s.pendingCount + s.inCartCount === 0;
    });
    return { withItems, empty };
  }, [categoryStats]);

  if (!activeSession) {
    return (
      <div className="px-4 sm:px-6 lg:px-8 py-16 text-center space-y-5">
        <div className="mx-auto h-16 w-16 overflow-hidden rounded-2xl border border-[var(--border-etiqueta)]/80 shadow-warm-sm">
          <img
            src={`${import.meta.env.BASE_URL}logo.png`}
            alt="Feira Certa"
            className="h-full w-full object-cover"
          />
        </div>
        <h2 className="font-display text-xl font-bold text-[var(--ink-cupom)]">
          Nenhuma compra ativa
        </h2>
        <p className="mx-auto max-w-xs text-sm leading-relaxed text-[var(--ink-apoio)]">
          Configure o plano do mês primeiro para acompanhar seu carrinho e o orçamento em
          tempo real.
        </p>
        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          onClick={onGoToPlan}
          className="min-h-12 rounded-2xl bg-[var(--espresso)] px-6 font-semibold text-[var(--ink-sobre-escuro)] shadow-warm-md"
        >
          Configurar plano do mês
        </motion.button>
      </div>
    );
  }

  const totalBudget = activeSession.totalBudgetCentavos;
  const budgetRatio = totalBudget > 0 ? data.inCartCentavos / totalBudget : 0;
  const projectedOver =
    data.projectedTotalCentavos > totalBudget && data.inCartCentavos <= totalBudget;
  const showFloatingDock =
    !sheetState.open &&
    !pasteModalOpen &&
    !rebalanceTarget &&
    !filterDrawerOpen &&
    !barcodeScannerOpen;

  return (
    <div className="pb-40">
      {/* BARRA DE ORÇAMENTO VIVA — HERO ESPRESSO & DOURADO */}
      <div className="sticky top-0 z-20 bg-[var(--bg-gondola)] px-4 sm:px-6 lg:px-8 pt-4 pb-3">
        <header className="hero-espresso rounded-3xl border border-[var(--gold)]/25 px-5 sm:px-6 py-4 sm:py-5 shadow-warm-hero">
          <button
            type="button"
            onClick={() => setProjectionExpanded((v) => !v)}
            aria-expanded={projectionExpanded}
            className="flex w-full items-start justify-between gap-3.5 text-left"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-[var(--ink-sobre-escuro)]/75">
                <span className="h-5 w-5 shrink-0 overflow-hidden rounded-md border border-[var(--gold)]/35 bg-[var(--surface-secundaria)]">
                  <img
                    src={`${import.meta.env.BASE_URL}logo.png`}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                </span>
                <span>No carrinho</span>
                <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-[var(--gold-bright)]">
                  {data.inCartCount}/{data.totalActiveItemCount} itens
                </span>
                <motion.span
                  animate={{ rotate: projectionExpanded ? 180 : 0 }}
                  transition={SPRING_SNAPPY}
                  className="text-[var(--gold-bright)]/80"
                >
                  <ChevronDown size={14} />
                </motion.span>
              </div>
              <div className="mt-1.5 font-display text-[28px] sm:text-3xl font-bold leading-snug tabular-nums text-[var(--ink-sobre-escuro)]">
                <AnimatedMoney centavos={data.inCartCentavos} />
              </div>
            </div>

            <div className="shrink-0 text-right">
              <div className="text-xs text-[var(--ink-sobre-escuro)]/75">
                {data.remainingCentavos >= 0 ? 'Restante' : 'Acima da meta'}
              </div>
              <div
                className={`mt-1.5 font-display text-xl sm:text-2xl font-bold leading-snug tabular-nums ${getHeroRemainingColor(data.budgetStatus)}`}
              >
                <AnimatedMoney centavos={Math.abs(data.remainingCentavos)} />
              </div>
            </div>
          </button>

          {/* Barra de progresso animada GPU-only (scaleX) em dourado/semântica */}
          <div className="mt-3.5">
            <AnimatedProgressBar
              ratio={budgetRatio}
              colorClass={getHeroProgressColor(data.budgetStatus)}
              trackClass="bg-white/12"
              heightClass="h-2"
            />
          </div>

          {/* Alerta discreto se a projeção estourar */}
          <AnimatePresence initial={false}>
            {projectedOver && !projectionExpanded && (
              <motion.button
                type="button"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2, ease: EASE_SMOOTH }}
                onClick={() => setProjectionExpanded(true)}
                className="mt-3 flex w-full items-center justify-between rounded-xl bg-[#E5A037]/18 px-3.5 py-2 text-xs font-medium text-[#F7CA79]"
              >
                <span>
                  Com pendentes, previsão vai a {formatBRL(data.projectedTotalCentavos)}
                </span>
                <ChevronDown size={14} />
              </motion.button>
            )}
          </AnimatePresence>

          {/* Painel expandido suave: projeção no caixa + toggle Tela acesa */}
          <AnimatePresence initial={false}>
            {projectionExpanded && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.22, ease: EASE_SMOOTH }}
                className="overflow-hidden"
              >
                <div className="mt-3.5 rounded-2xl border border-white/10 bg-black/20 p-4 text-xs space-y-2 tabular-nums text-[var(--ink-sobre-escuro)]/85">
                  <div className="flex justify-between">
                    <span className="text-[var(--ink-sobre-escuro)]/65">No carrinho</span>
                    <span className="font-medium">{formatBRL(data.inCartCentavos)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--ink-sobre-escuro)]/65">
                      Pendentes estimados
                    </span>
                    <span className="font-medium">
                      {formatBRL(data.pendingEstimatedCentavos)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-white/10 pt-1.5 font-semibold">
                    <span>Projeção no caixa</span>
                    <span className={getHeroRemainingColor(data.projectedStatus)}>
                      {formatBRL(data.projectedTotalCentavos)}
                    </span>
                  </div>
                  {data.pendingWithoutEstimateCount > 0 && (
                    <div className="text-[11px] text-[var(--ink-sobre-escuro)]/60">
                      + {data.pendingWithoutEstimateCount}{' '}
                      {data.pendingWithoutEstimateCount === 1
                        ? 'item sem preço estimado'
                        : 'itens sem preço estimado'}
                    </div>
                  )}

                  {wakeLock.isSupported && (
                    <div className="flex items-center justify-between border-t border-white/10 pt-2">
                      <span className="flex items-center gap-1.5 text-[var(--ink-sobre-escuro)]/80">
                        <Sun size={14} className="text-[var(--gold-bright)]" />
                        Manter tela acesa no mercado
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={wakeLock.isActive}
                        onClick={() => void wakeLock.toggle()}
                        className={`relative h-7 w-12 rounded-full transition-colors ${
                          wakeLock.isActive ? 'bg-[var(--market-green)]' : 'bg-white/20'
                        }`}
                      >
                        <span
                          className={`block h-5 w-5 rounded-full bg-[var(--ink-sobre-escuro)] shadow-sm transition-transform duration-150 ${
                            wakeLock.isActive ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </header>
      </div>

      <div className="px-4 sm:px-6 lg:px-8 pt-3 space-y-6">
        {/* Banner gentil de Rebalanceamento quando alguma categoria estoura > 100% */}
        <AnimatePresence>
          {overBudgetCategories.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--status-estouro)]/25 bg-[var(--status-estouro-bg)] px-4 py-3.5 shadow-warm-sm"
            >
              <div className="flex items-start gap-2.5 min-w-0 text-xs leading-relaxed text-[var(--status-estouro)]">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                <div>
                  <span className="font-semibold">
                    {CATEGORY_MAP[overBudgetCategories[0]!.categoryId].shortName}
                  </span>{' '}
                  passou{' '}
                  <span className="font-semibold tabular-nums">
                    {formatBRL(overBudgetCategories[0]!.overByCentavos)}
                  </span>{' '}
                  da meta.
                  {overBudgetCategories.length > 1 && (
                    <span> (+{overBudgetCategories.length - 1})</span>
                  )}
                </div>
              </div>
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={() => {
                  const first = overBudgetCategories[0]!;
                  setRebalanceTarget({
                    categoryId: first.categoryId,
                    neededCentavos: first.overByCentavos,
                  });
                }}
                className="flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--status-estouro)] px-3.5 text-xs font-semibold text-white"
              >
                <Scale size={13} />
                <span>Ajustar</span>
              </motion.button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* LINHA ÚNICA E LIMPA DE AÇÕES: Colar lista · ✦ IA · Filtrar · Buscar */}
        <div className="flex items-center gap-2.5 md:justify-between">
          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            transition={SPRING_SNAPPY}
            onClick={() => setPasteModalOpen(true)}
            className="flex min-h-11 shrink-0 items-center gap-2 rounded-2xl border border-[var(--market-green)]/35 bg-[var(--market-green-soft)] px-3.5 py-2 text-sm font-semibold text-[var(--market-green-ink)] shadow-warm-sm"
          >
            <ClipboardList size={15} className="text-[var(--market-green)]" />
            <span>Colar lista</span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            transition={SPRING_SNAPPY}
            onClick={() => onOpenAi('photo')}
            aria-label="Assistente IA (foto de lista ou pedido)"
            className="flex min-h-11 shrink-0 items-center gap-2 rounded-2xl border border-[var(--gold)]/45 bg-[var(--surface-folha)] px-3.5 py-2 text-sm font-semibold text-[var(--ink-cupom)] shadow-warm-sm"
          >
            <Sparkles size={14} className="text-[var(--gold)]" />
            <span>IA</span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            transition={SPRING_SNAPPY}
            onClick={() => setFilterDrawerOpen(true)}
            className={`flex min-h-11 min-w-0 flex-1 md:max-w-xs items-center justify-between gap-2 rounded-2xl border px-3.5 py-2 text-sm font-medium shadow-warm-sm transition-colors ${
              selectedCategory === 'all'
                ? 'border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] text-[var(--ink-cupom)]'
                : 'border-[var(--gold)] bg-[var(--espresso)] text-[var(--ink-sobre-escuro)]'
            }`}
          >
            <span className="flex min-w-0 items-center gap-2">
              <SlidersHorizontal
                size={15}
                className={
                  selectedCategory === 'all'
                    ? 'shrink-0 text-[var(--gold)]'
                    : 'shrink-0 text-[var(--gold-bright)]'
                }
              />
              <span className="truncate">
                {selectedCategory === 'all'
                  ? 'Todas'
                  : CATEGORY_MAP[selectedCategory].shortName}
              </span>
            </span>
            <motion.span
              key={selectedCategory}
              initial={{ scale: 0.8, opacity: 0.7 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={SPRING_BOUNCY}
              className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                selectedCategory === 'all'
                  ? 'bg-[var(--surface-secundaria)] text-[var(--ink-apoio)]'
                  : 'bg-[var(--gold)]/25 text-[var(--gold-bright)]'
              }`}
            >
              {selectedCategory === 'all'
                ? data.pendingCount
                : categoryStats[selectedCategory].pendingCount}
            </motion.span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.94 }}
            transition={SPRING_SNAPPY}
            onClick={() => {
              setSearchOpen((open) => {
                if (open) setSearchQuery('');
                return !open;
              });
            }}
            aria-label={searchOpen ? 'Fechar busca' : 'Buscar item'}
            aria-expanded={searchOpen}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border shadow-warm-sm transition-colors ${
              searchOpen || searchQuery
                ? 'border-[var(--espresso)] bg-[var(--espresso)] text-[var(--gold-bright)]'
                : 'border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] text-[var(--ink-cupom)]'
            }`}
          >
            {searchOpen ? <X size={18} /> : <Search size={18} />}
          </motion.button>
        </div>

        {/* Campo de busca expansível sob demanda */}
        <AnimatePresence initial={false}>
          {searchOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0, y: -4 }}
              animate={{ opacity: 1, height: 'auto', y: 0 }}
              exit={{ opacity: 0, height: 0, y: -4 }}
              transition={{ duration: 0.22, ease: EASE_SMOOTH }}
              className="overflow-hidden"
            >
              <div className="relative">
                <Search
                  size={16}
                  className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--gold)]"
                />
                <input
                  type="search"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar produto na lista..."
                  className="min-h-12 w-full rounded-2xl border border-[var(--gold)]/45 bg-[var(--surface-folha)] pl-11 pr-10 text-sm text-[var(--ink-cupom)] placeholder:text-[var(--ink-apoio)] shadow-warm-sm focus:border-[var(--gold)] focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Limpar busca"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[var(--ink-apoio)] hover:bg-[var(--surface-secundaria)]"
                  >
                    <X size={15} />
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Resumo da categoria filtrada (quando um filtro está ativo) */}
        <AnimatePresence initial={false}>
          {selectedCategory !== 'all' && (
            <motion.div
              key={selectedCategory}
              initial={{ opacity: 0, scale: 0.88, y: -4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: -4 }}
              transition={SPRING_BOUNCY}
              className="flex items-center justify-between rounded-2xl border border-[var(--gold)]/30 bg-[var(--surface-folha)] px-4 py-3 text-xs tabular-nums shadow-warm-sm"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                  style={{ backgroundColor: getCategoryBgVar(selectedCategory) }}
                >
                  <CategoryIcon categoryId={selectedCategory} size={14} />
                </span>
                <span className="truncate font-semibold text-[var(--ink-cupom)]">
                  {CATEGORY_MAP[selectedCategory].name}
                </span>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <span className={getStatusTextColor(categoryStats[selectedCategory].status)}>
                  <span className="font-bold">
                    {formatBRL(categoryStats[selectedCategory].inCartCentavos)}
                  </span>{' '}
                  <span className="text-[var(--ink-apoio)]">
                    de {formatBRL(categoryStats[selectedCategory].allocatedCentavos)}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedCategory('all')}
                  aria-label="Limpar filtro de categoria"
                  className="rounded-lg p-1 text-[var(--ink-apoio)] hover:bg-[var(--surface-secundaria)]"
                >
                  <X size={14} />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Estado vazio */}
        {items.length === 0 && (
          <div className="rounded-3xl border border-dashed border-[var(--border-etiqueta)] bg-[var(--surface-folha)] px-6 py-10 text-center space-y-4 shadow-warm-sm">
            <p className="font-display text-lg font-bold text-[var(--ink-cupom)]">
              Sua cesta está pronta para começar
            </p>
            <p className="text-sm leading-relaxed text-[var(--ink-apoio)]">
              Cole a lista do WhatsApp de uma vez ou adicione o primeiro produto no
              corredor.
            </p>
            <div className="flex justify-center gap-3 pt-2">
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => setPasteModalOpen(true)}
                className="min-h-12 rounded-2xl border border-[var(--market-green)]/40 bg-[var(--market-green-soft)] px-5 text-sm font-semibold text-[var(--market-green-ink)] shadow-warm-sm"
              >
                Colar lista
              </motion.button>
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() =>
                  setSheetState({
                    open: true,
                    item: null,
                    mode: 'product',
                    draft: null,
                  })
                }
                className="min-h-12 rounded-2xl bg-[var(--market-orange)] px-5 text-sm font-semibold text-[var(--market-orange-on)] shadow-warm-sm"
              >
                + Novo item
              </motion.button>
            </div>
          </div>
        )}

        {/* Busca sem resultados */}
        {items.length > 0 && filteredItems.length === 0 && (
          <div className="rounded-3xl border border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] px-5 py-8 text-center space-y-2.5 shadow-warm-sm">
            <p className="text-sm font-medium text-[var(--ink-cupom)]">
              Nenhum item encontrado com esse filtro.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('all');
                setSearchQuery('');
              }}
              className="text-xs font-semibold text-[var(--gold)] underline underline-offset-2"
            >
              Mostrar todos os itens
            </button>
          </div>
        )}

        {/* LISTA 1: Falta pegar (pending) */}
        {pendingItems.length > 0 && (
          <section className="mt-7">
            <div className="mb-3 flex items-center justify-between px-1">
              <h2 className="font-display text-sm font-bold text-[var(--ink-apoio)]">
                Falta pegar ({pendingItems.length})
              </h2>
            </div>

            <ul className="space-y-3 md:grid md:grid-cols-2 md:gap-4 md:space-y-0 md:items-start">
              {pendingItems.map((item) => (
                <MarketItemCard
                  key={item.id}
                  item={item}
                  variant="pending"
                  onToggleOrEdit={handlePendingCheck}
                  onEdit={handleOpenEditItem}
                  onDelete={handleQuickDeleteItem}
                />
              ))}
            </ul>
          </section>
        )}

        {/* LISTA 2: No carrinho (in_cart, recolhível) */}
        {inCartItems.length > 0 && (
          <section className="mt-7">
            <button
              type="button"
              onClick={() => setInCartCollapsed((c) => !c)}
              className="mb-3 flex min-h-10 w-full items-center justify-between px-1 font-display text-sm font-bold text-[var(--market-green-ink)]"
            >
              <span className="inline-flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--market-green)]/35 bg-[var(--market-green-soft)] px-3 py-1 text-xs font-bold text-[var(--market-green-ink)]">
                  <Check size={13} strokeWidth={2.8} className="text-[var(--market-green)]" />
                  <span>No carrinho</span>
                </span>
                <span className="text-xs font-semibold tabular-nums text-[var(--ink-apoio)]">
                  ({inCartItems.length})
                </span>
              </span>
              <motion.span
                animate={{ rotate: inCartCollapsed ? 0 : 180 }}
                transition={{ duration: 0.18 }}
                className="text-[var(--ink-apoio)]"
              >
                <ChevronDown size={16} />
              </motion.span>
            </button>

            {!inCartCollapsed && (
              <ul className="space-y-3 md:grid md:grid-cols-2 md:gap-4 md:space-y-0 md:items-start">
                {inCartItems.map((item) => (
                  <MarketItemCard
                    key={item.id}
                    item={item}
                    variant="in_cart"
                    onToggleOrEdit={handleInCartUncheck}
                    onEdit={handleOpenEditItem}
                    onDelete={handleQuickDeleteItem}
                  />
                ))}
              </ul>
            )}
          </section>
        )}

        {/* LISTA 3: Deixei pra depois (skipped) */}
        {skippedItems.length > 0 && (
          <section className="mt-7">
            <button
              type="button"
              onClick={() => setSkippedCollapsed((c) => !c)}
              className="mb-3 flex min-h-10 w-full items-center justify-between px-1 font-display text-sm font-bold text-[var(--ink-apoio)]"
            >
              <span>Deixei pra depois ({skippedItems.length})</span>
              <motion.span
                animate={{ rotate: skippedCollapsed ? 0 : 180 }}
                transition={{ duration: 0.18 }}
              >
                <ChevronDown size={16} />
              </motion.span>
            </button>

            <AnimatePresence initial={false}>
              {!skippedCollapsed && (
                <motion.ul
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="space-y-3.5 md:grid md:grid-cols-2 md:gap-4 md:space-y-0 md:items-start overflow-hidden"
                >
                  {skippedItems.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-etiqueta)]/70 bg-[var(--surface-folha)]/70 px-3.5 py-3.5"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setSheetState({
                            open: true,
                            item,
                            mode: 'product',
                            draft: null,
                          })
                        }
                        className="min-w-0 flex-1 space-y-0.5 text-left"
                      >
                        <div className="truncate text-sm text-[var(--ink-apoio)]">
                          {item.name}
                        </div>
                        <div className="text-xs text-[var(--ink-apoio)]/80">
                          {CATEGORY_MAP[item.categoryId].shortName}
                        </div>
                      </button>
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.95 }}
                        onClick={() => void updateItem(item.id, { status: 'pending' })}
                        className="min-h-10 shrink-0 rounded-xl border border-[var(--gold)]/40 bg-[var(--gold-soft)] px-3 text-xs font-semibold text-[var(--gold-soft-ink)]"
                      >
                        Voltar à lista
                      </motion.button>
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.88 }}
                        aria-label="Remover item"
                        title={`Remover ${item.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleQuickDeleteItem(item);
                        }}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[var(--ink-apoio)]/70 transition-colors hover:bg-[var(--status-estouro-bg)] hover:text-[var(--status-estouro)] active:bg-[var(--status-estouro-bg)] active:text-[var(--status-estouro)]"
                      >
                        <Trash2 size={16} />
                      </motion.button>
                    </li>
                  ))}
                </motion.ul>
              )}
            </AnimatePresence>
          </section>
        )}
      </div>

      {/* Input oculto de câmera para Foto Express */}
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => void handleExpressPhotoSelected(e)}
        className="hidden"
      />

      {/* Banners flutuantes + Barra Flutuante de Captura Rápida via Portal (some suavemente quando qualquer modal/sheet está aberto) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {showFloatingDock && (
              <motion.div
                key="floating-capture-portal"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16, ease: EASE_SMOOTH }}
              >
                {/* Banners flutuantes de Voz / Foto Express / Toast acima da Barra de Captura */}
                <div className="pointer-events-none fixed inset-x-0 bottom-[calc(10.25rem+var(--safe-bottom))] md:bottom-[11.25rem] z-40 mx-auto w-full md:max-w-2xl px-4 space-y-2">
                  <AnimatePresence>
                    {voice.isListening && (
                      <motion.div
                        key="voice-banner"
                        role="status"
                        initial={{ opacity: 0, y: 12, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 10, scale: 0.96 }}
                        transition={SPRING_SNAPPY}
                        className="pointer-events-auto flex items-center justify-between gap-3 rounded-2xl border border-[var(--gold)]/45 bg-[var(--espresso)] px-4 py-3 text-[var(--ink-sobre-escuro)] shadow-warm-hero"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="relative flex h-3 w-3 shrink-0">
                            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--gold-bright)] opacity-75" />
                            <span className="relative inline-flex h-3 w-3 rounded-full bg-[var(--gold-bright)]" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[var(--gold-bright)]">
                              Ouvindo… fale ex.: &apos;2 creme de leite 3 e 40&apos;
                            </p>
                            {voice.transcript && (
                              <p className="mt-0.5 truncate text-xs text-[var(--ink-sobre-escuro)]/90">
                                &ldquo;{voice.transcript}&rdquo;
                              </p>
                            )}
                          </div>
                        </div>
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.92 }}
                          transition={SPRING_SNAPPY}
                          onClick={voice.stopListening}
                          className="flex min-h-9 shrink-0 items-center gap-1 rounded-xl bg-[var(--gold)]/20 px-3 text-xs font-semibold text-[var(--gold-bright)]"
                        >
                          <Square size={11} className="fill-current" />
                          <span>Parar</span>
                        </motion.button>
                      </motion.div>
                    )}

                    {isLookingUpBarcode && (
                      <motion.div
                        key="barcode-loading"
                        role="status"
                        initial={{ opacity: 0, y: 12, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 10, scale: 0.96 }}
                        transition={SPRING_SNAPPY}
                        className="pointer-events-auto flex items-center gap-3 rounded-2xl border border-[var(--gold)]/45 bg-[var(--espresso)] px-4 py-3 text-sm font-semibold text-[var(--ink-sobre-escuro)] shadow-warm-hero"
                      >
                        <Loader2
                          size={18}
                          className="shrink-0 animate-spin text-[var(--gold-bright)]"
                        />
                        <span>Buscando código...</span>
                      </motion.div>
                    )}

                    {isIdentifyingPhoto && (
                      <motion.div
                        key="photo-loading"
                        role="status"
                        initial={{ opacity: 0, y: 12, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 10, scale: 0.96 }}
                        transition={SPRING_SNAPPY}
                        className="pointer-events-auto flex items-center gap-3 rounded-2xl border border-[var(--gold)]/45 bg-[var(--espresso)] px-4 py-3 text-sm font-semibold text-[var(--ink-sobre-escuro)] shadow-warm-hero"
                      >
                        <Loader2
                          size={18}
                          className="shrink-0 animate-spin text-[var(--gold-bright)]"
                        />
                        <span>Identificando produto...</span>
                      </motion.div>
                    )}

                    {captureToast &&
                      !voice.isListening &&
                      !isIdentifyingPhoto &&
                      !isLookingUpBarcode && (
                        <motion.div
                          key="capture-toast"
                          role={captureToast.tone === 'error' ? 'alert' : 'status'}
                          initial={{ opacity: 0, y: 12, scale: 0.96 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 10, scale: 0.96 }}
                          transition={{ duration: 0.16, ease: EASE_SMOOTH }}
                          className={`pointer-events-auto flex items-center justify-between gap-2.5 rounded-2xl border px-4 py-3 text-xs font-medium shadow-warm-hero ${
                            captureToast.tone === 'error'
                              ? 'border-[var(--status-estouro)]/45 bg-[var(--status-estouro)] text-white'
                              : 'border-[var(--gold)]/35 bg-[var(--espresso)] text-[var(--ink-sobre-escuro)]'
                          }`}
                        >
                          <span className="flex items-start gap-2 leading-relaxed">
                            {captureToast.tone === 'error' && (
                              <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                            )}
                            <span>{captureToast.message}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setCaptureToast(null)}
                            aria-label="Fechar aviso"
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg hover:bg-white/15 ${
                              captureToast.tone === 'error'
                                ? 'text-white'
                                : 'text-[var(--gold-bright)]/80'
                            }`}
                          >
                            <X size={15} />
                          </button>
                        </motion.div>
                      )}
                  </AnimatePresence>
                </div>

                {/* Barra Flutuante de Captura Rápida (Zona do Polegar — 4 atalhos limpos) */}
                <motion.div
                  initial={{ opacity: 0, y: 28 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 28 }}
                  transition={SPRING_SHEET}
                  className="pointer-events-none fixed inset-x-0 bottom-[calc(5.85rem+var(--safe-bottom))] md:bottom-[6.25rem] z-40 mx-auto w-full md:max-w-2xl px-3 md:px-4"
                >
                  <div className="pointer-events-auto grid grid-cols-4 items-center gap-2 rounded-3xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] p-1.5 shadow-warm-hero">
                    <motion.button
                      type="button"
                      initial="rest"
                      whileTap="tap"
                      variants={DOCK_BUTTON_VARIANTS}
                      transition={SPRING_SNAPPY}
                      onClick={() =>
                        setSheetState({
                          open: true,
                          item: null,
                          mode: 'product',
                          draft: null,
                        })
                      }
                      aria-label="Adicionar novo item"
                      className="flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-2xl border border-[var(--market-orange)] bg-[var(--market-orange)] px-1.5 py-1.5 text-[11px] font-bold tracking-[0.015em] leading-snug whitespace-nowrap text-[var(--market-orange-on)] shadow-warm-sm active:opacity-90"
                    >
                      <motion.span
                        variants={DOCK_ICON_RIGHT_VARIANTS}
                        transition={SPRING_BOUNCY}
                        className="inline-flex"
                      >
                        <Plus size={18} strokeWidth={2.5} className="shrink-0" />
                      </motion.span>
                      <span>+ Item</span>
                    </motion.button>

                    <motion.button
                      type="button"
                      initial="rest"
                      whileTap="tap"
                      variants={DOCK_BUTTON_VARIANTS}
                      transition={SPRING_SNAPPY}
                      disabled={isLookingUpBarcode}
                      onClick={triggerBarcodeCapture}
                      aria-label="Ler código de barras"
                      className="flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-2xl border border-[var(--border-etiqueta)]/80 bg-[var(--bg-gondola)] px-1.5 py-1.5 text-[11px] font-semibold tracking-[0.015em] leading-snug whitespace-nowrap text-[var(--ink-cupom)] transition-colors active:bg-[var(--surface-secundaria)] disabled:opacity-60"
                    >
                      <motion.span
                        variants={DOCK_ICON_LEFT_VARIANTS}
                        transition={SPRING_BOUNCY}
                        className="inline-flex"
                      >
                        {isLookingUpBarcode ? (
                          <Loader2 size={17} className="animate-spin text-[var(--gold)]" />
                        ) : (
                          <ScanBarcode size={17} className="text-[var(--gold)]" />
                        )}
                      </motion.span>
                      <span>Código</span>
                    </motion.button>

                    <motion.button
                      type="button"
                      initial="rest"
                      whileTap="tap"
                      variants={DOCK_BUTTON_VARIANTS}
                      transition={SPRING_SNAPPY}
                      onClick={triggerVoiceCapture}
                      aria-label="Adicionar item por voz"
                      aria-pressed={voice.isListening}
                      className={`flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-2xl border px-1.5 py-1.5 text-[11px] font-semibold tracking-[0.015em] leading-snug whitespace-nowrap transition-colors ${
                        voice.isListening
                          ? 'border-[var(--market-green)] bg-[var(--market-green)] text-[var(--market-green-on)] shadow-warm-sm'
                          : 'border-[var(--border-etiqueta)]/80 bg-[var(--bg-gondola)] text-[var(--ink-cupom)] active:bg-[var(--surface-secundaria)]'
                      }`}
                    >
                      <motion.span
                        variants={DOCK_ICON_RIGHT_VARIANTS}
                        transition={SPRING_BOUNCY}
                        className="inline-flex"
                      >
                        <Mic
                          size={17}
                          className={
                            voice.isListening
                              ? 'text-[var(--market-green-on)]'
                              : 'text-[var(--market-green)]'
                          }
                        />
                      </motion.span>
                      <span>Voz</span>
                    </motion.button>

                    <motion.button
                      type="button"
                      initial="rest"
                      whileTap="tap"
                      variants={DOCK_BUTTON_VARIANTS}
                      transition={SPRING_SNAPPY}
                      disabled={isIdentifyingPhoto}
                      onClick={triggerPhotoCapture}
                      aria-label="Identificar produto por foto"
                      className="flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-2xl border border-[var(--border-etiqueta)]/80 bg-[var(--bg-gondola)] px-1.5 py-1.5 text-[11px] font-semibold tracking-[0.015em] leading-snug whitespace-nowrap text-[var(--ink-cupom)] transition-colors active:bg-[var(--surface-secundaria)] disabled:opacity-60"
                    >
                      <motion.span
                        variants={DOCK_ICON_LEFT_VARIANTS}
                        transition={SPRING_BOUNCY}
                        className="inline-flex"
                      >
                        {isIdentifyingPhoto ? (
                          <Loader2 size={17} className="animate-spin text-[var(--market-orange)]" />
                        ) : (
                          <Camera size={17} className="text-[var(--market-orange)]" />
                        )}
                      </motion.span>
                      <span>Foto</span>
                    </motion.button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}

      {/* Drawer animado de Filtro de Categorias */}
      <AnimatePresence>
        {filterDrawerOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: EASE_SMOOTH }}
            className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-[#120C08]/55 md:p-6"
            onClick={(e) => {
              if (e.target === e.currentTarget) setFilterDrawerOpen(false);
            }}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Filtrar por categoria"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={SPRING_SHEET}
              style={{ willChange: 'transform' }}
              className="w-full md:max-w-xl max-h-[85dvh] md:max-h-[84dvh] overflow-y-auto overscroll-contain rounded-t-3xl md:rounded-3xl border-t md:border border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] p-5 sm:p-6 pb-[calc(1.5rem+var(--safe-bottom))] md:pb-6 shadow-warm-hero"
            >
              <div className="mx-auto mb-3.5 h-1.5 w-10 rounded-full bg-[var(--border-etiqueta)] md:hidden" />

              <div className="flex items-center justify-between pb-4">
                <h2 className="font-display text-lg font-bold text-[var(--ink-cupom)]">
                  Filtrar por corredor
                </h2>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  transition={SPRING_SNAPPY}
                  onClick={() => setFilterDrawerOpen(false)}
                  aria-label="Fechar filtro"
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--ink-apoio)] hover:bg-[var(--surface-secundaria)]"
                >
                  <X size={20} />
                </motion.button>
              </div>

              <motion.div
                variants={STAGGER_CONTAINER}
                initial="hidden"
                animate="show"
                className="space-y-3"
              >
                {/* Opção Todas */}
                <motion.button
                  type="button"
                  variants={STAGGER_ITEM}
                  whileTap={{ scale: 0.97 }}
                  transition={SPRING_SNAPPY}
                  onClick={() => {
                    setSelectedCategory('all');
                    setFilterDrawerOpen(false);
                  }}
                  className={`flex min-h-12 w-full items-center justify-between rounded-2xl border px-4 text-sm font-semibold transition-colors ${
                    selectedCategory === 'all'
                      ? 'border-[var(--espresso)] bg-[var(--espresso)] text-[var(--ink-sobre-escuro)]'
                      : 'border-[var(--border-etiqueta)]/80 bg-[var(--bg-gondola)]/60 text-[var(--ink-cupom)]'
                  }`}
                >
                  <span>Todas as categorias</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs tabular-nums ${
                      selectedCategory === 'all'
                        ? 'bg-[var(--gold)]/25 text-[var(--gold-bright)]'
                        : 'bg-[var(--surface-folha)] text-[var(--ink-apoio)]'
                    }`}
                  >
                    {data.pendingCount} pendentes
                  </span>
                </motion.button>

                {/* Categorias com itens na lista */}
                {categoriesForFilter.withItems.length > 0 && (
                  <div className="space-y-2.5 pt-2">
                    <p className="px-1 text-xs font-medium text-[var(--ink-apoio)]">
                      Com itens nesta compra
                    </p>
                    <div className="grid grid-cols-1 gap-2.5">
                      {categoriesForFilter.withItems.map((cat) => {
                        const stat = categoryStats[cat.id];
                        const selected = selectedCategory === cat.id;
                        const dotColor =
                          stat.status === 'over'
                            ? 'bg-[var(--status-estouro)]'
                            : stat.status === 'warning' || stat.status === 'critical'
                              ? 'bg-[var(--status-atencao)]'
                              : 'bg-[var(--status-saudavel)]';
                        return (
                          <motion.button
                            key={cat.id}
                            type="button"
                            variants={STAGGER_ITEM}
                            whileTap={{ scale: 0.97 }}
                            transition={SPRING_SNAPPY}
                            onClick={() => {
                              setSelectedCategory(cat.id);
                              setFilterDrawerOpen(false);
                            }}
                            className={`flex min-h-12 items-center justify-between rounded-2xl border px-4 py-3 text-sm transition-colors ${
                              selected
                                ? 'border-[var(--gold)] bg-[var(--espresso)] text-[var(--ink-sobre-escuro)]'
                                : 'border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] text-[var(--ink-cupom)]'
                            }`}
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <span className={`h-2 w-2 shrink-0 rounded-full ${dotColor}`} />
                              <span
                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                                style={{ backgroundColor: getCategoryBgVar(cat.id) }}
                              >
                                <CategoryIcon categoryId={cat.id} size={15} />
                              </span>
                              <span className="truncate font-medium">{cat.name}</span>
                            </span>
                            <span
                              className={`shrink-0 text-xs tabular-nums ${
                                selected
                                  ? 'text-[var(--gold-bright)] font-semibold'
                                  : 'text-[var(--ink-apoio)]'
                              }`}
                            >
                              {stat.pendingCount} pend. · {formatBRL(stat.inCartCentavos)}
                            </span>
                          </motion.button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Categorias sem itens ainda */}
                {categoriesForFilter.empty.length > 0 && (
                  <div className="space-y-2.5 pt-2">
                    <p className="px-1 text-xs font-medium text-[var(--ink-apoio)]">
                      Outros corredores
                    </p>
                    <div className="grid grid-cols-2 gap-2.5">
                      {categoriesForFilter.empty.map((cat) => {
                        const selected = selectedCategory === cat.id;
                        return (
                          <motion.button
                            key={cat.id}
                            type="button"
                            variants={STAGGER_ITEM}
                            whileTap={{ scale: 0.96 }}
                            transition={SPRING_SNAPPY}
                            onClick={() => {
                              setSelectedCategory(cat.id);
                              setFilterDrawerOpen(false);
                            }}
                            className={`flex min-h-11 items-center gap-2 rounded-2xl border px-3.5 text-xs font-medium transition-colors ${
                              selected
                                ? 'border-[var(--gold)] bg-[var(--espresso)] text-[var(--ink-sobre-escuro)]'
                                : 'border-[var(--border-etiqueta)]/80 bg-[var(--bg-gondola)]/55 text-[var(--ink-apoio)]'
                            }`}
                          >
                            <span
                              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg"
                              style={{ backgroundColor: getCategoryBgVar(cat.id) }}
                            >
                              <CategoryIcon categoryId={cat.id} size={13} />
                            </span>
                            <span className="truncate">{cat.shortName}</span>
                          </motion.button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </motion.div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bottom-Sheet de Lançamento Rápido */}
      <AnimatePresence>
        {sheetState.open && (
          <QuickEntrySheet
            key={`${sheetState.item?.id ?? 'new'}-${sheetState.mode}-${sheetState.draft?.sourceHint ?? 'manual'}`}
            open={sheetState.open}
            sessionId={activeSession.id}
            item={sheetState.item}
            defaultCategoryId={
              selectedCategory === 'all' ? 'outros' : selectedCategory
            }
            learnedCategoriesMap={data.learnedCategoriesMap}
            priceHistory={priceHistory}
            initialMode={sheetState.mode}
            initialDraft={sheetState.draft}
            onTriggerBarcode={triggerBarcodeCapture}
            onTriggerVoice={triggerVoiceCapture}
            onTriggerPhoto={triggerPhotoCapture}
            categoryStats={categoryStats}
            onClose={() =>
              setSheetState({
                open: false,
                item: null,
                mode: 'product',
                draft: null,
              })
            }
            onDeleted={onItemDeleted}
          />
        )}
      </AnimatePresence>

      {/* Modal de Leitor de Código de Barras (lazy-loaded) */}
      {hasOpenedScanner && (
        <Suspense fallback={null}>
          <BarcodeScannerModal
            open={barcodeScannerOpen}
            onClose={() => setBarcodeScannerOpen(false)}
            onDetected={(barcode) => void handleBarcodeDetected(barcode)}
          />
        </Suspense>
      )}

      {/* Modal de Colar Lista */}
      <AnimatePresence>
        {pasteModalOpen && (
          <PasteListModal
            sessionId={activeSession.id}
            existingItems={items}
            categoryHistoryMap={data.categoryHistoryMap}
            learnedCategoriesMap={data.learnedCategoriesMap}
            onClose={() => setPasteModalOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* Sheet de Rebalanceamento */}
      <AnimatePresence>
        {rebalanceTarget && (
          <RebalanceSheet
            sessionId={activeSession.id}
            targetCategoryId={rebalanceTarget.categoryId}
            neededCentavos={rebalanceTarget.neededCentavos}
            snapshots={data.categorySnapshots}
            focusMode={activeSession.focusMode}
            onClose={() => setRebalanceTarget(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
