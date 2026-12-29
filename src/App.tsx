import { useCallback, useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { BarChart3, ClipboardCheck, ShoppingCart, TrendingUp, Undo2 } from 'lucide-react';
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
import { db } from './storage/db';
import { addParsedItems, restoreItem } from './storage/sessionRepo';

const SELECTED_SESSION_STORAGE_KEY = 'feira-certa:selected-session-id';

export default function App() {
  const { route, query, navigate } = useHashRoute();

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
    id: Exclude<AppRoute, 'importar'>;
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
      <div className="min-h-dvh bg-[var(--bg-gondola)]">
        <div className="relative mx-auto flex min-h-dvh w-full max-w-5xl flex-col bg-[var(--bg-gondola)]">
          {/* Marca d'água oficial ultra-suave no fundo de todas as telas */}
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-0 flex items-center justify-center overflow-hidden select-none"
          >
            <img
              src={`${import.meta.env.BASE_URL}logo-mark.png`}
              alt=""
              draggable={false}
              className="h-[310px] w-[310px] md:h-[420px] md:w-[420px] object-contain opacity-[0.045] mix-blend-multiply"
            />
          </div>

          <div className="relative z-10">
            <PwaUpdateBanner />
          </div>

          <main className="relative z-10 flex-1 pb-[calc(6.5rem+var(--safe-bottom))] md:pb-28">
            {data.isLoading ? (
              <div className="flex flex-col items-center justify-center gap-3.5 px-5 py-20 text-center">
                <div className="h-9 w-9 animate-spin rounded-full border-2 border-[var(--border-etiqueta)] border-t-[var(--gold)]" />
                <p className="text-sm font-medium text-[var(--ink-apoio)]">
                  Preparando suas compras...
                </p>
              </div>
            ) : (
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={route}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                >
                  {route === 'importar' ? (
                    <ImportView
                      encodedData={query.get('d')}
                      onImportedSession={(sessionId) => {
                        handleSelectSession(sessionId);
                        navigate('mercado');
                      }}
                      onCancel={() => navigate('plano')}
                    />
                  ) : route === 'mercado' ? (
                    <MarketView
                      data={data}
                      priceHistory={priceHistory}
                      onGoToPlan={() => navigate('plano')}
                      onItemDeleted={handleItemDeleted}
                      onOpenAi={openAiSheet}
                    />
                  ) : route === 'raio-x' ? (
                    <RaioXView
                      data={data}
                      onSelectSession={handleSelectSession}
                      onGoToMarket={() => navigate('mercado')}
                      onGoToPlan={() => navigate('plano')}
                      onOpenAi={openAiSheet}
                    />
                  ) : route === 'historico' ? (
                    <HistoryView
                      onGoToRaioX={() => navigate('raio-x')}
                      onGoToPlan={() => navigate('plano')}
                    />
                  ) : (
                    <PlanView
                      sessions={data.sessions}
                      activeSession={data.activeSession}
                      budgets={data.budgets}
                      inCartCentavos={data.inCartCentavos}
                      onSelectSession={handleSelectSession}
                      onGoToMarket={() => navigate('mercado')}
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
              className="fixed inset-x-0 bottom-0 z-30 w-full border-t border-[#DFCEBA]/80 bg-[var(--surface-folha)]/95 px-3 sm:px-5 pt-2.5 pb-[calc(0.625rem+var(--safe-bottom))] backdrop-blur-md shadow-warm-md md:bottom-4 md:mx-auto md:max-w-2xl md:rounded-3xl md:border md:border-[#DFCEBA]/90 md:px-4 md:py-2 md:shadow-warm-hero"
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
                      onClick={() => navigate(item.id)}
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
                          className="absolute inset-0 rounded-2xl bg-[var(--espresso)] shadow-warm-sm"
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
