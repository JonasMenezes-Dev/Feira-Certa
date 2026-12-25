import { useMemo, useState } from 'react';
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
      <div className="px-4 py-10 space-y-4 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--status-estouro-bg)] text-[var(--status-estouro)]">
          <AlertTriangle size={24} />
        </div>
        <h1 className="font-display text-xl font-bold text-[var(--ink-cupom)]">
          Link inválido
        </h1>
        <p className="text-sm text-[var(--ink-apoio)]">{decoded.error}</p>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-12 rounded-xl bg-[var(--brand-feira)] px-5 font-medium text-white"
        >
          Voltar para o início
        </button>
      </div>
    );
  }

  const p = decoded.payload;

  return (
    <div className="px-4 pt-5 pb-8 space-y-4">
      <header className="space-y-1">
        <h1 className="font-display text-2xl font-bold text-[var(--ink-cupom)]">
          Importar lista compartilhada
        </h1>
        <p className="text-sm text-[var(--ink-apoio)]">
          Confira os dados recebidos antes de salvar no seu aparelho.
        </p>
      </header>

      <section className="rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] p-4 space-y-2">
        <div className="font-display text-lg font-bold text-[var(--ink-cupom)]">
          {p.t}
        </div>
        <div className="flex flex-wrap gap-3 text-xs text-[var(--ink-apoio)] tabular-nums">
          <span className="inline-flex items-center gap-1">
            <Users size={13} />
            {p.h} {p.h === 1 ? 'pessoa' : 'pessoas'}
          </span>
          <span>Meta: {formatBRL(p.b)}</span>
          <span>Foco: {FOCUS_PRESETS[p.f].shortName}</span>
        </div>
      </section>

      <section className="rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] overflow-hidden">
        <div className="border-b border-[var(--border-etiqueta)] px-4 py-2.5 text-xs font-semibold text-[var(--ink-apoio)]">
          {p.i.length} {p.i.length === 1 ? 'item incluído' : 'itens incluídos'}
        </div>
        <ul className="max-h-72 overflow-y-auto divide-y divide-[var(--border-etiqueta)]">
          {p.i.map((row, idx) => (
            <li
              key={`${row.n}-${idx}`}
              className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm"
            >
              <div className="flex items-center gap-2 min-w-0">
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

      <div className="space-y-2">
        <button
          type="button"
          disabled={isImporting}
          onClick={() => void handleImport()}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand-feira)] px-4 font-medium text-white active:bg-[var(--brand-feira-hover)] disabled:opacity-50"
        >
          {isImporting ? <Download size={18} /> : <Check size={18} />}
          <span>Importar como nova compra</span>
        </button>

        <button
          type="button"
          onClick={onCancel}
          className="min-h-12 w-full rounded-xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] text-sm font-medium text-[var(--ink-apoio)]"
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}
