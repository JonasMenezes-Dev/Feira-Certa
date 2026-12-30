import { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Award,
  Calculator,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Link2,
  LockOpen,
  MessageCircle,
  Receipt,
  RotateCcw,
  Share2,
  ShoppingBasket,
  Sparkles,
  Target,
  Upload,
  Users,
} from 'lucide-react';
import { CATEGORY_IDS, CATEGORY_MAP } from '../domain/categories';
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

interface RaioXViewProps {
  readonly data: ActiveSessionData;
  readonly onSelectSession: (sessionId: string) => void;
  readonly onGoToMarket: () => void;
  readonly onGoToPlan: () => void;
  readonly onOpenAi: (tab: AiTab) => void;
}

export function RaioXView({
  data,
  onSelectSession,
  onGoToMarket,
  onGoToPlan,
  onOpenAi,
}: RaioXViewProps) {
  const { activeSession, budgets, items, categoryStats } = data;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedAction, setCopiedAction] = useState<
    'whatsapp' | 'link' | 'list' | 'backup' | null
  >(null);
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

  const triggerCopiedBadge = (
    action: 'whatsapp' | 'link' | 'list' | 'backup',
  ) => {
    setCopiedAction(action);
    window.setTimeout(() => {
      setCopiedAction((curr) => (curr === action ? null : curr));
    }, 2200);
  };

  if (!activeSession) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.25, ease: EASE_SMOOTH }}
        className="px-4 sm:px-6 lg:px-8 py-16 text-center space-y-5"
      >
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--gold-soft)] text-[var(--gold)] shadow-warm-sm">
          <Receipt size={26} />
        </div>
        <h2 className="font-display text-xl font-bold text-[var(--ink-cupom)]">
          Nenhum Raio-X disponível
        </h2>
        <p className="mx-auto max-w-xs text-sm leading-relaxed text-[var(--ink-apoio)]">
          Crie uma compra na aba Plano para acompanhar os indicadores e compartilhar o
          resumo.
        </p>
        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          transition={SPRING_SNAPPY}
          onClick={onGoToPlan}
          className="min-h-12 rounded-2xl bg-[var(--espresso)] px-6 font-semibold text-[var(--ink-sobre-escuro)] shadow-warm-md"
        >
          Ir para Plano
        </motion.button>
      </motion.div>
    );
  }

  const totalSpent = data.inCartCentavos;
  const budgetTotal = activeSession.totalBudgetCentavos;
  const diff = budgetTotal - totalSpent;
  const pctBudgetUsed =
    budgetTotal > 0 ? Math.round((totalSpent * 100) / budgetTotal) : 0;
  const budgetRatio = budgetTotal > 0 ? totalSpent / budgetTotal : 0;

  const focusPreset = FOCUS_PRESETS[activeSession.focusMode];
  const primaryCat = focusPreset.primaryCategoryId;
  const primaryBudgetRow = primaryCat
    ? budgets.find((b) => b.categoryId === primaryCat)
    : undefined;
  const plannedFocusPct = primaryBudgetRow
    ? Math.round(primaryBudgetRow.weightBps / 100)
    : primaryCat
      ? Math.round(focusPreset.weightsBps[primaryCat] / 100)
      : null;
  const realizedFocusPct =
    primaryCat && totalSpent > 0
      ? Math.round((categoryStats[primaryCat].inCartCentavos * 100) / totalSpent)
      : 0;

  // 4 indicadores explicados
  const avgPerItemCentavos =
    data.inCartCount > 0 ? Math.round(totalSpent / data.inCartCount) : 0;
  const householdSize = Math.max(1, activeSession.householdSize);
  const costPerPersonCentavos = Math.round(totalSpent / householdSize);
  const primaryFocusSpentCentavos = primaryCat
    ? categoryStats[primaryCat].inCartCentavos
    : totalSpent;

  const categoriesWithinBudgetCount = CATEGORY_IDS.filter(
    (id) => categoryStats[id].status !== 'over',
  ).length;

  const focusStatusLabel = (() => {
    if (primaryCat) {
      const catShort = CATEGORY_MAP[primaryCat].shortName;
      if (totalSpent === 0) return `Foco ${focusPreset.shortName}: meta de ${plannedFocusPct}%`;
      const catStatus = categoryStats[primaryCat].status;
      if (catStatus === 'over') {
        return `Foco ${catShort}: ${realizedFocusPct}% (acima da meta)`;
      }
      return `Foco ${catShort}: ${realizedFocusPct}% de ${plannedFocusPct}% planejado`;
    }
    return `Foco ${focusPreset.shortName}: ${categoriesWithinBudgetCount}/${CATEGORY_IDS.length} corredores na meta`;
  })();

  const shareText = async (
    title: string,
    text: string,
    successCopyMsg: string,
    action: 'whatsapp' | 'link' | 'list',
  ) => {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title, text });
        triggerCopiedBadge(action);
        return;
      }
      await navigator.clipboard.writeText(text);
      triggerCopiedBadge(action);
      showTempFeedback(successCopyMsg);
    } catch {
      try {
        await navigator.clipboard.writeText(text);
        triggerCopiedBadge(action);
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
      'whatsapp',
    );
  };

  const handleShareListWhatsApp = () => {
    const text = formatWhatsAppShoppingList(activeSession, items);
    void shareText(
      `Lista ${activeSession.title}`,
      text,
      'Lista copiada! Agora é só colar no WhatsApp.',
      'list',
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
      'link',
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
    triggerCopiedBadge('backup');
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
    <div className="px-4 sm:px-6 lg:px-8 pt-5 pb-36 space-y-7">
      {/* Cabeçalho Raio-X */}
      <header className="space-y-1">
        <h1 className="font-display text-2xl font-bold tracking-normal text-[var(--ink-cupom)]">
          Raio-X da Compra
        </h1>
        <p className="text-sm leading-relaxed text-[var(--ink-apoio)]">{activeSession.title}</p>
      </header>

      <AnimatePresence>
        {feedback && (
          <motion.div
            role="status"
            initial={{ opacity: 0, y: -10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.97 }}
            transition={SPRING_SNAPPY}
            className="flex items-center gap-2.5 rounded-2xl border border-[var(--gold)]/35 bg-[var(--gold-soft)] px-4 py-3.5 text-sm font-medium text-[var(--gold-soft-ink)] shadow-warm-sm"
          >
            <CheckCircle2 size={17} className="shrink-0 text-[var(--gold)]" />
            <span>{feedback}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* CARTÃO-RESUMO EM LINGUAGEM HUMANA (ESPRESSO + DOURADO) */}
      <motion.section
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.28, ease: EASE_SMOOTH }}
        className="hero-espresso rounded-3xl border border-[var(--gold)]/25 p-5 space-y-5 shadow-warm-hero"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-xs text-[var(--ink-sobre-escuro)]/70">
              Total no carrinho
            </div>
            <div className="font-display text-3xl font-bold tabular-nums text-[var(--ink-sobre-escuro)]">
              <AnimatedMoney centavos={totalSpent} />
            </div>
          </div>
          <div className="space-y-0.5 text-right tabular-nums">
            <div className="text-xs text-[var(--ink-sobre-escuro)]/70">Meta do mês</div>
            <div className="font-display text-lg font-semibold text-[var(--gold-bright)]">
              <AnimatedMoney centavos={budgetTotal} />
            </div>
          </div>
        </div>

        {/* Barra de progresso do orçamento (GPU scaleX) */}
        <div className="space-y-2.5">
          <AnimatedProgressBar
            ratio={budgetRatio}
            colorClass={
              diff < 0
                ? 'bg-[#E0554B]'
                : pctBudgetUsed >= 85
                  ? 'bg-gradient-to-r from-[var(--market-orange)] to-[var(--market-orange-bright)]'
                  : 'bg-gradient-to-r from-[var(--market-green)] to-[var(--market-green-bright)]'
            }
            trackClass="bg-white/12"
            heightClass="h-2.5"
          />
          <p className="text-sm leading-relaxed text-[var(--ink-sobre-escuro)]/90 tabular-nums">
            {totalSpent === 0 ? (
              <>
                Seu orçamento de{' '}
                <AnimatedMoney
                  centavos={budgetTotal}
                  className="font-semibold text-[var(--gold-bright)]"
                />{' '}
                está pronto — comece marcando itens no carrinho.
              </>
            ) : diff >= 0 ? (
              <>
                Você usou {pctBudgetUsed}% do orçamento e ainda sobram{' '}
                <AnimatedMoney
                  centavos={diff}
                  className="font-semibold text-[var(--market-green-bright)]"
                />{' '}
                para a compra.
              </>
            ) : (
              <>
                A compra chegou a {pctBudgetUsed}% da meta — passou{' '}
                <AnimatedMoney
                  centavos={Math.abs(diff)}
                  className="font-semibold text-[#F7A39C]"
                />{' '}
                do combinado.
              </>
            )}
          </p>
        </div>

        {/* Selo explícito do Foco do Mês */}
        <div className="inline-flex items-center gap-2 rounded-2xl border border-[var(--gold)]/35 bg-[var(--gold)]/15 px-3.5 py-2 text-xs font-semibold text-[var(--gold-bright)] tabular-nums">
          <Target size={15} className="shrink-0" />
          <span>{focusStatusLabel}</span>
        </div>

        {data.pendingCount > 0 && activeSession.status !== 'completed' && (
          <div className="flex items-center gap-2.5 rounded-2xl bg-[#E5A037]/18 px-3.5 py-2.5 text-xs leading-relaxed text-[#F7CA79]">
            <AlertTriangle size={15} className="shrink-0" />
            <span>
              Ainda faltam {data.pendingCount}{' '}
              {data.pendingCount === 1 ? 'item pendente' : 'itens pendentes'} fora do
              carrinho.
            </span>
          </div>
        )}
      </motion.section>

      {/* Gatilho elegante: Analisar compra com IA */}
      <motion.button
        type="button"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, delay: 0.04, ease: EASE_SMOOTH }}
        whileTap={{ scale: 0.96 }}
        onClick={() => onOpenAi('raiox')}
        className="flex min-h-12 w-full items-center justify-between gap-3.5 rounded-3xl border border-[var(--gold)]/45 bg-[var(--gold-soft)]/85 px-5 py-4 text-left shadow-warm-sm"
      >
        <span className="flex items-center gap-3 min-w-0">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--espresso)] text-[var(--gold-bright)]">
            <Sparkles size={17} />
          </span>
          <span className="min-w-0 space-y-0.5">
            <span className="block text-sm font-bold text-[var(--gold-soft-ink)]">
              Analisar compra com IA
            </span>
            <span className="block text-xs leading-relaxed text-[var(--ink-apoio)]">
              Resumo inteligente e dicas de economia no carrinho
            </span>
          </span>
        </span>
        <span className="shrink-0 rounded-full bg-[var(--espresso)]/15 px-2.5 py-1 text-xs font-semibold text-[var(--gold-soft-ink)]">
          ✦ IA
        </span>
      </motion.button>

      {/* 4 INDICADORES EXPLICADOS (2x2 no celular, 4 colunas em dobráveis/tablets/desktop) */}
      <section className="space-y-3.5">
        <h2 className="px-1 font-display text-base font-bold text-[var(--ink-cupom)]">
          Entenda sua compra
        </h2>
        <motion.div
          variants={STAGGER_CONTAINER}
          initial="hidden"
          animate="show"
          className="grid grid-cols-2 md:grid-cols-4 gap-3.5 sm:gap-4"
        >
          {/* 1. Média por produto */}
          <motion.div
            variants={STAGGER_ITEM}
            whileTap={{ scale: 0.97 }}
            className="rounded-3xl border border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] p-4 space-y-2 shadow-warm-sm"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ink-apoio)]">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-[var(--market-green-soft)] text-[var(--market-green)]">
                <ShoppingBasket size={15} />
              </span>
              <span>Média por produto</span>
            </div>
            <div className="font-display text-xl font-bold tabular-nums text-[var(--ink-cupom)]">
              <AnimatedMoney centavos={avgPerItemCentavos} />
            </div>
            <p className="text-[11px] leading-relaxed text-[var(--ink-apoio)]">
              {data.inCartCount > 0
                ? `Valor médio de cada um dos ${data.inCartCount} itens no carrinho`
                : 'Valor médio de cada item assim que entrar no carrinho'}
            </p>
          </motion.div>

          {/* 2. Custo por pessoa */}
          <motion.div
            variants={STAGGER_ITEM}
            whileTap={{ scale: 0.97 }}
            className="rounded-3xl border border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] p-4 space-y-2 shadow-warm-sm"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ink-apoio)]">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-[var(--market-orange-soft)] text-[var(--market-orange)]">
                <Users size={15} />
              </span>
              <span>Custo por pessoa</span>
            </div>
            <div className="font-display text-xl font-bold tabular-nums text-[var(--ink-cupom)]">
              <AnimatedMoney centavos={costPerPersonCentavos} />
            </div>
            <p className="text-[11px] leading-relaxed text-[var(--ink-apoio)]">
              {householdSize === 1
                ? 'Calculado para 1 pessoa morando na casa'
                : `Dividido pelas ${householdSize} pessoas da casa`}
            </p>
          </motion.div>

          {/* 3. Peso do Foco */}
          <motion.div
            variants={STAGGER_ITEM}
            whileTap={{ scale: 0.97 }}
            className="rounded-3xl border border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] p-4 space-y-2 shadow-warm-sm"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ink-apoio)]">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-[var(--gold-soft)] text-[var(--gold)]">
                <Target size={15} />
              </span>
              <span>Peso do Foco</span>
            </div>
            <div className="font-display text-xl font-bold tabular-nums text-[var(--ink-cupom)]">
              {primaryCat && plannedFocusPct !== null
                ? `${realizedFocusPct}% de ${plannedFocusPct}%`
                : `${categoriesWithinBudgetCount}/${CATEGORY_IDS.length} na meta`}
            </div>
            <p className="text-[11px] leading-relaxed text-[var(--ink-apoio)] tabular-nums">
              {primaryCat ? (
                <>
                  {CATEGORY_MAP[primaryCat].shortName}:{' '}
                  <AnimatedMoney
                    centavos={primaryFocusSpentCentavos}
                    className="font-semibold text-[var(--ink-cupom)]"
                  />{' '}
                  no carrinho
                </>
              ) : (
                <>
                  Modo {focusPreset.shortName} ·{' '}
                  <AnimatedMoney
                    centavos={primaryFocusSpentCentavos}
                    className="font-semibold text-[var(--ink-cupom)]"
                  />
                </>
              )}
            </p>
          </motion.div>

          {/* 4. Previsão no caixa */}
          <motion.div
            variants={STAGGER_ITEM}
            whileTap={{ scale: 0.97 }}
            className="rounded-3xl border border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] p-4 space-y-2 shadow-warm-sm"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ink-apoio)]">
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl ${
                  data.projectedTotalCentavos > budgetTotal
                    ? 'bg-[var(--status-estouro-bg)] text-[var(--status-estouro)]'
                    : 'bg-[var(--cat-limpeza-bg)] text-[var(--cat-limpeza-ink)]'
                }`}
              >
                <Calculator size={15} />
              </span>
              <span>Previsão no caixa</span>
            </div>
            <div
              className={`font-display text-xl font-bold tabular-nums ${
                data.projectedTotalCentavos > budgetTotal
                  ? 'text-[var(--status-estouro)]'
                  : 'text-[var(--ink-cupom)]'
              }`}
            >
              <AnimatedMoney centavos={data.projectedTotalCentavos} />
            </div>
            <p className="text-[11px] leading-relaxed text-[var(--ink-apoio)]">
              {data.pendingCount > 0
                ? `Carrinho + estimativa dos ${data.pendingCount} ${
                    data.pendingCount === 1 ? 'item que falta' : 'itens que faltam'
                  }`
                : 'Todos os itens da lista já estão no carrinho'}
            </p>
          </motion.div>
        </motion.div>
      </section>

      {/* CORPO PRINCIPAL: Ranking (7 cols) + Top 5 & Conferência (5 cols) em dobráveis/tablets/desktop */}
      <div className="space-y-7 md:grid md:grid-cols-12 md:gap-7 md:items-start md:space-y-0">
      {/* ONDE O DINHEIRO FOI (RANKING DAS CATEGORIAS) */}
      <section className="space-y-3.5 md:col-span-7">
        <div className="px-1 space-y-0.5">
          <h2 className="font-display text-base font-bold text-[var(--ink-cupom)]">
            Onde o dinheiro foi
          </h2>
          <p className="text-xs leading-relaxed text-[var(--ink-apoio)]">
            Realizado comparado com a meta de cada corredor
          </p>
        </div>

        <ul className="space-y-3">
          {rankedCategories.map((row, index) => {
            const meta = CATEGORY_MAP[row.catId];
            const shareTenths =
              totalSpent > 0
                ? Math.floor((row.spent * 1000 + Math.floor(totalSpent / 2)) / totalSpent)
                : 0;
            const barRatio =
              row.limit > 0
                ? row.spent / row.limit
                : row.spent > 0
                  ? 1
                  : 0;
            const isOver = row.status === 'over';
            const aisleColor = getCategoryAccentVar(row.catId);

            return (
              <motion.li
                key={row.catId}
                initial={{ opacity: 0, y: 10, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{
                  duration: 0.24,
                  delay: index * 0.04,
                  ease: EASE_SMOOTH,
                }}
                className="relative overflow-hidden rounded-2xl border border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] pl-4.5 pr-4 py-3.5 space-y-2.5 shadow-warm-sm"
              >
                <span
                  aria-hidden="true"
                  className="absolute inset-y-0 left-0 w-[3.5px]"
                  style={{
                    backgroundColor: isOver
                      ? 'var(--status-estouro)'
                      : aisleColor,
                  }}
                />
                <div className="flex items-center justify-between gap-3 text-sm">
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                      style={{ backgroundColor: getCategoryBgVar(row.catId) }}
                    >
                      <CategoryIcon categoryId={row.catId} size={15} />
                    </span>
                    <div className="min-w-0 space-y-0.5">
                      <div className="truncate font-semibold text-[var(--ink-cupom)]">
                        {meta.name}
                      </div>
                      <div className="text-[11px] tabular-nums text-[var(--ink-apoio)]">
                        {Math.floor(shareTenths / 10)},{shareTenths % 10}% do total gasto
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 space-y-0.5 text-right tabular-nums">
                    <div className="font-bold text-[var(--ink-cupom)]">
                      <AnimatedMoney centavos={row.spent} />
                    </div>
                    <div className="text-[11px] text-[var(--ink-apoio)]">
                      meta <AnimatedMoney centavos={row.limit} />
                    </div>
                  </div>
                </div>

                <AnimatedProgressBar
                  ratio={barRatio}
                  colorClass={isOver ? 'bg-[var(--status-estouro)]' : undefined}
                  colorStyle={isOver ? undefined : aisleColor}
                  trackClass="bg-[var(--surface-secundaria)]"
                  heightClass="h-2"
                  delay={index * 0.04}
                />

                <div
                  className={`text-xs font-medium tabular-nums ${
                    row.diff < 0
                      ? 'text-[var(--status-estouro)]'
                      : 'text-[var(--status-saudavel)]'
                  }`}
                >
                  {row.diff >= 0 ? (
                    <>
                      Dentro da meta · sobram <AnimatedMoney centavos={row.diff} />
                    </>
                  ) : (
                    <>
                      Passou <AnimatedMoney centavos={Math.abs(row.diff)} /> da meta
                    </>
                  )}
                </div>
              </motion.li>
            );
          })}
        </ul>
      </section>

      {/* COLUNA DIREITA: TOP 5 + CONFERÊNCIA NO CAIXA & COMPARTILHAMENTO */}
      <div className="space-y-6 md:col-span-5">
      {/* TOP 5 ITENS QUE MAIS PESARAM */}
      {topItems.length > 0 && (
        <section className="rounded-3xl border border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] overflow-hidden shadow-warm-sm">
          <div className="flex items-center gap-2.5 border-b border-[var(--border-etiqueta)]/80 bg-[var(--surface-secundaria)]/40 px-5 py-4">
            <Award size={18} className="text-[var(--gold)]" />
            <h2 className="font-display text-base font-bold text-[var(--ink-cupom)]">
              Top {topItems.length} itens que mais pesaram
            </h2>
          </div>
          <motion.ul
            variants={STAGGER_CONTAINER}
            initial="hidden"
            animate="show"
            className="divide-y divide-[var(--border-etiqueta)]/65"
          >
            {topItems.map((item, idx) => {
              const isMedal = idx < 3;
              return (
                <motion.li
                  key={item.id}
                  variants={STAGGER_ITEM}
                  className="flex items-center justify-between gap-3 px-5 py-3.5 text-sm"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <motion.span
                      initial={{ scale: 0.7, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ ...SPRING_BOUNCY, delay: 0.06 + idx * 0.045 }}
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-display text-xs font-bold tabular-nums ${
                        idx === 0
                          ? 'bg-[var(--espresso)] text-[var(--gold-bright)]'
                          : isMedal
                            ? 'bg-[var(--gold-soft)] text-[var(--gold-soft-ink)]'
                            : 'bg-[var(--surface-secundaria)] text-[var(--ink-apoio)]'
                      }`}
                    >
                      {idx + 1}
                    </motion.span>
                    <div className="min-w-0 space-y-0.5">
                      <div className="truncate font-semibold text-[var(--ink-cupom)]">
                        {item.name}
                      </div>
                      <div className="text-xs text-[var(--ink-apoio)]">
                        {CATEGORY_MAP[item.categoryId].shortName}
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 font-bold tabular-nums text-[var(--ink-cupom)]">
                    <AnimatedMoney centavos={item.totalCentavos} />
                  </span>
                </motion.li>
              );
            })}
          </motion.ul>
        </section>
      )}

      {/* CONFERÊNCIA NO CAIXA & COMPARTILHAMENTO */}
      <section className="rounded-3xl border border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] p-5 space-y-3.5 shadow-warm-sm">
        <div className="flex items-center gap-2.5">
          <Share2 size={17} className="text-[var(--gold)]" />
          <h2 className="font-display text-base font-bold text-[var(--ink-cupom)]">
            Conferência no caixa e envio
          </h2>
        </div>

        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          transition={SPRING_SNAPPY}
          disabled={isBusy}
          onClick={() => void handleToggleComplete()}
          className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-4 font-semibold transition-colors ${
            activeSession.status === 'completed'
              ? 'border border-[var(--border-etiqueta)]/80 bg-[var(--surface-secundaria)] text-[var(--ink-cupom)]'
              : 'bg-[var(--market-green)] text-[var(--market-green-on)] shadow-warm-sm active:opacity-90'
          }`}
        >
          {activeSession.status === 'completed' ? (
            <>
              <LockOpen size={17} />
              <span>Reabrir compra para edição</span>
            </>
          ) : (
            <>
              <CheckCircle2 size={17} />
              <span>Encerrar compra e salvar preços</span>
            </>
          )}
        </motion.button>

        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          transition={SPRING_SNAPPY}
          onClick={handleShareSummaryWhatsApp}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-[var(--market-green)]/35 bg-[var(--market-green-soft)] px-4 text-sm font-semibold text-[var(--market-green-ink)]"
        >
          <AnimatePresence mode="wait" initial={false}>
            {copiedAction === 'whatsapp' ? (
              <motion.span
                key="wa-copied"
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.85 }}
                transition={SPRING_BOUNCY}
                className="inline-flex items-center gap-2 text-[var(--status-saudavel)]"
              >
                <Check size={17} />
                <span>Copiado!</span>
              </motion.span>
            ) : (
              <motion.span
                key="wa-idle"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.14 }}
                className="inline-flex items-center gap-2"
              >
                <MessageCircle size={17} className="text-[var(--market-green)]" />
                <span>Enviar resumo no WhatsApp</span>
              </motion.span>
            )}
          </AnimatePresence>
        </motion.button>

        <div className="grid grid-cols-2 gap-2.5">
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            transition={SPRING_SNAPPY}
            onClick={() => void handleShareLink()}
            className="flex min-h-12 items-center justify-center gap-1.5 rounded-2xl border border-[var(--border-etiqueta)]/80 bg-[var(--bg-gondola)]/70 px-3 text-sm font-medium text-[var(--ink-cupom)]"
          >
            <AnimatePresence mode="wait" initial={false}>
              {copiedAction === 'link' ? (
                <motion.span
                  key="link-copied"
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.85 }}
                  transition={SPRING_BOUNCY}
                  className="inline-flex items-center gap-1.5 font-semibold text-[var(--status-saudavel)]"
                >
                  <Check size={16} />
                  <span>Copiado!</span>
                </motion.span>
              ) : (
                <motion.span
                  key="link-idle"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.14 }}
                  className="inline-flex items-center gap-1.5"
                >
                  <Link2 size={16} className="text-[var(--gold)]" />
                  <span>Link da lista</span>
                </motion.span>
              )}
            </AnimatePresence>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            transition={SPRING_SNAPPY}
            onClick={handleShareListWhatsApp}
            className="flex min-h-12 items-center justify-center gap-1.5 rounded-2xl border border-[var(--border-etiqueta)]/80 bg-[var(--bg-gondola)]/70 px-3 text-sm font-medium text-[var(--ink-cupom)]"
          >
            <AnimatePresence mode="wait" initial={false}>
              {copiedAction === 'list' ? (
                <motion.span
                  key="list-copied"
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.85 }}
                  transition={SPRING_BOUNCY}
                  className="inline-flex items-center gap-1.5 font-semibold text-[var(--status-saudavel)]"
                >
                  <Check size={16} />
                  <span>Copiado!</span>
                </motion.span>
              ) : (
                <motion.span
                  key="list-idle"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.14 }}
                  className="inline-flex items-center gap-1.5"
                >
                  <Copy size={16} className="text-[var(--gold)]" />
                  <span>Copiar lista</span>
                </motion.span>
              )}
            </AnimatePresence>
          </motion.button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            transition={SPRING_SNAPPY}
            onClick={() => void handleExportBackup()}
            className="flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] px-3 text-xs font-medium text-[var(--ink-apoio)]"
          >
            <AnimatePresence mode="wait" initial={false}>
              {copiedAction === 'backup' ? (
                <motion.span
                  key="backup-saved"
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.85 }}
                  transition={SPRING_BOUNCY}
                  className="inline-flex items-center gap-1.5 font-semibold text-[var(--status-saudavel)]"
                >
                  <Check size={15} />
                  <span>Backup salvo!</span>
                </motion.span>
              ) : (
                <motion.span
                  key="backup-idle"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.14 }}
                  className="inline-flex items-center gap-1.5"
                >
                  <Download size={15} />
                  <span>Exportar backup</span>
                </motion.span>
              )}
            </AnimatePresence>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            transition={SPRING_SNAPPY}
            disabled={isBusy}
            onClick={() => fileInputRef.current?.click()}
            className="flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] px-3 text-xs font-medium text-[var(--ink-apoio)]"
          >
            <Upload size={15} />
            <span>Importar backup</span>
          </motion.button>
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

        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          transition={SPRING_SNAPPY}
          disabled={isBusy}
          onClick={() => void handleCloneNextMonth()}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)] px-4 text-sm font-semibold text-[var(--ink-cupom)]"
        >
          <RotateCcw size={16} className="text-[var(--gold)]" />
          <span>Repetir compra para o próximo mês</span>
        </motion.button>
      </section>
      </div>
      </div>
    </div>
  );
}
