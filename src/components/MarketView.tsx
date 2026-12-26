import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ClipboardList,
  Plus,
  Scale,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { CATEGORIES, CATEGORY_MAP } from '../domain/categories';
import { formatBRL } from '../domain/money';
import type { BudgetStatus, CategoryId, ShoppingItem } from '../domain/types';
import type { ActiveSessionData } from '../hooks/useSessionData';
import { useWakeLock } from '../hooks/useWakeLock';
import { toggleItemInCart, updateItem } from '../storage/sessionRepo';
import type { AiTab } from './AiAssistantSheet';
import { CategoryIcon } from './CategoryIcon';
import { PasteListModal } from './PasteListModal';
import { QuickEntrySheet } from './QuickEntrySheet';
import { RebalanceSheet } from './RebalanceSheet';

interface MarketViewProps {
  readonly data: ActiveSessionData;
  readonly onGoToPlan: () => void;
  readonly onItemDeleted: (itemId: string, itemName: string) => void;
  readonly onOpenAi: (tab: AiTab) => void;
}

function getHeroProgressColor(status: BudgetStatus): string {
  switch (status) {
    case 'healthy':
      return 'bg-gradient-to-r from-[var(--gold)] to-[var(--gold-bright)]';
    case 'warning':
    case 'critical':
      return 'bg-[#E5A037]';
    case 'over':
      return 'bg-[#DF6359]';
  }
}

function getHeroRemainingColor(status: BudgetStatus): string {
  switch (status) {
    case 'healthy':
      return 'text-[var(--gold-bright)]';
    case 'warning':
    case 'critical':
      return 'text-[#F5C16C]';
    case 'over':
      return 'text-[#FF9A92]';
  }
}

function getStatusTextColor(status: BudgetStatus): string {
  switch (status) {
    case 'healthy':
      return 'text-[var(--status-saudavel)]';
    case 'warning':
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
  onOpenAi,
}: MarketViewProps) {
  const { activeSession, items, categoryStats, overBudgetCategories } = data;
  const wakeLock = useWakeLock();

  const [selectedCategory, setSelectedCategory] = useState<CategoryId | 'all'>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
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

  // Ordena categorias com itens primeiro dentro do drawer de filtro
  const categoriesForFilter = useMemo(() => {
    const withItems = CATEGORIES.filter((cat) => {
      const s = categoryStats[cat.id];
      return s.pendingCount + s.inCartCount > 0;
    });
    const empty = CATEGORIES.filter((cat) => {
      const s = categoryStats[cat.id];
      return s.pendingCount + s.inCartCount === 0;
    });
    return { withItems, empty };
  }, [categoryStats]);

  if (!activeSession) {
    return (
      <div className="px-4 py-14 text-center space-y-4">
        <div className="mx-auto h-16 w-16 overflow-hidden rounded-2xl border border-[var(--border-etiqueta)] shadow-warm-sm">
          <img
            src={`${import.meta.env.BASE_URL}logo.png`}
            alt="Feira Certa"
            className="h-full w-full object-cover"
          />
        </div>
        <h2 className="font-display text-xl font-bold text-[var(--ink-cupom)]">
          Nenhuma compra ativa
        </h2>
        <p className="mx-auto max-w-xs text-sm text-[var(--ink-apoio)]">
          Configure o plano do mês primeiro para acompanhar seu carrinho e o orçamento em
          tempo real.
        </p>
        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          onClick={onGoToPlan}
          className="min-h-12 rounded-2xl bg-[var(--espresso)] px-6 font-semibold text-[var(--ink-sobre-escuro)] shadow-warm-md"
        >
          Configurar plano do mês
        </motion.button>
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
      {/* BARRA DE ORÇAMENTO VIVA — HERO ESPRESSO & DOURADO */}
      <div className="sticky top-0 z-20 bg-[var(--bg-gondola)]/95 px-3 pt-2.5 pb-2 backdrop-blur-md">
        <header className="hero-espresso rounded-3xl border border-[var(--gold)]/25 px-4 pt-3.5 pb-3.5 shadow-warm-hero">
          <button
            type="button"
            onClick={() => setProjectionExpanded((v) => !v)}
            aria-expanded={projectionExpanded}
            className="flex w-full items-start justify-between gap-3 text-left"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs text-[var(--ink-sobre-escuro)]/75">
                <span className="h-5 w-5 shrink-0 overflow-hidden rounded-md border border-[var(--gold)]/35 bg-[#EBE1D6]">
                  <img
                    src={`${import.meta.env.BASE_URL}logo.png`}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                </span>
                <span>No carrinho</span>
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-medium tabular-nums text-[var(--gold-bright)]">
                  {data.inCartCount}/{data.totalActiveItemCount} itens
                </span>
                <motion.span
                  animate={{ rotate: projectionExpanded ? 180 : 0 }}
                  transition={{ duration: 0.2 }}
                  className="text-[var(--gold-bright)]/80"
                >
                  <ChevronDown size={14} />
                </motion.span>
              </div>
              <div className="mt-0.5 font-display text-[28px] font-bold leading-none tabular-nums text-[var(--ink-sobre-escuro)]">
                {formatBRL(data.inCartCentavos)}
              </div>
            </div>

            <div className="shrink-0 text-right">
              <div className="text-xs text-[var(--ink-sobre-escuro)]/70">
                {data.remainingCentavos >= 0 ? 'Restante' : 'Acima da meta'}
              </div>
              <div
                className={`mt-0.5 font-display text-xl font-bold leading-tight tabular-nums ${getHeroRemainingColor(data.budgetStatus)}`}
              >
                {formatBRL(Math.abs(data.remainingCentavos))}
              </div>
            </div>
          </button>

          {/* Barra de progresso animada em dourado/semântica */}
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/12">
            <motion.div
              className={`h-full rounded-full ${getHeroProgressColor(data.budgetStatus)}`}
              initial={false}
              animate={{ width: `${pctUsed}%` }}
              transition={{ type: 'spring', stiffness: 220, damping: 28 }}
            />
          </div>

          {/* Alerta discreto se a projeção estourar */}
          <AnimatePresence initial={false}>
            {projectedOver && !projectionExpanded && (
              <motion.button
                type="button"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                onClick={() => setProjectionExpanded(true)}
                className="mt-2.5 flex w-full items-center justify-between rounded-xl bg-[#E5A037]/18 px-3 py-1.5 text-xs font-medium text-[#F7CA79]"
              >
                <span>
                  Com pendentes, previsão vai a {formatBRL(data.projectedTotalCentavos)}
                </span>
                <ChevronDown size={14} />
              </motion.button>
            )}
          </AnimatePresence>

          {/* Painel expandido suave: projeção no caixa + toggle Tela acesa */}
          <AnimatePresence initial={false}>
            {projectionExpanded && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="overflow-hidden"
              >
                <div className="mt-3 rounded-2xl border border-white/10 bg-black/20 p-3 text-xs space-y-1.5 tabular-nums text-[var(--ink-sobre-escuro)]/85">
                  <div className="flex justify-between">
                    <span className="text-[var(--ink-sobre-escuro)]/65">No carrinho</span>
                    <span className="font-medium">{formatBRL(data.inCartCentavos)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--ink-sobre-escuro)]/65">
                      Pendentes estimados
                    </span>
                    <span className="font-medium">
                      {formatBRL(data.pendingEstimatedCentavos)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-white/10 pt-1.5 font-semibold">
                    <span>Projeção no caixa</span>
                    <span className={getHeroRemainingColor(data.projectedStatus)}>
                      {formatBRL(data.projectedTotalCentavos)}
                    </span>
                  </div>
                  {data.pendingWithoutEstimateCount > 0 && (
                    <div className="text-[11px] text-[var(--ink-sobre-escuro)]/60">
                      + {data.pendingWithoutEstimateCount}{' '}
                      {data.pendingWithoutEstimateCount === 1
                        ? 'item sem preço estimado'
                        : 'itens sem preço estimado'}
                    </div>
                  )}

                  {wakeLock.isSupported && (
                    <div className="flex items-center justify-between border-t border-white/10 pt-2">
                      <span className="flex items-center gap-1.5 text-[var(--ink-sobre-escuro)]/80">
                        <Sun size={14} className="text-[var(--gold-bright)]" />
                        Manter tela acesa no mercado
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={wakeLock.isActive}
                        onClick={() => void wakeLock.toggle()}
                        className={`relative h-7 w-12 rounded-full transition-colors ${
                          wakeLock.isActive ? 'bg-[var(--gold)]' : 'bg-white/20'
                        }`}
                      >
                        <motion.span
                          layout
                          transition={{ type: 'spring', stiffness: 500, damping: 32 }}
                          className={`block h-5 w-5 rounded-full bg-[var(--ink-sobre-escuro)] shadow-sm ${
                            wakeLock.isActive ? 'ml-6' : 'ml-1'
                          }`}
                        />
                      </button>
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </header>
      </div>

      <div className="px-4 pt-2 space-y-3.5">
        {/* Banner gentil de Rebalanceamento quando alguma categoria estoura > 100% */}
        <AnimatePresence>
          {overBudgetCategories.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="flex items-center justify-between gap-2.5 rounded-2xl border border-[var(--status-estouro)]/25 bg-[var(--status-estouro-bg)] px-3.5 py-2.5 shadow-warm-sm"
            >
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
                    <span> (+{overBudgetCategories.length - 1})</span>
                  )}
                </div>
              </div>
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={() => {
                  const first = overBudgetCategories[0]!;
                  setRebalanceTarget({
                    categoryId: first.categoryId,
                    neededCentavos: first.overByCentavos,
                  });
                }}
                className="flex min-h-9 shrink-0 items-center gap-1 rounded-xl bg-[var(--status-estouro)] px-3 text-xs font-semibold text-white"
              >
                <Scale size={13} />
                <span>Ajustar</span>
              </motion.button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* LINHA ÚNICA E LIMPA DE AÇÕES: Colar lista · ✦ IA · Filtrar · Buscar */}
        <div className="flex items-center gap-1.5">
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={() => setPasteModalOpen(true)}
            className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-2xl border border-[var(--gold)]/35 bg-[var(--gold-soft)] px-3 text-sm font-semibold text-[var(--espresso)] shadow-warm-sm"
          >
            <ClipboardList size={15} className="text-[var(--gold)]" />
            <span>Colar lista</span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.95 }}
            onClick={() => onOpenAi('photo')}
            aria-label="Assistente IA (foto de lista ou pedido)"
            className="flex min-h-11 shrink-0 items-center gap-1 rounded-2xl border border-[var(--gold)]/45 bg-[var(--surface-folha)] px-2.5 text-sm font-semibold text-[var(--espresso)] shadow-warm-sm"
          >
            <Sparkles size={14} className="text-[var(--gold)]" />
            <span>IA</span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={() => setFilterDrawerOpen(true)}
            className={`flex min-h-11 min-w-0 flex-1 items-center justify-between gap-1.5 rounded-2xl border px-3.5 text-sm font-medium shadow-warm-sm transition-colors ${
              selectedCategory === 'all'
                ? 'border-[var(--border-etiqueta)] bg-[var(--surface-folha)] text-[var(--ink-cupom)]'
                : 'border-[var(--gold)] bg-[var(--espresso)] text-[var(--ink-sobre-escuro)]'
            }`}
          >
            <span className="flex min-w-0 items-center gap-1.5">
              <SlidersHorizontal
                size={15}
                className={
                  selectedCategory === 'all'
                    ? 'shrink-0 text-[var(--gold)]'
                    : 'shrink-0 text-[var(--gold-bright)]'
                }
              />
              <span className="truncate">
                {selectedCategory === 'all'
                  ? 'Todas'
                  : CATEGORY_MAP[selectedCategory].shortName}
              </span>
            </span>
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                selectedCategory === 'all'
                  ? 'bg-[var(--surface-secundaria)] text-[var(--ink-apoio)]'
                  : 'bg-[var(--gold)]/25 text-[var(--gold-bright)]'
              }`}
            >
              {selectedCategory === 'all'
                ? data.pendingCount
                : categoryStats[selectedCategory].pendingCount}
            </span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.93 }}
            onClick={() => {
              setSearchOpen((open) => {
                if (open) setSearchQuery('');
                return !open;
              });
            }}
            aria-label={searchOpen ? 'Fechar busca' : 'Buscar item'}
            aria-expanded={searchOpen}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border shadow-warm-sm transition-colors ${
              searchOpen || searchQuery
                ? 'border-[var(--espresso)] bg-[var(--espresso)] text-[var(--gold-bright)]'
                : 'border-[var(--border-etiqueta)] bg-[var(--surface-folha)] text-[var(--ink-cupom)]'
            }`}
          >
            {searchOpen ? <X size={18} /> : <Search size={18} />}
          </motion.button>
        </div>

        {/* Campo de busca expansível sob demanda */}
        <AnimatePresence initial={false}>
          {searchOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0, y: -4 }}
              animate={{ opacity: 1, height: 'auto', y: 0 }}
              exit={{ opacity: 0, height: 0, y: -4 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden"
            >
              <div className="relative">
                <Search
                  size={16}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--gold)]"
                />
                <input
                  type="search"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar produto na lista..."
                  className="min-h-12 w-full rounded-2xl border border-[var(--gold)]/45 bg-[var(--surface-folha)] pl-10 pr-10 text-sm text-[var(--ink-cupom)] placeholder:text-[var(--ink-apoio)] shadow-warm-sm focus:border-[var(--gold)] focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Limpar busca"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[var(--ink-apoio)] hover:bg-[var(--surface-secundaria)]"
                  >
                    <X size={15} />
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Resumo da categoria filtrada (quando um filtro está ativo) */}
        <AnimatePresence initial={false}>
          {selectedCategory !== 'all' && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              className="flex items-center justify-between rounded-2xl border border-[var(--gold)]/30 bg-[var(--surface-folha)] px-3.5 py-2.5 text-xs tabular-nums shadow-warm-sm"
            >
              <div className="flex items-center gap-2 min-w-0">
                <CategoryIcon categoryId={selectedCategory} size={15} />
                <span className="truncate font-semibold text-[var(--ink-cupom)]">
                  {CATEGORY_MAP[selectedCategory].name}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className={getStatusTextColor(categoryStats[selectedCategory].status)}>
                  <span className="font-bold">
                    {formatBRL(categoryStats[selectedCategory].inCartCentavos)}
                  </span>{' '}
                  <span className="text-[var(--ink-apoio)]">
                    de {formatBRL(categoryStats[selectedCategory].allocatedCentavos)}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedCategory('all')}
                  aria-label="Limpar filtro de categoria"
                  className="rounded-lg p-1 text-[var(--ink-apoio)] hover:bg-[var(--surface-secundaria)]"
                >
                  <X size={14} />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Estado vazio */}
        {items.length === 0 && (
          <div className="rounded-3xl border border-dashed border-[var(--border-etiqueta)] bg-[var(--surface-folha)] px-5 py-9 text-center space-y-3 shadow-warm-sm">
            <p className="font-display text-lg font-bold text-[var(--ink-cupom)]">
              Sua cesta está pronta para começar
            </p>
            <p className="text-sm text-[var(--ink-apoio)]">
              Cole a lista do WhatsApp de uma vez ou adicione o primeiro produto no
              corredor.
            </p>
            <div className="flex justify-center gap-2.5 pt-2">
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => setPasteModalOpen(true)}
                className="min-h-12 rounded-2xl bg-[var(--espresso)] px-4 text-sm font-semibold text-[var(--ink-sobre-escuro)] shadow-warm-sm"
              >
                Colar lista
              </motion.button>
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => setSheetState({ open: true, item: null })}
                className="min-h-12 rounded-2xl border border-[var(--gold)]/45 bg-[var(--gold-soft)] px-4 text-sm font-semibold text-[var(--espresso)]"
              >
                + Novo item
              </motion.button>
            </div>
          </div>
        )}

        {/* Busca sem resultados */}
        {items.length > 0 && filteredItems.length === 0 && (
          <div className="rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] px-4 py-7 text-center space-y-2 shadow-warm-sm">
            <p className="text-sm font-medium text-[var(--ink-cupom)]">
              Nenhum item encontrado com esse filtro.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('all');
                setSearchQuery('');
              }}
              className="text-xs font-semibold text-[var(--gold)] underline underline-offset-2"
            >
              Mostrar todos os itens
            </button>
          </div>
        )}

        {/* LISTA 1: Falta pegar (pending) */}
        {pendingItems.length > 0 && (
          <section className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <h2 className="font-display text-sm font-bold text-[var(--ink-apoio)]">
                Falta pegar ({pendingItems.length})
              </h2>
            </div>

            <ul className="space-y-2">
              <AnimatePresence initial={false}>
                {pendingItems.map((item) => (
                  <motion.li
                    key={item.id}
                    layout
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    whileTap={{ scale: 0.985 }}
                    className="flex items-center gap-2.5 rounded-2xl border border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] px-3 py-2.5 shadow-warm-sm"
                  >
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.86 }}
                      aria-label={`Marcar ${item.name} no carrinho`}
                      onClick={() => {
                        if (item.totalCentavos > 0) {
                          void toggleItemInCart(item.id);
                        } else {
                          setSheetState({ open: true, item });
                        }
                      }}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-[var(--check-pending-border)] bg-[var(--bg-gondola)]/70 text-transparent transition-colors hover:border-[var(--check-done-bg)] hover:bg-[var(--surface-secundaria)]/60"
                    >
                      <Check size={18} strokeWidth={2.6} />
                    </motion.button>

                    <button
                      type="button"
                      onClick={() => setSheetState({ open: true, item })}
                      className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2 text-left"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="truncate font-medium text-[var(--ink-cupom)]">
                          {item.name}
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-[var(--ink-apoio)]">
                          <span className="tabular-nums">{formatItemMeasure(item)}</span>
                          <span className="rounded-md bg-[var(--surface-secundaria)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--ink-apoio)]">
                            {CATEGORY_MAP[item.categoryId].shortName}
                          </span>
                        </div>
                      </div>

                      <div className="shrink-0 text-right tabular-nums">
                        {item.totalCentavos > 0 ? (
                          <div className="text-sm font-bold text-[var(--ink-cupom)]">
                            {formatBRL(item.totalCentavos)}
                          </div>
                        ) : (
                          <span className="inline-flex items-center rounded-xl bg-[var(--gold-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--espresso)]">
                            + Preço
                          </span>
                        )}
                      </div>
                    </button>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          </section>
        )}

        {/* LISTA 2: No carrinho (in_cart, recolhível) */}
        {inCartItems.length > 0 && (
          <section className="space-y-2 pt-1">
            <button
              type="button"
              onClick={() => setInCartCollapsed((c) => !c)}
              className="flex min-h-10 w-full items-center justify-between px-1 font-display text-sm font-bold text-[var(--check-badge-ink)]"
            >
              <span className="inline-flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--gold)]/35 bg-[var(--check-badge-bg)] px-2.5 py-0.5 text-xs font-bold text-[var(--check-badge-ink)]">
                  <Check size={13} strokeWidth={2.8} className="text-[var(--gold)]" />
                  <span>No carrinho</span>
                </span>
                <span className="text-xs font-semibold tabular-nums text-[var(--ink-apoio)]">
                  ({inCartItems.length})
                </span>
              </span>
              <motion.span
                animate={{ rotate: inCartCollapsed ? 0 : 180 }}
                transition={{ duration: 0.18 }}
                className="text-[var(--ink-apoio)]"
              >
                <ChevronDown size={16} />
              </motion.span>
            </button>

            <AnimatePresence initial={false}>
              {!inCartCollapsed && (
                <motion.ul
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-2 overflow-hidden"
                >
                  <AnimatePresence initial={false}>
                    {inCartItems.map((item) => (
                      <motion.li
                        key={item.id}
                        layout
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.96 }}
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        whileTap={{ scale: 0.985 }}
                        className="flex items-center gap-2.5 rounded-2xl border border-[var(--border-etiqueta)]/80 bg-[var(--check-badge-bg)]/45 px-3 py-2.5"
                      >
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.86 }}
                          aria-label={`Remover ${item.name} do carrinho`}
                          onClick={() => void toggleItemInCart(item.id)}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--check-done-bg)] text-[var(--check-done-ink)] ring-1 ring-[var(--gold)]/35 shadow-warm-sm active:bg-[var(--espresso)]"
                        >
                          <Check size={18} strokeWidth={2.6} />
                        </motion.button>

                        <button
                          type="button"
                          onClick={() => setSheetState({ open: true, item })}
                          className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2 text-left"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="truncate font-medium text-[var(--ink-apoio)] line-through decoration-[var(--ink-apoio)]/60">
                              {item.name}
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-[var(--ink-apoio)]">
                              <span className="tabular-nums">
                                {formatItemMeasure(item)}
                              </span>
                              <span className="rounded-md bg-[var(--surface-secundaria)]/80 px-1.5 py-0.5 text-[11px]">
                                {CATEGORY_MAP[item.categoryId].shortName}
                              </span>
                            </div>
                          </div>

                          <div className="shrink-0 font-bold tabular-nums text-[var(--ink-cupom)]">
                            {formatBRL(item.totalCentavos)}
                          </div>
                        </button>
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </motion.ul>
              )}
            </AnimatePresence>
          </section>
        )}

        {/* LISTA 3: Deixei pra depois (skipped) */}
        {skippedItems.length > 0 && (
          <section className="space-y-2 pt-1">
            <button
              type="button"
              onClick={() => setSkippedCollapsed((c) => !c)}
              className="flex min-h-10 w-full items-center justify-between px-1 font-display text-sm font-bold text-[var(--ink-apoio)]"
            >
              <span>Deixei pra depois ({skippedItems.length})</span>
              <motion.span
                animate={{ rotate: skippedCollapsed ? 0 : 180 }}
                transition={{ duration: 0.18 }}
              >
                <ChevronDown size={16} />
              </motion.span>
            </button>

            <AnimatePresence initial={false}>
              {!skippedCollapsed && (
                <motion.ul
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="space-y-2 overflow-hidden"
                >
                  {skippedItems.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-etiqueta)]/70 bg-[var(--surface-folha)]/70 px-4 py-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => setSheetState({ open: true, item })}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="truncate text-sm text-[var(--ink-apoio)]">
                          {item.name}
                        </div>
                        <div className="text-xs text-[var(--ink-apoio)]/80">
                          {CATEGORY_MAP[item.categoryId].shortName}
                        </div>
                      </button>
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.95 }}
                        onClick={() => void updateItem(item.id, { status: 'pending' })}
                        className="min-h-9 shrink-0 rounded-xl border border-[var(--gold)]/40 bg-[var(--gold-soft)] px-3 text-xs font-semibold text-[var(--espresso)]"
                      >
                        Voltar à lista
                      </motion.button>
                    </li>
                  ))}
                </motion.ul>
              )}
            </AnimatePresence>
          </section>
        )}
      </div>

      {/* Botão flutuante "+ Novo item" em Espresso & Dourado */}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.2rem+var(--safe-bottom))] z-30 mx-auto flex max-w-[430px] justify-end px-4">
        <motion.button
          type="button"
          whileTap={{ scale: 0.93 }}
          onClick={() => setSheetState({ open: true, item: null })}
          className="pointer-events-auto flex min-h-13 items-center gap-2 rounded-full border border-[var(--gold)]/40 bg-[var(--espresso)] px-5 font-semibold text-[var(--ink-sobre-escuro)] shadow-warm-hero active:bg-[var(--espresso-soft)]"
        >
          <Plus size={20} className="text-[var(--gold-bright)]" />
          <span>Novo item</span>
        </motion.button>
      </div>

      {/* Drawer animado de Filtro de Categorias */}
      <AnimatePresence>
        {filterDrawerOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 flex items-end justify-center bg-[#1C110B]/55 backdrop-blur-[2px]"
            onClick={(e) => {
              if (e.target === e.currentTarget) setFilterDrawerOpen(false);
            }}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Filtrar por categoria"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 32 }}
              className="w-full max-w-[430px] max-h-[82dvh] overflow-y-auto rounded-t-3xl border-t border-[var(--border-etiqueta)] bg-[var(--surface-folha)] px-4 pt-3 pb-[calc(1.25rem+var(--safe-bottom))] shadow-warm-hero"
            >
              <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[var(--border-etiqueta)]" />

              <div className="flex items-center justify-between pb-3">
                <h2 className="font-display text-lg font-bold text-[var(--ink-cupom)]">
                  Filtrar por corredor
                </h2>
                <button
                  type="button"
                  onClick={() => setFilterDrawerOpen(false)}
                  aria-label="Fechar filtro"
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--ink-apoio)] hover:bg-[var(--surface-secundaria)]"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="space-y-2">
                {/* Opção Todas */}
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  onClick={() => {
                    setSelectedCategory('all');
                    setFilterDrawerOpen(false);
                  }}
                  className={`flex min-h-12 w-full items-center justify-between rounded-2xl border px-3.5 text-sm font-semibold transition-colors ${
                    selectedCategory === 'all'
                      ? 'border-[var(--espresso)] bg-[var(--espresso)] text-[var(--ink-sobre-escuro)]'
                      : 'border-[var(--border-etiqueta)] bg-[var(--bg-gondola)]/60 text-[var(--ink-cupom)]'
                  }`}
                >
                  <span>Todas as categorias</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs tabular-nums ${
                      selectedCategory === 'all'
                        ? 'bg-[var(--gold)]/25 text-[var(--gold-bright)]'
                        : 'bg-[var(--surface-folha)] text-[var(--ink-apoio)]'
                    }`}
                  >
                    {data.pendingCount} pendentes
                  </span>
                </motion.button>

                {/* Categorias com itens na lista */}
                {categoriesForFilter.withItems.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <p className="px-1 text-xs font-medium text-[var(--ink-apoio)]">
                      Com itens nesta compra
                    </p>
                    <div className="grid grid-cols-1 gap-1.5">
                      {categoriesForFilter.withItems.map((cat) => {
                        const stat = categoryStats[cat.id];
                        const selected = selectedCategory === cat.id;
                        const dotColor =
                          stat.status === 'over'
                            ? 'bg-[var(--status-estouro)]'
                            : stat.status === 'warning' || stat.status === 'critical'
                              ? 'bg-[var(--status-atencao)]'
                              : 'bg-[var(--status-saudavel)]';
                        return (
                          <motion.button
                            key={cat.id}
                            type="button"
                            whileTap={{ scale: 0.98 }}
                            onClick={() => {
                              setSelectedCategory(cat.id);
                              setFilterDrawerOpen(false);
                            }}
                            className={`flex min-h-12 items-center justify-between rounded-2xl border px-3.5 text-sm transition-colors ${
                              selected
                                ? 'border-[var(--gold)] bg-[var(--espresso)] text-[var(--ink-sobre-escuro)]'
                                : 'border-[var(--border-etiqueta)] bg-[var(--surface-folha)] text-[var(--ink-cupom)]'
                            }`}
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <span className={`h-2 w-2 shrink-0 rounded-full ${dotColor}`} />
                              <CategoryIcon categoryId={cat.id} size={16} />
                              <span className="truncate font-medium">{cat.name}</span>
                            </span>
                            <span
                              className={`shrink-0 text-xs tabular-nums ${
                                selected
                                  ? 'text-[var(--gold-bright)] font-semibold'
                                  : 'text-[var(--ink-apoio)]'
                              }`}
                            >
                              {stat.pendingCount} pend. · {formatBRL(stat.inCartCentavos)}
                            </span>
                          </motion.button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Categorias sem itens ainda */}
                {categoriesForFilter.empty.length > 0 && (
                  <div className="space-y-1.5 pt-2">
                    <p className="px-1 text-xs font-medium text-[var(--ink-apoio)]">
                      Outros corredores
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {categoriesForFilter.empty.map((cat) => {
                        const selected = selectedCategory === cat.id;
                        return (
                          <motion.button
                            key={cat.id}
                            type="button"
                            whileTap={{ scale: 0.97 }}
                            onClick={() => {
                              setSelectedCategory(cat.id);
                              setFilterDrawerOpen(false);
                            }}
                            className={`flex min-h-11 items-center gap-2 rounded-2xl border px-3 text-xs font-medium transition-colors ${
                              selected
                                ? 'border-[var(--gold)] bg-[var(--espresso)] text-[var(--ink-sobre-escuro)]'
                                : 'border-[var(--border-etiqueta)] bg-[var(--bg-gondola)]/55 text-[var(--ink-apoio)]'
                            }`}
                          >
                            <CategoryIcon categoryId={cat.id} size={14} />
                            <span className="truncate">{cat.shortName}</span>
                          </motion.button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bottom-Sheet de Lançamento Rápido */}
      <AnimatePresence>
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
      </AnimatePresence>

      {/* Modal de Colar Lista */}
      <AnimatePresence>
        {pasteModalOpen && (
          <PasteListModal
            sessionId={activeSession.id}
            existingItems={items}
            categoryHistoryMap={data.categoryHistoryMap}
            learnedCategoriesMap={data.learnedCategoriesMap}
            onClose={() => setPasteModalOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* Sheet de Rebalanceamento */}
      <AnimatePresence>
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
      </AnimatePresence>
    </div>
  );
}
