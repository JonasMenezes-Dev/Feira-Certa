import { useEffect, useMemo, useRef, useState, type ChangeEvent, type JSX } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Camera,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { CATEGORY_IDS, CATEGORY_MAP } from '../domain/categories';
import { formatBRL } from '../domain/money';
import type {
  CategoryBudget,
  CategoryId,
  ParsedListItem,
  ShoppingItem,
  ShoppingSession,
} from '../domain/types';
import {
  analyzeRaioXWithAi,
  clearStoredGeminiKey,
  extractItemsFromImage,
  generateSmartListFromPrompt,
  getActiveGeminiModel,
  getStoredGeminiKey,
  setStoredGeminiKey,
  testGeminiConnection,
} from '../services/geminiAi';
import { CategoryIcon } from './CategoryIcon';
import {
  EASE_SMOOTH,
  SPRING_BOUNCY,
  SPRING_SHEET,
  SPRING_SNAPPY,
  STAGGER_CONTAINER,
  STAGGER_ITEM,
} from './MotionPrimitives';

export type AiTab = 'photo' | 'prompt' | 'raiox' | 'settings';

export interface AiAssistantSheetProps {
  open: boolean;
  onClose: () => void;
  initialTab?: AiTab;
  session: ShoppingSession | null;
  budgets: readonly CategoryBudget[];
  items: readonly ShoppingItem[];
  learnedMap: ReadonlyMap<string, CategoryId>;
  onImportItems: (items: ParsedListItem[]) => Promise<void>;
}

const PROMPT_EXAMPLES: readonly string[] = [
  'Strogonoff + macarronada da semana + café da manhã',
  'Churrasco econômico para 6 pessoas no domingo',
  'Semana saudável com marmitas proteicas e frutas',
  'Compras essenciais da quinzena priorizando economia',
];

const MAX_IMAGE_DIMENSION = 1280;
const JPEG_QUALITY = 0.82;

interface CompressedImageResult {
  readonly base64Data: string;
  readonly mimeType: string;
  readonly previewUrl: string;
}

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
    reader.onerror = () => reject(new Error('Erro ao ler o arquivo de imagem.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Formato de imagem não suportado pelo navegador.'));
    img.src = src;
  });
}

async function compressImageForGemini(file: File): Promise<CompressedImageResult> {
  const dataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(dataUrl);

  const longestSide = Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height);
  const scale = longestSide > MAX_IMAGE_DIMENSION ? MAX_IMAGE_DIMENSION / longestSide : 1;
  const targetWidth = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
  const targetHeight = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const fallbackBase64 = dataUrl.replace(/^data:[^;]+;base64,/i, '');
    return {
      base64Data: fallbackBase64,
      mimeType: file.type || 'image/jpeg',
      previewUrl: dataUrl,
    };
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const compressedUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
  const base64Data = compressedUrl.replace(/^data:image\/jpeg;base64,/i, '');

  return {
    base64Data,
    mimeType: 'image/jpeg',
    previewUrl: compressedUrl,
  };
}

interface RaioXAnalysis {
  readonly headline: string;
  readonly tips: readonly string[];
  readonly nextMonthSuggestion: string;
}

function ItemPreviewList({
  items,
  onCycleCategory,
  onRemoveItem,
}: {
  readonly items: readonly ParsedListItem[];
  readonly onCycleCategory: (index: number) => void;
  readonly onRemoveItem: (index: number) => void;
}): JSX.Element {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs text-[var(--ink-apoio)]">
        <span>
          {items.length} {items.length === 1 ? 'item pronto' : 'itens prontos'}
        </span>
        <span>Toque na categoria para ajustar</span>
      </div>

      <motion.ul
        variants={STAGGER_CONTAINER}
        initial="hidden"
        animate="show"
        className="divide-y divide-[var(--border-etiqueta)]/65 overflow-hidden rounded-2xl border border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)]"
      >
        {items.map((item, idx) => {
          const meta = CATEGORY_MAP[item.categoryId];
          const measure =
            item.pricingType === 'weight' && item.weightGrams
              ? `${(item.weightGrams / 1000)
                  .toFixed(item.weightGrams % 1000 === 0 ? 0 : 2)
                  .replace('.', ',')} kg`
              : `${item.quantity}x${item.packageLabel ? ` (${item.packageLabel})` : ''}`;

          return (
            <motion.li
              key={`${item.dedupeKey}-${idx}`}
              variants={STAGGER_ITEM}
              className="flex items-center justify-between gap-3 px-4 py-3"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-[var(--ink-cupom)]">
                  {item.name}
                </p>
                <p className="text-xs text-[var(--ink-apoio)] tabular-nums">
                  {measure}
                  {item.unitPriceCentavos != null && (
                    <span>
                      {' '}
                      · {formatBRL(item.unitPriceCentavos)}
                      {item.pricingType === 'weight' ? '/kg' : ''}
                    </span>
                  )}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  transition={SPRING_SNAPPY}
                  onClick={() => onCycleCategory(idx)}
                  className="flex min-h-8 items-center gap-1 rounded-full border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] px-2.5 text-xs font-semibold text-[var(--ink-cupom)]"
                >
                  <CategoryIcon categoryId={item.categoryId} size={13} />
                  <span>{meta.shortName}</span>
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.9 }}
                  transition={SPRING_SNAPPY}
                  onClick={() => onRemoveItem(idx)}
                  aria-label={`Remover ${item.name}`}
                  className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--ink-apoio)] hover:bg-[var(--surface-secundaria)]"
                >
                  <X size={15} />
                </motion.button>
              </div>
            </motion.li>
          );
        })}
      </motion.ul>
    </div>
  );
}

export function AiAssistantSheet({
  open,
  onClose,
  initialTab = 'photo',
  session,
  budgets,
  items,
  learnedMap,
  onImportItems,
}: AiAssistantSheetProps): JSX.Element | null {
  const [activeTab, setActiveTab] = useState<AiTab>(initialTab);
  const [savedKey, setSavedKey] = useState<string | null>(() => getStoredGeminiKey());
  const [activeModel, setActiveModel] = useState<string | null>(() => getActiveGeminiModel());
  const [keyInput, setKeyInput] = useState<string>(() => getStoredGeminiKey() ?? '');
  const [showKey, setShowKey] = useState(false);
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyFeedback, setKeyFeedback] = useState<
    { readonly type: 'success' | 'error'; readonly text: string } | null
  >(null);

  // Foto
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [photoItems, setPhotoItems] = useState<ParsedListItem[]>([]);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  // Pedido
  const [promptText, setPromptText] = useState('');
  const [promptSummary, setPromptSummary] = useState<string | null>(null);
  const [promptItems, setPromptItems] = useState<ParsedListItem[]>([]);
  const [promptLoading, setPromptLoading] = useState(false);
  const [promptError, setPromptError] = useState<string | null>(null);

  // Consultor Raio-X
  const [raioxResult, setRaioxResult] = useState<RaioXAnalysis | null>(null);
  const [raioxLoading, setRaioxLoading] = useState(false);
  const [raioxError, setRaioxError] = useState<string | null>(null);

  // Importação
  const [isImporting, setIsImporting] = useState(false);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      const currentKey = getStoredGeminiKey();
      setSavedKey(currentKey);
      setActiveModel(getActiveGeminiModel());
      setKeyInput(currentKey ?? '');
      setKeyFeedback(null);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const activeItemsForRaioX = useMemo(
    () => items.filter((item) => item.deletedAt === null && item.status !== 'skipped'),
    [items],
  );

  const raioXSummaryStats = useMemo(() => {
    const inCartItems = activeItemsForRaioX.filter((item) => item.status === 'in_cart');
    const sourceItems = inCartItems.length > 0 ? inCartItems : activeItemsForRaioX;

    const spentByCategory = new Map<CategoryId, number>();
    let totalSpentCentavos = 0;

    for (const item of sourceItems) {
      totalSpentCentavos += item.totalCentavos;
      spentByCategory.set(
        item.categoryId,
        (spentByCategory.get(item.categoryId) ?? 0) + item.totalCentavos,
      );
    }

    const categoryBreakdown = budgets
      .map((budget) => ({
        name: CATEGORY_MAP[budget.categoryId].name,
        budgetCentavos: budget.allocatedCentavos,
        spentCentavos: spentByCategory.get(budget.categoryId) ?? 0,
      }))
      .filter((entry) => entry.budgetCentavos > 0 || entry.spentCentavos > 0);

    const topItems = [...sourceItems]
      .filter((item) => item.totalCentavos > 0)
      .sort((a, b) => b.totalCentavos - a.totalCentavos)
      .slice(0, 8)
      .map((item) => ({ name: item.name, totalCentavos: item.totalCentavos }));

    return {
      totalSpentCentavos,
      categoryBreakdown,
      topItems,
      itemCount: sourceItems.length,
    };
  }, [activeItemsForRaioX, budgets]);

  const handleImageSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !savedKey) return;

    setPhotoError(null);
    setPhotoItems([]);
    setPhotoLoading(true);

    try {
      const compressed = await compressImageForGemini(file);
      setPhotoPreviewUrl(compressed.previewUrl);

      const extracted = await extractItemsFromImage(
        savedKey,
        compressed.base64Data,
        compressed.mimeType,
        learnedMap,
      );

      if (extracted.length === 0) {
        setPhotoError(
          'Nenhum item de supermercado foi identificado nessa imagem. Tente uma foto mais nítida ou iluminada.',
        );
      } else {
        setPhotoItems(extracted);
      }
    } catch (err) {
      setPhotoError(
        err instanceof Error ? err.message : 'Não foi possível analisar a imagem.',
      );
    } finally {
      setPhotoLoading(false);
    }
  };

  const handleGenerateFromPrompt = async () => {
    if (!savedKey || !promptText.trim()) return;

    setPromptError(null);
    setPromptSummary(null);
    setPromptItems([]);
    setPromptLoading(true);

    try {
      const result = await generateSmartListFromPrompt(
        savedKey,
        promptText,
        {
          totalBudgetCentavos: session?.totalBudgetCentavos ?? 80_000,
          householdSize: session?.householdSize ?? 2,
          focusMode: session?.focusMode ?? 'equilibrado',
        },
        learnedMap,
      );
      setPromptSummary(result.summary);
      if (result.items.length === 0) {
        setPromptError('A IA não sugeriu itens para esse pedido. Tente detalhar um pouco mais.');
      } else {
        setPromptItems(result.items);
      }
    } catch (err) {
      setPromptError(
        err instanceof Error ? err.message : 'Erro ao gerar lista com IA.',
      );
    } finally {
      setPromptLoading(false);
    }
  };

  const handleAnalyzeRaioX = async () => {
    if (!savedKey || !session) return;

    setRaioxError(null);
    setRaioxLoading(true);

    try {
      const analysis = await analyzeRaioXWithAi(savedKey, {
        sessionTitle: session.title,
        householdSize: session.householdSize,
        focusMode: session.focusMode,
        totalBudgetCentavos: session.totalBudgetCentavos,
        totalSpentCentavos: raioXSummaryStats.totalSpentCentavos,
        categoryBreakdown: raioXSummaryStats.categoryBreakdown,
        topItems: raioXSummaryStats.topItems,
      });
      setRaioxResult(analysis);
    } catch (err) {
      setRaioxError(
        err instanceof Error ? err.message : 'Erro ao analisar o Raio-X.',
      );
    } finally {
      setRaioxLoading(false);
    }
  };

  const handleSaveKey = async () => {
    const trimmed = keyInput.trim();
    if (!trimmed) {
      setKeyFeedback({ type: 'error', text: 'Cole sua chave do Google AI Studio.' });
      return;
    }

    setKeyBusy(true);
    setKeyFeedback(null);
    try {
      const result = await testGeminiConnection(trimmed);
      if (!result.ok) {
        setKeyFeedback({
          type: 'error',
          text: result.error ?? 'Chave inválida. Confira e tente novamente.',
        });
        return;
      }
      setStoredGeminiKey(trimmed);
      setSavedKey(trimmed);
      setActiveModel(result.model ?? getActiveGeminiModel());
      setKeyInput(trimmed);
      setKeyFeedback({
        type: 'success',
        text: result.model
          ? `Conexão confirmada (${result.model})! Chave salva somente neste aparelho.`
          : 'Conexão confirmada! Chave salva somente neste aparelho.',
      });
    } finally {
      setKeyBusy(false);
    }
  };

  const handleRemoveKey = () => {
    clearStoredGeminiKey();
    setSavedKey(null);
    setActiveModel(null);
    setKeyInput('');
    setKeyFeedback({
      type: 'success',
      text: 'Chave removida deste aparelho. O app segue 100% funcional offline.',
    });
  };

  const cycleListCategory = (
    setter: React.Dispatch<React.SetStateAction<ParsedListItem[]>>,
    index: number,
  ) => {
    setter((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        const pos = CATEGORY_IDS.indexOf(item.categoryId);
        const nextCat = CATEGORY_IDS[(pos + 1) % CATEGORY_IDS.length] ?? 'outros';
        return { ...item, categoryId: nextCat };
      }),
    );
  };

  const removeListItem = (
    setter: React.Dispatch<React.SetStateAction<ParsedListItem[]>>,
    index: number,
  ) => {
    setter((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleImport = async (itemsToImport: ParsedListItem[]) => {
    if (itemsToImport.length === 0) return;
    setIsImporting(true);
    try {
      await onImportItems(itemsToImport);
      setPhotoItems([]);
      setPhotoPreviewUrl(null);
      setPromptItems([]);
      setPromptSummary(null);
      onClose();
    } finally {
      setIsImporting(false);
    }
  };

  const activeImportItems =
    activeTab === 'photo' ? photoItems : activeTab === 'prompt' ? promptItems : [];

  const tabs: readonly {
    readonly id: AiTab;
    readonly label: string;
    readonly icon: typeof Camera;
  }[] = [
    { id: 'photo', label: 'Foto', icon: Camera },
    { id: 'prompt', label: 'Pedido', icon: Wand2 },
    { id: 'raiox', label: 'Consultor', icon: Sparkles },
    { id: 'settings', label: 'Chave', icon: KeyRound },
  ];

  const needsKey = !savedKey && activeTab !== 'settings';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="ai-assistant-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: EASE_SMOOTH }}
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-[#120C08]/55 md:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            key="ai-assistant-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Assistente IA do Feira Certa"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={SPRING_SHEET}
            style={{ willChange: 'transform' }}
            className="flex w-full md:max-w-xl max-h-[92dvh] md:max-h-[88dvh] flex-col rounded-t-3xl md:rounded-3xl border-t md:border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] pb-[calc(1rem+var(--safe-bottom))] md:pb-4 shadow-warm-hero"
          >
            {/* Alça superior */}
            <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-[var(--border-etiqueta)] md:hidden" />

            {/* Cabeçalho */}
            <div className="flex items-center justify-between border-b border-[var(--border-etiqueta)]/80 px-5 sm:px-6 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--espresso)] text-[var(--gold-bright)] shadow-warm-sm">
                  <Sparkles size={18} />
                </div>
                <div className="space-y-0.5">
                  <h2 className="font-display text-base font-bold leading-snug text-[var(--ink-cupom)]">
                    Superpoderes IA
                  </h2>
                  <p className="text-[11px] font-medium text-[var(--ink-apoio)]">
                    {savedKey && activeModel
                      ? `Conectado · ${activeModel}`
                      : 'Opcional · Gemini Flash (descoberta automática)'}
                  </p>
                </div>
              </div>

              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                transition={SPRING_SNAPPY}
                onClick={onClose}
                aria-label="Fechar"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--ink-apoio)] hover:bg-[var(--surface-secundaria)]"
              >
                <X size={20} />
              </motion.button>
            </div>

            {/* Navegação das 4 abas com pílula deslizante SPRING_BOUNCY */}
            <div className="grid grid-cols-4 gap-2 border-b border-[var(--border-etiqueta)]/70 bg-[var(--bg-gondola)]/70 px-5 sm:px-6 py-2.5">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <motion.button
                    key={tab.id}
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    transition={SPRING_SNAPPY}
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative flex min-h-11 flex-col items-center justify-center gap-1 rounded-xl px-1.5 py-1.5 text-[11px] font-semibold transition-colors ${
                      isActive
                        ? 'text-[var(--ink-sobre-escuro)]'
                        : 'text-[var(--ink-apoio)] hover:bg-[var(--surface-secundaria)]'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="aiSheetTabPill"
                        transition={SPRING_BOUNCY}
                        className="absolute inset-0 rounded-xl bg-[var(--espresso)] shadow-warm-sm"
                      />
                    )}
                    <Icon
                      size={15}
                      className={`relative z-10 ${
                        isActive ? 'text-[var(--gold-bright)]' : 'text-[var(--ink-apoio)]'
                      }`}
                    />
                    <span className="relative z-10">{tab.label}</span>
                    {tab.id === 'settings' && savedKey && (
                      <span
                        aria-label="Chave ativa"
                        className="absolute right-2 top-1.5 z-10 h-2 w-2 rounded-full bg-[var(--status-saudavel)]"
                      />
                    )}
                  </motion.button>
                );
              })}
            </div>

            {/* Conteúdo rolável */}
            <div className="flex-1 overflow-y-auto overscroll-contain px-5 sm:px-6 py-5 space-y-4">
              {needsKey ? (
                <div className="rounded-2xl border border-[var(--gold)]/40 bg-[var(--gold-soft)]/55 p-4 text-center space-y-3">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--espresso)] text-[var(--gold-bright)] shadow-warm-sm">
                    <KeyRound size={22} />
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-display text-base font-bold text-[var(--ink-cupom)]">
                      Ative a IA gratuita quando quiser
                    </h3>
                    <p className="text-xs leading-relaxed text-[var(--ink-apoio)]">
                      O Feira Certa já funciona 100% offline. Para ler fotos, montar listas por
                      pedido ou consultar o Raio-X com IA, basta colar sua chave gratuita do Google
                      AI Studio.
                    </p>
                  </div>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    transition={SPRING_SNAPPY}
                    onClick={() => setActiveTab('settings')}
                    className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--espresso)] px-4 text-sm font-semibold text-[var(--ink-sobre-escuro)] shadow-warm-sm"
                  >
                    <KeyRound size={16} className="text-[var(--gold-bright)]" />
                    <span>Configurar chave gratuita</span>
                  </motion.button>
                </div>
              ) : (
                <>
                  {/* ABA 1: FOTO */}
                  {activeTab === 'photo' && (
                    <div className="space-y-3">
                      <p className="text-xs leading-relaxed text-[var(--ink-apoio)]">
                        Fotografe uma lista escrita no papel, print do WhatsApp ou folheto de
                        ofertas. A imagem é compactada no aparelho antes do envio.
                      </p>

                      <input
                        ref={cameraInputRef}
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={(e) => void handleImageSelected(e)}
                        className="hidden"
                      />
                      <input
                        ref={galleryInputRef}
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleImageSelected(e)}
                        className="hidden"
                      />

                      <div className="grid grid-cols-2 gap-2.5">
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          transition={SPRING_SNAPPY}
                          disabled={photoLoading}
                          onClick={() => cameraInputRef.current?.click()}
                          className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-[var(--espresso)] px-3 text-sm font-semibold text-[var(--ink-sobre-escuro)] shadow-warm-sm disabled:opacity-50"
                        >
                          <Camera size={17} className="text-[var(--gold-bright)]" />
                          <span>Tirar foto</span>
                        </motion.button>
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          transition={SPRING_SNAPPY}
                          disabled={photoLoading}
                          onClick={() => galleryInputRef.current?.click()}
                          className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-[var(--gold)]/45 bg-[var(--gold-soft)] px-3 text-sm font-semibold text-[var(--gold-soft-ink)] shadow-warm-sm disabled:opacity-50"
                        >
                          <ImageIcon size={17} className="text-[var(--gold)]" />
                          <span>Galeria</span>
                        </motion.button>
                      </div>

                      {photoPreviewUrl && (
                        <div className="overflow-hidden rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)]">
                          <img
                            src={photoPreviewUrl}
                            alt="Prévia da foto enviada"
                            className="max-h-40 w-full object-cover"
                          />
                        </div>
                      )}

                      {photoLoading && (
                        <div className="flex items-center justify-center gap-2 rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] px-4 py-4 text-sm font-medium text-[var(--ink-cupom)]">
                          <Loader2 size={18} className="animate-spin text-[var(--gold)]" />
                          <span>Lendo itens da imagem...</span>
                        </div>
                      )}

                      {photoError && (
                        <div className="rounded-2xl border border-[var(--status-estouro)]/30 bg-[var(--status-estouro-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--status-estouro)]">
                          {photoError}
                        </div>
                      )}

                      {photoItems.length > 0 && (
                        <ItemPreviewList
                          items={photoItems}
                          onCycleCategory={(idx) => cycleListCategory(setPhotoItems, idx)}
                          onRemoveItem={(idx) => removeListItem(setPhotoItems, idx)}
                        />
                      )}
                    </div>
                  )}

                  {/* ABA 2: PEDIDO */}
                  {activeTab === 'prompt' && (
                    <div className="space-y-3">
                      {session && (
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ink-apoio)]">
                          <span className="rounded-full border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] px-2.5 py-1 font-semibold text-[var(--ink-cupom)] tabular-nums">
                            Orçamento: {formatBRL(session.totalBudgetCentavos)}
                          </span>
                          <span className="rounded-full border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] px-2.5 py-1 font-medium">
                            {session.householdSize}{' '}
                            {session.householdSize === 1 ? 'pessoa' : 'pessoas'}
                          </span>
                        </div>
                      )}

                      <textarea
                        rows={3}
                        value={promptText}
                        onChange={(e) => setPromptText(e.target.value)}
                        placeholder="Ex.: Strogonoff + macarronada da semana + café da manhã"
                        className="w-full rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] p-3.5 text-base text-[var(--ink-cupom)] placeholder:text-[var(--ink-apoio)] focus:border-[var(--gold)] focus:outline-none"
                      />

                      <div className="flex flex-wrap gap-1.5">
                        {PROMPT_EXAMPLES.map((example) => (
                          <motion.button
                            key={example}
                            type="button"
                            whileTap={{ scale: 0.96 }}
                            transition={SPRING_SNAPPY}
                            onClick={() => setPromptText(example)}
                            className="rounded-full border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] px-2.5 py-1 text-left text-[11px] font-medium text-[var(--ink-apoio)] hover:border-[var(--gold)] hover:text-[var(--ink-cupom)]"
                          >
                            {example}
                          </motion.button>
                        ))}
                      </div>

                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        transition={SPRING_SNAPPY}
                        disabled={promptLoading || !promptText.trim()}
                        onClick={() => void handleGenerateFromPrompt()}
                        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--espresso)] px-4 text-sm font-semibold text-[var(--ink-sobre-escuro)] shadow-warm-sm disabled:opacity-45"
                      >
                        {promptLoading ? (
                          <>
                            <Loader2 size={17} className="animate-spin text-[var(--gold-bright)]" />
                            <span>Montando sua lista...</span>
                          </>
                        ) : (
                          <>
                            <Wand2 size={17} className="text-[var(--gold-bright)]" />
                            <span>Gerar lista inteligente</span>
                          </>
                        )}
                      </motion.button>

                      {promptError && (
                        <div className="rounded-2xl border border-[var(--status-estouro)]/30 bg-[var(--status-estouro-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--status-estouro)]">
                          {promptError}
                        </div>
                      )}

                      {promptSummary && (
                        <div className="rounded-2xl border border-[var(--gold)]/40 bg-[var(--gold-soft)]/50 px-3.5 py-2.5 text-xs font-medium text-[var(--gold-soft-ink)]">
                          {promptSummary}
                        </div>
                      )}

                      {promptItems.length > 0 && (
                        <ItemPreviewList
                          items={promptItems}
                          onCycleCategory={(idx) => cycleListCategory(setPromptItems, idx)}
                          onRemoveItem={(idx) => removeListItem(setPromptItems, idx)}
                        />
                      )}
                    </div>
                  )}

                  {/* ABA 3: CONSULTOR RAIO-X */}
                  {activeTab === 'raiox' && (
                    <div className="space-y-3">
                      {!session ? (
                        <div className="rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] p-4 text-center text-xs text-[var(--ink-apoio)]">
                          Crie ou abra uma compra ativa para consultar a análise do Raio-X.
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center justify-between rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] px-3.5 py-3">
                            <div>
                              <p className="text-xs font-medium text-[var(--ink-apoio)]">
                                {session.title}
                              </p>
                              <p className="font-display text-sm font-bold text-[var(--ink-cupom)] tabular-nums">
                                {formatBRL(raioXSummaryStats.totalSpentCentavos)} de{' '}
                                {formatBRL(session.totalBudgetCentavos)}
                              </p>
                            </div>
                            <span className="rounded-full bg-[var(--surface-folha)] px-2.5 py-1 text-xs font-semibold text-[var(--ink-apoio)]">
                              {raioXSummaryStats.itemCount}{' '}
                              {raioXSummaryStats.itemCount === 1 ? 'item' : 'itens'}
                            </span>
                          </div>

                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.96 }}
                            transition={SPRING_SNAPPY}
                            disabled={raioxLoading || raioXSummaryStats.itemCount === 0}
                            onClick={() => void handleAnalyzeRaioX()}
                            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--espresso)] px-4 text-sm font-semibold text-[var(--ink-sobre-escuro)] shadow-warm-sm disabled:opacity-45"
                          >
                            {raioxLoading ? (
                              <>
                                <Loader2
                                  size={17}
                                  className="animate-spin text-[var(--gold-bright)]"
                                />
                                <span>Analisando seu Raio-X...</span>
                              </>
                            ) : (
                              <>
                                {raioxResult ? (
                                  <RefreshCw size={16} className="text-[var(--gold-bright)]" />
                                ) : (
                                  <Sparkles size={17} className="text-[var(--gold-bright)]" />
                                )}
                                <span>
                                  {raioxResult
                                    ? 'Atualizar análise da compra'
                                    : 'Analisar compra com IA'}
                                </span>
                              </>
                            )}
                          </motion.button>

                          {raioXSummaryStats.itemCount === 0 && (
                            <p className="text-center text-xs text-[var(--ink-apoio)]">
                              Adicione itens à compra para receber dicas personalizadas de economia.
                            </p>
                          )}

                          {raioxError && (
                            <div className="rounded-2xl border border-[var(--status-estouro)]/30 bg-[var(--status-estouro-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--status-estouro)]">
                              {raioxError}
                            </div>
                          )}

                          {raioxResult && (
                            <motion.div
                              variants={STAGGER_CONTAINER}
                              initial="hidden"
                              animate="show"
                              className="space-y-2.5"
                            >
                              <motion.div
                                variants={STAGGER_ITEM}
                                className="hero-espresso rounded-2xl p-4 shadow-warm-sm"
                              >
                                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--gold-bright)]">
                                  Diagnóstico
                                </p>
                                <p className="mt-1 font-display text-base font-bold leading-snug text-[var(--ink-sobre-escuro)]">
                                  {raioxResult.headline}
                                </p>
                              </motion.div>

                              <div className="space-y-2">
                                {raioxResult.tips.map((tip, idx) => (
                                  <motion.div
                                    key={idx}
                                    variants={STAGGER_ITEM}
                                    className="flex items-start gap-2.5 rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)]/75 p-3"
                                  >
                                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--gold-soft)] text-xs font-bold text-[var(--gold-soft-ink)]">
                                      {idx + 1}
                                    </span>
                                    <p className="text-xs leading-relaxed text-[var(--ink-cupom)]">
                                      {tip}
                                    </p>
                                  </motion.div>
                                ))}
                              </div>

                              <motion.div
                                variants={STAGGER_ITEM}
                                className="rounded-2xl border border-[var(--gold)]/45 bg-[var(--gold-soft)]/60 p-3.5"
                              >
                                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--gold-soft-ink)]">
                                  Para o próximo mês
                                </p>
                                <p className="mt-1 text-xs leading-relaxed text-[var(--ink-cupom)]">
                                  {raioxResult.nextMonthSuggestion}
                                </p>
                              </motion.div>
                            </motion.div>
                          )}
                        </>
                      )}
                    </div>
                  )}

                  {/* ABA 4: CHAVE */}
                  {activeTab === 'settings' && (
                    <div className="space-y-3.5">
                      <div className="rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] p-3.5 space-y-2">
                        <p className="text-xs leading-relaxed text-[var(--ink-cupom)]">
                          A chave do <strong>Google AI Studio</strong> é 100% gratuita e fica salva
                          somente neste aparelho (nunca vai para o Git). Sem ela, o Feira Certa
                          continua funcionando 100% offline.
                        </p>
                        <a
                          href="https://aistudio.google.com/apikey"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--gold-soft-ink)] underline decoration-[var(--gold)] underline-offset-2"
                        >
                          <span>Gerar chave gratuita no Google AI Studio</span>
                          <ExternalLink size={13} className="text-[var(--gold)]" />
                        </a>
                      </div>

                      {savedKey && (
                        <div className="flex items-center gap-2 rounded-2xl border border-[var(--status-saudavel)]/30 bg-[var(--status-saudavel-bg)] px-3.5 py-2.5 text-xs font-semibold text-[var(--status-saudavel)]">
                          <ShieldCheck size={16} className="shrink-0" />
                          <span>
                            {activeModel
                              ? `Chave ativa · modelo ${activeModel}`
                              : 'Chave configurada e pronta neste aparelho.'}
                          </span>
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <label
                          htmlFor="gemini-api-key-input"
                          className="block text-xs font-semibold text-[var(--ink-apoio)]"
                        >
                          Chave da API Gemini
                        </label>
                        <div className="relative">
                          <input
                            id="gemini-api-key-input"
                            type={showKey ? 'text' : 'password'}
                            value={keyInput}
                            onChange={(e) => {
                              setKeyInput(e.target.value);
                              setKeyFeedback(null);
                            }}
                            placeholder="AIzaSy..."
                            autoComplete="off"
                            spellCheck={false}
                            className="w-full rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] py-3 pl-3.5 pr-11 text-sm text-[var(--ink-cupom)] placeholder:text-[var(--ink-apoio)]/70 focus:border-[var(--gold)] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowKey((prev) => !prev)}
                            aria-label={showKey ? 'Ocultar chave' : 'Mostrar chave'}
                            className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-xl text-[var(--ink-apoio)] hover:bg-[var(--surface-secundaria)]"
                          >
                            {showKey ? <EyeOff size={17} /> : <Eye size={17} />}
                          </button>
                        </div>
                      </div>

                      {keyFeedback && (
                        <div
                          className={`flex items-center gap-2 rounded-2xl px-3.5 py-2.5 text-xs font-medium ${
                            keyFeedback.type === 'success'
                              ? 'border border-[var(--status-saudavel)]/30 bg-[var(--status-saudavel-bg)] text-[var(--status-saudavel)]'
                              : 'border border-[var(--status-estouro)]/30 bg-[var(--status-estouro-bg)] text-[var(--status-estouro)]'
                          }`}
                        >
                          {keyFeedback.type === 'success' && <CheckCircle2 size={15} />}
                          <span>{keyFeedback.text}</span>
                        </div>
                      )}

                      <div className="flex gap-2">
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          transition={SPRING_SNAPPY}
                          disabled={keyBusy || !keyInput.trim()}
                          onClick={() => void handleSaveKey()}
                          className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-[var(--espresso)] px-4 text-sm font-semibold text-[var(--ink-sobre-escuro)] shadow-warm-sm disabled:opacity-45"
                        >
                          {keyBusy ? (
                            <>
                              <Loader2
                                size={16}
                                className="animate-spin text-[var(--gold-bright)]"
                              />
                              <span>Testando...</span>
                            </>
                          ) : (
                            <>
                              <KeyRound size={16} className="text-[var(--gold-bright)]" />
                              <span>Testar e salvar</span>
                            </>
                          )}
                        </motion.button>

                        {savedKey && (
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.96 }}
                            transition={SPRING_SNAPPY}
                            disabled={keyBusy}
                            onClick={handleRemoveKey}
                            aria-label="Remover chave salva"
                            className="flex min-h-12 items-center justify-center gap-1.5 rounded-2xl border border-[var(--status-estouro)]/35 bg-[var(--status-estouro-bg)] px-3.5 text-xs font-semibold text-[var(--status-estouro)]"
                          >
                            <Trash2 size={15} />
                            <span>Remover</span>
                          </motion.button>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Rodapé fixo de importação para Foto / Pedido */}
            {activeImportItems.length > 0 && (
              <div className="border-t border-[var(--border-etiqueta)]/80 px-5 sm:px-6 pt-4 pb-2">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  transition={SPRING_SNAPPY}
                  disabled={isImporting}
                  onClick={() => void handleImport(activeImportItems)}
                  className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--espresso)] px-4 text-sm font-semibold text-[var(--ink-sobre-escuro)] shadow-warm-md disabled:opacity-50"
                >
                  {isImporting ? (
                    <>
                      <Loader2 size={17} className="animate-spin text-[var(--gold-bright)]" />
                      <span>Adicionando à lista...</span>
                    </>
                  ) : (
                    <>
                      <Plus size={18} className="text-[var(--gold-bright)]" />
                      <span>
                        Adicionar {activeImportItems.length}{' '}
                        {activeImportItems.length === 1 ? 'item' : 'itens'} à lista
                      </span>
                    </>
                  )}
                </motion.button>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
