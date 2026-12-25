import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Plus,
  Scale,
  Search,
  Sun,
  X,
} from 'lucide-react';
import { CATEGORIES, CATEGORY_MAP } from '../domain/categories';
import { formatBRL } from '../domain/money';
import type { BudgetStatus, CategoryId, ShoppingItem } from '../domain/types';
import type { ActiveSessionData } from '../hooks/useSessionData';
import { useWakeLock } from '../hooks/useWakeLock';
import { toggleItemInCart, updateItem } from '../storage/sessionRepo';
import { CategoryIcon } from './CategoryIcon';
import { PasteListModal } from './PasteListModal';
import { QuickEntrySheet } from './QuickEntrySheet';
import { RebalanceSheet } from './RebalanceSheet';

interface MarketViewProps {
  readonly data: ActiveSessionData;
  readonly onGoToPlan: () => void;
  readonly onItemDeleted: (itemId: string, itemName: string) => void;
}

function getStatusBarColor(status: BudgetStatus): string {
  switch (status) {
    case 'healthy':
      return 'bg-[var(--status-saudavel)]';
    case 'warning':
      return 'bg-[var(--status-atencao)]';
    case 'critical':
      return 'bg-[var(--status-atencao)]';
    case 'over':
      return 'bg-[var(--status-estouro)]';
  }
}

function getStatusTextColor(status: BudgetStatus): string {
  switch (status) {
    case 'healthy':
      return 'text-[var(--status-saudavel)]';
    case 'warning':
      return 'text-[var(--status-atencao)]';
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

export function MarketView({
  data,
  onGoToPlan,
  onItemDeleted,
}: MarketViewProps) {
  const { activeSession, items, categoryStats, overBudgetCategories } = data;
  const wakeLock = useWakeLock();

  const [selectedCategory, setSelectedCategory] = useState<CategoryId | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [projectionExpanded, setProjectionExpanded] = useState(false);
  const [inCartCollapsed, setInCartCollapsed] = useState(false);
  const [skippedCollapsed, setSkippedCollapsed] = useState(true);

  const [sheetState, setSheetState] = useState<{
    open: boolean;
    item: ShoppingItem | null;
  }>({ open: false, item: null });
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [rebalanceTarget, setRebalanceTarget] = useState<{
    categoryId: CategoryId;
    neededCentavos: number;
  } | null>(null);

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

  if (!activeSession) {
    return (
      <div className="px-4 py-12 text-center space-y-4">
        <h2 className="font-display text-xl font-bold text-[var(--ink-cupom)]">
          Nenhuma compra ativa
        </h2>
        <p className="text-sm text-[var(--ink-apoio)]">
          Crie o plano do mês primeiro para acompanhar seu carrinho e o orçamento em
          tempo real.
        </p>
        <button
          type="button"
          onClick={onGoToPlan}
          className="min-h-12 rounded-xl bg-[var(--brand-feira)] px-5 font-medium text-white"
        >
          Configurar plano do mês
        </button>
      </div>
    );
  }

  const totalBudget = activeSession.totalBudgetCentavos;
  const pctUsed =
    totalBudget > 0
      ? Math.min(100, Math.round((data.inCartCentavos * 100) / totalBudget))
      : 0;
  const projectedOver =
    data.projectedTotalCentavos > totalBudget && data.inCartCentavos <= totalBudget;

  return (
    <div className="pb-24">
      {/* BARRA DE ORÇAMENTO VIVA FIXA NO TOPO */}
      <header className="sticky top-0 z-20 border-b border-[var(--border-etiqueta)] bg-[var(--surface-folha)] px-4 pt-3 pb-3">
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={() => setProjectionExpanded((v) => !v)}
            className="text-left"
          >
            <div className="flex items-center gap-1.5 text-xs text-[var(--ink-apoio)]">
              <span>No carrinho</span>
              <span className="tabular-nums">
                ({data.inCartCount}/{data.totalActiveItemCount} itens)
              </span>
              {projectionExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </div>
            <div className="font-display text-2xl font-bold leading-tight tabular-nums text-[var(--ink-cupom)]">
              {formatBRL(data.inCartCentavos)}
            </div>
          </button>

          <div className="flex items-start gap-2">
            <div className="text-right">
              <div className="text-xs text-[var(--ink-apoio)]">
                {data.remainingCentavos >= 0 ? 'Restante' : 'Acima da meta'}
              </div>
              <div
                className={`font-display text-lg font-bold leading-tight tabular-nums ${getStatusTextColor(data.budgetStatus)}`}
              >
                {formatBRL(Math.abs(data.remainingCentavos))}
              </div>
            </div>

            {wakeLock.isSupported && (
              <button
                type="button"
                onClick={() => void wakeLock.toggle()}
                aria-label="Manter tela acesa"
                aria-pressed={wakeLock.isActive}
                title="Manter tela acesa"
                className={`flex h-10 w-10 items-center justify-center rounded-xl border transition-colors ${
                  wakeLock.isActive
                    ? 'border-[var(--brand-feira)] bg-[var(--status-saudavel-bg)] text-[var(--brand-feira)]'
                    : 'border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] text-[var(--ink-apoio)]'
                }`}
              >
                <Sun size={18} />
              </button>
            )}
          </div>
        </div>

        {/* Barra de progresso semântica */}
        <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-gondola)]">
          <div
            className={`h-full rounded-full transition-all duration-300 ${getStatusBarColor(data.budgetStatus)}`}
            style={{ width: `${pctUsed}%` }}
          />
        </div>

        {/* Alerta antecipado se projeção estourar */}
        {projectedOver && !projectionExpanded && (
          <button
            type="button"
            onClick={() => setProjectionExpanded(true)}
            className="mt-2 flex w-full items-center justify-between rounded-lg bg-[var(--status-atencao-bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--status-atencao)]"
          >
            <span>
              Projeção com pendentes passa da meta ({formatBRL(data.projectedTotalCentavos)})
            </span>
            <ChevronDown size={14} />
          </button>
        )}

        {/* Projeção expandida */}
        {projectionExpanded && (
          <div className="mt-2.5 rounded-xl border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] p-3 text-xs space-y-1 tabular-nums">
            <div className="flex justify-between">
              <span className="text-[var(--ink-apoio)]">No carrinho</span>
              <span className="font-medium text-[var(--ink-cupom)]">
                {formatBRL(data.inCartCentavos)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--ink-apoio)]">Pendentes estimados</span>
              <span className="font-medium text-[var(--ink-cupom)]">
                {formatBRL(data.pendingEstimatedCentavos)}
              </span>
            </div>
            <div className="flex justify-between border-t border-[var(--border-etiqueta)] pt-1 font-semibold">
              <span className="text-[var(--ink-cupom)]">Projeção no caixa</span>
              <span className={getStatusTextColor(data.projectedStatus)}>
                {formatBRL(data.projectedTotalCentavos)}
              </span>
            </div>
            {data.pendingWithoutEstimateCount > 0 && (
              <div className="text-[11px] text-[var(--ink-apoio)]">
                + {data.pendingWithoutEstimateCount}{' '}
                {data.pendingWithoutEstimateCount === 1
                  ? 'item sem preço estimado'
                  : 'itens sem preço estimado'}
              </div>
            )}
          </div>
        )}
      </header>

      <div className="px-4 pt-3 space-y-3">
        {/* Banner gentil de Rebalanceamento quando alguma categoria estoura > 100% */}
        {overBudgetCategories.length > 0 && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--status-estouro)]/25 bg-[var(--status-estouro-bg)] px-3.5 py-2.5">
            <div className="flex items-start gap-2 min-w-0 text-xs text-[var(--status-estouro)]">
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
                  <span> (+{overBudgetCategories.length - 1} outra)</span>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                const first = overBudgetCategories[0]!;
                setRebalanceTarget({
                  categoryId: first.categoryId,
                  neededCentavos: first.overByCentavos,
                });
              }}
              className="flex min-h-10 shrink-0 items-center gap-1 rounded-lg bg-[var(--status-estouro)] px-3 text-xs font-semibold text-white"
            >
              <Scale size={13} />
              <span>Rebalancear</span>
            </button>
          </div>
        )}

        {/* Ações rápidas: Colar lista + Busca */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPasteModalOpen(true)}
            className="flex min-h-12 shrink-0 items-center gap-1.5 rounded-xl border border-[var(--brand-feira)] bg-[var(--status-saudavel-bg)] px-3.5 text-sm font-semibold text-[var(--brand-feira)] active:opacity-80"
          >
            <ClipboardList size={17} />
            <span>Colar lista</span>
          </button>

          <div className="relative flex-1">
            <Search
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-apoio)]"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar item..."
              className="min-h-12 w-full rounded-xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] pl-9 pr-8 text-sm text-[var(--ink-cupom)] placeholder:text-[var(--ink-apoio)] focus:border-[var(--brand-feira)] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Limpar busca"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--ink-apoio)]"
              >
                <X size={15} />
              </button>
            )}
          </div>
        </div>

        {/* Chips horizontais das 9 categorias */}
        <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-4 px-4">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`min-h-11 shrink-0 rounded-full border px-3.5 text-sm font-medium transition-colors ${
              selectedCategory === 'all'
                ? 'border-[var(--brand-feira)] bg-[var(--brand-feira)] text-white'
                : 'border-[var(--border-etiqueta)] bg-[var(--surface-folha)] text-[var(--ink-cupom)]'
            }`}
          >
            Todas ({data.pendingCount})
          </button>

          {CATEGORIES.map((cat) => {
            const stat = categoryStats[cat.id];
            const selected = selectedCategory === cat.id;
            const dotColor =
              stat.status === 'over'
                ? 'bg-[var(--status-estouro)]'
                : stat.status === 'warning' || stat.status === 'critical'
                  ? 'bg-[var(--status-atencao)]'
                  : 'bg-[var(--status-saudavel)]';

            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors ${
                  selected
                    ? 'border-[var(--brand-feira)] bg-[var(--brand-feira)] text-white'
                    : 'border-[var(--border-etiqueta)] bg-[var(--surface-folha)] text-[var(--ink-cupom)]'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${selected ? 'bg-white' : dotColor}`}
                />
                <span>{cat.shortName}</span>
                {stat.pendingCount > 0 && (
                  <span
                    className={`text-xs tabular-nums ${
                      selected ? 'text-white/85' : 'text-[var(--ink-apoio)]'
                    }`}
                  >
                    {stat.pendingCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Resumo da categoria filtrada */}
        {selectedCategory !== 'all' && (
          <div className="flex items-center justify-between rounded-xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] px-3.5 py-2.5 text-xs tabular-nums">
            <div className="flex items-center gap-2">
              <CategoryIcon categoryId={selectedCategory} size={15} />
              <span className="font-semibold text-[var(--ink-cupom)]">
                {CATEGORY_MAP[selectedCategory].name}
              </span>
            </div>
            <div className={getStatusTextColor(categoryStats[selectedCategory].status)}>
              <span className="font-bold">
                {formatBRL(categoryStats[selectedCategory].inCartCentavos)}
              </span>{' '}
              <span className="text-[var(--ink-apoio)]">
                de {formatBRL(categoryStats[selectedCategory].allocatedCentavos)}
              </span>
            </div>
          </div>
        )}

        {/* Estado vazio */}
        {items.length === 0 && (
          <div className="rounded-2xl border border-dashed border-[var(--border-etiqueta)] bg-[var(--surface-folha)] px-5 py-8 text-center space-y-3">
            <p className="font-display text-base font-bold text-[var(--ink-cupom)]">
              Sua lista está pronta para começar
            </p>
            <p className="text-sm text-[var(--ink-apoio)]">
              Cole a lista do WhatsApp de uma vez ou adicione o primeiro item no corredor.
            </p>
            <div className="flex justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPasteModalOpen(true)}
                className="min-h-12 rounded-xl bg-[var(--brand-feira)] px-4 text-sm font-medium text-white"
              >
                Colar lista do WhatsApp
              </button>
              <button
                type="button"
                onClick={() => setSheetState({ open: true, item: null })}
                className="min-h-12 rounded-xl border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] px-4 text-sm font-medium text-[var(--ink-cupom)]"
              >
                + Novo item
              </button>
            </div>
          </div>
        )}

        {/* LISTA 1: Falta pegar (pending) */}
        {pendingItems.length > 0 && (
          <section className="space-y-1.5">
            <h2 className="text-sm font-semibold text-[var(--ink-apoio)]">
              Falta pegar ({pendingItems.length})
            </h2>
            <ul className="divide-y divide-[var(--border-etiqueta)] rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] overflow-hidden">
              {pendingItems.map((item) => (
                <li key={item.id} className="flex items-center gap-2 px-3 py-2">
                  <button
                    type="button"
                    aria-label={`Marcar ${item.name} no carrinho`}
                    onClick={() => {
                      if (item.totalCentavos > 0) {
                        void toggleItemInCart(item.id);
                      } else {
                        setSheetState({ open: true, item });
                      }
                    }}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] text-transparent hover:border-[var(--brand-feira)]"
                  >
                    <Check size={18} />
                  </button>

                  <button
                    type="button"
                    onClick={() => setSheetState({ open: true, item })}
                    className="flex min-h-12 min-w-0 flex-1 items-center justify-between gap-2 text-left"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-[var(--ink-cupom)]">
                        {item.name}
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-[var(--ink-apoio)]">
                        <span>{formatItemMeasure(item)}</span>
                        <span>·</span>
                        <span>{CATEGORY_MAP[item.categoryId].shortName}</span>
                      </div>
                    </div>

                    <div className="shrink-0 text-right tabular-nums">
                      {item.totalCentavos > 0 ? (
                        <div className="text-sm font-semibold text-[var(--ink-cupom)]">
                          {formatBRL(item.totalCentavos)}
                        </div>
                      ) : (
                        <span className="rounded-lg bg-[var(--bg-gondola)] px-2 py-1 text-xs font-medium text-[var(--brand-feira)]">
                          + Preço
                        </span>
                      )}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* LISTA 2: No carrinho (in_cart, recolhível) */}
        {inCartItems.length > 0 && (
          <section className="space-y-1.5">
            <button
              type="button"
              onClick={() => setInCartCollapsed((c) => !c)}
              className="flex min-h-10 w-full items-center justify-between text-sm font-semibold text-[var(--status-saudavel)]"
            >
              <span>No carrinho ({inCartItems.length})</span>
              {inCartCollapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
            </button>

            {!inCartCollapsed && (
              <ul className="divide-y divide-[var(--border-etiqueta)] rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] overflow-hidden">
                {inCartItems.map((item) => (
                  <li key={item.id} className="flex items-center gap-2 px-3 py-2">
                    <button
                      type="button"
                      aria-label={`Remover ${item.name} do carrinho`}
                      onClick={() => void toggleItemInCart(item.id)}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--status-saudavel)] text-white"
                    >
                      <Check size={18} />
                    </button>

                    <button
                      type="button"
                      onClick={() => setSheetState({ open: true, item })}
                      className="flex min-h-12 min-w-0 flex-1 items-center justify-between gap-2 text-left"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium text-[var(--ink-apoio)] line-through">
                          {item.name}
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-[var(--ink-apoio)]">
                          <span>{formatItemMeasure(item)}</span>
                          <span>·</span>
                          <span>{CATEGORY_MAP[item.categoryId].shortName}</span>
                        </div>
                      </div>

                      <div className="shrink-0 font-semibold tabular-nums text-[var(--ink-cupom)]">
                        {formatBRL(item.totalCentavos)}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {/* LISTA 3: Deixei pra depois (skipped) */}
        {skippedItems.length > 0 && (
          <section className="space-y-1.5">
            <button
              type="button"
              onClick={() => setSkippedCollapsed((c) => !c)}
              className="flex min-h-10 w-full items-center justify-between text-sm font-semibold text-[var(--ink-apoio)]"
            >
              <span>Deixei pra depois ({skippedItems.length})</span>
              {skippedCollapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
            </button>

            {!skippedCollapsed && (
              <ul className="divide-y divide-[var(--border-etiqueta)] rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] overflow-hidden">
                {skippedItems.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-2 px-4 py-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => setSheetState({ open: true, item })}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="truncate text-sm text-[var(--ink-apoio)]">
                        {item.name}
                      </div>
                      <div className="text-xs text-[var(--ink-apoio)]">
                        {CATEGORY_MAP[item.categoryId].shortName}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => void updateItem(item.id, { status: 'pending' })}
                      className="min-h-10 shrink-0 rounded-lg border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] px-3 text-xs font-medium text-[var(--brand-feira)]"
                    >
                      Voltar à lista
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>

      {/* Botão flutuante "+ Novo item" na zona do polegar */}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4.5rem+var(--safe-bottom))] z-30 mx-auto flex max-w-[430px] justify-end px-4">
        <button
          type="button"
          onClick={() => setSheetState({ open: true, item: null })}
          className="pointer-events-auto flex min-h-13 items-center gap-2 rounded-full bg-[var(--brand-feira)] px-5 font-medium text-white shadow-md active:bg-[var(--brand-feira-hover)]"
        >
          <Plus size={20} />
          <span>Novo item</span>
        </button>
      </div>

      {/* Bottom-Sheet de Lançamento Rápido */}
      {sheetState.open && (
        <QuickEntrySheet
          sessionId={activeSession.id}
          item={sheetState.item}
          defaultCategoryId={
            selectedCategory === 'all' ? 'mercearia' : selectedCategory
          }
          learnedCategoriesMap={data.learnedCategoriesMap}
          categoryStats={categoryStats}
          onClose={() => setSheetState({ open: false, item: null })}
          onDeleted={onItemDeleted}
        />
      )}

      {/* Modal de Colar Lista */}
      {pasteModalOpen && (
        <PasteListModal
          sessionId={activeSession.id}
          existingItems={items}
          categoryHistoryMap={data.categoryHistoryMap}
          learnedCategoriesMap={data.learnedCategoriesMap}
          onClose={() => setPasteModalOpen(false)}
        />
      )}

      {/* Sheet de Rebalanceamento */}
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
    </div>
  );
}
