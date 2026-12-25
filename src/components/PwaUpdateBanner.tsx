import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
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

  return (
    <AnimatePresence>
      {needRefresh && (
        <motion.div
          role="status"
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ type: 'spring', stiffness: 380, damping: 30 }}
          className="mx-4 mt-3 flex items-center justify-between gap-3 rounded-2xl border border-[var(--gold)]/35 bg-[var(--surface-folha)] px-3.5 py-2.5 text-sm text-[var(--ink-cupom)] shadow-warm-sm"
        >
          <div className="flex items-center gap-2 min-w-0">
            <RefreshCw size={16} className="shrink-0 text-[var(--gold)]" />
            <span className="truncate font-medium">
              Nova versão do Feira Certa pronta.
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => {
                if (updateFn) void updateFn();
              }}
              className="min-h-9 rounded-xl bg-[var(--espresso)] px-3 text-sm font-semibold text-[var(--ink-sobre-escuro)] active:bg-[var(--espresso-soft)]"
            >
              Atualizar
            </motion.button>
            <button
              type="button"
              onClick={() => setNeedRefresh(false)}
              aria-label="Fechar aviso de atualização"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--ink-apoio)] hover:bg-[var(--surface-secundaria)]"
            >
              <X size={16} />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
