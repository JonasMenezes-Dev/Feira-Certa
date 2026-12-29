import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionAlternativeLike {
  readonly transcript: string;
  readonly confidence: number;
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [index: number]: SpeechRecognitionAlternativeLike | undefined;
}

interface SpeechRecognitionResultListLike {
  readonly length: number;
  readonly [index: number]: SpeechRecognitionResultLike | undefined;
}

interface SpeechRecognitionEventLike extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike extends Event {
  readonly error: string;
  readonly message?: string;
}

interface SpeechRecognitionInstance extends EventTarget {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: ((event: Event) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: ((event: Event) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

interface WindowWithSpeechRecognition extends Window {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
}

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as WindowWithSpeechRecognition;
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function mapSpeechError(code: string): string | null {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Permissão de microfone negada. Libere o microfone nas configurações do navegador.';
    case 'no-speech':
      return 'Não ouvi nada. Tente falar um pouco mais perto do microfone.';
    case 'audio-capture':
      return 'Nenhum microfone encontrado neste aparelho.';
    case 'network':
      return 'Sem conexão para reconhecer a voz agora. Tente novamente.';
    case 'aborted':
      return null;
    default:
      return 'Não foi possível ouvir sua voz. Tente novamente.';
  }
}

export interface UseVoiceInputOptions {
  readonly onResult?: (finalTranscript: string) => void;
}

export interface UseVoiceInputReturn {
  readonly isSupported: boolean;
  readonly isListening: boolean;
  readonly transcript: string;
  readonly error: string | null;
  readonly startListening: () => void;
  readonly stopListening: () => void;
}

export function useVoiceInput(
  options?: UseVoiceInputOptions,
): UseVoiceInputReturn {
  const isSupported = getSpeechRecognitionCtor() !== null;
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const onResultRef = useRef(options?.onResult);
  const finalTranscriptRef = useRef('');
  const latestTranscriptRef = useRef('');
  const deliveredRef = useRef(false);

  useEffect(() => {
    onResultRef.current = options?.onResult;
  }, [options?.onResult]);

  const stopListening = useCallback(() => {
    const instance = recognitionRef.current;
    if (!instance) return;
    try {
      instance.stop();
    } catch {
      // Ignora se já tiver encerrado
    }
  }, []);

  const startListening = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError(
        'Seu navegador não suporta ditado por voz. Tente usar o Chrome ou Safari.',
      );
      return;
    }

    // Encerra eventual sessão anterior
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignora
      }
      recognitionRef.current = null;
    }

    finalTranscriptRef.current = '';
    latestTranscriptRef.current = '';
    deliveredRef.current = false;
    setTranscript('');
    setError(null);

    const recognition = new Ctor();
    recognition.lang = 'pt-BR';
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setIsListening(true);
      setError(null);
    };

    recognition.onresult = (event) => {
      let finalChunk = '';
      let interimChunk = '';

      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i];
        if (!result) continue;
        const alt = result[0];
        if (!alt?.transcript) continue;
        if (result.isFinal) {
          finalChunk += `${alt.transcript} `;
        } else {
          interimChunk += `${alt.transcript} `;
        }
      }

      const cleanFinal = finalChunk.trim();
      const combined = `${finalChunk}${interimChunk}`.trim();
      if (cleanFinal) {
        finalTranscriptRef.current = cleanFinal;
      }
      latestTranscriptRef.current = combined;
      setTranscript(combined);
    };

    recognition.onerror = (event) => {
      const friendly = mapSpeechError(event.error);
      if (friendly) {
        setError(friendly);
      }
      setIsListening(false);
    };

    recognition.onend = () => {
      setIsListening(false);
      if (recognitionRef.current === recognition) {
        recognitionRef.current = null;
      }
      if (deliveredRef.current) return;
      const resultText = (
        finalTranscriptRef.current || latestTranscriptRef.current
      ).trim();
      if (resultText) {
        deliveredRef.current = true;
        onResultRef.current?.(resultText);
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setIsListening(false);
      setError('Não foi possível iniciar o microfone. Tente novamente.');
    }
  }, []);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignora
        }
        recognitionRef.current = null;
      }
    };
  }, []);

  return {
    isSupported,
    isListening,
    transcript,
    error,
    startListening,
    stopListening,
  };
}
