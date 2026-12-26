import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ResponsiveDialog } from '@/components/ui/responsive-dialog';
import { friendlyError } from '@/lib/supabaseErrors';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import type { ReportId } from '@/pages/Exports/fields';
import type { Report } from '@/pages/Exports/engine';
import { ReportPreview } from '@/pages/Exports/ReportPreview';

interface Props {
  table: ReportId;
  filters?: { plant_id?: string | null; train_id?: string };
  start?: string;
  end?: string;
  label?: string;
  size?: 'sm' | 'default';
}
export function ExportButton(props: Props) {
  const { user, activeOperator } = useAuth();
  return <ScopedButton key={JSON.stringify([user?.id, activeOperator?.id, props])} {...props} />;
}
function ScopedButton({ table, filters, start, end, label = 'Export CSV', size = 'sm' }: Props) {
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<Report>();
  async function run() {
    setBusy(true);
    try {
      const [{ prepare }, { ALL_TABLES }] = await Promise.all([
        import('@/pages/Exports/engine'),
        import('@/pages/Exports/constants'),
      ]);
      const config = ALL_TABLES.find((t) => t.id === table);
      if (!config) throw new Error('Unknown report.');
      const result = await prepare(config, {
        plant: filters?.plant_id || 'all',
        train: filters?.train_id,
        start,
        end,
      });
      if (result.rows.length) setReport(result);
      else toast.info('No matching records.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : friendlyError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button onClick={run} type="button" variant="outline" className="min-h-11" size={size} disabled={busy}>
        {busy ? 'Preparing…' : label}
      </Button>
      {report && (
        <ResponsiveDialog
          open
          onOpenChange={(open) => {
            if (!open) setReport(undefined);
          }}
          title={report.label}
          description="Preview of up to five rows. Download includes all matching records."
          variant="fullscreen-mobile"
          className="md:max-w-4xl"
        >
          <ReportPreview reports={[report]} />
        </ResponsiveDialog>
      )}
    </>
  );
}
