import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, Check, Download, Users } from 'lucide-react';
import { CATEGORY_MAP } from '../domain/categories';
import { FOCUS_PRESETS } from '../domain/presets';
import { addItem, createSession } from '../storage/sessionRepo';
import { decodeSharePayload, type CompactSharePayload } from '../storage/share';
import { CategoryIcon } from './CategoryIcon';
import {
  AnimatedMoney,
  EASE_SMOOTH,
  SPRING_SNAPPY,
  STAGGER_CONTAINER,
  STAGGER_ITEM,
} from './MotionPrimitives';

interface ImportViewProps {
  readonly encodedData: string | null;
  readonly onImportedSession: (sessionId: string) => void;
  readonly onCancel: () => void;
}

export function ImportView({
  encodedData,
  onImportedSession,
  onCancel,
}: ImportViewProps) {
  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const decoded = useMemo<{
    payload: CompactSharePayload | null;
    error: string | null;
  }>(() => {
    if (!encodedData) {
      return { payload: null, error: 'Nenhum dado de lista encontrado neste link.' };
    }
    try {
      return { payload: decodeSharePayload(encodedData), error: null };
    } catch (err) {
      return {
        payload: null,
        error:
          err instanceof Error
            ? err.message
            : 'Não foi possível ler o link compartilhado.',
      };
    }
  }, [encodedData]);

  const handleImport = async () => {
    if (!decoded.payload) return;
    setIsImporting(true);
    setImportError(null);
    try {
      const p = decoded.payload;
      const { session } = await createSession({
        title: p.t,
        monthKey: p.m,
        householdSize: p.h,
        totalBudgetCentavos: p.b,
        focusMode: p.f,
      });

      for (let idx = 0; idx < p.i.length; idx++) {
        const row = p.i[idx]!;
        await addItem(session.id, {
          name: row.n,
          categoryId: row.c,
          pricingType: row.t === 'w' ? 'weight' : 'unit',
          quantity: row.t === 'u' ? (row.q ?? 1) : 1,
          weightGrams: row.t === 'w' ? (row.g ?? 1000) : null,
          unitPriceCentavos: row.p ?? null,
          packageLabel: row.k ?? null,
          status: 'pending',
          idempotencyKey: `share:${session.id}:${idx}`,
        });
      }

      onImportedSession(session.id);
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Erro ao importar a lista.',
      );
    } finally {
      setIsImporting(false);
    }
  };

  if (decoded.error || !decoded.payload) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.25, ease: EASE_SMOOTH }}
        className="mx-auto w-full max-w-2xl px-4 sm:px-6 lg:px-8 py-16 space-y-5 text-center"
      >
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--status-estouro-bg)] text-[var(--status-estouro)] shadow-warm-sm">
          <AlertTriangle size={24} />
        </div>
        <h1 className="font-display text-xl font-bold text-[var(--ink-cupom)]">
          Link inválido
        </h1>
        <p className="text-sm leading-relaxed text-[var(--ink-apoio)]">{decoded.error}</p>
        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          transition={SPRING_SNAPPY}
          onClick={onCancel}
          className="min-h-12 rounded-2xl bg-[var(--espresso)] px-6 font-semibold text-[var(--ink-sobre-escuro)] shadow-warm-sm"
        >
          Voltar para o início
        </motion.button>
      </motion.div>
    );
  }

  const p = decoded.payload;

  return (
    <motion.div
      variants={STAGGER_CONTAINER}
      initial="hidden"
      animate="show"
      className="mx-auto w-full max-w-2xl px-4 sm:px-6 lg:px-8 pt-6 pb-20 space-y-6"
    >
      <motion.header variants={STAGGER_ITEM} className="flex items-center gap-4">
        <div className="h-12 w-12 shrink-0 overflow-hidden rounded-2xl border border-[var(--border-etiqueta)]/80 shadow-warm-sm">
          <img
            src={`${import.meta.env.BASE_URL}logo.png`}
            alt="Feira Certa"
            className="h-full w-full object-cover"
          />
        </div>
        <div className="min-w-0 space-y-1">
          <h1 className="font-display text-2xl font-bold leading-snug tracking-normal text-[var(--ink-cupom)]">
            Importar lista compartilhada
          </h1>
          <p className="text-sm leading-relaxed text-[var(--ink-apoio)]">
            Confira os dados recebidos antes de salvar no seu aparelho.
          </p>
        </div>
      </motion.header>

      <motion.section
        variants={STAGGER_ITEM}
        className="hero-espresso rounded-3xl border border-[var(--gold)]/25 p-5 space-y-3 shadow-warm-hero"
      >
        <div className="font-display text-xl font-bold text-[var(--ink-sobre-escuro)]">
          {p.t}
        </div>
        <div className="flex flex-wrap gap-3 text-xs text-[var(--ink-sobre-escuro)]/80 tabular-nums">
          <span className="inline-flex items-center gap-1">
            <Users size={13} className="text-[var(--gold-bright)]" />
            {p.h} {p.h === 1 ? 'pessoa' : 'pessoas'}
          </span>
          <span className="font-semibold text-[var(--gold-bright)]">
            Meta: <AnimatedMoney centavos={p.b} />
          </span>
          <span>Foco: {FOCUS_PRESETS[p.f].shortName}</span>
        </div>
      </motion.section>

      <motion.section
        variants={STAGGER_ITEM}
        className="rounded-3xl border border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] overflow-hidden shadow-warm-sm"
      >
        <div className="border-b border-[var(--border-etiqueta)]/80 bg-[var(--surface-secundaria)]/45 px-5 py-3.5 text-xs font-semibold text-[var(--ink-apoio)]">
          {p.i.length} {p.i.length === 1 ? 'item incluído' : 'itens incluídos'}
        </div>
        <ul className="max-h-72 overflow-y-auto divide-y divide-[var(--border-etiqueta)]/60">
          {p.i.map((row, idx) => (
            <motion.li
              key={`${row.n}-${idx}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.2,
                delay: Math.min(idx * 0.025, 0.25),
                ease: EASE_SMOOTH,
              }}
              className="flex items-center justify-between gap-3 px-5 py-3.5 text-sm"
            >
              <div className="flex items-center gap-3 min-w-0">
                <CategoryIcon categoryId={row.c} size={15} className="shrink-0" />
                <span className="truncate font-medium text-[var(--ink-cupom)]">
                  {row.n}
                </span>
              </div>
              <span className="shrink-0 text-xs tabular-nums text-[var(--ink-apoio)]">
                {row.t === 'w'
                  ? `${((row.g ?? 1000) / 1000).toFixed(1).replace('.', ',')} kg`
                  : `${row.q ?? 1}x`}{' '}
                · {CATEGORY_MAP[row.c].shortName}
              </span>
            </motion.li>
          ))}
        </ul>
      </motion.section>

      {importError && (
        <p role="alert" className="text-sm font-medium text-[var(--status-estouro)]">
          {importError}
        </p>
      )}

      <motion.div variants={STAGGER_ITEM} className="space-y-3 pt-1">
        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          transition={SPRING_SNAPPY}
          disabled={isImporting}
          onClick={() => void handleImport()}
          className="flex min-h-13 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--espresso)] px-4 font-semibold text-[var(--ink-sobre-escuro)] shadow-warm-md active:bg-[var(--espresso-soft)] disabled:opacity-50"
        >
          {isImporting ? (
            <Download size={18} className="text-[var(--gold-bright)]" />
          ) : (
            <Check size={18} className="text-[var(--gold-bright)]" />
          )}
          <span>Importar como nova compra</span>
        </motion.button>

        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          transition={SPRING_SNAPPY}
          onClick={onCancel}
          className="min-h-12 w-full rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] text-sm font-medium text-[var(--ink-apoio)]"
        >
          Cancelar
        </motion.button>
      </motion.div>
    </motion.div>
  );
}
