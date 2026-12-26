import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

import { fmtNum, fmtDt, tableLabel } from '../../types';
import type { CorrectionRequest } from '../../types';

const QUICK_REJECTION_PRESETS = [
  'Verified accurate against field logbook',
  'Exceeds plausibility threshold',
  'Duplicate correction request',
  'Requires meter replacement flow',
];

interface CorrectionRequestCardProps {
  saving: boolean;
  req: CorrectionRequest;
  reqNotes: Record<string, string>;
  onReqNotesChange: (notes: Record<string, string>) => void;
  onApprove: (req: CorrectionRequest) => void;
  onReject: (req: CorrectionRequest, note: string) => void;
}

export function CorrectionRequestCard({
  saving,
  req,
  reqNotes,
  onReqNotesChange,
  onApprove,
  onReject,
}: CorrectionRequestCardProps) {
  const diff = req.proposed_value - req.original_value;
  const isPositive = diff > 0;
  const hasDiff = diff !== 0;

  return (
    <Card className="p-4 [overflow-wrap:anywhere] rounded-lg shadow-none space-y-3">
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold text-foreground">{tableLabel[req.source_table]}</span>
            <Badge variant="outline" className="text-xs px-2 py-0 font-bold border-border bg-background">
              {req.plant_name}
            </Badge>
          </div>
          <div className="text-xs text-muted-foreground mt-1 flex flex-wrap items-center gap-1.5">
            <span>
              Submitted by <strong className="text-foreground">{req.submitter_email}</strong>
            </span>
            <span>·</span>
            <span>{fmtDt(req.created_at)}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 [&>div:last-child]:col-span-2 sm:[&>div:last-child]:col-span-1 gap-3 p-2.5 rounded-lg bg-background/80 border border-border/60 text-xs">
        <div>
          <div className="text-xs font-medium text-muted-foreground">Original</div>
          <div className="font-mono font-bold text-sm text-foreground mt-0.5">
            {fmtNum(req.original_value)}
          </div>
        </div>
        <div>
          <div className="text-xs font-medium text-muted-foreground flex items-center gap-1">Proposed</div>
          <div className="flex flex-wrap items-center gap-2 mt-0.5">
            <span className="font-mono font-bold text-sm text-primary">{fmtNum(req.proposed_value)}</span>
            {hasDiff && (
              <span className="text-xs tabular-nums text-muted-foreground">
                {isPositive ? `+${fmtNum(diff)}` : fmtNum(diff)}
              </span>
            )}
          </div>
        </div>
        <div>
          <div className="text-xs font-medium text-muted-foreground">Reason</div>
          <div className="text-xs font-semibold text-foreground mt-0.5 leading-snug">{req.reason}</div>
        </div>
      </div>

      {req.note && (
        <div className="text-xs text-muted-foreground bg-muted/40 p-2 rounded border border-border/40 italic">
          "{req.note}"
        </div>
      )}

      <div className="space-y-2 pt-1 border-t border-border/40">
        <div className="flex gap-2 items-center flex-wrap">
          <Input
            aria-label="Reason for rejection"
            placeholder="Reason if rejecting"
            value={reqNotes[req.id] ?? ''}
            onChange={(e) => onReqNotesChange({ ...reqNotes, [req.id]: e.target.value })}
            className="min-h-11 text-base flex-1 min-w-[200px] bg-background"
          />
          <Button
            size="sm"
            className="min-h-11 gap-1.5 text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/90"
            disabled={saving}
            onClick={() => onApprove(req)}
          >
            <span>Approve request</span>
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="min-h-11 gap-1.5 text-xs font-bold border-destructive/40 text-destructive hover:bg-destructive/10"
            disabled={saving || !reqNotes[req.id]?.trim()}
            onClick={() => onReject(req, reqNotes[req.id] ?? '')}
          >
            <span>Reject</span>
          </Button>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap text-xs">
          <span className="text-muted-foreground font-semibold">Common reasons</span>
          {QUICK_REJECTION_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              className="min-h-11 px-2 py-1 rounded-md bg-muted hover:bg-muted/80 text-muted-foreground hover:text-foreground border border-border/60 transition-colors"
              onClick={() => onReqNotesChange({ ...reqNotes, [req.id]: preset })}
            >
              + {preset}
            </button>
          ))}
        </div>
      </div>
    </Card>
  );
}
