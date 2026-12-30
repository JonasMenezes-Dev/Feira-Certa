import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Check, Scale, X } from 'lucide-react';
import { suggestRebalance, type CategorySpendSnapshot } from '../domain/budgetEngine';
import { CATEGORY_MAP } from '../domain/categories';
import type { CategoryId, Centavos, FocusModeId } from '../domain/types';
import { applyRebalance } from '../storage/sessionRepo';
import { CategoryIcon } from './CategoryIcon';
import {
  AnimatedMoney,
  EASE_SMOOTH,
  SPRING_SHEET,
  SPRING_SNAPPY,
  STAGGER_CONTAINER,
  STAGGER_ITEM,
} from './MotionPrimitives';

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
      transition={{ duration: 0.16, ease: EASE_SMOOTH }}
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-[#120C08]/55 md:p-6"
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
        transition={SPRING_SHEET}
        style={{ willChange: 'transform' }}
        className="w-full md:max-w-xl max-h-[92dvh] md:max-h-[88dvh] overflow-y-auto overscroll-contain rounded-t-3xl md:rounded-3xl border-t md:border border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] p-5 sm:p-6 pb-[calc(1.5rem+var(--safe-bottom))] md:pb-6 shadow-warm-hero"
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[var(--border-etiqueta)] md:hidden" />

        <div className="flex items-center justify-between pb-3.5 border-b border-[var(--border-etiqueta)]/80">
          <div className="flex items-center gap-2.5">
            <Scale size={20} className="text-[var(--gold)]" />
            <h2 className="font-display text-lg font-bold text-[var(--ink-cupom)]">
              Rebalancear categorias
            </h2>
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

        <div className="py-5 space-y-4">
          <p className="text-sm leading-relaxed text-[var(--ink-cupom)]">
            <strong>{targetMeta.name}</strong> passou{' '}
            <AnimatedMoney
              centavos={neededCentavos}
              className="font-semibold tabular-nums text-[var(--status-estouro)]"
            />{' '}
            da meta. O orçamento total continua o mesmo — o valor vem apenas de sobras
            livres.
          </p>

          {suggestion.transfers.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border-etiqueta)]/80 bg-[var(--bg-gondola)] p-4 text-sm leading-relaxed text-[var(--ink-apoio)]">
              Não há sobras livres nas outras categorias sem comprometer itens pendentes
              da lista. Você pode ajustar o orçamento total na aba Plano.
            </div>
          ) : (
            <motion.ul
              variants={STAGGER_CONTAINER}
              initial="hidden"
              animate="show"
              className="divide-y divide-[var(--border-etiqueta)]/65 rounded-2xl border border-[var(--border-etiqueta)]/80 bg-[var(--bg-gondola)] overflow-hidden"
            >
              {suggestion.transfers.map((t) => {
                const fromMeta = CATEGORY_MAP[t.fromCategoryId];
                return (
                  <motion.li
                    key={`${t.fromCategoryId}-${t.toCategoryId}`}
                    variants={STAGGER_ITEM}
                    className="flex items-center justify-between gap-2.5 px-4 py-3.5 text-sm"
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
                    <AnimatedMoney
                      centavos={t.amountCentavos}
                      className="shrink-0 font-bold tabular-nums text-[var(--ink-cupom)]"
                    />
                  </motion.li>
                );
              })}
            </motion.ul>
          )}

          {suggestion.remainingDeficitCentavos > 0 && suggestion.transfers.length > 0 && (
            <p className="text-xs leading-relaxed text-[var(--status-atencao)] tabular-nums">
              Cobre <AnimatedMoney centavos={suggestion.coveredCentavos} /> agora; ainda restam{' '}
              <AnimatedMoney centavos={suggestion.remainingDeficitCentavos} /> acima da meta.
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            transition={SPRING_SNAPPY}
            onClick={onClose}
            className="min-h-12 rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] text-sm font-medium text-[var(--ink-apoio)]"
          >
            Agora não
          </motion.button>
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            transition={SPRING_SNAPPY}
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
