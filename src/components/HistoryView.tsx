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
import { CategoryIcon } from './CategoryIcon';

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
          className="h-11 w-11 shrink-0 rounded-2xl border border-[#DFCEBA] bg-[#FCF7F0] object-cover shadow-warm-sm"
        />
        <div className="min-w-0 space-y-0.5">
          <h1 className="font-display text-2xl font-bold tracking-normal text-[#24160E]">
            Histórico &amp; Preços
          </h1>
          <p className="text-sm leading-relaxed text-[#6E523F]">
            Evolução das compras e inflação pessoal
          </p>
        </div>
      </header>

      {isLoading ? (
        <div className="space-y-4">
          <div className="h-44 animate-pulse rounded-3xl bg-[#ECE0D1]/75" />
          <div className="h-28 animate-pulse rounded-3xl bg-[#ECE0D1]/60" />
        </div>
      ) : isCompletelyEmpty ? (
        /* Estado vazio acolhedor */
        <section className="rounded-3xl border border-[#DFCEBA] bg-[#FCF7F0] p-6 text-center shadow-warm-sm space-y-5">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#F5E6C8] text-[#C89236] shadow-warm-sm">
            <CalendarRange size={26} />
          </div>

          <div className="space-y-2">
            <h2 className="font-display text-xl font-bold text-[#24160E]">
              Seu histórico começa na primeira compra
            </h2>
            <p className="mx-auto max-w-sm text-sm leading-relaxed text-[#6E523F]">
              Ao clicar em <strong className="text-[#24160E]">Encerrar compra</strong> no
              Raio-X, o Feira Certa grava automaticamente os preços pagos para comparar no
              mês seguinte.
            </p>
          </div>

          <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:justify-center">
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={onGoToRaioX}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-[#2B1B12] px-6 font-semibold text-[#FAF3E8] shadow-warm-md"
            >
              <Receipt size={18} />
              <span>Ver Raio-X atual</span>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={onGoToPlan}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-[#DFCEBA] bg-[#F4EBE0] px-5 font-semibold text-[#2B1B12]"
            >
              <span>Planejar compra</span>
            </motion.button>
          </div>
        </section>
      ) : (
        <div className="space-y-7 md:grid md:grid-cols-12 md:gap-7 md:items-start md:space-y-0">
          {/* BLOCO 1 — EVOLUÇÃO DAS COMPRAS (MÊS A MÊS) */}
          <section className="space-y-4 md:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-[#24160E]">
                Evolução das Compras
              </h2>
              {monthly.length > 0 && (
                <span className="rounded-full bg-[#ECE0D1] px-3 py-1 text-xs font-semibold text-[#6E523F] tabular-nums">
                  {monthly.length} {monthly.length === 1 ? 'compra' : 'compras'}
                </span>
              )}
            </div>

            {/* Cartão-resumo Hero Espresso + Dourado */}
            <div className="hero-espresso rounded-3xl border border-[#E2B35B]/25 p-5 shadow-warm-hero space-y-4">
              {latestMonth && previousMonth ? (
                <>
                  <div className="flex items-start justify-between gap-3.5">
                    <div className="space-y-1">
                      <div className="text-xs font-medium text-[#FAF3E8]/70">
                        Última compra · {formatMonthKeyPtBr(latestMonth.monthKey)}
                      </div>
                      <div className="font-display text-3xl font-bold tabular-nums text-[#FAF3E8]">
                        {formatBRL(latestMonth.spentCentavos)}
                      </div>
                    </div>

                    <div className="text-right space-y-1 tabular-nums">
                      <div className="text-xs font-medium text-[#FAF3E8]/70">
                        Compra anterior
                      </div>
                      <div className="font-display text-lg font-semibold text-[#E2B35B]">
                        {formatBRL(previousMonth.spentCentavos)}
                      </div>
                    </div>
                  </div>

                  {/* Badge de variação + frase humana */}
                  <div className="flex flex-wrap items-center gap-2.5">
                    {latestMonth.deltaFromPrevBps !== null && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold tabular-nums ${
                          latestMonth.deltaFromPrevBps > 0
                            ? 'bg-[#F9E4E2] text-[#A82E26]'
                            : latestMonth.deltaFromPrevBps < 0
                              ? 'bg-[#E4F0E8] text-[#2E6B47]'
                              : 'bg-[#FAF3E8]/15 text-[#FAF3E8]'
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

                    <p className="text-sm leading-relaxed text-[#FAF3E8]/90">
                      {latestMonth.deltaFromPrevCentavos === null ||
                      latestMonth.deltaFromPrevCentavos === 0
                        ? `Mesmo valor gasto que em ${formatMonthKeyPtBr(previousMonth.monthKey)}.`
                        : latestMonth.deltaFromPrevCentavos < 0
                          ? `Economia de ${formatBRL(Math.abs(latestMonth.deltaFromPrevCentavos))} em relação a ${formatMonthKeyPtBr(previousMonth.monthKey)}.`
                          : `${formatBRL(latestMonth.deltaFromPrevCentavos)} a mais que em ${formatMonthKeyPtBr(previousMonth.monthKey)}.`}
                    </p>
                  </div>
                </>
              ) : latestMonth ? (
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3.5">
                    <div className="space-y-1">
                      <div className="text-xs font-medium text-[#FAF3E8]/70">
                        Primeira compra · {formatMonthKeyPtBr(latestMonth.monthKey)}
                      </div>
                      <div className="font-display text-3xl font-bold tabular-nums text-[#FAF3E8]">
                        {formatBRL(latestMonth.spentCentavos)}
                      </div>
                    </div>
                    <span className="rounded-full border border-[#E2B35B]/35 bg-[#E2B35B]/15 px-3 py-1 text-xs font-semibold text-[#E2B35B]">
                      Base criada
                    </span>
                  </div>
                  <p className="text-sm leading-relaxed text-[#FAF3E8]/85">
                    Excelente começo! Quando você encerrar a próxima compra no Raio-X, a
                    comparação mês a mês aparece aqui automaticamente.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="text-sm font-semibold text-[#E2B35B]">
                    Nenhuma compra encerrada ainda
                  </div>
                  <p className="text-sm leading-relaxed text-[#FAF3E8]/85">
                    Encerre sua compra no Raio-X para acompanhar a evolução mês a mês.
                  </p>
                  <button
                    type="button"
                    onClick={onGoToRaioX}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#E2B35B] px-4 text-xs font-bold text-[#2B1B12]"
                  >
                    <span>Ver Raio-X atual</span>
                    <ArrowRight size={14} />
                  </button>
                </div>
              )}
            </div>

            {/* Lista espaçada de barras animadas mês a mês */}
            {monthlyNewestFirst.length > 0 && (
              <div className="space-y-3.5">
                {monthlyNewestFirst.map((entry, idx) => {
                  const spentWidthPct = Math.min(
                    100,
                    Math.max(
                      entry.spentCentavos > 0 ? 6 : 0,
                      Math.round((entry.spentCentavos * 100) / maxBarScaleCentavos),
                    ),
                  );
                  const isOverBudget =
                    entry.budgetCentavos > 0 &&
                    entry.spentCentavos > entry.budgetCentavos;

                  return (
                    <div
                      key={entry.sessionId}
                      className="rounded-3xl border border-[#DFCEBA] bg-[#FCF7F0] p-5 shadow-warm-sm space-y-3.5"
                    >
                      <div className="flex items-start justify-between gap-3.5">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-full bg-[#ECE0D1] px-2.5 py-0.5 text-xs font-semibold text-[#6E523F]">
                              {formatMonthKeyPtBr(entry.monthKey)}
                            </span>
                            <span className="inline-flex items-center gap-1 text-xs text-[#6E523F]">
                              <Users size={13} />
                              {entry.householdSize}{' '}
                              {entry.householdSize === 1 ? 'pessoa' : 'pessoas'}
                            </span>
                          </div>
                          <h3 className="truncate font-display text-base font-bold text-[#24160E]">
                            {entry.title}
                          </h3>
                        </div>

                        {entry.deltaFromPrevBps !== null ? (
                          <span
                            className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold tabular-nums ${
                              entry.deltaFromPrevBps > 0
                                ? 'bg-[#F9E4E2] text-[#A82E26]'
                                : entry.deltaFromPrevBps < 0
                                  ? 'bg-[#E4F0E8] text-[#2E6B47]'
                                  : 'bg-[#ECE0D1] text-[#6E523F]'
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
                          <span className="shrink-0 rounded-full bg-[#ECE0D1] px-2.5 py-1 text-xs font-semibold text-[#6E523F]">
                            1ª compra
                          </span>
                        )}
                      </div>

                      {/* Barra animada */}
                      <div className="space-y-2">
                        <div className="h-3 w-full overflow-hidden rounded-full bg-[#ECE0D1]">
                          <motion.div
                            className={`h-full rounded-full ${
                              isOverBudget
                                ? 'bg-[#A82E26]'
                                : 'bg-gradient-to-r from-[#2B1B12] to-[#C89236]'
                            }`}
                            initial={{ width: 0 }}
                            animate={{ width: `${spentWidthPct}%` }}
                            transition={{
                              duration: 0.55,
                              delay: Math.min(idx * 0.06, 0.24),
                              ease: [0.22, 1, 0.36, 1],
                            }}
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                          <span className="font-bold text-[#24160E]">
                            Gasto: {formatBRL(entry.spentCentavos)}
                          </span>
                          <span
                            className={
                              isOverBudget
                                ? 'font-semibold text-[#A82E26]'
                                : 'text-[#6E523F]'
                            }
                          >
                            Meta: {formatBRL(entry.budgetCentavos)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* BLOCO 2 — INFLAÇÃO PESSOAL DOS PRODUTOS */}
          <section className="space-y-4 pt-1 md:pt-0 md:col-span-7">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-[#24160E]">
                Inflação Pessoal dos Produtos
              </h2>
              {summary.trackedProducts > 0 && (
                <span className="rounded-full bg-[#ECE0D1] px-3 py-1 text-xs font-semibold text-[#6E523F] tabular-nums">
                  {summary.trackedProducts}{' '}
                  {summary.trackedProducts === 1 ? 'produto' : 'produtos'}
                </span>
              )}
            </div>

            {/* Mini-resumo em linguagem humana */}
            <div className="rounded-3xl border border-[#DFCEBA] bg-[#FCF7F0] p-5 shadow-warm-sm space-y-3">
              {summary.repeatedProducts > 0 ? (
                <div className="flex items-start justify-between gap-3.5">
                  <p className="text-sm leading-relaxed text-[#24160E]">
                    Dos{' '}
                    <strong className="font-bold tabular-nums">
                      {summary.repeatedProducts}
                    </strong>{' '}
                    {summary.repeatedProducts === 1
                      ? 'produto repetido'
                      : 'produtos repetidos'}
                    ,{' '}
                    <strong className="font-bold text-[#A82E26] tabular-nums">
                      {summary.wentUpCount}{' '}
                      {summary.wentUpCount === 1 ? 'subiu' : 'subiram'}
                    </strong>{' '}
                    e{' '}
                    <strong className="font-bold text-[#2E6B47] tabular-nums">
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
                          ? 'bg-[#F9E4E2] text-[#A82E26]'
                          : summary.averageDeltaBps < 0
                            ? 'bg-[#E4F0E8] text-[#2E6B47]'
                            : 'bg-[#ECE0D1] text-[#6E523F]'
                      }`}
                    >
                      Média {formatDeltaBps(summary.averageDeltaBps)}
                    </span>
                  )}
                </div>
              ) : (
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F5E6C8] text-[#C89236]">
                    <Sparkles size={18} />
                  </div>
                  <p className="text-sm leading-relaxed text-[#6E523F]">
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
                {/* Chips de filtro limpos + busca espaçada */}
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
                        <button
                          key={chip.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setFilter(chip.id)}
                          className={`inline-flex min-h-10 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-colors ${
                            active
                              ? 'bg-[#2B1B12] text-[#FAF3E8] shadow-warm-sm'
                              : 'border border-[#DFCEBA] bg-[#FCF7F0] text-[#6E523F]'
                          }`}
                        >
                          <span>{chip.label}</span>
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-xs tabular-nums ${
                              active
                                ? 'bg-[#E2B35B]/20 text-[#E2B35B]'
                                : 'bg-[#ECE0D1] text-[#6E523F]'
                            }`}
                          >
                            {chip.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="relative">
                    <Search
                      size={18}
                      className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-[#6E523F]"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Buscar produto ou corredor..."
                      aria-label="Buscar produto no histórico"
                      className="min-h-12 w-full rounded-2xl border border-[#DFCEBA] bg-[#FCF7F0] py-3 pr-11 pl-11 text-sm text-[#24160E] placeholder:text-[#6E523F]/70 shadow-warm-sm focus:border-[#C89236] focus:outline-none"
                    />
                    {searchQuery.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Limpar busca"
                        className="absolute top-1/2 right-3 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-[#6E523F] hover:bg-[#ECE0D1]"
                      >
                        <X size={16} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Cards bem espaçados por produto */}
                {filteredProducts.length === 0 ? (
                  <div className="rounded-3xl border border-[#DFCEBA] bg-[#FCF7F0] p-6 text-center text-sm text-[#6E523F] shadow-warm-sm">
                    Nenhum produto encontrado com esse filtro.
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    {filteredProducts.map((item) => (
                      <ProductPriceCard key={item.normalizedName} item={item} />
                    ))}
                  </div>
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
        className: 'bg-[#ECE0D1] text-[#6E523F]',
      };
    }
    if (item.deltaCentavos !== null && item.deltaCentavos > 0) {
      return {
        label: formatDeltaBps(item.deltaBps),
        className: 'bg-[#F9E4E2] text-[#A82E26]',
      };
    }
    if (item.deltaCentavos !== null && item.deltaCentavos < 0) {
      return {
        label: formatDeltaBps(item.deltaBps),
        className: 'bg-[#E4F0E8] text-[#2E6B47]',
      };
    }
    return {
      label: 'Estável',
      className: 'bg-[#ECE0D1] text-[#6E523F]',
    };
  })();

  return (
    <article className="rounded-3xl border border-[#DFCEBA] bg-[#FCF7F0] p-5 shadow-warm-sm space-y-3.5">
      <div className="flex items-start justify-between gap-3.5">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
            style={{ backgroundColor: category.bgColor }}
          >
            <CategoryIcon categoryId={item.categoryId} size={18} />
          </div>
          <div className="min-w-0">
            <h3 className="truncate font-display text-base font-bold text-[#24160E]">
              {item.displayName}
            </h3>
            <p className="text-xs text-[#6E523F]">{category.shortName}</p>
          </div>
        </div>

        <span
          className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold tabular-nums ${badge.className}`}
        >
          {badge.label}
        </span>
      </div>

      {/* Preço anterior -> Preço atual */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#F4EBE0]/80 px-4 py-3 tabular-nums">
        {item.previousPriceCentavos !== null ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-[#6E523F] line-through decoration-[#6E523F]/45">
              {formatUnitPrice(item.previousPriceCentavos, item.pricingType)}
            </span>
            <ArrowRight size={14} className="text-[#6E523F]" aria-hidden="true" />
            <span className="font-bold text-[#24160E]">
              {formatUnitPrice(item.latestPriceCentavos, item.pricingType)}
            </span>
          </div>
        ) : (
          <div className="text-sm font-bold text-[#24160E]">
            {formatUnitPrice(item.latestPriceCentavos, item.pricingType)}
          </div>
        )}

        {item.occurrences >= 2 && (
          <span className="text-xs text-[#6E523F]">
            {item.occurrences} registros
          </span>
        )}
      </div>
    </article>
  );
}
