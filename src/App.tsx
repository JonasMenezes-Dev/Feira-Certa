import { useCallback, useEffect, useRef, useState } from 'react';
import { BarChart3, ClipboardCheck, ShoppingCart, Undo2 } from 'lucide-react';
import { ImportView } from './components/ImportView';
import { MarketView } from './components/MarketView';
import { PlanView } from './components/PlanView';
import { PwaUpdateBanner } from './components/PwaUpdateBanner';
import { RaioXView } from './components/RaioXView';
import { useHashRoute, type AppRoute } from './hooks/useHashRoute';
import { useSessionData } from './hooks/useSessionData';
import { restoreItem } from './storage/sessionRepo';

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
  ];

  return (
    <div className="min-h-dvh bg-[var(--bg-gondola)]">
      <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col bg-[var(--bg-gondola)] sm:border-x sm:border-[var(--border-etiqueta)]">
        <PwaUpdateBanner />

        <main className="flex-1 pb-[calc(4.5rem+var(--safe-bottom))]">
          {data.isLoading ? (
            <div className="px-4 py-12 text-center text-sm text-[var(--ink-apoio)]">
              Carregando suas compras...
            </div>
          ) : route === 'importar' ? (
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
              onGoToPlan={() => navigate('plano')}
              onItemDeleted={handleItemDeleted}
            />
          ) : route === 'raio-x' ? (
            <RaioXView
              data={data}
              onSelectSession={handleSelectSession}
              onGoToMarket={() => navigate('mercado')}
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
            />
          )}
        </main>

        {/* Toast Desfazer (5s) */}
        {undoToast && (
          <div
            role="status"
            className="fixed inset-x-0 bottom-[calc(5rem+var(--safe-bottom))] z-40 mx-auto max-w-[430px] px-4"
          >
            <div className="flex items-center justify-between gap-3 rounded-xl bg-[var(--ink-cupom)] px-4 py-3 text-sm text-white shadow-lg">
              <span className="truncate">"{undoToast.itemName}" excluído.</span>
              <button
                type="button"
                onClick={() => void handleUndoDelete()}
                className="flex min-h-9 shrink-0 items-center gap-1 rounded-lg bg-white/15 px-3 font-semibold text-white active:bg-white/25"
              >
                <Undo2 size={15} />
                <span>Desfazer</span>
              </button>
            </div>
          </div>
        )}

        {/* Navegação inferior fixa (3 abas na zona do polegar) */}
        {route !== 'importar' && (
          <nav
            aria-label="Navegação principal"
            className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-[430px] border-t border-[var(--border-etiqueta)] bg-[var(--surface-folha)] pb-[var(--safe-bottom)]"
          >
            <div className="grid grid-cols-3">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = route === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors ${
                      active
                        ? 'text-[var(--brand-feira)]'
                        : 'text-[var(--ink-apoio)]'
                    }`}
                  >
                    <Icon size={20} strokeWidth={active ? 2.4 : 1.8} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </nav>
        )}
      </div>
    </div>
  );
}
