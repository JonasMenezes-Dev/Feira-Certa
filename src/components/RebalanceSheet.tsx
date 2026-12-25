import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Check, Scale, X } from 'lucide-react';
import { suggestRebalance, type CategorySpendSnapshot } from '../domain/budgetEngine';
import { CATEGORY_MAP } from '../domain/categories';
import { formatBRL } from '../domain/money';
import type { CategoryId, Centavos, FocusModeId } from '../domain/types';
import { applyRebalance } from '../storage/sessionRepo';
import { CategoryIcon } from './CategoryIcon';

interface RebalanceSheetProps {
  readonly sessionId: string;
  readonly targetCategoryId: CategoryId;
  readonly neededCentavos: Centavos;
  readonly snapshots: Readonly<Record<CategoryId, CategorySpendSnapshot>>;
  readonly focusMode: FocusModeId;
  readonly onClose: () => void;
}

export function RebalanceSheet({
  sessionId,
  targetCategoryId,
  neededCentavos,
  snapshots,
  focusMode,
  onClose,
}: RebalanceSheetProps) {
  const [isApplying, setIsApplying] = useState(false);

  const suggestion = useMemo(
    () => suggestRebalance(targetCategoryId, neededCentavos, snapshots, focusMode),
    [targetCategoryId, neededCentavos, snapshots, focusMode],
  );

  const targetMeta = CATEGORY_MAP[targetCategoryId];

  const handleApply = async () => {
    if (suggestion.transfers.length === 0) return;
    setIsApplying(true);
    try {
      await applyRebalance(sessionId, suggestion.transfers);
      onClose();
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#1C110B]/55 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="Rebalancear orçamento"
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', stiffness: 360, damping: 32 }}
        className="w-full max-w-[430px] rounded-t-3xl border-t border-[var(--border-etiqueta)] bg-[var(--surface-folha)] px-4 pt-3 pb-[calc(1.25rem+var(--safe-bottom))] shadow-warm-hero"
      >
        <div className="mx-auto mb-2.5 h-1.5 w-10 rounded-full bg-[var(--border-etiqueta)]" />

        <div className="flex items-center justify-between pb-3 border-b border-[var(--border-etiqueta)]">
          <div className="flex items-center gap-2">
            <Scale size={20} className="text-[var(--gold)]" />
            <h2 className="font-display text-lg font-bold text-[var(--ink-cupom)]">
              Rebalancear categorias
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--ink-apoio)] hover:bg-[var(--surface-secundaria)]"
          >
            <X size={20} />
          </button>
        </div>

        <div className="py-4 space-y-3">
          <p className="text-sm text-[var(--ink-cupom)]">
            <strong>{targetMeta.name}</strong> passou{' '}
            <span className="font-semibold tabular-nums text-[var(--status-estouro)]">
              {formatBRL(neededCentavos)}
            </span>{' '}
            da meta. O orçamento total continua o mesmo — o valor vem apenas de sobras
            livres.
          </p>

          {suggestion.transfers.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] p-3.5 text-sm text-[var(--ink-apoio)]">
              Não há sobras livres nas outras categorias sem comprometer itens pendentes
              da lista. Você pode ajustar o orçamento total na aba Plano.
            </div>
          ) : (
            <ul className="divide-y divide-[var(--border-etiqueta)]/70 rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] overflow-hidden">
              {suggestion.transfers.map((t) => {
                const fromMeta = CATEGORY_MAP[t.fromCategoryId];
                return (
                  <li
                    key={`${t.fromCategoryId}-${t.toCategoryId}`}
                    className="flex items-center justify-between gap-2 px-3.5 py-3 text-sm"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <CategoryIcon categoryId={t.fromCategoryId} size={16} />
                      <span className="truncate font-medium text-[var(--ink-cupom)]">
                        {fromMeta.shortName}
                      </span>
                      <ArrowRight
                        size={14}
                        className="shrink-0 text-[var(--ink-apoio)]"
                      />
                      <span className="truncate font-semibold text-[var(--gold)]">
                        {targetMeta.shortName}
                      </span>
                    </div>
                    <span className="shrink-0 font-bold tabular-nums text-[var(--ink-cupom)]">
                      {formatBRL(t.amountCentavos)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}

          {suggestion.remainingDeficitCentavos > 0 && suggestion.transfers.length > 0 && (
            <p className="text-xs text-[var(--status-atencao)] tabular-nums">
              Cobre {formatBRL(suggestion.coveredCentavos)} agora; ainda restam{' '}
              {formatBRL(suggestion.remainingDeficitCentavos)} acima da meta.
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={onClose}
            className="min-h-12 rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] text-sm font-medium text-[var(--ink-apoio)]"
          >
            Agora não
          </motion.button>
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            disabled={suggestion.transfers.length === 0 || isApplying}
            onClick={() => void handleApply()}
            className="flex min-h-12 items-center justify-center gap-1.5 rounded-2xl bg-[var(--espresso)] px-4 text-sm font-semibold text-[var(--ink-sobre-escuro)] shadow-warm-sm active:bg-[var(--espresso-soft)] disabled:opacity-40"
          >
            <Check size={16} className="text-[var(--gold-bright)]" />
            <span>Aplicar ajuste</span>
          </motion.button>
        </div>
      </motion.div>
    </motion.div>
  );
}
