import { useEffect, useId, useRef, useState, type FormEvent, type JSX } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { Camera, Flashlight, FlashlightOff, Keyboard, ScanBarcode, X } from 'lucide-react';
import { EASE_SMOOTH, SPRING_SHEET, SPRING_SNAPPY } from './MotionPrimitives';

export interface BarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (barcode: string) => void;
}

interface NativeDetectedBarcode {
  readonly rawValue?: string;
}

interface NativeBarcodeDetector {
  detect(source: HTMLVideoElement): Promise<NativeDetectedBarcode[]>;
}

interface NativeBarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): NativeBarcodeDetector;
  getSupportedFormats?: () => Promise<string[]>;
}

interface ExtendedMediaTrackCapabilities extends MediaTrackCapabilities {
  torch?: boolean;
  focusMode?: string[];
}

interface ExtendedMediaTrackConstraintSet extends MediaTrackConstraintSet {
  torch?: boolean;
  focusMode?: string;
}

const NATIVE_BARCODE_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'] as const;

const HTML5_BARCODE_FORMATS: Html5QrcodeSupportedFormats[] = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
];

function getNativeBarcodeDetectorCtor(): NativeBarcodeDetectorConstructor | null {
  if (typeof window === 'undefined' || !('BarcodeDetector' in window)) {
    return null;
  }
  const ctor = (window as unknown as { BarcodeDetector?: NativeBarcodeDetectorConstructor })
    .BarcodeDetector;
  return typeof ctor === 'function' ? ctor : null;
}

async function resolveNativeBarcodeDetector(): Promise<NativeBarcodeDetector | null> {
  const Ctor = getNativeBarcodeDetectorCtor();
  if (!Ctor) return null;

  try {
    if (typeof Ctor.getSupportedFormats === 'function') {
      const supported = await Ctor.getSupportedFormats();
      if (!supported.includes('ean_13')) {
        return null;
      }
      const formats = NATIVE_BARCODE_FORMATS.filter((fmt) => supported.includes(fmt));
      return new Ctor({ formats: formats.length > 0 ? formats : ['ean_13'] });
    }
    return new Ctor({ formats: [...NATIVE_BARCODE_FORMATS] });
  } catch {
    return null;
  }
}

async function stopAndClearHtml5Scanner(scanner: Html5Qrcode | null): Promise<void> {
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

function stopMediaStream(stream: MediaStream | null, videoEl: HTMLVideoElement | null): void {
  if (stream) {
    for (const track of stream.getTracks()) {
      try {
        track.stop();
      } catch {
        // Ignora falha ao encerrar track
      }
    }
  }
  if (videoEl) {
    try {
      videoEl.pause();
      videoEl.srcObject = null;
    } catch {
      // Ignora falha ao limpar elemento de vídeo
    }
  }
}

function supportsTorchOnTrack(track: MediaStreamTrack | null): boolean {
  if (!track || typeof track.getCapabilities !== 'function') return false;
  try {
    const caps = track.getCapabilities() as ExtendedMediaTrackCapabilities;
    return Boolean(caps.torch);
  } catch {
    return false;
  }
}

async function applyTrackTorch(track: MediaStreamTrack | null, enabled: boolean): Promise<boolean> {
  if (!track || typeof track.applyConstraints !== 'function') return false;
  try {
    const constraint: ExtendedMediaTrackConstraintSet = { torch: enabled };
    await track.applyConstraints({
      advanced: [constraint],
    });
    return true;
  } catch {
    return false;
  }
}

async function applyContinuousFocus(track: MediaStreamTrack | null): Promise<void> {
  if (!track || typeof track.applyConstraints !== 'function') return;
  try {
    const constraint: ExtendedMediaTrackConstraintSet = { focusMode: 'continuous' };
    await track.applyConstraints({
      advanced: [constraint],
    });
  } catch {
    // Silencioso: nem todo navegador/câmera expõe focusMode
  }
}

export function BarcodeScannerModal({
  open,
  onClose,
  onDetected,
}: BarcodeScannerModalProps): JSX.Element | null {
  const reactId = useId();
  const readerElementId = `feira-barcode-reader-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const nativeStreamRef = useRef<MediaStream | null>(null);
  const activeTrackRef = useRef<MediaStreamTrack | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const hasScannedRef = useRef(false);
  const onDetectedRef = useRef(onDetected);
  const onCloseRef = useRef(onClose);

  const [cameraState, setCameraState] = useState<'starting' | 'ready' | 'error'>('starting');
  const [scanEngine, setScanEngine] = useState<'native' | 'html5' | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [showManualInput, setShowManualInput] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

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
    const cleanupAll = () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }

      if (activeTrackRef.current) {
        void applyTrackTorch(activeTrackRef.current, false);
        activeTrackRef.current = null;
      }

      const stream = nativeStreamRef.current;
      nativeStreamRef.current = null;
      stopMediaStream(stream, videoRef.current);

      const html5 = scannerRef.current;
      scannerRef.current = null;
      void stopAndClearHtml5Scanner(html5);

      setTorchSupported(false);
      setTorchOn(false);
    };

    if (!open) {
      cleanupAll();
      hasScannedRef.current = false;
      setShowManualInput(false);
      setManualCode('');
      setCameraError(null);
      setCameraState('starting');
      setScanEngine(null);
      return;
    }

    if (showManualInput) {
      cleanupAll();
      return;
    }

    let cancelled = false;
    hasScannedRef.current = false;
    setCameraState('starting');
    setCameraError(null);
    setTorchSupported(false);
    setTorchOn(false);

    const handleCodeDetected = (rawValue: string) => {
      if (cancelled || hasScannedRef.current) return;
      const cleaned = rawValue.replace(/\D/g, '') || rawValue.trim();
      if (!cleaned) return;

      hasScannedRef.current = true;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(60);
      }

      cleanupAll();
      onDetectedRef.current(cleaned);
    };

    const startNativeScanner = async (detector: NativeBarcodeDetector): Promise<boolean> => {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        return false;
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      } catch {
        return false;
      }

      if (cancelled) {
        stopMediaStream(stream, null);
        return true;
      }

      const video = videoRef.current;
      if (!video) {
        stopMediaStream(stream, null);
        return false;
      }

      nativeStreamRef.current = stream;
      video.srcObject = stream;

      try {
        await video.play();
      } catch {
        // Alguns navegadores iniciam reprodução automaticamente via autoPlay
      }

      if (cancelled) {
        stopMediaStream(stream, video);
        nativeStreamRef.current = null;
        return true;
      }

      const videoTrack = stream.getVideoTracks()[0] ?? null;
      activeTrackRef.current = videoTrack;
      void applyContinuousFocus(videoTrack);
      setTorchSupported(supportsTorchOnTrack(videoTrack));
      setScanEngine('native');
      setCameraState('ready');

      let isDetecting = false;
      const detectFrame = () => {
        if (cancelled || hasScannedRef.current) return;

        if (!isDetecting && video.readyState >= 2 && video.videoWidth > 0) {
          isDetecting = true;
          detector
            .detect(video)
            .then((barcodes) => {
              if (cancelled || hasScannedRef.current) return;
              const match = barcodes.find((b) => typeof b.rawValue === 'string' && b.rawValue.trim().length > 0);
              if (match?.rawValue) {
                handleCodeDetected(match.rawValue);
              }
            })
            .catch(() => {
              // Frame ignorado silenciosamente
            })
            .finally(() => {
              isDetecting = false;
            });
        }

        if (!cancelled && !hasScannedRef.current) {
          rafIdRef.current = requestAnimationFrame(detectFrame);
        }
      };

      rafIdRef.current = requestAnimationFrame(detectFrame);
      return true;
    };

    const startHtml5Fallback = async () => {
      const container = document.getElementById(readerElementId);
      if (!container) return;

      const scanner = new Html5Qrcode(readerElementId, {
        formatsToSupport: HTML5_BARCODE_FORMATS,
        experimentalFeatures: { useBarCodeDetectorIfSupported: true },
        verbose: false,
      });
      scannerRef.current = scanner;

      try {
        await scanner.start(
          { facingMode: 'environment' },
          {
            fps: 25,
            disableFlip: true,
            qrbox: (viewfinderWidth: number, viewfinderHeight: number) => ({
              width: Math.min(Math.floor(viewfinderWidth * 0.88), 340),
              height: Math.min(Math.floor(viewfinderHeight * 0.36), 150),
            }),
            videoConstraints: {
              facingMode: 'environment',
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
          },
          (decodedText) => {
            handleCodeDetected(decodedText);
          },
          () => {
            // Frame sem código detectado — silencioso por design
          },
        );

        if (cancelled) {
          scannerRef.current = null;
          await stopAndClearHtml5Scanner(scanner);
          return;
        }

        // Tenta obter a track de vídeo do html5-qrcode para foco contínuo e lanterna
        const html5Video = container.querySelector('video');
        const mediaStream = html5Video?.srcObject instanceof MediaStream ? html5Video.srcObject : null;
        const track = mediaStream?.getVideoTracks()[0] ?? null;
        activeTrackRef.current = track;
        void applyContinuousFocus(track);
        setTorchSupported(supportsTorchOnTrack(track));

        setScanEngine('html5');
        setCameraState('ready');
      } catch {
        if (cancelled) return;
        scannerRef.current = null;
        await stopAndClearHtml5Scanner(scanner);
        setCameraState('error');
        setCameraError(
          'Não foi possível acessar a câmera. Verifique a permissão ou digite o código abaixo.',
        );
      }
    };

    const startScanner = async () => {
      // Aguarda um frame para garantir que os nós DOM do modal foram montados
      await new Promise((resolve) => requestAnimationFrame(resolve));
      if (cancelled) return;

      // Caminho 1: Hardware nativo (< 100ms no Android Chrome)
      const nativeDetector = await resolveNativeBarcodeDetector();
      if (cancelled) return;

      if (nativeDetector) {
        const startedNative = await startNativeScanner(nativeDetector);
        if (startedNative || cancelled) return;
      }

      // Caminho 2: Fallback otimizado via html5-qrcode (iPhone / Safari / outros)
      await startHtml5Fallback();
    };

    void startScanner();

    return () => {
      cancelled = true;
      cleanupAll();
    };
  }, [open, showManualInput, readerElementId]);

  const handleToggleTorch = async () => {
    const track = activeTrackRef.current;
    if (!track || !torchSupported) return;
    const next = !torchOn;
    const ok = await applyTrackTorch(track, next);
    if (ok) {
      setTorchOn(next);
    }
  };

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

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="barcode-scanner-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: EASE_SMOOTH }}
          className="fixed inset-0 z-50 flex items-stretch md:items-center justify-center bg-[#1C110B]/75 md:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Leitor de código de barras"
        >
          <motion.div
            key="barcode-scanner-sheet"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={SPRING_SHEET}
            style={{ willChange: 'transform' }}
            className="flex w-full md:max-w-xl md:max-h-[88dvh] flex-col overflow-hidden bg-[#2B1B12] text-[#FAF3E8] safe-area-top safe-area-bottom md:rounded-3xl md:border md:border-[#E2B35B]/30 md:shadow-warm-hero"
          >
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
                  <p className="text-xs text-[#DFCEBA]/80">
                    EAN-13 · EAN-8 · UPC{scanEngine === 'native' ? ' · Turbo' : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {torchSupported && cameraState === 'ready' && !showManualInput && (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.92 }}
                    transition={SPRING_SNAPPY}
                    onClick={() => void handleToggleTorch()}
                    aria-label={torchOn ? 'Desligar lanterna' : 'Ligar lanterna'}
                    aria-pressed={torchOn}
                    className={`flex h-10 w-10 items-center justify-center rounded-full border transition-colors ${
                      torchOn
                        ? 'bg-[#E2B35B] text-[#2B1B12] border-[#E2B35B]'
                        : 'bg-[#3D271A] text-[#E2B35B] border-[#E2B35B]/25'
                    }`}
                  >
                    {torchOn ? (
                      <FlashlightOff className="h-4.5 w-4.5" />
                    ) : (
                      <Flashlight className="h-4.5 w-4.5" />
                    )}
                  </motion.button>
                )}

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  transition={SPRING_SNAPPY}
                  onClick={onClose}
                  aria-label="Fechar leitor"
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-[#3D271A] text-[#FAF3E8] border border-[#E2B35B]/25"
                >
                  <X className="h-5 w-5" />
                </motion.button>
              </div>
            </div>

            {/* Corpo Principal */}
            <div className="flex-1 flex flex-col items-center justify-center px-5 sm:px-6 py-6 overflow-y-auto">
              {!showManualInput && cameraState !== 'error' ? (
                <div className="w-full max-w-sm flex flex-col items-center gap-5">
                  {/* Visor da câmera com moldura dourada */}
                  <div className="relative w-full aspect-[4/3] rounded-3xl overflow-hidden bg-[#1D120C] border-2 border-[#E2B35B]/50 shadow-warm-hero">
                    {/* Vídeo nativo (Caminho 1 — BarcodeDetector) */}
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      autoPlay
                      className={`absolute inset-0 h-full w-full object-cover ${
                        scanEngine === 'native' ? 'opacity-100' : 'opacity-0 pointer-events-none'
                      }`}
                    />

                    {/* Container fallback (Caminho 2 — html5-qrcode) */}
                    <div
                      id={readerElementId}
                      className={`h-full w-full [&_video]:h-full [&_video]:w-full [&_video]:object-cover [&_#qr-shaded-region]:!border-[#2B1B12]/55 ${
                        scanEngine === 'native' ? 'hidden' : ''
                      }`}
                    />

                    {/* Overlay de mira dourada */}
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <div className="relative w-[84%] max-w-[300px] h-[126px]">
                        {/* Cantos dourados pulsando suavemente */}
                        <motion.div
                          aria-hidden="true"
                          animate={{ opacity: [0.65, 1, 0.65], scale: [0.985, 1.012, 0.985] }}
                          transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                          className="absolute inset-0"
                        >
                          <span className="absolute top-0 left-0 h-6 w-6 border-t-[3px] border-l-[3px] border-[#E2B35B] rounded-tl-xl" />
                          <span className="absolute top-0 right-0 h-6 w-6 border-t-[3px] border-r-[3px] border-[#E2B35B] rounded-tr-xl" />
                          <span className="absolute bottom-0 left-0 h-6 w-6 border-b-[3px] border-l-[3px] border-[#E2B35B] rounded-bl-xl" />
                          <span className="absolute bottom-0 right-0 h-6 w-6 border-b-[3px] border-r-[3px] border-[#E2B35B] rounded-br-xl" />
                        </motion.div>

                        {/* Linha de laser dourada animada (100% GPU translateY) */}
                        {cameraState === 'ready' && (
                          <motion.div
                            aria-hidden="true"
                            animate={{ y: ['-42%', '42%', '-42%'], opacity: [0.7, 1, 0.7] }}
                            transition={{
                              duration: 1.9,
                              repeat: Infinity,
                              ease: 'easeInOut',
                            }}
                            className="absolute inset-0 flex items-center px-3"
                          >
                            <div className="h-[2px] w-full rounded-full bg-[#E2B35B] shadow-[0_0_12px_#E2B35B]" />
                          </motion.div>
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
                  transition={{ duration: 0.2, ease: EASE_SMOOTH }}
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
                    <motion.button
                      type="submit"
                      whileTap={{ scale: 0.96 }}
                      transition={SPRING_SNAPPY}
                      disabled={manualCode.replace(/\D/g, '').length < 4}
                      className="flex-1 rounded-2xl bg-[#E2B35B] px-4 py-3 text-sm font-semibold text-[#2B1B12] disabled:opacity-45"
                    >
                      Confirmar código
                    </motion.button>
                  </div>
                </motion.form>
              )}
            </div>

            {/* Rodapé discreto para alternar modo manual / câmera */}
            <div className="px-5 sm:px-6 pb-6 pt-2 flex justify-center">
              {!showManualInput && cameraState !== 'error' ? (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  transition={SPRING_SNAPPY}
                  onClick={() => setShowManualInput(true)}
                  className="inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-medium text-[#E2B35B] bg-[#3D271A]/80 border border-[#E2B35B]/25 hover:bg-[#3D271A]"
                >
                  <Keyboard className="h-3.5 w-3.5" />
                  Digitar código manualmente
                </motion.button>
              ) : (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  transition={SPRING_SNAPPY}
                  onClick={() => {
                    setShowManualInput(false);
                    setCameraError(null);
                    setCameraState('starting');
                  }}
                  className="inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-medium text-[#E2B35B] bg-[#3D271A]/80 border border-[#E2B35B]/25 hover:bg-[#3D271A]"
                >
                  <Camera className="h-3.5 w-3.5" />
                  Tentar abrir câmera novamente
                </motion.button>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
