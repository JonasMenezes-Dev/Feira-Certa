import { useEffect, useId, useRef, useState, type FormEvent, type JSX } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { Camera, Keyboard, ScanBarcode, X } from 'lucide-react';

export interface BarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (barcode: string) => void;
}

const SUPPORTED_BARCODE_FORMATS: Html5QrcodeSupportedFormats[] = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
];

async function stopAndClearScanner(scanner: Html5Qrcode | null): Promise<void> {
  if (!scanner) return;
  try {
    await scanner.stop().catch(() => {});
  } finally {
    try {
      scanner.clear();
    } catch {
      // Ignora erro caso o container já tenha sido desmontado
    }
  }
}

export function BarcodeScannerModal({
  open,
  onClose,
  onDetected,
}: BarcodeScannerModalProps): JSX.Element | null {
  const reactId = useId();
  const readerElementId = `feira-barcode-reader-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const hasScannedRef = useRef(false);
  const onDetectedRef = useRef(onDetected);
  const onCloseRef = useRef(onClose);

  const [cameraState, setCameraState] = useState<'starting' | 'ready' | 'error'>('starting');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [showManualInput, setShowManualInput] = useState(false);
  const [manualCode, setManualCode] = useState('');

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  useEffect(() => {
    if (!open) {
      hasScannedRef.current = false;
      setShowManualInput(false);
      setManualCode('');
      setCameraError(null);
      setCameraState('starting');
      return;
    }

    if (showManualInput) {
      const active = scannerRef.current;
      scannerRef.current = null;
      void stopAndClearScanner(active);
      return;
    }

    let cancelled = false;
    hasScannedRef.current = false;
    setCameraState('starting');
    setCameraError(null);

    const startScanner = async () => {
      // Aguarda um frame para garantir que o nó DOM do modal foi montado
      await new Promise((resolve) => requestAnimationFrame(resolve));
      if (cancelled) return;

      const container = document.getElementById(readerElementId);
      if (!container) return;

      const scanner = new Html5Qrcode(readerElementId, {
        formatsToSupport: SUPPORTED_BARCODE_FORMATS,
        experimentalFeatures: { useBarCodeDetectorIfSupported: true },
        verbose: false,
      });
      scannerRef.current = scanner;

      try {
        await scanner.start(
          { facingMode: 'environment' },
          {
            fps: 12,
            qrbox: { width: 260, height: 130 },
          },
          (decodedText) => {
            if (cancelled || hasScannedRef.current) return;
            const cleaned = decodedText.replace(/\D/g, '') || decodedText.trim();
            if (!cleaned) return;

            hasScannedRef.current = true;
            if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
              navigator.vibrate(60);
            }

            const current = scannerRef.current;
            scannerRef.current = null;
            void stopAndClearScanner(current);
            onDetectedRef.current(cleaned);
          },
          () => {
            // Frame sem código detectado — silencioso por design
          },
        );

        if (cancelled) {
          scannerRef.current = null;
          await stopAndClearScanner(scanner);
          return;
        }

        setCameraState('ready');
      } catch {
        if (cancelled) return;
        scannerRef.current = null;
        await stopAndClearScanner(scanner);
        setCameraState('error');
        setCameraError(
          'Não foi possível acessar a câmera. Verifique a permissão ou digite o código abaixo.',
        );
      }
    };

    void startScanner();

    return () => {
      cancelled = true;
      const active = scannerRef.current;
      scannerRef.current = null;
      void stopAndClearScanner(active);
    };
  }, [open, showManualInput, readerElementId]);

  const handleManualSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (hasScannedRef.current) return;
    const cleaned = manualCode.replace(/\D/g, '');
    if (cleaned.length < 4) return;

    hasScannedRef.current = true;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(40);
    }
    onDetectedRef.current(cleaned);
  };

  if (!open) {
    return null;
  }

  return (
    <AnimatePresence>
      <motion.div
        key="barcode-scanner-overlay"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18 }}
        className="fixed inset-0 z-50 flex items-stretch md:items-center justify-center bg-[#2B1B12] md:bg-[#1C110B]/70 md:backdrop-blur-sm md:p-6"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        role="dialog"
        aria-modal="true"
        aria-label="Leitor de código de barras"
      >
        <div className="flex w-full md:max-w-xl md:max-h-[88dvh] flex-col overflow-hidden bg-[#2B1B12] text-[#FAF3E8] safe-area-top safe-area-bottom md:rounded-3xl md:border md:border-[#E2B35B]/30 md:shadow-warm-hero">
        {/* Cabeçalho Empório */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-[#E2B35B]/20 bg-[#2B1B12]/95">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#3D271A] text-[#E2B35B] border border-[#E2B35B]/30">
              <ScanBarcode className="h-5 w-5" />
            </div>
            <div className="space-y-0.5">
              <h2 className="font-display text-base font-semibold leading-snug text-[#FAF3E8]">
                Ler código de barras
              </h2>
              <p className="text-xs text-[#DFCEBA]/80">EAN-13 · EAN-8 · UPC</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar leitor"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[#3D271A] text-[#FAF3E8] border border-[#E2B35B]/25 active:scale-95 transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Corpo Principal */}
        <div className="flex-1 flex flex-col items-center justify-center px-5 sm:px-6 py-6 overflow-y-auto">
          {!showManualInput && cameraState !== 'error' ? (
            <div className="w-full max-w-sm flex flex-col items-center gap-5">
              {/* Visor da câmera com moldura dourada */}
              <div className="relative w-full aspect-[4/3] rounded-3xl overflow-hidden bg-[#1D120C] border-2 border-[#E2B35B]/50 shadow-warm-hero">
                <div
                  id={readerElementId}
                  className="h-full w-full [&_video]:h-full [&_video]:w-full [&_video]:object-cover [&_#qr-shaded-region]:!border-[#2B1B12]/55"
                />

                {/* Overlay de mira dourada */}
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="relative w-[260px] h-[130px]">
                    <span className="absolute top-0 left-0 h-6 w-6 border-t-[3px] border-l-[3px] border-[#E2B35B] rounded-tl-xl" />
                    <span className="absolute top-0 right-0 h-6 w-6 border-t-[3px] border-r-[3px] border-[#E2B35B] rounded-tr-xl" />
                    <span className="absolute bottom-0 left-0 h-6 w-6 border-b-[3px] border-l-[3px] border-[#E2B35B] rounded-bl-xl" />
                    <span className="absolute bottom-0 right-0 h-6 w-6 border-b-[3px] border-r-[3px] border-[#E2B35B] rounded-br-xl" />

                    {cameraState === 'ready' && (
                      <motion.div
                        aria-hidden="true"
                        initial={{ y: 14, opacity: 0.7 }}
                        animate={{ y: 112, opacity: [0.65, 1, 0.65] }}
                        transition={{
                          duration: 1.8,
                          repeat: Infinity,
                          repeatType: 'reverse',
                          ease: 'easeInOut',
                        }}
                        className="mx-3 h-[2px] rounded-full bg-[#E2B35B] shadow-[0_0_12px_#E2B35B]"
                      />
                    )}
                  </div>
                </div>

                {cameraState === 'starting' && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#2B1B12]/80 text-[#F5E6C8]">
                    <Camera className="h-7 w-7 text-[#E2B35B] animate-pulse" />
                    <span className="text-sm font-medium">Abrindo câmera…</span>
                  </div>
                )}
              </div>

              {/* Instrução clara */}
              <div className="text-center space-y-1">
                <p className="text-sm font-medium text-[#FAF3E8]">
                  Aponte para o código de barras da embalagem
                </p>
                <p className="text-xs text-[#DFCEBA]/75">
                  Funciona offline para produtos já cadastrados no seu aparelho.
                </p>
              </div>
            </div>
          ) : (
            <motion.form
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              onSubmit={handleManualSubmit}
              className="w-full max-w-sm rounded-3xl bg-[#3D271A] border border-[#E2B35B]/35 p-5 space-y-4 shadow-warm-hero"
            >
              <div className="space-y-1">
                <h3 className="font-display text-base font-semibold text-[#FAF3E8]">
                  Digitar código manualmente
                </h3>
                <p className="text-xs text-[#DFCEBA]/85">
                  {cameraError ??
                    'Informe os números abaixo das barras da embalagem (ex.: 7891000100103).'}
                </p>
              </div>

              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoFocus
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value.replace(/\D/g, ''))}
                placeholder="Ex.: 7891000100103"
                className="w-full rounded-2xl bg-[#2B1B12] border border-[#E2B35B]/45 px-4 py-3 text-base font-medium tracking-wider tabular-nums text-[#FAF3E8] placeholder:text-[#DFCEBA]/45 focus:outline-none focus:border-[#E2B35B]"
              />

              <div className="flex items-center gap-2.5">
                <button
                  type="submit"
                  disabled={manualCode.replace(/\D/g, '').length < 4}
                  className="flex-1 rounded-2xl bg-[#E2B35B] px-4 py-3 text-sm font-semibold text-[#2B1B12] disabled:opacity-45 active:scale-[0.99] transition"
                >
                  Confirmar código
                </button>
              </div>
            </motion.form>
          )}
        </div>

        {/* Rodapé discreto para alternar modo manual / câmera */}
        <div className="px-5 sm:px-6 pb-6 pt-2 flex justify-center">
          {!showManualInput && cameraState !== 'error' ? (
            <button
              type="button"
              onClick={() => setShowManualInput(true)}
              className="inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-medium text-[#E2B35B] bg-[#3D271A]/80 border border-[#E2B35B]/25 hover:bg-[#3D271A] active:scale-95 transition"
            >
              <Keyboard className="h-3.5 w-3.5" />
              Digitar código manualmente
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setShowManualInput(false);
                setCameraError(null);
                setCameraState('starting');
              }}
              className="inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-medium text-[#E2B35B] bg-[#3D271A]/80 border border-[#E2B35B]/25 hover:bg-[#3D271A] active:scale-95 transition"
            >
              <Camera className="h-3.5 w-3.5" />
              Tentar abrir câmera novamente
            </button>
          )}
        </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
