import { useMemo, useState, type JSX } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarRange,
  Minus,
  Receipt,
  Search,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { CATEGORY_MAP } from '../domain/categories';
import { formatBRL } from '../domain/money';
import {
  formatDeltaBps,
  formatMonthKeyPtBr,
  type ProductPriceComparison,
} from '../domain/priceHistory';
import { usePriceHistory } from '../hooks/usePriceHistory';
import {
  CategoryIcon,
  getCategoryAccentVar,
  getCategoryBgVar,
} from './CategoryIcon';
import {
  AnimatedMoney,
  AnimatedProgressBar,
  EASE_SMOOTH,
  SPRING_BOUNCY,
  SPRING_SNAPPY,
  STAGGER_CONTAINER,
  STAGGER_ITEM,
} from './MotionPrimitives';

export interface HistoryViewProps {
  onGoToRaioX: () => void;
  onGoToPlan: () => void;
}

type ProductFilter = 'all' | 'up' | 'down';

function formatUnitPrice(centavos: number, pricingType: 'unit' | 'weight'): string {
  const base = formatBRL(centavos);
  return pricingType === 'weight' ? `${base}/kg` : base;
}

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function HistoryView({
  onGoToRaioX,
  onGoToPlan,
}: HistoryViewProps): JSX.Element {
  const { monthly, productComparisons, summary, isLoading } = usePriceHistory();
  const [filter, setFilter] = useState<ProductFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Meses exibidos do mais recente para o mais antigo para leitura rápida no celular
  const monthlyNewestFirst = useMemo(() => [...monthly].reverse(), [monthly]);

  const maxBarScaleCentavos = useMemo(() => {
    let maxVal = 1;
    for (const entry of monthly) {
      if (entry.spentCentavos > maxVal) maxVal = entry.spentCentavos;
      if (entry.budgetCentavos > maxVal) maxVal = entry.budgetCentavos;
    }
    return maxVal;
  }, [monthly]);

  const filteredProducts = useMemo(() => {
    const query = normalizeSearch(searchQuery);
    return productComparisons.filter((item) => {
      if (filter === 'up') {
        if (item.deltaCentavos === null || item.deltaCentavos <= 0) return false;
      } else if (filter === 'down') {
        if (item.deltaCentavos === null || item.deltaCentavos >= 0) return false;
      }

      if (!query) return true;
      const catName = normalizeSearch(CATEGORY_MAP[item.categoryId].name);
      const itemName = normalizeSearch(item.displayName);
      return itemName.includes(query) || catName.includes(query);
    });
  }, [productComparisons, filter, searchQuery]);

  const latestMonth = monthly.length > 0 ? monthly[monthly.length - 1]! : null;
  const previousMonth = monthly.length >= 2 ? monthly[monthly.length - 2]! : null;

  const isCompletelyEmpty =
    !isLoading && monthly.length === 0 && productComparisons.length === 0;

  return (
    <div className="px-4 sm:px-6 lg:px-8 pt-5 pb-36 space-y-7">
      {/* Cabeçalho limpo com logo oficial */}
      <header className="flex items-center gap-3.5">
        <img
          src={`${import.meta.env.BASE_URL}logo.png`}
          alt="Feira Certa"
          className="h-11 w-11 shrink-0 rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] object-cover shadow-warm-sm"
        />
        <div className="min-w-0 space-y-0.5">
          <h1 className="font-display text-2xl font-bold tracking-normal text-[var(--ink-cupom)]">
            Histórico &amp; Preços
          </h1>
          <p className="text-sm leading-relaxed text-[var(--ink-apoio)]">
            Evolução das compras e inflação pessoal
          </p>
        </div>
      </header>

      {isLoading ? (
        <div className="space-y-4">
          <div className="h-44 animate-pulse rounded-3xl bg-[var(--surface-secundaria)]/75" />
          <div className="h-28 animate-pulse rounded-3xl bg-[var(--surface-secundaria)]/60" />
        </div>
      ) : isCompletelyEmpty ? (
        /* Estado vazio acolhedor */
        <motion.section
          initial={{ opacity: 0, y: 12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.26, ease: EASE_SMOOTH }}
          className="rounded-3xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] p-6 text-center shadow-warm-sm space-y-5"
        >
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--gold-soft)] text-[var(--gold)] shadow-warm-sm">
            <CalendarRange size={26} />
          </div>

          <div className="space-y-2">
            <h2 className="font-display text-xl font-bold text-[var(--ink-cupom)]">
              Seu histórico começa na primeira compra
            </h2>
            <p className="mx-auto max-w-sm text-sm leading-relaxed text-[var(--ink-apoio)]">
              Ao clicar em <strong className="text-[var(--ink-cupom)]">Encerrar compra</strong> no
              Raio-X, o Feira Certa grava automaticamente os preços pagos para comparar no
              mês seguinte.
            </p>
          </div>

          <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:justify-center">
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              transition={SPRING_SNAPPY}
              onClick={onGoToRaioX}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-[var(--espresso)] border border-[var(--gold)]/25 px-6 font-semibold text-[var(--ink-sobre-escuro)] shadow-warm-md"
            >
              <Receipt size={18} className="text-[var(--gold-bright)]" />
              <span>Ver Raio-X atual</span>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              transition={SPRING_SNAPPY}
              onClick={onGoToPlan}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] px-5 font-semibold text-[var(--ink-cupom)]"
            >
              <span>Planejar compra</span>
            </motion.button>
          </div>
        </motion.section>
      ) : (
        <div className="space-y-7 md:grid md:grid-cols-12 md:gap-7 md:items-start md:space-y-0">
          {/* BLOCO 1 — EVOLUÇÃO DAS COMPRAS (MÊS A MÊS) */}
          <section className="space-y-4 md:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-[var(--ink-cupom)]">
                Evolução das Compras
              </h2>
              {monthly.length > 0 && (
                <span className="rounded-full bg-[var(--surface-secundaria)] px-3 py-1 text-xs font-semibold text-[var(--ink-apoio)] tabular-nums">
                  {monthly.length} {monthly.length === 1 ? 'compra' : 'compras'}
                </span>
              )}
            </div>

            {/* Cartão-resumo Hero Espresso + Dourado */}
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.28, ease: EASE_SMOOTH }}
              className="hero-espresso rounded-3xl border border-[var(--gold)]/25 p-5 shadow-warm-hero space-y-4"
            >
              {latestMonth && previousMonth ? (
                <>
                  <div className="flex items-start justify-between gap-3.5">
                    <div className="space-y-1">
                      <div className="text-xs font-medium text-[var(--ink-sobre-escuro)]/70">
                        Última compra · {formatMonthKeyPtBr(latestMonth.monthKey)}
                      </div>
                      <div className="font-display text-3xl font-bold tabular-nums text-[var(--ink-sobre-escuro)]">
                        <AnimatedMoney centavos={latestMonth.spentCentavos} />
                      </div>
                    </div>

                    <div className="text-right space-y-1 tabular-nums">
                      <div className="text-xs font-medium text-[var(--ink-sobre-escuro)]/70">
                        Compra anterior
                      </div>
                      <div className="font-display text-lg font-semibold text-[var(--gold-bright)]">
                        <AnimatedMoney centavos={previousMonth.spentCentavos} />
                      </div>
                    </div>
                  </div>

                  {/* Badge de variação + frase humana */}
                  <div className="flex flex-wrap items-center gap-2.5">
                    {latestMonth.deltaFromPrevBps !== null && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold tabular-nums ${
                          latestMonth.deltaFromPrevBps > 0
                            ? 'bg-[var(--market-orange)]/25 text-[var(--market-orange-bright)]'
                            : latestMonth.deltaFromPrevBps < 0
                              ? 'bg-[var(--market-green)]/25 text-[var(--market-green-bright)]'
                              : 'bg-[var(--ink-sobre-escuro)]/15 text-[var(--ink-sobre-escuro)]'
                        }`}
                      >
                        {latestMonth.deltaFromPrevBps > 0 ? (
                          <ArrowUpRight size={14} />
                        ) : latestMonth.deltaFromPrevBps < 0 ? (
                          <ArrowDownRight size={14} />
                        ) : (
                          <Minus size={14} />
                        )}
                        {formatDeltaBps(latestMonth.deltaFromPrevBps)}
                      </span>
                    )}

                    <p className="text-sm leading-relaxed text-[var(--ink-sobre-escuro)]/90 tabular-nums">
                      {latestMonth.deltaFromPrevCentavos === null ||
                      latestMonth.deltaFromPrevCentavos === 0 ? (
                        <>
                          Mesmo valor gasto que em{' '}
                          {formatMonthKeyPtBr(previousMonth.monthKey)}.
                        </>
                      ) : latestMonth.deltaFromPrevCentavos < 0 ? (
                        <>
                          Economia de{' '}
                          <AnimatedMoney
                            centavos={Math.abs(latestMonth.deltaFromPrevCentavos)}
                            className="font-semibold text-[var(--market-green-bright)]"
                          />{' '}
                          em relação a {formatMonthKeyPtBr(previousMonth.monthKey)}.
                        </>
                      ) : (
                        <>
                          <AnimatedMoney
                            centavos={latestMonth.deltaFromPrevCentavos}
                            className="font-semibold text-[var(--market-orange-bright)]"
                          />{' '}
                          a mais que em {formatMonthKeyPtBr(previousMonth.monthKey)}.
                        </>
                      )}
                    </p>
                  </div>
                </>
              ) : latestMonth ? (
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3.5">
                    <div className="space-y-1">
                      <div className="text-xs font-medium text-[var(--ink-sobre-escuro)]/70">
                        Primeira compra · {formatMonthKeyPtBr(latestMonth.monthKey)}
                      </div>
                      <div className="font-display text-3xl font-bold tabular-nums text-[var(--ink-sobre-escuro)]">
                        <AnimatedMoney centavos={latestMonth.spentCentavos} />
                      </div>
                    </div>
                    <span className="rounded-full border border-[var(--gold-bright)]/35 bg-[var(--gold-bright)]/15 px-3 py-1 text-xs font-semibold text-[var(--gold-bright)]">
                      Base criada
                    </span>
                  </div>
                  <p className="text-sm leading-relaxed text-[var(--ink-sobre-escuro)]/85">
                    Excelente começo! Quando você encerrar a próxima compra no Raio-X, a
                    comparação mês a mês aparece aqui automaticamente.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="text-sm font-semibold text-[var(--gold-bright)]">
                    Nenhuma compra encerrada ainda
                  </div>
                  <p className="text-sm leading-relaxed text-[var(--ink-sobre-escuro)]/85">
                    Encerre sua compra no Raio-X para acompanhar a evolução mês a mês.
                  </p>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.95 }}
                    transition={SPRING_SNAPPY}
                    onClick={onGoToRaioX}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[var(--gold)] px-4 text-xs font-bold text-[var(--espresso)]"
                  >
                    <span>Ver Raio-X atual</span>
                    <ArrowRight size={14} />
                  </motion.button>
                </div>
              )}
            </motion.div>

            {/* Lista espaçada de barras animadas mês a mês */}
            {monthlyNewestFirst.length > 0 && (
              <div className="space-y-3.5">
                {monthlyNewestFirst.map((entry, idx) => {
                  const spentRatio =
                    entry.spentCentavos > 0
                      ? Math.min(1, Math.max(0.06, entry.spentCentavos / maxBarScaleCentavos))
                      : 0;
                  const isOverBudget =
                    entry.budgetCentavos > 0 &&
                    entry.spentCentavos > entry.budgetCentavos;

                  return (
                    <motion.div
                      key={entry.sessionId}
                      initial={{ opacity: 0, y: 10, scale: 0.985 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{
                        duration: 0.24,
                        delay: Math.min(idx * 0.045, 0.24),
                        ease: EASE_SMOOTH,
                      }}
                      className="rounded-3xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] p-5 shadow-warm-sm space-y-3.5"
                    >
                      <div className="flex items-start justify-between gap-3.5">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-full bg-[var(--surface-secundaria)] px-2.5 py-0.5 text-xs font-semibold text-[var(--ink-apoio)]">
                              {formatMonthKeyPtBr(entry.monthKey)}
                            </span>
                            <span className="inline-flex items-center gap-1 text-xs text-[var(--ink-apoio)]">
                              <Users size={13} />
                              {entry.householdSize}{' '}
                              {entry.householdSize === 1 ? 'pessoa' : 'pessoas'}
                            </span>
                          </div>
                          <h3 className="truncate font-display text-base font-bold text-[var(--ink-cupom)]">
                            {entry.title}
                          </h3>
                        </div>

                        {entry.deltaFromPrevBps !== null ? (
                          <span
                            className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold tabular-nums ${
                              entry.deltaFromPrevBps > 0
                                ? 'bg-[var(--market-orange-soft)] text-[var(--market-orange-ink)]'
                                : entry.deltaFromPrevBps < 0
                                  ? 'bg-[var(--market-green-soft)] text-[var(--market-green-ink)]'
                                  : 'bg-[var(--surface-secundaria)] text-[var(--ink-apoio)]'
                            }`}
                          >
                            {entry.deltaFromPrevBps > 0 ? (
                              <TrendingUp size={13} />
                            ) : entry.deltaFromPrevBps < 0 ? (
                              <TrendingDown size={13} />
                            ) : null}
                            {formatDeltaBps(entry.deltaFromPrevBps)}
                          </span>
                        ) : (
                          <span className="shrink-0 rounded-full bg-[var(--surface-secundaria)] px-2.5 py-1 text-xs font-semibold text-[var(--ink-apoio)]">
                            1ª compra
                          </span>
                        )}
                      </div>

                      {/* Barra animada GPU scaleX */}
                      <div className="space-y-2">
                        <AnimatedProgressBar
                          ratio={spentRatio}
                          colorClass={
                            isOverBudget
                              ? 'bg-[var(--market-orange)]'
                              : 'bg-gradient-to-r from-[var(--market-green)] to-[var(--market-green-bright)]'
                          }
                          trackClass="bg-[var(--surface-secundaria)]"
                          heightClass="h-3"
                          delay={Math.min(idx * 0.05, 0.25)}
                        />

                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                          <span className="font-bold text-[var(--ink-cupom)]">
                            Gasto: <AnimatedMoney centavos={entry.spentCentavos} />
                          </span>
                          <span
                            className={
                              isOverBudget
                                ? 'font-semibold text-[var(--status-estouro)]'
                                : 'text-[var(--ink-apoio)]'
                            }
                          >
                            Meta: <AnimatedMoney centavos={entry.budgetCentavos} />
                          </span>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </section>

          {/* BLOCO 2 — INFLAÇÃO PESSOAL DOS PRODUTOS */}
          <section className="space-y-4 pt-1 md:pt-0 md:col-span-7">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-[var(--ink-cupom)]">
                Inflação Pessoal dos Produtos
              </h2>
              {summary.trackedProducts > 0 && (
                <span className="rounded-full bg-[var(--surface-secundaria)] px-3 py-1 text-xs font-semibold text-[var(--ink-apoio)] tabular-nums">
                  {summary.trackedProducts}{' '}
                  {summary.trackedProducts === 1 ? 'produto' : 'produtos'}
                </span>
              )}
            </div>

            {/* Mini-resumo em linguagem humana */}
            <div className="rounded-3xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] p-5 shadow-warm-sm space-y-3">
              {summary.repeatedProducts > 0 ? (
                <div className="flex items-start justify-between gap-3.5">
                  <p className="text-sm leading-relaxed text-[var(--ink-cupom)]">
                    Dos{' '}
                    <strong className="font-bold tabular-nums">
                      {summary.repeatedProducts}
                    </strong>{' '}
                    {summary.repeatedProducts === 1
                      ? 'produto repetido'
                      : 'produtos repetidos'}
                    ,{' '}
                    <strong className="font-bold text-[var(--market-orange)] tabular-nums">
                      {summary.wentUpCount}{' '}
                      {summary.wentUpCount === 1 ? 'subiu' : 'subiram'}
                    </strong>{' '}
                    e{' '}
                    <strong className="font-bold text-[var(--market-green)] tabular-nums">
                      {summary.wentDownCount}{' '}
                      {summary.wentDownCount === 1 ? 'baixou' : 'baixaram'}
                    </strong>
                    {summary.stableCount > 0
                      ? ` (${summary.stableCount} ${
                          summary.stableCount === 1 ? 'ficou estável' : 'ficaram estáveis'
                        }).`
                      : '.'}
                  </p>

                  {summary.averageDeltaBps !== null && (
                    <span
                      className={`shrink-0 rounded-2xl px-3 py-1.5 text-xs font-bold tabular-nums ${
                        summary.averageDeltaBps > 0
                          ? 'bg-[var(--market-orange-soft)] text-[var(--market-orange-ink)]'
                          : summary.averageDeltaBps < 0
                            ? 'bg-[var(--market-green-soft)] text-[var(--market-green-ink)]'
                            : 'bg-[var(--surface-secundaria)] text-[var(--ink-apoio)]'
                      }`}
                    >
                      Média {formatDeltaBps(summary.averageDeltaBps)}
                    </span>
                  )}
                </div>
              ) : (
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--gold-soft)] text-[var(--gold)]">
                    <Sparkles size={18} />
                  </div>
                  <p className="text-sm leading-relaxed text-[var(--ink-apoio)]">
                    {summary.trackedProducts > 0
                      ? `Você já tem ${summary.trackedProducts} ${
                          summary.trackedProducts === 1
                            ? 'preço registrado'
                            : 'preços registrados'
                        }. Na próxima compra encerrada, comparamos automaticamente cada item repetido.`
                      : 'Clique em Encerrar compra no Raio-X para gravar os preços dos itens do carrinho e acompanhar a inflação pessoal.'}
                  </p>
                </div>
              )}
            </div>

            {productComparisons.length > 0 && (
              <>
                {/* Chips de filtro com pílula deslizante animada + busca espaçada */}
                <div className="space-y-3.5">
                  <div
                    className="flex flex-wrap items-center gap-2.5"
                    role="tablist"
                    aria-label="Filtrar produtos por variação de preço"
                  >
                    {(
                      [
                        { id: 'all', label: 'Todos', count: productComparisons.length },
                        { id: 'up', label: 'Subiram', count: summary.wentUpCount },
                        { id: 'down', label: 'Baixaram', count: summary.wentDownCount },
                      ] as const
                    ).map((chip) => {
                      const active = filter === chip.id;
                      return (
                        <motion.button
                          key={chip.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          whileTap={{ scale: 0.94 }}
                          transition={SPRING_SNAPPY}
                          onClick={() => setFilter(chip.id)}
                          className={`relative inline-flex min-h-10 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-colors ${
                            active
                              ? 'text-[var(--ink-sobre-escuro)]'
                              : 'border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] text-[var(--ink-apoio)]'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="historyFilterPill"
                              transition={SPRING_BOUNCY}
                              className="absolute inset-0 rounded-full border border-[var(--gold)]/30 bg-[var(--espresso)] shadow-warm-sm"
                            />
                          )}
                          <span className="relative z-10">{chip.label}</span>
                          <span
                            className={`relative z-10 rounded-full px-1.5 py-0.5 text-xs tabular-nums ${
                              active
                                ? chip.id === 'down'
                                  ? 'bg-[var(--market-green)]/25 text-[var(--market-green-bright)]'
                                  : chip.id === 'up'
                                    ? 'bg-[var(--market-orange)]/25 text-[var(--market-orange-bright)]'
                                    : 'bg-[var(--gold-bright)]/20 text-[var(--gold-bright)]'
                                : chip.id === 'down'
                                  ? 'bg-[var(--market-green-soft)] text-[var(--market-green-ink)]'
                                  : chip.id === 'up'
                                    ? 'bg-[var(--market-orange-soft)] text-[var(--market-orange-ink)]'
                                    : 'bg-[var(--surface-secundaria)] text-[var(--ink-apoio)]'
                            }`}
                          >
                            {chip.count}
                          </span>
                        </motion.button>
                      );
                    })}
                  </div>

                  <div className="relative">
                    <Search
                      size={18}
                      className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-[var(--ink-apoio)]"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Buscar produto ou corredor..."
                      aria-label="Buscar produto no histórico"
                      className="min-h-12 w-full rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] py-3 pr-11 pl-11 text-sm text-[var(--ink-cupom)] placeholder:text-[var(--ink-apoio)]/70 shadow-warm-sm focus:border-[var(--gold)] focus:outline-none"
                    />
                    {searchQuery.length > 0 && (
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.9 }}
                        transition={SPRING_SNAPPY}
                        onClick={() => setSearchQuery('')}
                        aria-label="Limpar busca"
                        className="absolute top-1/2 right-3 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-[var(--ink-apoio)] hover:bg-[var(--surface-secundaria)]"
                      >
                        <X size={16} />
                      </motion.button>
                    )}
                  </div>
                </div>

                {/* Cards bem espaçados por produto */}
                {filteredProducts.length === 0 ? (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2, ease: EASE_SMOOTH }}
                    className="rounded-3xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] p-6 text-center text-sm text-[var(--ink-apoio)] shadow-warm-sm"
                  >
                    Nenhum produto encontrado com esse filtro.
                  </motion.div>
                ) : (
                  <motion.div
                    key={filter}
                    variants={STAGGER_CONTAINER}
                    initial="hidden"
                    animate="show"
                    className="space-y-3.5"
                  >
                    {filteredProducts.map((item) => (
                      <ProductPriceCard key={item.normalizedName} item={item} />
                    ))}
                  </motion.div>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function ProductPriceCard({
  item,
}: {
  readonly item: ProductPriceComparison;
}): JSX.Element {
  const category = CATEGORY_MAP[item.categoryId];

  const badge = (() => {
    if (item.previousPriceCentavos === null || item.deltaBps === null) {
      return {
        label: '1º registro',
        className: 'bg-[var(--surface-secundaria)] text-[var(--ink-apoio)]',
      };
    }
    if (item.deltaCentavos !== null && item.deltaCentavos > 0) {
      return {
        label: formatDeltaBps(item.deltaBps),
        className: 'bg-[var(--market-orange-soft)] text-[var(--market-orange-ink)]',
      };
    }
    if (item.deltaCentavos !== null && item.deltaCentavos < 0) {
      return {
        label: formatDeltaBps(item.deltaBps),
        className: 'bg-[var(--market-green-soft)] text-[var(--market-green-ink)]',
      };
    }
    return {
      label: 'Estável',
      className: 'bg-[var(--surface-secundaria)] text-[var(--ink-apoio)]',
    };
  })();

  return (
    <motion.article
      variants={STAGGER_ITEM}
      whileTap={{ scale: 0.985 }}
      className="relative overflow-hidden rounded-3xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] pl-5.5 pr-5 py-5 shadow-warm-sm space-y-3.5"
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 w-[3.5px]"
        style={{ backgroundColor: getCategoryAccentVar(item.categoryId) }}
      />
      <div className="flex items-start justify-between gap-3.5">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
            style={{ backgroundColor: getCategoryBgVar(item.categoryId) }}
          >
            <CategoryIcon categoryId={item.categoryId} size={18} />
          </div>
          <div className="min-w-0">
            <h3 className="truncate font-display text-base font-bold text-[var(--ink-cupom)]">
              {item.displayName}
            </h3>
            <p className="text-xs text-[var(--ink-apoio)]">{category.shortName}</p>
          </div>
        </div>

        <span
          className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold tabular-nums ${badge.className}`}
        >
          {badge.label}
        </span>
      </div>

      {/* Preço anterior -> Preço atual */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[var(--bg-gondola)]/80 px-4 py-3 tabular-nums">
        {item.previousPriceCentavos !== null ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-[var(--ink-apoio)] line-through decoration-[var(--ink-apoio)]/45">
              {formatUnitPrice(item.previousPriceCentavos, item.pricingType)}
            </span>
            <ArrowRight size={14} className="text-[var(--ink-apoio)]" aria-hidden="true" />
            <span className="font-bold text-[var(--ink-cupom)]">
              {formatUnitPrice(item.latestPriceCentavos, item.pricingType)}
            </span>
          </div>
        ) : (
          <div className="text-sm font-bold text-[var(--ink-cupom)]">
            {formatUnitPrice(item.latestPriceCentavos, item.pricingType)}
          </div>
        )}

        {item.occurrences >= 2 && (
          <span className="text-xs text-[var(--ink-apoio)]">
            {item.occurrences} registros
          </span>
        )}
      </div>
    </motion.article>
  );
}
