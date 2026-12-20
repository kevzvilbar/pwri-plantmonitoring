import { cn } from '@/lib/utils';

export interface OnlineStatusToggleProps {
  trainOnline: boolean;
  onSetOnline: () => void;
  onSetOffline: () => void;
}

export function OnlineStatusToggle({ trainOnline, onSetOnline, onSetOffline }: OnlineStatusToggleProps) {
  return (
    <div role="group" aria-label="Train status" className="flex items-center gap-1 border-t pt-3 text-sm">
      <span className="mr-auto font-medium">Train status</span>
      {['Online', 'Offline'].map((label, i) => (
        <button key={label} type="button" aria-pressed={trainOnline === (i === 0)}
          onClick={i === 0 ? onSetOnline : onSetOffline}
          className={cn('rounded-md px-4 py-2 font-medium', trainOnline === (i === 0)
            ? i === 0 ? 'bg-primary text-primary-foreground' : 'bg-destructive text-destructive-foreground'
            : 'text-muted-foreground hover:bg-muted')}>
          {label}
        </button>
      ))}
    </div>
  );
}
