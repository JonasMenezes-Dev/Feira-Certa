import { useEffect, useRef, type JSX } from 'react';
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
} from 'framer-motion';
import { formatBRL } from '../domain/money';

export const EASE_SMOOTH = [0.22, 1, 0.36, 1] as const;

export const SPRING_SNAPPY = {
  type: 'spring' as const,
  stiffness: 460,
  damping: 32,
  mass: 0.8,
};

export const SPRING_BOUNCY = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 24,
  mass: 0.75,
};

export const SPRING_SHEET = {
  type: 'spring' as const,
  stiffness: 390,
  damping: 34,
  mass: 0.85,
};

export const STAGGER_CONTAINER = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: { staggerChildren: 0.032, delayChildren: 0.02 },
  },
};

export const STAGGER_ITEM = {
  hidden: { opacity: 0, y: 10, scale: 0.985 },
  show: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.22, ease: EASE_SMOOTH },
  },
};

function formatMoneyDisplay(value: number, showSign: boolean): string {
  const rounded = Number.isFinite(value) ? Math.round(value) : 0;
  const safeInt = Number.isSafeInteger(rounded) ? rounded : 0;
  const formatted = formatBRL(safeInt);
  if (showSign && safeInt > 0) {
    return `+${formatted}`;
  }
  return formatted;
}

export interface AnimatedMoneyProps {
  readonly centavos: number;
  readonly className?: string;
  readonly showSign?: boolean;
}

/** Conta suavemente de valor anterior até `centavos` (exibe via formatBRL, sempre inteiro!) */
export function AnimatedMoney({
  centavos,
  className,
  showSign = false,
}: AnimatedMoneyProps): JSX.Element {
  const prefersReducedMotion = useReducedMotion();
  const safeTarget = Number.isFinite(centavos) ? Math.round(centavos) : 0;
  const motionValue = useMotionValue(safeTarget);
  const display = useMotionValue(formatMoneyDisplay(safeTarget, showSign));
  const isFirstRenderRef = useRef(true);

  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      motionValue.set(safeTarget);
      display.set(formatMoneyDisplay(safeTarget, showSign));
      return;
    }

    if (prefersReducedMotion) {
      motionValue.set(safeTarget);
      display.set(formatMoneyDisplay(safeTarget, showSign));
      return;
    }

    const current = motionValue.get();
    if (Math.round(current) === safeTarget) {
      motionValue.set(safeTarget);
      display.set(formatMoneyDisplay(safeTarget, showSign));
      return;
    }

    const controls = animate(motionValue, safeTarget, {
      duration: 0.32,
      ease: EASE_SMOOTH,
      onUpdate: (latest) => {
        display.set(formatMoneyDisplay(latest, showSign));
      },
      onComplete: () => {
        display.set(formatMoneyDisplay(safeTarget, showSign));
      },
    });

    return () => {
      controls.stop();
    };
  }, [display, motionValue, prefersReducedMotion, safeTarget, showSign]);

  return (
    <motion.span
      className={className ? `tabular-nums ${className}` : 'tabular-nums'}
    >
      {display}
    </motion.span>
  );
}

export interface AnimatedCheckProps {
  readonly checked: boolean;
  readonly size?: number;
  readonly className?: string;
}

/** Checkmark SVG que se desenha no ar com pathLength (60fps) */
export function AnimatedCheck({
  checked,
  size = 16,
  className,
}: AnimatedCheckProps): JSX.Element {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={3}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      initial={false}
      animate={checked ? { scale: 1, opacity: 1 } : { scale: 0.65, opacity: 0 }}
      transition={
        prefersReducedMotion
          ? { duration: 0 }
          : { ...SPRING_BOUNCY, opacity: { duration: 0.14 } }
      }
    >
      <motion.path
        d="M5 12.5L9.5 17L19 7.5"
        initial={false}
        animate={{
          pathLength: checked ? 1 : 0,
          opacity: checked ? 1 : 0,
        }}
        transition={
          prefersReducedMotion
            ? { duration: 0 }
            : {
                pathLength: {
                  duration: checked ? 0.24 : 0.12,
                  ease: EASE_SMOOTH,
                },
                opacity: { duration: 0.1 },
              }
        }
      />
    </motion.svg>
  );
}

export interface AnimatedProgressBarProps {
  readonly ratio: number;
  readonly colorClass?: string;
  readonly colorStyle?: string;
  readonly trackClass?: string;
  readonly heightClass?: string;
  readonly delay?: number;
  readonly className?: string;
}

/** Barra de progresso GPU-only usando scaleX (origin-left) */
export function AnimatedProgressBar({
  ratio,
  colorClass,
  colorStyle,
  trackClass = 'bg-[var(--surface-secundaria)]',
  heightClass = 'h-2',
  delay = 0,
  className,
}: AnimatedProgressBarProps): JSX.Element {
  const prefersReducedMotion = useReducedMotion();
  const clamped = Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 0;
  const resolvedColorClass = colorClass ?? (colorStyle ? '' : 'bg-[var(--gold)]');

  return (
    <div
      className={`relative w-full overflow-hidden rounded-full ${heightClass} ${trackClass}${
        className ? ` ${className}` : ''
      }`}
    >
      <motion.div
        initial={prefersReducedMotion ? { scaleX: clamped } : { scaleX: 0 }}
        animate={{ scaleX: clamped }}
        transition={
          prefersReducedMotion
            ? { duration: 0 }
            : { duration: 0.42, delay, ease: EASE_SMOOTH }
        }
        style={colorStyle ? { backgroundColor: colorStyle } : undefined}
        className={`h-full w-full origin-left rounded-full ${resolvedColorClass}`}
      />
    </div>
  );
}
