import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Check,
  Copy,
  Edit3,
  Info,
  Minus,
  Plus,
  ShoppingCart,
  Users,
} from 'lucide-react';
import {
  generateCategoryBudgets,
  getPhysicalBasketHints,
} from '../domain/budgetEngine';
import { CATEGORIES, CATEGORY_IDS, CATEGORY_MAP } from '../domain/categories';
import {
  allocateByWeights,
  formatBRL,
  MAX_HOUSEHOLD_SIZE,
  parseBRLToCentavos,
} from '../domain/money';
import {
  FOCUS_MODE_IDS,
  FOCUS_PRESETS,
  TOTAL_WEIGHT_BPS,
} from '../domain/presets';
import type {
  BasisPoints,
  CategoryBudget,
  CategoryId,
  Centavos,
  FocusModeId,
  ShoppingSession,
} from '../domain/types';
import {
  cloneSessionForNewMonth,
  createSession,
  updateSessionPlan,
} from '../storage/sessionRepo';
import { CategoryIcon } from './CategoryIcon';

const MONTH_NAMES_PT: readonly string[] = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const QUICK_BUDGETS: readonly Centavos[] = [60_000, 100_000, 120_000, 150_000];

function getDefaultMonthInfo(): { title: string; monthKey: string } {
  const now = new Date();
  const year = now.getFullYear();
  const monthIdx = now.getMonth();
  const monthName = MONTH_NAMES_PT[monthIdx] ?? 'Mês';
  const monthKey = `${year}-${String(monthIdx + 1).padStart(2, '0')}`;
  return { title: `Mercado de ${monthName}`, monthKey };
}

interface PlanViewProps {
  readonly sessions: readonly ShoppingSession[];
  readonly activeSession: ShoppingSession | null;
  readonly budgets: readonly CategoryBudget[];
  readonly inCartCentavos: Centavos;
  readonly onSelectSession: (sessionId: string) => void;
  readonly onGoToMarket: () => void;
}

export function PlanView({
  sessions,
  activeSession,
  budgets,
  inCartCentavos,
  onSelectSession,
  onGoToMarket,
}: PlanViewProps) {
  const defaultMonth = useMemo(() => getDefaultMonthInfo(), []);

  const [formMode, setFormMode] = useState<'view' | 'create' | 'edit'>(() =>
    activeSession ? 'view' : 'create',
  );

  // Se o usuário ainda não tem nenhuma sessão, força modo criação
  const effectiveMode = !activeSession ? 'create' : formMode;

  const [title, setTitle] = useState(defaultMonth.title);
  const [householdSize, setHouseholdSize] = useState<number>(2);
  const [budgetInput, setBudgetInput] = useState<string>('1.200,00');
  const [focusMode, setFocusMode] = useState<FocusModeId>('equilibrado');
  const [customPctMap, setCustomPctMap] = useState<Record<CategoryId, number>>(() => {
    const init = {} as Record<CategoryId, number>;
    for (const catId of CATEGORY_IDS) {
      init[catId] = Math.round(FOCUS_PRESETS.equilibrado.weightsBps[catId] / 100);
    }
    return init;
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const openCreateForm = () => {
    const info = getDefaultMonthInfo();
    setTitle(info.title);
    setHouseholdSize(activeSession?.householdSize ?? 2);
    setBudgetInput(
      activeSession
        ? formatBRL(activeSession.totalBudgetCentavos).replace(/^R\$\s*/, '')
        : '1.200,00',
    );
    setFocusMode(activeSession?.focusMode ?? 'equilibrado');
    setFormError(null);
    setFormMode('create');
  };

  const openEditForm = () => {
    if (!activeSession) return;
    setTitle(activeSession.title);
    setHouseholdSize(activeSession.householdSize);
    setBudgetInput(
      formatBRL(activeSession.totalBudgetCentavos).replace(/^R\$\s*/, ''),
    );
    setFocusMode(activeSession.focusMode);
    if (budgets.length > 0) {
      const next = {} as Record<CategoryId, number>;
      for (const catId of CATEGORY_IDS) {
        const b = budgets.find((row) => row.categoryId === catId);
        next[catId] = b
          ? Math.round(b.weightBps / 100)
          : Math.round(FOCUS_PRESETS.equilibrado.weightsBps[catId] / 100);
      }
      setCustomPctMap(next);
    }
    setFormError(null);
    setFormMode('edit');
  };

  const parsedBudgetCentavos = useMemo<Centavos | null>(() => {
    try {
      const val = parseBRLToCentavos(budgetInput);
      return val > 0 ? val : null;
    } catch {
      return null;
    }
  }, [budgetInput]);

  // Normaliza pesos personalizados para somar exatamente 10.000 bps
  const normalizedCustomWeightsBps = useMemo<
    Record<CategoryId, BasisPoints> | undefined
  >(() => {
    if (focusMode !== 'personalizado') return undefined;
    const rawWeights = {} as Record<CategoryId, number>;
    let sum = 0;
    for (const catId of CATEGORY_IDS) {
      const v = Math.max(0, Math.round(customPctMap[catId] ?? 0));
      rawWeights[catId] = v;
      sum += v;
    }
    if (sum <= 0) {
      return { ...FOCUS_PRESETS.equilibrado.weightsBps };
    }
    return allocateByWeights(TOTAL_WEIGHT_BPS, rawWeights);
  }, [focusMode, customPctMap]);

  const previewResult = useMemo(() => {
    const budget = parsedBudgetCentavos ?? 120_000;
    return generateCategoryBudgets(
      budget,
      focusMode,
      householdSize,
      normalizedCustomWeightsBps,
    );
  }, [parsedBudgetCentavos, focusMode, householdSize, normalizedCustomWeightsBps]);

  const physicalHints = useMemo(() => {
    const allocMap = {} as Record<CategoryId, Centavos>;
    for (const catId of CATEGORY_IDS) {
      allocMap[catId] = previewResult.allocations[catId].allocatedCentavos;
    }
    return getPhysicalBasketHints(allocMap, householdSize);
  }, [previewResult, householdSize]);

  const handleSubmitForm = async () => {
    if (parsedBudgetCentavos == null || parsedBudgetCentavos <= 0) {
      setFormError('Informe um orçamento válido maior que R$ 0,00.');
      return;
    }
    setFormError(null);
    setIsSaving(true);
    try {
      if (effectiveMode === 'edit' && activeSession) {
        await updateSessionPlan(activeSession.id, {
          title: title.trim() || activeSession.title,
          householdSize,
          totalBudgetCentavos: parsedBudgetCentavos,
          focusMode,
          customWeightsBps: normalizedCustomWeightsBps,
        });
        setFormMode('view');
      } else {
        const info = getDefaultMonthInfo();
        const { session } = await createSession({
          title: title.trim() || info.title,
          monthKey: info.monthKey,
          householdSize,
          totalBudgetCentavos: parsedBudgetCentavos,
          focusMode,
          customWeightsBps: normalizedCustomWeightsBps,
        });
        onSelectSession(session.id);
        setFormMode('view');
        onGoToMarket();
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao salvar plano.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCloneSession = async (source: ShoppingSession) => {
    setIsSaving(true);
    try {
      const info = getDefaultMonthInfo();
      const { session } = await cloneSessionForNewMonth(source.id, {
        title: info.title,
        monthKey: info.monthKey,
      });
      onSelectSession(session.id);
      setFormMode('view');
      onGoToMarket();
    } finally {
      setIsSaving(false);
    }
  };

  // ---------- MODO VISUALIZAÇÃO DO PLANO ATIVO ----------
  if (effectiveMode === 'view' && activeSession) {
    const budgetByCat = new Map<CategoryId, CategoryBudget>();
    for (const b of budgets) budgetByCat.set(b.categoryId, b);

    const activeAllocMap = {} as Record<CategoryId, Centavos>;
    for (const catId of CATEGORY_IDS) {
      activeAllocMap[catId] = budgetByCat.get(catId)?.allocatedCentavos ?? 0;
    }
    const activeHints = getPhysicalBasketHints(
      activeAllocMap,
      activeSession.householdSize,
    );

    const otherSessions = sessions.filter((s) => s.id !== activeSession.id);

    return (
      <div className="px-4 pt-4 pb-6 space-y-5">
        {/* Cabeçalho Feira Certa */}
        <header className="flex items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--ink-cupom)]">
              Feira Certa
            </h1>
            <p className="text-sm text-[var(--ink-apoio)]">
              Plano do mês e metas por corredor
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateForm}
            className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] px-3 text-sm font-medium text-[var(--brand-feira)] active:bg-[var(--bg-gondola)]"
          >
            <Plus size={16} />
            <span>Nova compra</span>
          </button>
        </header>

        {/* Cartão-resumo estilo cupom do plano ativo */}
        <section className="rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] overflow-hidden">
          <div className="border-b border-[var(--border-etiqueta)] p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--ink-cupom)]">
                  {activeSession.title}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--ink-apoio)]">
                  <span className="inline-flex items-center gap-1">
                    <Users size={13} />
                    {activeSession.householdSize}{' '}
                    {activeSession.householdSize === 1 ? 'pessoa' : 'pessoas'}
                  </span>
                  <span>Foco: {FOCUS_PRESETS[activeSession.focusMode].shortName}</span>
                  {activeSession.status === 'completed' && (
                    <span className="rounded-full bg-[var(--status-saudavel-bg)] px-2 py-0.5 font-medium text-[var(--status-saudavel)]">
                      Encerrada
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={openEditForm}
                aria-label="Editar plano"
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] text-[var(--ink-cupom)]"
              >
                <Edit3 size={16} />
              </button>
            </div>

            <div className="mt-4 flex items-end justify-between gap-2">
              <div>
                <div className="text-xs text-[var(--ink-apoio)]">Orçamento total</div>
                <div className="font-display text-3xl font-bold tabular-nums text-[var(--ink-cupom)]">
                  {formatBRL(activeSession.totalBudgetCentavos)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs text-[var(--ink-apoio)]">Já no carrinho</div>
                <div className="font-display text-lg font-semibold tabular-nums text-[var(--brand-feira)]">
                  {formatBRL(inCartCentavos)}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onGoToMarket}
              className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand-feira)] px-4 font-medium text-white active:bg-[var(--brand-feira-hover)]"
            >
              <ShoppingCart size={18} />
              <span>Abrir modo mercado</span>
              <ArrowRight size={16} />
            </button>
          </div>

          {/* Lista-cupom das 9 categorias */}
          <ul className="divide-y divide-[var(--border-etiqueta)]">
            {CATEGORIES.map((cat) => {
              const b = budgetByCat.get(cat.id);
              const allocated = b?.allocatedCentavos ?? 0;
              const pct = b ? (b.weightBps / 100).toFixed(0) : '0';
              return (
                <li
                  key={cat.id}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                      style={{ backgroundColor: cat.bgColor }}
                    >
                      <CategoryIcon categoryId={cat.id} size={16} />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-[var(--ink-cupom)]">
                        {cat.name}
                      </div>
                      <div className="text-xs text-[var(--ink-apoio)] tabular-nums">
                        {pct}% do orçamento
                        {b && b.rebalancedDeltaCentavos !== 0 && (
                          <span className="ml-1.5 text-[var(--brand-feira)]">
                            (ajustado{' '}
                            {b.rebalancedDeltaCentavos > 0 ? '+' : ''}
                            {formatBRL(b.rebalancedDeltaCentavos)})
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 font-semibold tabular-nums text-[var(--ink-cupom)]">
                    {formatBRL(allocated)}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Tradução física realista */}
        <section className="rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] p-4 space-y-2.5">
          <h3 className="font-display text-base font-bold text-[var(--ink-cupom)]">
            O que esse plano cobre na prática
          </h3>
          <ul className="space-y-2 text-sm text-[var(--ink-apoio)]">
            {activeHints.map((hint) => (
              <li key={hint.categoryId} className="flex items-start gap-2">
                <CategoryIcon
                  categoryId={hint.categoryId}
                  size={16}
                  className="mt-0.5 shrink-0"
                />
                <span>
                  <strong className="text-[var(--ink-cupom)]">
                    {CATEGORY_MAP[hint.categoryId].shortName}:
                  </strong>{' '}
                  {hint.summary}
                </span>
              </li>
            ))}
          </ul>
        </section>

        {/* Histórico local de compras */}
        {otherSessions.length > 0 && (
          <section className="space-y-2">
            <h3 className="font-display text-base font-bold text-[var(--ink-cupom)]">
              Compras anteriores
            </h3>
            <ul className="divide-y divide-[var(--border-etiqueta)] rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] overflow-hidden">
              {otherSessions.map((s) => (
                <li
                  key={s.id}
                  className="flex items-center justify-between gap-2 px-4 py-3"
                >
                  <button
                    type="button"
                    onClick={() => onSelectSession(s.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="truncate text-sm font-semibold text-[var(--ink-cupom)]">
                      {s.title}
                    </div>
                    <div className="flex items-center gap-2 text-xs text-[var(--ink-apoio)] tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Calendar size={12} />
                        {s.monthKey}
                      </span>
                      <span>{formatBRL(s.totalBudgetCentavos)}</span>
                      <span>{s.householdSize}p</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void handleCloneSession(s)}
                    className="flex min-h-10 shrink-0 items-center gap-1 rounded-lg border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)] px-2.5 text-xs font-medium text-[var(--brand-feira)]"
                  >
                    <Copy size={13} />
                    <span>Repetir</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    );
  }

  // ---------- MODO CRIAÇÃO / EDIÇÃO DE PLANO ----------
  const isEditing = effectiveMode === 'edit' && activeSession !== null;

  return (
    <div className="px-4 pt-4 pb-8 space-y-5">
      <header className="flex items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--ink-cupom)]">
            {isEditing ? 'Editar plano do mês' : 'Nova compra do mês'}
          </h1>
          <p className="text-sm text-[var(--ink-apoio)]">
            Defina a casa, o teto e o foco. O resto fecha no centavo.
          </p>
        </div>
        {activeSession && (
          <button
            type="button"
            onClick={() => setFormMode('view')}
            className="min-h-11 rounded-xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] px-3 text-sm font-medium text-[var(--ink-apoio)]"
          >
            Voltar
          </button>
        )}
      </header>

      {/* 1. Nome da compra */}
      <div className="space-y-1.5">
        <label
          htmlFor="plan-title"
          className="block text-sm font-medium text-[var(--ink-cupom)]"
        >
          Nome da compra
        </label>
        <input
          id="plan-title"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Ex.: Mercado de Dezembro"
          className="min-h-12 w-full rounded-xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] px-3.5 text-[var(--ink-cupom)] focus:border-[var(--brand-feira)] focus:outline-none"
        />
      </div>

      {/* 2. Pessoas na casa */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-[var(--ink-cupom)]">
            Quantas pessoas moram na casa?
          </span>
          <span className="text-xs text-[var(--ink-apoio)]">
            Ajusta pisos e quantidades
          </span>
        </div>
        <div className="grid grid-cols-5 gap-1.5">
          {[1, 2, 3, 4, 5].map((n) => {
            const isSelected = n === 5 ? householdSize >= 5 : householdSize === n;
            return (
              <button
                key={n}
                type="button"
                onClick={() => setHouseholdSize(n === 5 ? Math.max(5, householdSize) : n)}
                className={`min-h-12 rounded-xl border font-display text-lg font-bold transition-colors ${
                  isSelected
                    ? 'border-[var(--brand-feira)] bg-[var(--brand-feira)] text-white'
                    : 'border-[var(--border-etiqueta)] bg-[var(--surface-folha)] text-[var(--ink-cupom)]'
                }`}
              >
                {n === 5 ? '5+' : n}
              </button>
            );
          })}
        </div>
        {householdSize >= 5 && (
          <div className="flex items-center justify-between rounded-xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] px-3.5 py-2">
            <span className="text-sm text-[var(--ink-apoio)]">Número exato de pessoas</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setHouseholdSize((h) => Math.max(5, h - 1))}
                aria-label="Diminuir pessoas"
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)]"
              >
                <Minus size={16} />
              </button>
              <span className="w-8 text-center font-display text-lg font-bold tabular-nums">
                {householdSize}
              </span>
              <button
                type="button"
                onClick={() =>
                  setHouseholdSize((h) => Math.min(MAX_HOUSEHOLD_SIZE, h + 1))
                }
                aria-label="Aumentar pessoas"
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)]"
              >
                <Plus size={16} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 3. Orçamento total */}
      <div className="space-y-2">
        <label
          htmlFor="plan-budget"
          className="block text-sm font-medium text-[var(--ink-cupom)]"
        >
          Orçamento total (R$)
        </label>
        <div className="relative">
          <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-display text-lg font-semibold text-[var(--ink-apoio)]">
            R$
          </span>
          <input
            id="plan-budget"
            type="text"
            inputMode="decimal"
            value={budgetInput}
            onChange={(e) => setBudgetInput(e.target.value)}
            placeholder="1.200,00"
            className="min-h-14 w-full rounded-xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] pl-11 pr-4 font-display text-2xl font-bold tabular-nums text-[var(--ink-cupom)] focus:border-[var(--brand-feira)] focus:outline-none"
          />
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {QUICK_BUDGETS.map((val) => {
            const selected = parsedBudgetCentavos === val;
            return (
              <button
                key={val}
                type="button"
                onClick={() =>
                  setBudgetInput(formatBRL(val).replace(/^R\$\s*/, ''))
                }
                className={`min-h-11 rounded-xl border text-xs font-semibold tabular-nums ${
                  selected
                    ? 'border-[var(--brand-feira)] bg-[var(--status-saudavel-bg)] text-[var(--brand-feira)]'
                    : 'border-[var(--border-etiqueta)] bg-[var(--surface-folha)] text-[var(--ink-cupom)]'
                }`}
              >
                {formatBRL(val).replace(',00', '')}
              </button>
            );
          })}
        </div>
      </div>

      {/* 4. Foco do mês */}
      <div className="space-y-2">
        <span className="block text-sm font-medium text-[var(--ink-cupom)]">
          Foco do mês
        </span>
        <div className="grid grid-cols-2 gap-2">
          {FOCUS_MODE_IDS.map((modeId) => {
            const preset = FOCUS_PRESETS[modeId];
            const selected = focusMode === modeId;
            return (
              <button
                key={modeId}
                type="button"
                onClick={() => {
                  setFocusMode(modeId);
                  if (modeId !== 'personalizado') {
                    const next = {} as Record<CategoryId, number>;
                    for (const catId of CATEGORY_IDS) {
                      next[catId] = Math.round(preset.weightsBps[catId] / 100);
                    }
                    setCustomPctMap(next);
                  }
                }}
                className={`rounded-xl border p-3 text-left transition-colors ${
                  selected
                    ? 'border-[var(--brand-feira)] bg-[var(--status-saudavel-bg)]'
                    : 'border-[var(--border-etiqueta)] bg-[var(--surface-folha)]'
                }`}
              >
                <div
                  className={`text-sm font-semibold ${
                    selected ? 'text-[var(--brand-feira)]' : 'text-[var(--ink-cupom)]'
                  }`}
                >
                  {preset.shortName}
                </div>
                <div className="mt-0.5 text-xs leading-snug text-[var(--ink-apoio)]">
                  {preset.description}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Ajuste de pesos no modo Personalizado */}
      {focusMode === 'personalizado' && (
        <section className="rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[var(--ink-cupom)]">
              Ajustar pesos por categoria
            </h3>
            <span className="text-xs text-[var(--ink-apoio)]">
              Auto-normalizado para 100%
            </span>
          </div>
          <div className="space-y-2.5">
            {CATEGORIES.map((cat) => (
              <div key={cat.id} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--ink-cupom)]">
                    {cat.shortName}
                  </span>
                  <span className="tabular-nums text-[var(--ink-apoio)]">
                    {Math.round(
                      (previewResult.allocations[cat.id].weightBps ?? 0) / 100,
                    )}
                    % · {formatBRL(previewResult.allocations[cat.id].allocatedCentavos)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={60}
                  value={customPctMap[cat.id] ?? 0}
                  onChange={(e) => {
                    const val = Number.parseInt(e.target.value, 10);
                    setCustomPctMap((prev) => ({ ...prev, [cat.id]: val }));
                  }}
                  className="w-full accent-[var(--brand-feira)]"
                />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 5. Prévia instantânea das 9 categorias + avisos */}
      <section className="rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] overflow-hidden">
        <div className="border-b border-[var(--border-etiqueta)] px-4 py-3 flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-[var(--ink-cupom)]">
            Distribuição sugerida
          </h2>
          <span className="font-display text-sm font-bold tabular-nums text-[var(--brand-feira)]">
            {formatBRL(previewResult.totalBudgetCentavos)}
          </span>
        </div>

        {(previewResult.floorsApplied ||
          previewResult.softCapsApplied ||
          previewResult.warnings.length > 0) && (
          <div className="border-b border-[var(--border-etiqueta)] bg-[var(--status-atencao-bg)] px-4 py-2.5 space-y-1 text-xs text-[var(--status-atencao)]">
            {previewResult.floorsApplied && (
              <div className="flex items-start gap-1.5">
                <Info size={14} className="mt-0.5 shrink-0" />
                <span>
                  Pisos viáveis ativados para {householdSize}{' '}
                  {householdSize === 1 ? 'pessoa' : 'pessoas'} — essenciais protegidos
                  sem estourar o total.
                </span>
              </div>
            )}
            {previewResult.softCapsApplied && (
              <div className="flex items-start gap-1.5">
                <Info size={14} className="mt-0.5 shrink-0" />
                <span>
                  Teto suave aplicado em Limpeza e Higiene, reforçando alimentação.
                </span>
              </div>
            )}
            {previewResult.warnings.map((w, i) => (
              <div key={i} className="flex items-start gap-1.5">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}

        <ul className="divide-y divide-[var(--border-etiqueta)]">
          {CATEGORIES.map((cat) => {
            const alloc = previewResult.allocations[cat.id];
            const pct = (alloc.weightBps / 100).toFixed(0);
            return (
              <li
                key={cat.id}
                className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <CategoryIcon categoryId={cat.id} size={15} className="shrink-0" />
                  <span className="truncate text-[var(--ink-cupom)]">{cat.name}</span>
                  <span className="shrink-0 text-xs tabular-nums text-[var(--ink-apoio)]">
                    {pct}%
                  </span>
                </div>
                <span className="shrink-0 font-semibold tabular-nums text-[var(--ink-cupom)]">
                  {formatBRL(alloc.allocatedCentavos)}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Tradução física realista */}
      <section className="rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] p-4 space-y-2">
        <h3 className="text-sm font-semibold text-[var(--ink-cupom)]">
          Referência prática ({householdSize}{' '}
          {householdSize === 1 ? 'pessoa' : 'pessoas'})
        </h3>
        <ul className="space-y-1.5 text-xs leading-relaxed text-[var(--ink-apoio)]">
          {physicalHints.map((hint) => (
            <li key={hint.categoryId}>
              <strong className="text-[var(--ink-cupom)]">
                {CATEGORY_MAP[hint.categoryId].shortName}:
              </strong>{' '}
              {hint.summary}
            </li>
          ))}
        </ul>
      </section>

      {formError && (
        <p role="alert" className="text-sm font-medium text-[var(--status-estouro)]">
          {formError}
        </p>
      )}

      <button
        type="button"
        disabled={isSaving}
        onClick={() => void handleSubmitForm()}
        className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand-feira)] px-4 font-display text-base font-bold text-white active:bg-[var(--brand-feira-hover)] disabled:opacity-50"
      >
        <Check size={20} />
        <span>{isEditing ? 'Salvar alterações do plano' : 'Começar compra do mês'}</span>
      </button>
    </div>
  );
}
