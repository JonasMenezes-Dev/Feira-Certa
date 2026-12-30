import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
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
  Sparkles,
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
import { hasGeminiApiKey } from '../services/geminiAi';
import {
  cloneSessionForNewMonth,
  createSession,
  updateSessionPlan,
} from '../storage/sessionRepo';
import type { AiTab } from './AiAssistantSheet';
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
  readonly onOpenAi: (tab: AiTab) => void;
}

export function PlanView({
  sessions,
  activeSession,
  budgets,
  inCartCentavos,
  onSelectSession,
  onGoToMarket,
  onOpenAi,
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
  const [customWeightsMap, setCustomWeightsMap] = useState<Record<CategoryId, number>>(() => {
    const init = {} as Record<CategoryId, number>;
    for (const catId of CATEGORY_IDS) {
      init[catId] = FOCUS_PRESETS.equilibrado.weightsBps[catId];
    }
    return init;
  });
  const [editingCatId, setEditingCatId] = useState<CategoryId | null>(null);
  const [editingCatValue, setEditingCatValue] = useState<string>('');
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

  const openEditForm = (focusCatId?: CategoryId) => {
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
          ? b.weightBps
          : FOCUS_PRESETS.equilibrado.weightsBps[catId];
      }
      setCustomWeightsMap(next);
    }
    if (focusCatId) {
      const b = budgets.find((row) => row.categoryId === focusCatId);
      setEditingCatId(focusCatId);
      setEditingCatValue(
        b ? formatBRL(b.allocatedCentavos).replace(/^R\$\s*/, '') : '',
      );
    } else {
      setEditingCatId(null);
      setEditingCatValue('');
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
      const v = Math.max(0, Math.round(customWeightsMap[catId] ?? 0));
      rawWeights[catId] = v;
      sum += v;
    }
    if (sum <= 0) {
      return { ...FOCUS_PRESETS.equilibrado.weightsBps };
    }
    return allocateByWeights(TOTAL_WEIGHT_BPS, rawWeights);
  }, [focusMode, customWeightsMap]);

  const applyCategoryTargetCentavos = (catId: CategoryId, rawValue: string) => {
    const budget = parsedBudgetCentavos ?? 120_000;
    let targetCentavos: Centavos;
    try {
      targetCentavos = parseBRLToCentavos(rawValue);
    } catch {
      setEditingCatId(null);
      return;
    }
    const clampedTarget = Math.max(0, Math.min(budget, targetCentavos));
    const targetBps = Math.round((clampedTarget * TOTAL_WEIGHT_BPS) / budget);
    const remainingBps = Math.max(0, TOTAL_WEIGHT_BPS - targetBps);

    // Base atual das outras categorias
    const currentWeights = {} as Record<CategoryId, number>;
    let othersSum = 0;
    for (const id of CATEGORY_IDS) {
      const w = previewResult.allocations[id].weightBps;
      currentWeights[id] = w;
      if (id !== catId) othersSum += w;
    }

    const nextWeights = {} as Record<CategoryId, number>;
    nextWeights[catId] = targetBps;

    const otherIds = CATEGORY_IDS.filter((id) => id !== catId);
    if (othersSum > 0) {
      let assigned = 0;
      for (let i = 0; i < otherIds.length; i++) {
        const id = otherIds[i]!;
        if (i === otherIds.length - 1) {
          nextWeights[id] = Math.max(0, remainingBps - assigned);
        } else {
          const share = Math.round((currentWeights[id] * remainingBps) / othersSum);
          nextWeights[id] = share;
          assigned += share;
        }
      }
    } else {
      const equalShare = Math.floor(remainingBps / Math.max(1, otherIds.length));
      let assigned = 0;
      for (let i = 0; i < otherIds.length; i++) {
        const id = otherIds[i]!;
        if (i === otherIds.length - 1) {
          nextWeights[id] = Math.max(0, remainingBps - assigned);
        } else {
          nextWeights[id] = equalShare;
          assigned += equalShare;
        }
      }
    }

    setFocusMode('personalizado');
    setCustomWeightsMap(nextWeights);
    setEditingCatId(null);
  };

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

  const activeViewData = useMemo(() => {
    if (!activeSession) return null;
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
    const aiConfigured = hasGeminiApiKey();

    return { budgetByCat, activeHints, otherSessions, aiConfigured };
  }, [activeSession, budgets, sessions]);

  const isEditing = effectiveMode === 'edit' && activeSession !== null;

  return (
    <AnimatePresence mode="wait" initial={false}>
      {effectiveMode === 'view' && activeSession && activeViewData ? (
        <motion.div
          key="plan-active-view"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.2, ease: EASE_SMOOTH }}
          className="px-4 sm:px-6 lg:px-8 pt-5 pb-36"
        >
          <motion.div
            variants={STAGGER_CONTAINER}
            initial="hidden"
            animate="show"
            className="space-y-7"
          >
            {/* Cabeçalho Feira Certa com Logo Oficial */}
            <motion.header
              variants={STAGGER_ITEM}
              className="flex items-center justify-between gap-3.5"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="h-12 w-12 shrink-0 overflow-hidden rounded-2xl border border-[var(--border-etiqueta)]/80 shadow-warm-sm">
                  <img
                    src={`${import.meta.env.BASE_URL}logo.png`}
                    alt="Feira Certa"
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <h1 className="font-display text-2xl font-bold leading-snug tracking-normal text-[var(--ink-cupom)]">
                    Feira Certa
                  </h1>
                  <p className="truncate text-xs leading-relaxed text-[var(--ink-apoio)]">
                    Plano do mês e metas por corredor
                  </p>
                </div>
              </div>
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                transition={SPRING_SNAPPY}
                onClick={openCreateForm}
                className="flex min-h-11 shrink-0 items-center gap-2 rounded-2xl border border-[var(--market-orange)]/40 bg-[var(--market-orange-soft)] px-4 py-2 text-sm font-semibold text-[var(--market-orange-ink)] shadow-warm-sm"
              >
                <Plus size={16} className="text-[var(--market-orange)]" />
                <span>Nova compra</span>
              </motion.button>
            </motion.header>

            {/* Layout 1 coluna no celular, 2 colunas equilibradas em dobráveis/tablets/desktop */}
            <div className="space-y-7 md:grid md:grid-cols-12 md:gap-7 md:items-start md:space-y-0">
              {/* Coluna Esquerda: Resumo Hero + IA + Histórico de Compras */}
              <div className="space-y-6 md:col-span-6 lg:col-span-5">
                {/* Cartão Hero Espresso do Plano Ativo */}
                <motion.section
                  variants={STAGGER_ITEM}
                  className="hero-espresso rounded-3xl border border-[var(--gold)]/25 p-5 sm:p-6 space-y-5 shadow-warm-hero"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="font-display text-xl font-bold text-[var(--ink-sobre-escuro)]">
                        {activeSession.title}
                      </h2>
                      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-[var(--ink-sobre-escuro)]/80">
                        <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5">
                          <Users size={12} className="text-[var(--gold-bright)]" />
                          {activeSession.householdSize}{' '}
                          {activeSession.householdSize === 1 ? 'pessoa' : 'pessoas'}
                        </span>
                        <span className="inline-flex items-center gap-2 rounded-full bg-[var(--gold)]/20 px-3.5 py-1.5 font-medium text-[var(--gold-bright)]">
                          <Sparkles size={12} />
                          Foco: {FOCUS_PRESETS[activeSession.focusMode].shortName}
                        </span>
                        {activeSession.status === 'completed' && (
                          <span className="rounded-full bg-[var(--status-saudavel)]/30 px-3.5 py-1.5 font-medium text-[#AEE3C2]">
                            Encerrada
                          </span>
                        )}
                      </div>
                    </div>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.94 }}
                      transition={SPRING_SNAPPY}
                      onClick={() => openEditForm()}
                      aria-label="Editar plano"
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-[var(--ink-sobre-escuro)] hover:bg-white/15"
                    >
                      <Edit3 size={16} />
                    </motion.button>
                  </div>

                  <div className="flex items-end justify-between gap-3 pt-1">
                    <div className="space-y-1">
                      <div className="text-xs text-[var(--ink-sobre-escuro)]/75">
                        Orçamento total
                      </div>
                      <div className="font-display text-3xl font-bold tabular-nums text-[var(--ink-sobre-escuro)]">
                        <AnimatedMoney centavos={activeSession.totalBudgetCentavos} />
                      </div>
                    </div>
                    <div className="space-y-1 text-right">
                      <div className="text-xs text-[var(--ink-sobre-escuro)]/75">
                        Já no carrinho
                      </div>
                      <div className="font-display text-lg font-bold tabular-nums text-[var(--gold-bright)]">
                        <AnimatedMoney centavos={inCartCentavos} />
                      </div>
                    </div>
                  </div>

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    transition={SPRING_SNAPPY}
                    onClick={onGoToMarket}
                    className="flex min-h-12 w-full items-center justify-center gap-2.5 rounded-2xl bg-[var(--market-green)] px-4 py-2.5 font-semibold text-[var(--market-green-on)] shadow-warm-sm active:opacity-90"
                  >
                    <ShoppingCart size={18} />
                    <span>Abrir modo mercado</span>
                    <ArrowRight size={16} />
                  </motion.button>
                </motion.section>

                {/* Card discreto: Superpoderes IA (Opcional) */}
                <motion.button
                  type="button"
                  variants={STAGGER_ITEM}
                  whileTap={{ scale: 0.94 }}
                  transition={SPRING_SNAPPY}
                  onClick={() => onOpenAi(activeViewData.aiConfigured ? 'prompt' : 'settings')}
                  className="flex w-full items-center justify-between gap-3.5 rounded-3xl border border-[var(--gold)]/40 bg-[var(--surface-folha)] px-5 py-4 text-left shadow-warm-sm"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--gold-soft)] text-[var(--gold)]">
                      <Sparkles size={19} />
                    </span>
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-display text-sm font-bold text-[var(--ink-cupom)]">
                          Superpoderes IA
                        </span>
                        <span
                          className={`shrink-0 rounded-full px-3 py-0.5 text-[11px] font-semibold ${
                            activeViewData.aiConfigured
                              ? 'bg-[var(--gold-soft)] text-[var(--gold-soft-ink)] border border-[var(--gold)]/40'
                              : 'bg-[var(--surface-secundaria)] text-[var(--ink-apoio)]'
                          }`}
                        >
                          {activeViewData.aiConfigured ? 'Ativa' : 'Configurar grátis'}
                        </span>
                      </div>
                      <p className="truncate text-xs leading-relaxed text-[var(--ink-apoio)]">
                        Foto de lista, pedido solto e Raio-X inteligente (opcional)
                      </p>
                    </div>
                  </div>
                  <ArrowRight size={16} className="shrink-0 text-[var(--gold)]" />
                </motion.button>

                {/* Histórico local de compras */}
                {activeViewData.otherSessions.length > 0 && (
                  <motion.section variants={STAGGER_ITEM} className="space-y-3">
                    <h3 className="px-1 font-display text-base font-bold text-[var(--ink-cupom)]">
                      Compras anteriores
                    </h3>
                    <ul className="divide-y divide-[var(--border-etiqueta)]/65 rounded-3xl border border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] overflow-hidden shadow-warm-sm">
                      {activeViewData.otherSessions.map((s) => (
                        <li
                          key={s.id}
                          className="flex items-center justify-between gap-3 px-5 py-4"
                        >
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.98 }}
                            onClick={() => onSelectSession(s.id)}
                            className="min-w-0 flex-1 space-y-1 text-left"
                          >
                            <div className="truncate text-sm font-semibold text-[var(--ink-cupom)]">
                              {s.title}
                            </div>
                            <div className="flex items-center gap-2.5 text-xs text-[var(--ink-apoio)] tabular-nums">
                              <span className="inline-flex items-center gap-1.5">
                                <Calendar size={12} />
                                {s.monthKey}
                              </span>
                              <span>{formatBRL(s.totalBudgetCentavos)}</span>
                              <span>{s.householdSize}p</span>
                            </div>
                          </motion.button>
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.94 }}
                            transition={SPRING_SNAPPY}
                            disabled={isSaving}
                            onClick={() => void handleCloneSession(s)}
                            className="flex min-h-10 shrink-0 items-center gap-2 rounded-xl border border-[var(--gold)]/40 bg-[var(--gold-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--gold-soft-ink)]"
                          >
                            <Copy size={13} className="text-[var(--gold)]" />
                            <span>Repetir</span>
                          </motion.button>
                        </li>
                      ))}
                    </ul>
                  </motion.section>
                )}
              </div>

              {/* Coluna Direita: Metas das categorias + Tradução física */}
              <div className="space-y-6 md:col-span-6 lg:col-span-7">
                <motion.section
                  variants={STAGGER_ITEM}
                  className="rounded-3xl border border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] overflow-hidden shadow-warm-md"
                >
                  <div className="flex items-center justify-between border-b border-[var(--border-etiqueta)]/80 bg-[var(--surface-secundaria)]/45 px-5 py-4">
                    <div>
                      <h3 className="font-display text-base font-bold text-[var(--ink-cupom)]">
                        Metas por corredor
                      </h3>
                      <p className="text-[11px] text-[var(--ink-apoio)]">
                        Toque em qualquer valor R$ para ajustar
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-[var(--ink-apoio)]">
                      {CATEGORIES.length} categorias
                    </span>
                  </div>
                  <motion.ul
                    variants={STAGGER_CONTAINER}
                    initial="hidden"
                    animate="show"
                    className="divide-y divide-[var(--border-etiqueta)]/65"
                  >
                    {CATEGORIES.map((cat, idx) => {
                      const b = activeViewData.budgetByCat.get(cat.id);
                      const allocated = b?.allocatedCentavos ?? 0;
                      const ratio = b ? b.weightBps / TOTAL_WEIGHT_BPS : 0;
                      const pct = b ? (b.weightBps / 100).toFixed(0) : '0';
                      return (
                        <motion.li
                          key={cat.id}
                          variants={STAGGER_ITEM}
                          className="px-5 py-4 space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-3.5">
                            <div className="flex items-center gap-3.5 min-w-0">
                              <span
                                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                                style={{ backgroundColor: getCategoryBgVar(cat.id) }}
                              >
                                <CategoryIcon categoryId={cat.id} size={16} />
                              </span>
                              <div className="min-w-0 space-y-0.5">
                                <div className="truncate text-sm font-semibold text-[var(--ink-cupom)]">
                                  {cat.name}
                                </div>
                                <div className="text-xs text-[var(--ink-apoio)] tabular-nums">
                                  {pct}% do orçamento
                                  {b && b.rebalancedDeltaCentavos !== 0 && (
                                    <span className="ml-1.5 font-medium text-[var(--gold)]">
                                      (ajustado{' '}
                                      <AnimatedMoney
                                        centavos={b.rebalancedDeltaCentavos}
                                        showSign
                                      />
                                      )
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.94 }}
                              transition={SPRING_SNAPPY}
                              onClick={() => openEditForm(cat.id)}
                              title={`Ajustar meta de ${cat.shortName}`}
                              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-transparent bg-[var(--bg-gondola)]/70 px-3 py-1.5 font-bold tabular-nums text-[var(--ink-cupom)] transition-colors hover:border-[var(--gold)]/55 hover:bg-[var(--gold-soft)]/60"
                            >
                              <AnimatedMoney centavos={allocated} />
                              <Edit3 size={12} className="text-[var(--gold)]" />
                            </motion.button>
                          </div>
                          <AnimatedProgressBar
                            ratio={ratio}
                            colorStyle={getCategoryAccentVar(cat.id)}
                            trackClass="bg-[var(--surface-secundaria)]"
                            heightClass="h-1.5"
                            delay={idx * 0.03}
                          />
                        </motion.li>
                      );
                    })}
                  </motion.ul>
                </motion.section>

                {/* Tradução física realista */}
                <motion.section
                  variants={STAGGER_ITEM}
                  className="rounded-3xl border border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] p-5 sm:p-6 space-y-3.5 shadow-warm-sm"
                >
                  <h3 className="font-display text-base font-bold text-[var(--ink-cupom)]">
                    O que esse plano cobre na prática
                  </h3>
                  <ul className="space-y-3 text-sm leading-relaxed text-[var(--ink-apoio)]">
                    {activeViewData.activeHints.map((hint) => (
                      <li key={hint.categoryId} className="flex items-start gap-3">
                        <CategoryIcon
                          categoryId={hint.categoryId}
                          size={16}
                          className="mt-1 shrink-0"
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
                </motion.section>
              </div>
            </div>
          </motion.div>
        </motion.div>
      ) : (
        <motion.div
          key={`plan-form-${effectiveMode}`}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.2, ease: EASE_SMOOTH }}
          className="px-4 sm:px-6 lg:px-8 pt-5 pb-36"
        >
          <motion.div
            variants={STAGGER_CONTAINER}
            initial="hidden"
            animate="show"
            className="space-y-7"
          >
            <motion.header
              variants={STAGGER_ITEM}
              className="flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="h-12 w-12 shrink-0 overflow-hidden rounded-2xl border border-[var(--border-etiqueta)]/80 shadow-warm-sm">
                  <img
                    src={`${import.meta.env.BASE_URL}logo.png`}
                    alt="Feira Certa"
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <h1 className="font-display text-2xl font-bold leading-snug tracking-normal text-[var(--ink-cupom)]">
                    {isEditing ? 'Editar plano do mês' : 'Nova compra do mês'}
                  </h1>
                  <p className="text-xs leading-relaxed text-[var(--ink-apoio)]">
                    Defina a casa, o teto e o foco. O resto fecha no centavo.
                  </p>
                </div>
              </div>
              {activeSession && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  transition={SPRING_SNAPPY}
                  onClick={() => setFormMode('view')}
                  className="min-h-11 rounded-2xl border border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] px-4 py-2 text-sm font-medium text-[var(--ink-apoio)] shadow-warm-sm"
                >
                  Voltar
                </motion.button>
              )}
            </motion.header>

            <div className="space-y-7 md:grid md:grid-cols-12 md:gap-7 md:items-start md:space-y-0">
              {/* Coluna Esquerda: Formulário Principal */}
              <div className="space-y-6 md:col-span-6 lg:col-span-5">
                {/* 1. Nome da compra */}
                <motion.div variants={STAGGER_ITEM} className="space-y-2.5">
                  <label
                    htmlFor="plan-title"
                    className="block text-sm font-semibold text-[var(--ink-cupom)]"
                  >
                    Nome da compra
                  </label>
                  <input
                    id="plan-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ex.: Mercado de Dezembro"
                    className="min-h-12 w-full rounded-2xl border border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] px-4 text-[var(--ink-cupom)] shadow-warm-sm focus:border-[var(--gold)] focus:outline-none"
                  />
                </motion.div>

                {/* 2. Pessoas na casa (layoutId animado elástico) */}
                <motion.div variants={STAGGER_ITEM} className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-[var(--ink-cupom)]">
                      Quantas pessoas moram na casa?
                    </span>
                    <span className="text-xs text-[var(--ink-apoio)]">
                      Ajusta pisos e quantidades
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-2 rounded-2xl border border-[var(--border-etiqueta)]/80 bg-[var(--surface-secundaria)]/65 p-1.5">
                    {[1, 2, 3, 4, 5].map((n) => {
                      const isSelected = n === 5 ? householdSize >= 5 : householdSize === n;
                      return (
                        <motion.button
                          key={n}
                          type="button"
                          whileTap={{ scale: 0.94 }}
                          transition={SPRING_SNAPPY}
                          onClick={() => setHouseholdSize(n === 5 ? Math.max(5, householdSize) : n)}
                          className={`relative min-h-11 rounded-xl font-display text-lg font-bold transition-colors ${
                            isSelected ? 'text-[var(--gold-bright)]' : 'text-[var(--ink-cupom)]'
                          }`}
                        >
                          {isSelected && (
                            <motion.span
                              layoutId="householdPill"
                              transition={SPRING_BOUNCY}
                              className="absolute inset-0 rounded-xl bg-[var(--espresso)] shadow-warm-sm"
                            />
                          )}
                          <span className="relative z-10">{n === 5 ? '5+' : n}</span>
                        </motion.button>
                      );
                    })}
                  </div>

                  <AnimatePresence initial={false}>
                    {householdSize >= 5 && (
                      <motion.div
                        initial={{ opacity: 0, y: -6, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -6, scale: 0.98 }}
                        transition={{ duration: 0.2, ease: EASE_SMOOTH }}
                      >
                        <div className="flex items-center justify-between rounded-2xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] px-3.5 py-2 shadow-warm-sm">
                          <span className="text-sm text-[var(--ink-apoio)]">
                            Número exato de pessoas
                          </span>
                          <div className="flex items-center gap-2">
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.94 }}
                              transition={SPRING_SNAPPY}
                              onClick={() => setHouseholdSize((h) => Math.max(5, h - 1))}
                              aria-label="Diminuir pessoas"
                              className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)]"
                            >
                              <Minus size={16} />
                            </motion.button>
                            <span className="w-8 text-center font-display text-lg font-bold tabular-nums">
                              {householdSize}
                            </span>
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.94 }}
                              transition={SPRING_SNAPPY}
                              onClick={() =>
                                setHouseholdSize((h) => Math.min(MAX_HOUSEHOLD_SIZE, h + 1))
                              }
                              aria-label="Aumentar pessoas"
                              className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-etiqueta)] bg-[var(--bg-gondola)]"
                            >
                              <Plus size={16} />
                            </motion.button>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>

                {/* 3. Orçamento total */}
                <motion.div variants={STAGGER_ITEM} className="space-y-2.5">
                  <label
                    htmlFor="plan-budget"
                    className="block text-sm font-semibold text-[var(--ink-cupom)]"
                  >
                    Orçamento total (R$)
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-display text-lg font-semibold text-[var(--gold)]">
                      R$
                    </span>
                    <input
                      id="plan-budget"
                      type="text"
                      inputMode="decimal"
                      value={budgetInput}
                      onChange={(e) => setBudgetInput(e.target.value)}
                      placeholder="1.200,00"
                      className="min-h-14 w-full rounded-2xl border border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] pl-12 pr-4 font-display text-2xl font-bold tabular-nums text-[var(--ink-cupom)] shadow-warm-sm focus:border-[var(--gold)] focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {QUICK_BUDGETS.map((val) => {
                      const selected = parsedBudgetCentavos === val;
                      return (
                        <motion.button
                          key={val}
                          type="button"
                          whileTap={{ scale: 0.94 }}
                          transition={SPRING_SNAPPY}
                          onClick={() =>
                            setBudgetInput(formatBRL(val).replace(/^R\$\s*/, ''))
                          }
                          className={`relative min-h-11 overflow-hidden rounded-xl border text-xs font-semibold tabular-nums transition-colors ${
                            selected
                              ? 'border-[var(--gold)] text-[var(--gold-soft-ink)]'
                              : 'border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] text-[var(--ink-cupom)]'
                          }`}
                        >
                          {selected && (
                            <motion.span
                              layoutId="quickBudgetPill"
                              transition={SPRING_BOUNCY}
                              className="absolute inset-0 bg-[var(--gold-soft)]"
                            />
                          )}
                          <span className="relative z-10">
                            {formatBRL(val).replace(',00', '')}
                          </span>
                        </motion.button>
                      );
                    })}
                  </div>
                </motion.div>

                {/* 4. Foco do mês (destaque animado layoutId elástico) */}
                <motion.div variants={STAGGER_ITEM} className="space-y-2.5">
                  <span className="block text-sm font-semibold text-[var(--ink-cupom)]">
                    Foco do mês
                  </span>
                  <div className="grid grid-cols-2 gap-3">
                    {FOCUS_MODE_IDS.map((modeId) => {
                      const preset = FOCUS_PRESETS[modeId];
                      const selected = focusMode === modeId;
                      return (
                        <motion.button
                          key={modeId}
                          type="button"
                          whileTap={{ scale: 0.94 }}
                          transition={SPRING_SNAPPY}
                          onClick={() => {
                            setFocusMode(modeId);
                            if (modeId !== 'personalizado') {
                              const next = {} as Record<CategoryId, number>;
                              for (const catId of CATEGORY_IDS) {
                                next[catId] = preset.weightsBps[catId];
                              }
                              setCustomWeightsMap(next);
                            }
                          }}
                          className={`relative overflow-hidden rounded-2xl border p-4 text-left transition-colors ${
                            selected
                              ? 'border-[var(--gold)] text-[var(--ink-sobre-escuro)]'
                              : 'border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] text-[var(--ink-cupom)] shadow-warm-sm'
                          }`}
                        >
                          {selected && (
                            <motion.span
                              layoutId="focusModeHighlight"
                              transition={SPRING_BOUNCY}
                              className="hero-espresso absolute inset-0"
                            />
                          )}
                          <div className="relative z-10 space-y-1">
                            <div
                              className={`text-sm font-bold ${
                                selected ? 'text-[var(--gold-bright)]' : 'text-[var(--ink-cupom)]'
                              }`}
                            >
                              {preset.shortName}
                            </div>
                            <div
                              className={`text-xs leading-relaxed ${
                                selected
                                  ? 'text-[var(--ink-sobre-escuro)]/80'
                                  : 'text-[var(--ink-apoio)]'
                              }`}
                            >
                              {preset.description}
                            </div>
                          </div>
                        </motion.button>
                      );
                    })}
                  </div>
                </motion.div>

                {/* Ajuste de pesos no modo Personalizado */}
                <AnimatePresence initial={false}>
                  {focusMode === 'personalizado' && (
                    <motion.section
                      initial={{ opacity: 0, y: -8, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -6, scale: 0.98 }}
                      transition={{ duration: 0.22, ease: EASE_SMOOTH }}
                    >
                      <div className="rounded-3xl border border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] p-5 space-y-4 shadow-warm-sm">
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-semibold text-[var(--ink-cupom)]">
                            Ajustar pesos por categoria
                          </h3>
                          <span className="text-xs text-[var(--ink-apoio)]">
                            Auto-normalizado para 100%
                          </span>
                        </div>
                        <div className="space-y-3.5">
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
                                  % ·{' '}
                                  <AnimatedMoney
                                    centavos={previewResult.allocations[cat.id].allocatedCentavos}
                                  />
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={60}
                                value={Math.round((customWeightsMap[cat.id] ?? 0) / 100)}
                                onChange={(e) => {
                                  const val = Number.parseInt(e.target.value, 10);
                                  setCustomWeightsMap((prev) => ({ ...prev, [cat.id]: val * 100 }));
                                }}
                                style={{ accentColor: getCategoryAccentVar(cat.id) }}
                                className="w-full"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    </motion.section>
                  )}
                </AnimatePresence>
              </div>

              {/* Coluna Direita: Prévia das categorias editáveis + Tradução física */}
              <div className="space-y-6 md:col-span-6 lg:col-span-7">
                {/* 5. Prévia instantânea das categorias + edição direta do valor R$ */}
                <motion.section
                  variants={STAGGER_ITEM}
                  className="rounded-3xl border border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] overflow-hidden shadow-warm-sm"
                >
                  <div className="flex items-center justify-between border-b border-[var(--border-etiqueta)]/80 bg-[var(--surface-secundaria)]/45 px-5 py-4">
                    <div>
                      <h2 className="font-display text-base font-bold text-[var(--ink-cupom)]">
                        Distribuição sugerida
                      </h2>
                      <p className="text-[11px] text-[var(--ink-apoio)]">
                        Toque em qualquer R$ para definir sua meta exata
                      </p>
                    </div>
                    <span className="font-display text-sm font-bold tabular-nums text-[var(--gold)]">
                      <AnimatedMoney centavos={previewResult.totalBudgetCentavos} />
                    </span>
                  </div>

                  {(previewResult.floorsApplied ||
                    previewResult.softCapsApplied ||
                    previewResult.warnings.length > 0) && (
                    <div className="border-b border-[var(--border-etiqueta)]/80 bg-[var(--status-atencao-bg)] px-5 py-3.5 space-y-2 text-xs leading-relaxed text-[var(--status-atencao)]">
                      {previewResult.floorsApplied && (
                        <div className="flex items-start gap-2">
                          <Info size={14} className="mt-0.5 shrink-0" />
                          <span>
                            Pisos viáveis ativados para {householdSize}{' '}
                            {householdSize === 1 ? 'pessoa' : 'pessoas'} — essenciais protegidos
                            sem estourar o total.
                          </span>
                        </div>
                      )}
                      {previewResult.softCapsApplied && (
                        <div className="flex items-start gap-2">
                          <Info size={14} className="mt-0.5 shrink-0" />
                          <span>
                            Teto suave aplicado em Limpeza e Higiene, reforçando alimentação.
                          </span>
                        </div>
                      )}
                      {previewResult.warnings.map((w, i) => (
                        <div key={i} className="flex items-start gap-2">
                          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                          <span>{w}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <motion.ul
                    variants={STAGGER_CONTAINER}
                    initial="hidden"
                    animate="show"
                    className="divide-y divide-[var(--border-etiqueta)]/65"
                  >
                    {CATEGORIES.map((cat, idx) => {
                      const alloc = previewResult.allocations[cat.id];
                      const ratio = alloc.weightBps / TOTAL_WEIGHT_BPS;
                      const pct = (alloc.weightBps / 100).toFixed(0);
                      const isEditingThis = editingCatId === cat.id;
                      return (
                        <motion.li
                          key={cat.id}
                          variants={STAGGER_ITEM}
                          className="px-5 py-3.5 text-sm space-y-2"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
                                style={{ backgroundColor: getCategoryBgVar(cat.id) }}
                              >
                                <CategoryIcon categoryId={cat.id} size={15} />
                              </span>
                              <div className="min-w-0">
                                <span className="block truncate font-semibold text-[var(--ink-cupom)]">
                                  {cat.name}
                                </span>
                                <span className="text-xs tabular-nums text-[var(--ink-apoio)]">
                                  {pct}%
                                </span>
                              </div>
                            </div>

                            {isEditingThis ? (
                              <div className="flex shrink-0 items-center gap-1.5">
                                <div className="relative">
                                  <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-[var(--gold)]">
                                    R$
                                  </span>
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    autoFocus
                                    value={editingCatValue}
                                    onChange={(e) => setEditingCatValue(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        applyCategoryTargetCentavos(cat.id, editingCatValue);
                                      } else if (e.key === 'Escape') {
                                        setEditingCatId(null);
                                      }
                                    }}
                                    aria-label={`Meta em reais para ${cat.shortName}`}
                                    className="h-9 w-28 rounded-xl border border-[var(--gold)] bg-[var(--bg-gondola)] pl-8 pr-2 text-right text-sm font-bold tabular-nums text-[var(--ink-cupom)] focus:outline-none"
                                  />
                                </div>
                                <motion.button
                                  type="button"
                                  whileTap={{ scale: 0.94 }}
                                  transition={SPRING_SNAPPY}
                                  onClick={() => applyCategoryTargetCentavos(cat.id, editingCatValue)}
                                  aria-label="Confirmar meta"
                                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--espresso)] text-[var(--gold-bright)]"
                                >
                                  <Check size={15} />
                                </motion.button>
                              </div>
                            ) : (
                              <motion.button
                                type="button"
                                whileTap={{ scale: 0.94 }}
                                transition={SPRING_SNAPPY}
                                onClick={() => {
                                  setEditingCatId(cat.id);
                                  setEditingCatValue(
                                    formatBRL(alloc.allocatedCentavos).replace(/^R\$\s*/, ''),
                                  );
                                }}
                                title={`Tocar para editar meta de ${cat.shortName}`}
                                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border-etiqueta)]/80 bg-[var(--bg-gondola)]/75 px-3 py-1.5 font-bold tabular-nums text-[var(--ink-cupom)] transition-colors hover:border-[var(--gold)] hover:bg-[var(--gold-soft)]/60"
                              >
                                <AnimatedMoney centavos={alloc.allocatedCentavos} />
                                <Edit3 size={12} className="text-[var(--gold)]" />
                              </motion.button>
                            )}
                          </div>
                          <AnimatedProgressBar
                            ratio={ratio}
                            colorStyle={getCategoryAccentVar(cat.id)}
                            trackClass="bg-[var(--surface-secundaria)]"
                            heightClass="h-1.5"
                            delay={idx * 0.03}
                          />
                        </motion.li>
                      );
                    })}
                  </motion.ul>
                </motion.section>

                {/* Tradução física realista */}
                <motion.section
                  variants={STAGGER_ITEM}
                  className="rounded-3xl border border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] p-5 sm:p-6 space-y-3 shadow-warm-sm"
                >
                  <h3 className="font-display text-sm font-bold text-[var(--ink-cupom)]">
                    Referência prática ({householdSize}{' '}
                    {householdSize === 1 ? 'pessoa' : 'pessoas'})
                  </h3>
                  <ul className="space-y-2.5 text-xs leading-relaxed text-[var(--ink-apoio)]">
                    {physicalHints.map((hint) => (
                      <li key={hint.categoryId} className="flex items-start gap-2.5">
                        <CategoryIcon
                          categoryId={hint.categoryId}
                          size={14}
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
                </motion.section>
              </div>
            </div>

            {formError && (
              <p role="alert" className="text-sm font-medium text-[var(--status-estouro)]">
                {formError}
              </p>
            )}

            <motion.button
              type="button"
              variants={STAGGER_ITEM}
              whileTap={{ scale: 0.94 }}
              transition={SPRING_SNAPPY}
              disabled={isSaving}
              onClick={() => void handleSubmitForm()}
              className="flex min-h-14 w-full md:max-w-md md:mx-auto items-center justify-center gap-2.5 rounded-2xl bg-[var(--market-green)] px-5 font-display text-base font-bold text-[var(--market-green-on)] shadow-warm-hero active:opacity-90 disabled:opacity-50"
            >
              <Check size={20} strokeWidth={2.5} />
              <span>{isEditing ? 'Salvar alterações do plano' : 'Começar compra do mês'}</span>
            </motion.button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
