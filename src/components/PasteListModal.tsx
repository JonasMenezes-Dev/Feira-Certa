import { useMemo, useState } from 'react';
import { ClipboardPaste, Plus, X } from 'lucide-react';
import { CATEGORY_IDS, CATEGORY_MAP } from '../domain/categories';
import { parseWhatsAppList } from '../domain/listParser';
import { formatBRL } from '../domain/money';
import type { CategoryId, ParsedListItem, ShoppingItem } from '../domain/types';
import { useLearnedCategories } from '../hooks/useSessionData';
import { addParsedItems, saveLearnedCategory } from '../storage/sessionRepo';
import { CategoryIcon } from './CategoryIcon';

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
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Colar lista do WhatsApp"
        className="flex w-full max-w-[430px] max-h-[92dvh] flex-col rounded-t-2xl border-t border-[var(--border-etiqueta)] bg-[var(--surface-folha)] pb-[calc(1rem+var(--safe-bottom))]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-etiqueta)] px-4 py-3">
          <h2 className="font-display text-lg font-bold text-[var(--ink-cupom)]">
            Colar lista do WhatsApp
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-11 w-11 items-center justify-center rounded-lg text-[var(--ink-apoio)] hover:bg-[var(--bg-gondola)]"
          >
            <X size={20} />
          </button>
        </div>

        {/* Corpo rolável */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
          <button
            type="button"
            onClick={() => void handlePasteFromClipboard()}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-[var(--brand-feira)] bg-[var(--status-saudavel-bg)] px-4 text-sm font-semibold text-[var(--brand-feira)] active:opacity-80"
          >
            <ClipboardPaste size={18} />
            <span>Colar da área de transferência</span>
          </button>

          {clipboardFeedback && (
            <p className="text-xs text-[var(--ink-apoio)]">{clipboardFeedback}</p>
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
            className="w-full rounded-xl border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] p-3 text-base text-[var(--ink-cupom)] placeholder:text-[var(--ink-apoio)] focus:border-[var(--brand-feira)] focus:outline-none"
          />

          {duplicateCount > 0 && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--status-atencao)]/30 bg-[var(--status-atencao-bg)] px-3 py-2 text-xs text-[var(--status-atencao)]">
              <span>
                {duplicateCount}{' '}
                {duplicateCount === 1 ? 'item repetido' : 'itens repetidos'} detectados
              </span>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setDuplicateStrategy('sum')}
                  className={`min-h-8 rounded-lg px-2.5 font-semibold ${
                    duplicateStrategy === 'sum'
                      ? 'bg-[var(--status-atencao)] text-white'
                      : 'bg-white/70 text-[var(--status-atencao)]'
                  }`}
                >
                  Somar
                </button>
                <button
                  type="button"
                  onClick={() => setDuplicateStrategy('skip')}
                  className={`min-h-8 rounded-lg px-2.5 font-semibold ${
                    duplicateStrategy === 'skip'
                      ? 'bg-[var(--status-atencao)] text-white'
                      : 'bg-white/70 text-[var(--status-atencao)]'
                  }`}
                >
                  Ignorar
                </button>
              </div>
            </div>
          )}

          {/* Prévia ao vivo */}
          {resolvedItems.length > 0 && (
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs text-[var(--ink-apoio)]">
                <span>{resolvedItems.length} itens reconhecidos</span>
                <span>Toque na categoria para trocar</span>
              </div>
              <ul className="divide-y divide-[var(--border-etiqueta)] rounded-xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)]">
                {resolvedItems.map((item, idx) => {
                  const meta = CATEGORY_MAP[item.categoryId];
                  const measure =
                    item.pricingType === 'weight' && item.weightGrams
                      ? `${(item.weightGrams / 1000).toFixed(item.weightGrams % 1000 === 0 ? 0 : 2).replace('.', ',')} kg`
                      : `${item.quantity}x${item.packageLabel ? ` (${item.packageLabel})` : ''}`;

                  return (
                    <li
                      key={`${item.dedupeKey}-${idx}`}
                      className="flex items-center justify-between gap-2 px-3 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-medium text-[var(--ink-cupom)]">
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

                      <button
                        type="button"
                        onClick={() => cycleCategory(idx, item.name, item.categoryId)}
                        className="flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] px-2.5 text-xs font-medium text-[var(--ink-cupom)] active:bg-[var(--border-etiqueta)]"
                      >
                        <CategoryIcon categoryId={item.categoryId} size={13} />
                        <span>{meta.shortName}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>

        {/* Rodapé */}
        <div className="border-t border-[var(--border-etiqueta)] px-4 pt-3">
          <button
            type="button"
            disabled={effectiveAddCount === 0 || isSubmitting}
            onClick={() => void handleConfirm()}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand-feira)] px-4 font-medium text-white active:bg-[var(--brand-feira-hover)] disabled:opacity-40"
          >
            <Plus size={18} />
            <span>
              {effectiveAddCount === 0
                ? 'Cole itens acima para importar'
                : `Adicionar ${effectiveAddCount} ${effectiveAddCount === 1 ? 'item' : 'itens'} à lista`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
