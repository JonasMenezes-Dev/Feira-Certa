import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, Check, Download, Users } from 'lucide-react';
import { CATEGORY_MAP } from '../domain/categories';
import { formatBRL } from '../domain/money';
import { FOCUS_PRESETS } from '../domain/presets';
import { addItem, createSession } from '../storage/sessionRepo';
import { decodeSharePayload, type CompactSharePayload } from '../storage/share';
import { CategoryIcon } from './CategoryIcon';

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
      <div className="px-4 py-12 space-y-4 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--status-estouro-bg)] text-[var(--status-estouro)] shadow-warm-sm">
          <AlertTriangle size={24} />
        </div>
        <h1 className="font-display text-xl font-bold text-[var(--ink-cupom)]">
          Link inválido
        </h1>
        <p className="text-sm text-[var(--ink-apoio)]">{decoded.error}</p>
        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          onClick={onCancel}
          className="min-h-12 rounded-2xl bg-[var(--espresso)] px-6 font-semibold text-[var(--ink-sobre-escuro)] shadow-warm-sm"
        >
          Voltar para o início
        </motion.button>
      </div>
    );
  }

  const p = decoded.payload;

  return (
    <div className="px-4 pt-5 pb-8 space-y-4">
      <header className="flex items-center gap-3">
        <div className="h-11 w-11 shrink-0 overflow-hidden rounded-2xl border border-[var(--border-etiqueta)] shadow-warm-sm">
          <img
            src={`${import.meta.env.BASE_URL}logo.png`}
            alt="Feira Certa"
            className="h-full w-full object-cover"
          />
        </div>
        <div className="min-w-0 space-y-0.5">
          <h1 className="font-display text-2xl font-bold leading-tight text-[var(--ink-cupom)]">
            Importar lista compartilhada
          </h1>
          <p className="text-sm text-[var(--ink-apoio)]">
            Confira os dados recebidos antes de salvar no seu aparelho.
          </p>
        </div>
      </header>

      <section className="hero-espresso rounded-3xl border border-[var(--gold)]/25 p-5 space-y-2 shadow-warm-hero">
        <div className="font-display text-xl font-bold text-[var(--ink-sobre-escuro)]">
          {p.t}
        </div>
        <div className="flex flex-wrap gap-3 text-xs text-[var(--ink-sobre-escuro)]/80 tabular-nums">
          <span className="inline-flex items-center gap-1">
            <Users size={13} className="text-[var(--gold-bright)]" />
            {p.h} {p.h === 1 ? 'pessoa' : 'pessoas'}
          </span>
          <span className="font-semibold text-[var(--gold-bright)]">
            Meta: {formatBRL(p.b)}
          </span>
          <span>Foco: {FOCUS_PRESETS[p.f].shortName}</span>
        </div>
      </section>

      <section className="rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] overflow-hidden shadow-warm-sm">
        <div className="border-b border-[var(--border-etiqueta)] bg-[var(--surface-secundaria)]/50 px-4 py-2.5 text-xs font-semibold text-[var(--ink-apoio)]">
          {p.i.length} {p.i.length === 1 ? 'item incluído' : 'itens incluídos'}
        </div>
        <ul className="max-h-72 overflow-y-auto divide-y divide-[var(--border-etiqueta)]/70">
          {p.i.map((row, idx) => (
            <li
              key={`${row.n}-${idx}`}
              className="flex items-center justify-between gap-2 px-4 py-3 text-sm"
            >
              <div className="flex items-center gap-2.5 min-w-0">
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
            </li>
          ))}
        </ul>
      </section>

      {importError && (
        <p role="alert" className="text-sm font-medium text-[var(--status-estouro)]">
          {importError}
        </p>
      )}

      <div className="space-y-2.5">
        <motion.button
          type="button"
          whileTap={{ scale: 0.97 }}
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
          whileTap={{ scale: 0.98 }}
          onClick={onCancel}
          className="min-h-12 w-full rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] text-sm font-medium text-[var(--ink-apoio)]"
        >
          Cancelar
        </motion.button>
      </div>
    </div>
  );
}
