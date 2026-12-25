import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  Link2,
  LockOpen,
  MessageCircle,
  RotateCcw,
  Share2,
  Upload,
} from 'lucide-react';
import { CATEGORY_IDS, CATEGORY_MAP } from '../domain/categories';
import { formatBRL } from '../domain/money';
import { FOCUS_PRESETS } from '../domain/presets';
import type { ActiveSessionData } from '../hooks/useSessionData';
import {
  cloneSessionForNewMonth,
  completeSession,
  reopenSession,
} from '../storage/sessionRepo';
import {
  encodeShareLink,
  exportBackupJson,
  formatWhatsAppShoppingList,
  formatWhatsAppSummary,
  importBackupJson,
} from '../storage/share';
import { CategoryIcon } from './CategoryIcon';

interface RaioXViewProps {
  readonly data: ActiveSessionData;
  readonly onSelectSession: (sessionId: string) => void;
  readonly onGoToMarket: () => void;
  readonly onGoToPlan: () => void;
}

export function RaioXView({
  data,
  onSelectSession,
  onGoToMarket,
  onGoToPlan,
}: RaioXViewProps) {
  const { activeSession, budgets, items, categoryStats } = data;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const rankedCategories = useMemo(() => {
    return [...CATEGORY_IDS]
      .map((catId) => {
        const stat = categoryStats[catId];
        return {
          catId,
          spent: stat.inCartCentavos,
          limit: stat.allocatedCentavos,
          diff: stat.allocatedCentavos - stat.inCartCentavos,
          status: stat.status,
        };
      })
      .sort((a, b) => b.spent - a.spent);
  }, [categoryStats]);

  const topItems = useMemo(() => {
    return items
      .filter((i) => i.status === 'in_cart' && i.totalCentavos > 0)
      .sort((a, b) => b.totalCentavos - a.totalCentavos)
      .slice(0, 5);
  }, [items]);

  const showTempFeedback = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => {
      setFeedback((curr) => (curr === msg ? null : curr));
    }, 4000);
  };

  if (!activeSession) {
    return (
      <div className="px-4 py-12 text-center space-y-4">
        <h2 className="font-display text-xl font-bold text-[var(--ink-cupom)]">
          Nenhum Raio-X disponível
        </h2>
        <p className="text-sm text-[var(--ink-apoio)]">
          Crie uma compra na aba Plano para ver o resumo e compartilhar.
        </p>
        <button
          type="button"
          onClick={onGoToPlan}
          className="min-h-12 rounded-xl bg-[var(--brand-feira)] px-5 font-medium text-white"
        >
          Ir para Plano
        </button>
      </div>
    );
  }

  const totalSpent = data.inCartCentavos;
  const budgetTotal = activeSession.totalBudgetCentavos;
  const diff = budgetTotal - totalSpent;
  const focusPreset = FOCUS_PRESETS[activeSession.focusMode];
  const primaryCat = focusPreset.primaryCategoryId;
  const primaryShareTenths =
    primaryCat && totalSpent > 0
      ? Math.round((categoryStats[primaryCat].inCartCentavos * 1000) / totalSpent)
      : 0;

  const shareText = async (title: string, text: string, successCopyMsg: string) => {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title, text });
        return;
      }
      await navigator.clipboard.writeText(text);
      showTempFeedback(successCopyMsg);
    } catch {
      try {
        await navigator.clipboard.writeText(text);
        showTempFeedback(successCopyMsg);
      } catch {
        showTempFeedback('Não foi possível copiar automaticamente neste navegador.');
      }
    }
  };

  const handleShareSummaryWhatsApp = () => {
    const text = formatWhatsAppSummary(activeSession, budgets, items);
    void shareText(
      `Raio-X ${activeSession.title}`,
      text,
      'Resumo copiado! Agora é só colar no WhatsApp.',
    );
  };

  const handleShareListWhatsApp = () => {
    const text = formatWhatsAppShoppingList(activeSession, items);
    void shareText(
      `Lista ${activeSession.title}`,
      text,
      'Lista copiada! Agora é só colar no WhatsApp.',
    );
  };

  const handleShareLink = async () => {
    const baseUrl = `${window.location.origin}${window.location.pathname}`;
    const { url, exceedsUrlLimit } = encodeShareLink(activeSession, items, baseUrl);
    if (exceedsUrlLimit) {
      showTempFeedback(
        'Lista muito grande para link curto. Use "Exportar backup (.json)" abaixo.',
      );
      return;
    }
    await shareText(
      `Feira Certa — ${activeSession.title}`,
      `Abra nossa lista no Feira Certa:\n${url}`,
      'Link copiado! Envie no WhatsApp para importar em 1 toque.',
    );
  };

  const handleExportBackup = async () => {
    const json = await exportBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStr = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `feira-certa-backup-${dateStr}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showTempFeedback('Backup .json salvo no aparelho.');
  };

  const handleImportBackup = async (file: File) => {
    setIsBusy(true);
    try {
      const text = await file.text();
      const res = await importBackupJson(text);
      showTempFeedback(
        `Backup importado: ${res.sessionsImported} compra(s) e ${res.itemsImported} item(ns) novo(s).`,
      );
    } catch {
      showTempFeedback('Arquivo de backup inválido ou corrompido.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleToggleComplete = async () => {
    setIsBusy(true);
    try {
      if (activeSession.status === 'completed') {
        await reopenSession(activeSession.id);
        showTempFeedback('Compra reaberta para edição.');
      } else {
        const res = await completeSession(activeSession.id);
        showTempFeedback(
          `Compra encerrada! ${res.historyAdded} preço(s) salvo(s) no histórico.`,
        );
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleCloneNextMonth = async () => {
    setIsBusy(true);
    try {
      const now = new Date();
      const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const { session } = await cloneSessionForNewMonth(activeSession.id, {
        title: `${activeSession.title} (cópia)`,
        monthKey,
      });
      onSelectSession(session.id);
      onGoToMarket();
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="px-4 pt-4 pb-8 space-y-5">
      {/* Cabeçalho Raio-X */}
      <header>
        <div className="flex items-center justify-between gap-2">
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--ink-cupom)]">
            Raio-X & Caixa
          </h1>
          <span className="text-xs text-[var(--ink-apoio)]">
            {activeSession.householdSize}{' '}
            {activeSession.householdSize === 1 ? 'pessoa' : 'pessoas'} · Foco:{' '}
            {focusPreset.shortName}
          </span>
        </div>
        <p className="text-sm text-[var(--ink-apoio)]">{activeSession.title}</p>
      </header>

      {feedback && (
        <div
          role="status"
          className="rounded-xl border border-[var(--brand-feira)]/30 bg-[var(--status-saudavel-bg)] px-3.5 py-2.5 text-sm font-medium text-[var(--brand-feira)]"
        >
          {feedback}
        </div>
      )}

      {/* Conferência no caixa */}
      <section className="rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] p-4 space-y-3">
        <div>
          <div className="text-xs text-[var(--ink-apoio)]">Total no carrinho</div>
          <div className="font-display text-3xl font-bold tabular-nums text-[var(--ink-cupom)]">
            {formatBRL(totalSpent)}
          </div>
          <div
            className={`mt-1 text-sm font-medium tabular-nums ${
              diff >= 0 ? 'text-[var(--status-saudavel)]' : 'text-[var(--status-estouro)]'
            }`}
          >
            {diff >= 0
              ? `Economizou ${formatBRL(diff)} (meta ${formatBRL(budgetTotal)})`
              : `${formatBRL(Math.abs(diff))} acima da meta (${formatBRL(budgetTotal)})`}
          </div>
        </div>

        {primaryCat && totalSpent > 0 && (
          <div className="rounded-xl bg-[var(--bg-gondola)] px-3 py-2 text-xs text-[var(--ink-cupom)] tabular-nums">
            Foco {focusPreset.shortName}:{' '}
            <strong>
              {Math.floor(primaryShareTenths / 10)},{primaryShareTenths % 10}%
            </strong>{' '}
            gasto em {CATEGORY_MAP[primaryCat].shortName}
          </div>
        )}

        {data.pendingCount > 0 && activeSession.status !== 'completed' && (
          <div className="flex items-center gap-2 rounded-xl bg-[var(--status-atencao-bg)] px-3 py-2 text-xs text-[var(--status-atencao)]">
            <AlertTriangle size={15} className="shrink-0" />
            <span>
              Ainda existem {data.pendingCount}{' '}
              {data.pendingCount === 1 ? 'item pendente' : 'itens pendentes'} fora do
              carrinho.
            </span>
          </div>
        )}

        <button
          type="button"
          disabled={isBusy}
          onClick={() => void handleToggleComplete()}
          className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 font-medium transition-colors ${
            activeSession.status === 'completed'
              ? 'border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] text-[var(--ink-cupom)]'
              : 'bg-[var(--brand-feira)] text-white active:bg-[var(--brand-feira-hover)]'
          }`}
        >
          {activeSession.status === 'completed' ? (
            <>
              <LockOpen size={17} />
              <span>Reabrir compra</span>
            </>
          ) : (
            <>
              <CheckCircle2 size={17} />
              <span>Encerrar compra e salvar preços</span>
            </>
          )}
        </button>
      </section>

      {/* Ranking das 9 categorias ("Onde você gastou mais") */}
      <section className="rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] overflow-hidden">
        <div className="border-b border-[var(--border-etiqueta)] px-4 py-3">
          <h2 className="font-display text-base font-bold text-[var(--ink-cupom)]">
            Onde você gastou mais
          </h2>
        </div>

        <ul className="divide-y divide-[var(--border-etiqueta)]">
          {rankedCategories.map((row, idx) => {
            const meta = CATEGORY_MAP[row.catId];
            const shareTenths =
              totalSpent > 0
                ? Math.floor((row.spent * 1000 + Math.floor(totalSpent / 2)) / totalSpent)
                : 0;
            const barPct =
              row.limit > 0
                ? Math.min(100, Math.round((row.spent * 100) / row.limit))
                : row.spent > 0
                  ? 100
                  : 0;
            const barColor =
              row.status === 'over'
                ? 'bg-[var(--status-estouro)]'
                : row.status === 'warning' || row.status === 'critical'
                  ? 'bg-[var(--status-atencao)]'
                  : 'bg-[var(--status-saudavel)]';

            return (
              <li key={row.catId} className="px-4 py-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-4 text-xs tabular-nums text-[var(--ink-apoio)]">
                      {idx + 1}.
                    </span>
                    <CategoryIcon categoryId={row.catId} size={15} className="shrink-0" />
                    <span className="truncate font-medium text-[var(--ink-cupom)]">
                      {meta.name}
                    </span>
                  </div>
                  <span className="shrink-0 font-semibold tabular-nums text-[var(--ink-cupom)]">
                    {formatBRL(row.spent)}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs tabular-nums text-[var(--ink-apoio)]">
                  <span>
                    {Math.floor(shareTenths / 10)},{shareTenths % 10}% do total
                  </span>
                  <span
                    className={
                      row.diff < 0
                        ? 'font-medium text-[var(--status-estouro)]'
                        : 'text-[var(--ink-apoio)]'
                    }
                  >
                    {row.diff >= 0
                      ? `Meta: ${formatBRL(row.limit)}`
                      : `+${formatBRL(Math.abs(row.diff))} acima da meta`}
                  </span>
                </div>

                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-gondola)]">
                  <div
                    className={`h-full rounded-full ${barColor}`}
                    style={{ width: `${barPct}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Top 5 itens que mais pesaram */}
      {topItems.length > 0 && (
        <section className="rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] overflow-hidden">
          <div className="border-b border-[var(--border-etiqueta)] px-4 py-3">
            <h2 className="font-display text-base font-bold text-[var(--ink-cupom)]">
              Top {topItems.length} itens que mais pesaram
            </h2>
          </div>
          <ul className="divide-y divide-[var(--border-etiqueta)]">
            {topItems.map((item, idx) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-2 px-4 py-3 text-sm"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-4 text-xs tabular-nums text-[var(--ink-apoio)]">
                    {idx + 1}.
                  </span>
                  <div className="min-w-0">
                    <div className="truncate font-medium text-[var(--ink-cupom)]">
                      {item.name}
                    </div>
                    <div className="text-xs text-[var(--ink-apoio)]">
                      {CATEGORY_MAP[item.categoryId].shortName}
                    </div>
                  </div>
                </div>
                <span className="shrink-0 font-semibold tabular-nums text-[var(--ink-cupom)]">
                  {formatBRL(item.totalCentavos)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Compartilhamento Mãe <-> Filho (Custo Zero) */}
      <section className="rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] p-4 space-y-2.5">
        <div className="flex items-center gap-2">
          <Share2 size={17} className="text-[var(--brand-feira)]" />
          <h2 className="font-display text-base font-bold text-[var(--ink-cupom)]">
            Compartilhar e backup
          </h2>
        </div>

        <button
          type="button"
          onClick={handleShareSummaryWhatsApp}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand-feira)] px-4 text-sm font-medium text-white active:bg-[var(--brand-feira-hover)]"
        >
          <MessageCircle size={17} />
          <span>Enviar resumo no WhatsApp</span>
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void handleShareLink()}
            className="flex min-h-12 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] px-3 text-sm font-medium text-[var(--ink-cupom)]"
          >
            <Link2 size={16} />
            <span>Link da lista</span>
          </button>

          <button
            type="button"
            onClick={handleShareListWhatsApp}
            className="flex min-h-12 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] px-3 text-sm font-medium text-[var(--ink-cupom)]"
          >
            <Copy size={16} />
            <span>Copiar lista</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void handleExportBackup()}
            className="flex min-h-12 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] px-3 text-xs font-medium text-[var(--ink-apoio)]"
          >
            <Download size={15} />
            <span>Exportar backup</span>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => fileInputRef.current?.click()}
            className="flex min-h-12 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] px-3 text-xs font-medium text-[var(--ink-apoio)]"
          >
            <Upload size={15} />
            <span>Importar backup</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleImportBackup(file);
              e.target.value = '';
            }}
          />
        </div>

        <button
          type="button"
          disabled={isBusy}
          onClick={() => void handleCloneNextMonth()}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] px-4 text-sm font-medium text-[var(--brand-feira)]"
        >
          <RotateCcw size={16} />
          <span>Reaproveitar lista para próxima compra</span>
        </button>
      </section>
    </div>
  );
}
