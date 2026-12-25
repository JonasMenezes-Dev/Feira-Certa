import { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { registerSW } from 'virtual:pwa-register';
import { requestPersistentStorage } from '../storage/db';

export function PwaUpdateBanner() {
  const [needRefresh, setNeedRefresh] = useState(false);
  const [updateFn, setUpdateFn] = useState<(() => Promise<void>) | null>(null);

  useEffect(() => {
    void requestPersistentStorage();

    try {
      const updateSW = registerSW({
        immediate: false,
        onNeedRefresh() {
          setNeedRefresh(true);
        },
        onOfflineReady() {
          // Offline pronto silenciosamente
        },
      });
      setUpdateFn(() => () => updateSW(true));
    } catch {
      // Ambiente de teste ou sem service worker
    }
  }, []);

  if (!needRefresh) return null;

  return (
    <div
      role="status"
      className="mx-4 mt-3 flex items-center justify-between gap-3 rounded-xl border border-[var(--border-etiqueta)] bg-[var(--surface-folha)] px-3.5 py-2.5 text-sm text-[var(--ink-cupom)]"
    >
      <div className="flex items-center gap-2 min-w-0">
        <RefreshCw size={16} className="shrink-0 text-[var(--brand-feira)]" />
        <span className="truncate">Nova versão do Feira Certa disponível.</span>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => {
            if (updateFn) void updateFn();
          }}
          className="min-h-9 rounded-lg bg-[var(--brand-feira)] px-3 text-sm font-medium text-white active:bg-[var(--brand-feira-hover)]"
        >
          Atualizar
        </button>
        <button
          type="button"
          onClick={() => setNeedRefresh(false)}
          aria-label="Fechar aviso de atualização"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--ink-apoio)] hover:bg-[var(--bg-gondola)]"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
