import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ClipboardPaste, Plus, X } from 'lucide-react';
import { CATEGORY_IDS, CATEGORY_MAP } from '../domain/categories';
import { parseWhatsAppList } from '../domain/listParser';
import { formatBRL } from '../domain/money';
import type { CategoryId, ParsedListItem, ShoppingItem } from '../domain/types';
import { useLearnedCategories } from '../hooks/useSessionData';
import { addParsedItems, saveLearnedCategory } from '../storage/sessionRepo';
import { CategoryIcon } from './CategoryIcon';
import {
  EASE_SMOOTH,
  SPRING_SHEET,
  SPRING_SNAPPY,
  STAGGER_CONTAINER,
  STAGGER_ITEM,
} from './MotionPrimitives';

interface PasteListModalProps {
  readonly sessionId: string;
  readonly existingItems: readonly ShoppingItem[];
  readonly categoryHistoryMap: Readonly<Record<string, CategoryId>>;
  readonly learnedCategoriesMap?: ReadonlyMap<string, CategoryId>;
  readonly onClose: () => void;
  readonly onImported?: (count: number) => void;
}

export function PasteListModal({
  sessionId,
  existingItems,
  categoryHistoryMap,
  learnedCategoriesMap,
  onClose,
  onImported,
}: PasteListModalProps) {
  const liveLearnedMap = useLearnedCategories();
  const learnedMap = learnedCategoriesMap ?? liveLearnedMap;
  const [rawText, setRawText] = useState('');
  const [categoryOverrides, setCategoryOverrides] = useState<
    Record<number, CategoryId>
  >({});
  const [duplicateStrategy, setDuplicateStrategy] = useState<'sum' | 'skip'>('sum');
  const [clipboardFeedback, setClipboardFeedback] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const existingDedupeKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const item of existingItems) {
      keys.add(`${item.normalizedName}::${item.packageLabel ?? ''}`);
    }
    return keys;
  }, [existingItems]);

  const parsedResult = useMemo(
    () =>
      parseWhatsAppList(rawText, {
        existingDedupeKeys,
        learnedMap,
        userHistoryCategories: categoryHistoryMap,
      }),
    [rawText, existingDedupeKeys, learnedMap, categoryHistoryMap],
  );

  const resolvedItems: readonly ParsedListItem[] = useMemo(
    () =>
      parsedResult.items.map((item, idx) => {
        const override = categoryOverrides[idx];
        return override ? { ...item, categoryId: override } : item;
      }),
    [parsedResult.items, categoryOverrides],
  );

  const duplicateCount = useMemo(
    () => resolvedItems.filter((i) => i.isDuplicate).length,
    [resolvedItems],
  );

  const effectiveAddCount = useMemo(() => {
    if (duplicateStrategy === 'skip') {
      return resolvedItems.filter((i) => !i.isDuplicate).length;
    }
    return resolvedItems.length;
  }, [resolvedItems, duplicateStrategy]);

  const handlePasteFromClipboard = async () => {
    setClipboardFeedback(null);
    try {
      if (!navigator.clipboard?.readText) {
        setClipboardFeedback('Segure dentro da caixa abaixo e toque em Colar.');
        return;
      }
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setClipboardFeedback('A área de transferência está vazia.');
        return;
      }
      setRawText((prev) => (prev.trim() ? `${prev}\n${text}` : text));
    } catch {
      setClipboardFeedback(
        'Permissão de colagem bloqueada pelo navegador. Segure no campo abaixo e toque em Colar.',
      );
    }
  };

  const cycleCategory = (index: number, itemName: string, current: CategoryId) => {
    const pos = CATEGORY_IDS.indexOf(current);
    const next = CATEGORY_IDS[(pos + 1) % CATEGORY_IDS.length] ?? 'outros';
    setCategoryOverrides((prev) => ({ ...prev, [index]: next }));
    void saveLearnedCategory(itemName, next);
  };

  const handleConfirm = async () => {
    if (resolvedItems.length === 0) return;
    setIsSubmitting(true);
    try {
      const saved = await addParsedItems(sessionId, resolvedItems, duplicateStrategy);
      onImported?.(saved.length);
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <motion.div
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
        role="dialog"
        aria-modal="true"
        aria-label="Colar lista do WhatsApp"
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={SPRING_SHEET}
        style={{ willChange: 'transform' }}
        className="flex w-full md:max-w-xl max-h-[92dvh] md:max-h-[88dvh] flex-col rounded-t-3xl md:rounded-3xl border-t md:border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] pb-[calc(1rem+var(--safe-bottom))] md:pb-4 shadow-warm-hero"
      >
        <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-[var(--border-etiqueta)] md:hidden" />

        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-etiqueta)]/80 px-5 sm:px-6 py-4">
          <h2 className="font-display text-lg font-bold text-[var(--ink-cupom)]">
            Colar lista do WhatsApp
          </h2>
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

        {/* Corpo rolável */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 sm:px-6 py-5 space-y-4">
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            transition={SPRING_SNAPPY}
            onClick={() => void handlePasteFromClipboard()}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-[var(--gold)]/45 bg-[var(--gold-soft)] px-4 text-sm font-semibold text-[var(--gold-soft-ink)] shadow-warm-sm"
          >
            <ClipboardPaste size={18} className="text-[var(--gold)]" />
            <span>Colar da área de transferência</span>
          </motion.button>

          {clipboardFeedback && (
            <p className="text-xs leading-relaxed text-[var(--ink-apoio)]">{clipboardFeedback}</p>
          )}

          <textarea
            rows={5}
            value={rawText}
            onChange={(e) => {
              setRawText(e.target.value);
              setCategoryOverrides({});
            }}
            placeholder={
              'Ex.:\n2x creme de leite\n1,5kg patinho\n- arroz 5kg (2)\n3 detergente\nleite integral 5,50'
            }
            className="w-full rounded-2xl border border-[var(--border-etiqueta)]/80 bg-[var(--bg-gondola)] p-4 text-base text-[var(--ink-cupom)] placeholder:text-[var(--ink-apoio)] focus:border-[var(--gold)] focus:outline-none"
          />

          {duplicateCount > 0 && (
            <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-[var(--status-atencao)]/30 bg-[var(--status-atencao-bg)] px-4 py-2.5 text-xs text-[var(--status-atencao)]">
              <span>
                {duplicateCount}{' '}
                {duplicateCount === 1 ? 'item repetido' : 'itens repetidos'} detectados
              </span>
              <div className="flex gap-1">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  transition={SPRING_SNAPPY}
                  onClick={() => setDuplicateStrategy('sum')}
                  className={`min-h-8 rounded-xl px-2.5 font-semibold ${
                    duplicateStrategy === 'sum'
                      ? 'bg-[var(--status-atencao)] text-white'
                      : 'bg-[var(--surface-folha)] text-[var(--status-atencao)]'
                  }`}
                >
                  Somar
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  transition={SPRING_SNAPPY}
                  onClick={() => setDuplicateStrategy('skip')}
                  className={`min-h-8 rounded-xl px-2.5 font-semibold ${
                    duplicateStrategy === 'skip'
                      ? 'bg-[var(--status-atencao)] text-white'
                      : 'bg-[var(--surface-folha)] text-[var(--status-atencao)]'
                  }`}
                >
                  Ignorar
                </motion.button>
              </div>
            </div>
          )}

          {/* Prévia ao vivo */}
          {resolvedItems.length > 0 && (
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs text-[var(--ink-apoio)]">
                <span className="inline-flex items-center rounded-full border border-[var(--gold)]/30 bg-[var(--check-badge-bg)] px-2.5 py-0.5 font-semibold text-[var(--check-badge-ink)] tabular-nums">
                  {resolvedItems.length}{' '}
                  {resolvedItems.length === 1 ? 'item reconhecido' : 'itens reconhecidos'}
                </span>
                <span>Toque na categoria para trocar</span>
              </div>
              <motion.ul
                variants={STAGGER_CONTAINER}
                initial="hidden"
                animate="show"
                className="divide-y divide-[var(--border-etiqueta)]/65 rounded-2xl border border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] overflow-hidden"
              >
                {resolvedItems.map((item, idx) => {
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
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-semibold text-[var(--ink-cupom)]">
                            {item.name}
                          </span>
                          {item.isDuplicate && (
                            <span className="shrink-0 rounded-full bg-[var(--status-atencao-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--status-atencao)]">
                              Duplicado
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[var(--ink-apoio)] tabular-nums">
                          {measure}
                          {item.unitPriceCentavos != null && (
                            <span>
                              {' '}
                              · {formatBRL(item.unitPriceCentavos)}
                              {item.pricingType === 'weight' ? '/kg' : ''}
                            </span>
                          )}
                        </div>
                      </div>

                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.94 }}
                        transition={SPRING_SNAPPY}
                        onClick={() => cycleCategory(idx, item.name, item.categoryId)}
                        className="flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] px-2.5 text-xs font-semibold text-[var(--ink-cupom)]"
                      >
                        <CategoryIcon categoryId={item.categoryId} size={13} />
                        <span>{meta.shortName}</span>
                      </motion.button>
                    </motion.li>
                  );
                })}
              </motion.ul>
            </div>
          )}
        </div>

        {/* Rodapé */}
        <div className="border-t border-[var(--border-etiqueta)]/80 px-5 sm:px-6 pt-4 pb-2">
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            transition={SPRING_SNAPPY}
            disabled={effectiveAddCount === 0 || isSubmitting}
            onClick={() => void handleConfirm()}
            className="flex min-h-13 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--espresso)] px-4 font-semibold text-[var(--ink-sobre-escuro)] shadow-warm-md active:bg-[var(--espresso-soft)] disabled:opacity-40"
          >
            <Plus size={18} className="text-[var(--gold-bright)]" />
            <span>
              {effectiveAddCount === 0
                ? 'Cole itens acima para importar'
                : `Adicionar ${effectiveAddCount} ${effectiveAddCount === 1 ? 'item' : 'itens'} à lista`}
            </span>
          </motion.button>
        </div>
      </motion.div>
    </motion.div>
  );
}
