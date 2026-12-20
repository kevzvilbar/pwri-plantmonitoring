import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type ReadoutSize = 'sm' | 'md' | 'lg' | 'hero';

const SIZE_CLASS: Record<ReadoutSize, string> = {
  sm: 'text-base',
  md: 'text-xl',
  lg: 'text-2xl sm:text-3xl',
  hero: 'text-3xl sm:text-4xl',
};

export interface ReadoutProps {
  value: ReactNode;
  unit?: string;
  size?: ReadoutSize;
  glow?: boolean;
  tick?: boolean;
  className?: string;
  unitClassName?: string;
}

export function Readout({
  value,
  unit,
  size = 'md',
  glow = false,
  tick = false,
  className,
  unitClassName,
}: ReadoutProps) {
  const [tickCount, setTickCount] = useState(0);
  const prevRef = useRef<ReactNode>(value);

  useEffect(() => {
    if (!tick) {
      prevRef.current = value;
      return;
    }
    if (!Object.is(prevRef.current, value)) {
      prevRef.current = value;
      setTickCount((c) => c + 1);
    }
  }, [value, tick]);

  const animated = tick && tickCount > 0;

  return (
    <span
      className={cn(
        'font-numeral tabular-nums tracking-tight',
        SIZE_CLASS[size],
        glow && 'dark:readout-glow',
        className,
      )}
    >
      {tick ? (
        <span
          key={tickCount}
          className={animated ? 'animate-value-tick inline-block' : undefined}
        >
          {value}
        </span>
      ) : (
        value
      )}
      {unit != null && unit !== '' && (
        <small
          className={cn(
            'ml-1 text-xs font-sans font-normal tracking-normal text-muted-foreground',
            unitClassName,
          )}
        >
          {unit}
        </small>
      )}
    </span>
  );
}
