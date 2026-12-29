import { useCallback, useEffect, useRef, useState, type TouchEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  BarChart3,
  ClipboardCheck,
  Moon,
  ShoppingCart,
  Sun,
  TrendingUp,
  Undo2,
} from 'lucide-react';
import { AiAssistantSheet, type AiTab } from './components/AiAssistantSheet';
import { HistoryView } from './components/HistoryView';
import { ImportView } from './components/ImportView';
import { MarketView } from './components/MarketView';
import { PlanView } from './components/PlanView';
import { PwaUpdateBanner } from './components/PwaUpdateBanner';
import { RaioXView } from './components/RaioXView';
import type { ParsedListItem } from './domain/types';
import { useHashRoute, type AppRoute } from './hooks/useHashRoute';
import { useSessionData } from './hooks/useSessionData';
import { useTheme } from './hooks/useTheme';
import { db } from './storage/db';
import { addParsedItems, restoreItem } from './storage/sessionRepo';

const SELECTED_SESSION_STORAGE_KEY = 'feira-certa:selected-session-id';

type MainTabRoute = Exclude<AppRoute, 'importar'>;

const TAB_ORDER: readonly MainTabRoute[] = [
  'plano',
  'mercado',
  'raio-x',
  'historico',
];

const TAB_INDEX: Readonly<Record<MainTabRoute, number>> = {
  plano: 0,
  mercado: 1,
  'raio-x': 2,
  historico: 3,
};

const PAGE_VARIANTS = {
  enter: (direction: number) => ({
    x: direction > 0 ? 72 : -72,
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (direction: number) => ({
    x: direction > 0 ? -72 : 72,
    opacity: 0,
  }),
};

const PAGE_TRANSITION = {
  x: { type: 'spring' as const, stiffness: 360, damping: 34 },
  opacity: { duration: 0.18 },
};

function isMainTabRoute(route: AppRoute): route is MainTabRoute {
  return route !== 'importar';
}

export default function App() {
  const { route, query, navigate } = useHashRoute();
  const { isDark, toggleTheme } = useTheme();

  // Rastreia direção da transição lateral entre abas (1 = direita, -1 = esquerda)
  const prevRouteRef = useRef<AppRoute>(route);
  const directionRef = useRef<1 | -1>(1);
  if (prevRouteRef.current !== route) {
    if (isMainTabRoute(prevRouteRef.current) && isMainTabRoute(route)) {
      directionRef.current =
        TAB_INDEX[route] >= TAB_INDEX[prevRouteRef.current] ? 1 : -1;
    } else {
      directionRef.current = 1;
    }
    prevRouteRef.current = route;
  }
  const direction = directionRef.current;

  const navigateToTab = useCallback(
    (target: AppRoute) => {
      if (isMainTabRoute(route) && isMainTabRoute(target) && route !== target) {
        directionRef.current = TAB_INDEX[target] >= TAB_INDEX[route] ? 1 : -1;
      }
      navigate(target);
    },
    [route, navigate],
  );

  // Detecção leve de swipe horizontal no celular entre abas principais
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(SELECTED_SESSION_STORAGE_KEY);
    } catch {
      return null;
    }
  });

  const handleSelectSession = useCallback((id: string) => {
    setSelectedSessionId(id);
    try {
      localStorage.setItem(SELECTED_SESSION_STORAGE_KEY, id);
    } catch {
      // Silencioso em modo privado
    }
  }, []);

  const data = useSessionData(selectedSessionId);
  const priceHistory = useLiveQuery(() => db.priceHistory.toArray(), []) ?? [];

  // Assistente de IA opcional (Gemini BYOK)
  const [aiSheetOpen, setAiSheetOpen] = useState(false);
  const [aiInitialTab, setAiInitialTab] = useState<AiTab>('photo');

  const openAiSheet = useCallback((tab: AiTab) => {
    setAiInitialTab(tab);
    setAiSheetOpen(true);
  }, []);

  const handleTouchStart = useCallback(
    (event: TouchEvent<HTMLElement>) => {
      if (!isMainTabRoute(route) || aiSheetOpen) {
        touchStartRef.current = null;
        return;
      }
      if (event.touches.length !== 1) {
        touchStartRef.current = null;
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target?.closest(
          'input[type="range"], [role="dialog"][aria-modal="true"], [data-no-swipe]',
        )
      ) {
        touchStartRef.current = null;
        return;
      }
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) {
        touchStartRef.current = null;
        return;
      }
      const touch = event.touches[0];
      if (!touch) return;
      touchStartRef.current = { x: touch.clientX, y: touch.clientY };
    },
    [route, aiSheetOpen],
  );

  const handleTouchEnd = useCallback(
    (event: TouchEvent<HTMLElement>) => {
      const start = touchStartRef.current;
      touchStartRef.current = null;
      if (!start || !isMainTabRoute(route) || aiSheetOpen) return;

      const touch = event.changedTouches[0];
      if (!touch) return;

      const deltaX = touch.clientX - start.x;
      const deltaY = touch.clientY - start.y;
      const absX = Math.abs(deltaX);
      const absY = Math.abs(deltaY);

      if (absX < 72 || absX <= absY * 1.6) return;

      const currentIdx = TAB_INDEX[route];
      if (deltaX < 0 && currentIdx < TAB_ORDER.length - 1) {
        const nextTab = TAB_ORDER[currentIdx + 1];
        if (nextTab) navigateToTab(nextTab);
      } else if (deltaX > 0 && currentIdx > 0) {
        const prevTab = TAB_ORDER[currentIdx - 1];
        if (prevTab) navigateToTab(prevTab);
      }
    },
    [route, aiSheetOpen, navigateToTab],
  );

  const handleImportParsedItems = useCallback(
    async (parsedItems: readonly ParsedListItem[]) => {
      if (!data.activeSession || parsedItems.length === 0) return;
      await addParsedItems(data.activeSession.id, parsedItems, 'sum');
    },
    [data.activeSession],
  );

  // Toast "Desfazer" de 5s para exclusão de item
  const [undoToast, setUndoToast] = useState<{
    itemId: string;
    itemName: string;
  } | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  const handleItemDeleted = useCallback((itemId: string, itemName: string) => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
    }
    setUndoToast({ itemId, itemName });
    undoTimerRef.current = window.setTimeout(() => {
      setUndoToast(null);
      undoTimerRef.current = null;
    }, 5000);
  }, []);

  const handleUndoDelete = async () => {
    if (!undoToast) return;
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    await restoreItem(undoToast.itemId);
    setUndoToast(null);
  };

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
    };
  }, []);

  const navItems: readonly {
    id: MainTabRoute;
    label: string;
    icon: typeof ClipboardCheck;
  }[] = [
    { id: 'plano', label: 'Plano', icon: ClipboardCheck },
    { id: 'mercado', label: 'Mercado', icon: ShoppingCart },
    { id: 'raio-x', label: 'Raio-X', icon: BarChart3 },
    { id: 'historico', label: 'Histórico', icon: TrendingUp },
  ];

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-dvh bg-[var(--bg-gondola)] transition-colors duration-200">
        <div className="relative mx-auto flex min-h-dvh w-full max-w-5xl flex-col bg-[var(--bg-gondola)] transition-colors duration-200">
          {/* Marca d'água oficial ultra-suave no fundo de todas as telas */}
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-0 flex items-center justify-center overflow-hidden select-none"
          >
            <img
              src={`${import.meta.env.BASE_URL}logo-mark.png`}
              alt=""
              draggable={false}
              className={`h-[310px] w-[310px] md:h-[420px] md:w-[420px] object-contain transition-opacity duration-300 ${
                isDark
                  ? 'opacity-[0.06] invert brightness-150'
                  : 'opacity-[0.045] mix-blend-multiply'
              }`}
            />
          </div>

          <div className="relative z-10">
            <PwaUpdateBanner />
          </div>

          {/* Barra superior discreta com alternância de tema Claro / Empório Noturno */}
          <div className="relative z-20 flex items-center justify-end px-4 sm:px-6 lg:px-8 pt-3 -mb-2">
            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={toggleTheme}
              aria-label={isDark ? 'Ativar tema claro' : 'Ativar tema escuro'}
              title={isDark ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-[var(--border-etiqueta)] bg-[var(--surface-folha)]/90 px-3.5 text-xs font-semibold text-[var(--ink-apoio)] shadow-warm-sm backdrop-blur-md transition-colors hover:border-[var(--gold)]/55 hover:text-[var(--ink-cupom)]"
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={isDark ? 'sun' : 'moon'}
                  initial={{ rotate: -45, opacity: 0, scale: 0.7 }}
                  animate={{ rotate: 0, opacity: 1, scale: 1 }}
                  exit={{ rotate: 45, opacity: 0, scale: 0.7 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  className="flex items-center justify-center text-[var(--gold)]"
                >
                  {isDark ? <Sun size={15} /> : <Moon size={15} />}
                </motion.span>
              </AnimatePresence>
              <span>{isDark ? 'Claro' : 'Escuro'}</span>
            </motion.button>
          </div>

          <main
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            className="relative z-10 flex-1 overflow-x-hidden pb-[calc(6.5rem+var(--safe-bottom))] md:pb-28"
          >
            {data.isLoading ? (
              <div className="flex flex-col items-center justify-center gap-3.5 px-5 py-20 text-center">
                <div className="h-9 w-9 animate-spin rounded-full border-2 border-[var(--border-etiqueta)] border-t-[var(--gold)]" />
                <p className="text-sm font-medium text-[var(--ink-apoio)]">
                  Preparando suas compras...
                </p>
              </div>
            ) : (
              <AnimatePresence
                mode="popLayout"
                initial={false}
                custom={direction}
              >
                <motion.div
                  key={route}
                  custom={direction}
                  variants={PAGE_VARIANTS}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={PAGE_TRANSITION}
                  className="w-full"
                >
                  {route === 'importar' ? (
                    <ImportView
                      encodedData={query.get('d')}
                      onImportedSession={(sessionId) => {
                        handleSelectSession(sessionId);
                        navigateToTab('mercado');
                      }}
                      onCancel={() => navigateToTab('plano')}
                    />
                  ) : route === 'mercado' ? (
                    <MarketView
                      data={data}
                      priceHistory={priceHistory}
                      onGoToPlan={() => navigateToTab('plano')}
                      onItemDeleted={handleItemDeleted}
                      onOpenAi={openAiSheet}
                    />
                  ) : route === 'raio-x' ? (
                    <RaioXView
                      data={data}
                      onSelectSession={handleSelectSession}
                      onGoToMarket={() => navigateToTab('mercado')}
                      onGoToPlan={() => navigateToTab('plano')}
                      onOpenAi={openAiSheet}
                    />
                  ) : route === 'historico' ? (
                    <HistoryView
                      onGoToRaioX={() => navigateToTab('raio-x')}
                      onGoToPlan={() => navigateToTab('plano')}
                    />
                  ) : (
                    <PlanView
                      sessions={data.sessions}
                      activeSession={data.activeSession}
                      budgets={data.budgets}
                      inCartCentavos={data.inCartCentavos}
                      onSelectSession={handleSelectSession}
                      onGoToMarket={() => navigateToTab('mercado')}
                      onOpenAi={openAiSheet}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            )}
          </main>

          {/* Toast Desfazer (5s) com mola */}
          <AnimatePresence>
            {undoToast && (
              <motion.div
                role="status"
                initial={{ opacity: 0, y: 24, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 20, scale: 0.96 }}
                transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                className="fixed inset-x-0 bottom-[calc(6.1rem+var(--safe-bottom))] md:bottom-24 z-40 mx-auto w-full max-w-md px-4"
              >
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--gold)]/30 bg-[var(--espresso)] px-4 py-3.5 text-sm leading-snug text-[var(--ink-sobre-escuro)] shadow-warm-hero">
                  <span className="truncate tracking-[0.01em]">
                    "{undoToast.itemName}" removido.
                  </span>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    onClick={() => void handleUndoDelete()}
                    className="flex min-h-9 shrink-0 items-center gap-2 rounded-xl bg-[var(--gold)]/20 px-3.5 py-2 font-semibold text-[var(--gold-bright)] active:bg-[var(--gold)]/30"
                  >
                    <Undo2 size={15} />
                    <span>Desfazer</span>
                  </motion.button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Navegação inferior fixa — 100% no celular, dock flutuante centralizada em dobráveis/tablets/desktop */}
          {route !== 'importar' && (
            <nav
              aria-label="Navegação principal"
              className="fixed inset-x-0 bottom-0 z-30 w-full border-t border-[var(--border-etiqueta)]/80 bg-[var(--surface-folha)]/95 px-3 sm:px-5 pt-2.5 pb-[calc(0.625rem+var(--safe-bottom))] backdrop-blur-md shadow-warm-md md:bottom-4 md:mx-auto md:max-w-2xl md:rounded-3xl md:border md:border-[var(--border-etiqueta)]/90 md:px-4 md:py-2 md:shadow-warm-hero"
            >
              <div className="grid grid-cols-4 gap-2">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = route === item.id;
                  return (
                    <motion.button
                      key={item.id}
                      type="button"
                      whileTap={{ scale: 0.95 }}
                      onClick={() => navigateToTab(item.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`relative flex min-h-[54px] flex-col items-center justify-center gap-1.5 rounded-2xl px-2 text-xs font-semibold tracking-[0.015em] leading-snug transition-colors ${
                        active
                          ? 'text-[var(--ink-sobre-escuro)]'
                          : 'text-[var(--ink-apoio)] hover:text-[var(--ink-cupom)]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="activeNavPill"
                          transition={{
                            type: 'spring',
                            stiffness: 420,
                            damping: 32,
                          }}
                          className="absolute inset-0 rounded-2xl bg-[var(--espresso)] border border-[var(--gold)]/25 shadow-warm-sm"
                        />
                      )}
                      <motion.span
                        animate={active ? { y: -1, scale: 1.08 } : { y: 0, scale: 1 }}
                        transition={{ type: 'spring', stiffness: 450, damping: 24 }}
                        className={`relative z-10 ${
                          active ? 'text-[var(--gold-bright)]' : ''
                        }`}
                      >
                        <Icon size={19} strokeWidth={active ? 2.3 : 1.85} />
                      </motion.span>
                      <span className="relative z-10">{item.label}</span>
                    </motion.button>
                  );
                })}
              </div>
            </nav>
          )}
          {/* Assistente IA opcional (Gemini) */}
          <AiAssistantSheet
            open={aiSheetOpen}
            onClose={() => setAiSheetOpen(false)}
            initialTab={aiInitialTab}
            session={data.activeSession}
            budgets={data.budgets}
            items={data.items}
            learnedMap={data.learnedCategoriesMap}
            onImportItems={handleImportParsedItems}
          />
        </div>
      </div>
    </MotionConfig>
  );
}
