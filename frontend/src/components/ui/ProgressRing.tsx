import { cn } from '@/lib/utils';

export type ProgressRingTone = 'primary' | 'ok' | 'warn' | 'danger';

const STROKE_VAR: Record<ProgressRingTone, string> = {
  primary: 'var(--primary)',
  ok: 'var(--ok)',
  warn: 'var(--warn)',
  danger: 'var(--danger)',
};

export interface ProgressRingProps {
  value: number;
  size?: number;
  strokeWidth?: number;
  tone?: ProgressRingTone;
  ariaLabel?: string;
  className?: string;
}

export function ProgressRing({
  value,
  size = 80,
  strokeWidth = 7,
  tone = 'primary',
  ariaLabel,
  className,
}: ProgressRingProps) {
  const clamped = Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;
  const center = size / 2;
  const r = Math.max(1, (size - strokeWidth) / 2 - 2);
  const circumference = 2 * Math.PI * r;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      width={size}
      height={size}
      className={cn('shrink-0 -rotate-90', className)}
      role="img"
      aria-label={ariaLabel ?? `${clamped}% complete`}
    >
      <circle
        cx={center}
        cy={center}
        r={r}
        fill="none"
        stroke="hsl(var(--muted))"
        strokeWidth={strokeWidth}
      />
      <circle
        cx={center}
        cy={center}
        r={r}
        fill="none"
        stroke={`hsl(${STROKE_VAR[tone]})`}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        className="transition-[stroke-dashoffset] duration-300"
      />
    </svg>
  );
}
