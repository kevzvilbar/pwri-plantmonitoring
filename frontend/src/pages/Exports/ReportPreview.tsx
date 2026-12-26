import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { downloadReports, type Report } from './engine';

export function ReportPreview({ reports }: { reports: Report[] }) {
  const [busy, setBusy] = useState(false);
  const files = reports.filter((r) => r.rows.length);
  const missing = files.reduce((total, r) => total + r.unresolved, 0);
  const withheld = files.reduce((total, r) => total + r.withheld, 0);
  async function download() {
    setBusy(true);
    try {
      await downloadReports(files);
    } catch {
      toast.error('Could not create the download. Try fewer reports.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3">
      {missing + withheld > 0 && (
        <p role="status" className="text-sm text-warn-text">
          {missing} unavailable names · {withheld} fields withheld because they contain identifiers.
        </p>
      )}
      {reports.map((r) => (
        <details
          key={r.file}
          open={reports.length === 1 && r.rows.length > 0}
          className="min-w-0 overflow-hidden rounded-lg border bg-card"
        >
          <summary className="cursor-pointer px-4 py-3 text-sm font-medium">
            {r.label} ·{' '}
            {r.rows.length
              ? r.rows.length.toLocaleString() + (r.rows.length === 1 ? ' row' : ' rows')
              : 'No matching records'}
          </summary>
          <div className="divide-y border-t md:hidden">
            {r.rows.slice(0, 5).map((row, i) => (
              <dl key={i} className="space-y-1 px-4 py-3 text-sm">
                {row.map(
                  (value, j) =>
                    value != null &&
                    value !== '' && (
                      <div key={j} className="flex justify-between gap-3">
                        <dt className="text-muted-foreground">{r.headers[j]}</dt>
                        <dd className="min-w-0 max-w-[60%] break-words text-right font-medium tabular-nums">
                          {String(value)}
                        </dd>
                      </div>
                    ),
                )}
              </dl>
            ))}
          </div>
          {r.rows.length > 0 && (
            <div
              className="hidden overflow-auto border-t md:block"
              tabIndex={0}
              role="region"
              aria-label={r.label + ' preview'}
            >
              <table className="w-full whitespace-nowrap text-left text-sm tabular-nums">
                <caption className="sr-only">First five rows</caption>
                <thead className="bg-muted text-muted-foreground">
                  <tr>
                    {r.headers.map((h) => (
                      <th key={h} className="px-4 py-3 font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {r.rows.slice(0, 5).map((row, i) => (
                    <tr key={i} className="border-t">
                      {row.map((v, j) => (
                        <td key={j} className="min-w-32 max-w-80 whitespace-normal break-words px-4 py-3">
                          {v == null ? '—' : String(v)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </details>
      ))}
      {!!files.length && (
        <Button className="min-h-11" disabled={busy} onClick={download}>
          {busy
            ? 'Preparing…'
            : files.length > 1
              ? 'Download ZIP (' + files.length + ' CSV files)'
              : 'Download CSV'}
        </Button>
      )}
    </div>
  );
}
