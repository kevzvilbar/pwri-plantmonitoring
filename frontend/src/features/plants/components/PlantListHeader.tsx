import { fmtNum } from '@/lib/calculations';
import { PageHeader } from '@/components/PageHeader';
import { describeFreshness } from '@/shared/freshness';
import { useNow } from '@/hooks/useNow';

export function PlantListHeader({
  list, summaryCounts, lastReadingAt, totalCapacity, roUtilPct, avgHealth, silentCount = 0,
}: {
  list: any[];
  summaryCounts: any;
  /** Timestamp of the latest reading across all displayed plants. Pass `null` when unknown/loading. */
  lastReadingAt: Date | null;
  totalCapacity: number;
  roUtilPct: number;
  avgHealth: number;
  silentCount?: number;
}) {
  const facilityCount = list?.length ?? 0;
  const now = useNow(30_000);
  const freshness = describeFreshness(lastReadingAt, now.getTime());

  const hasTrains = list.some(p => summaryCounts?.trains?.[p.id]?.total);
  const hasEquipment = hasTrains || list.some(p => summaryCounts?.wells?.[p.id]?.total || summaryCounts?.locators?.[p.id]?.total);
  const stats = [
    ['Plants', facilityCount],
    ['Design capacity', fmtNum(totalCapacity) + ' MLD'],
    ['Active RO trains', hasTrains ? roUtilPct + '%' : '—'],
    ['Equipment health', hasEquipment ? avgHealth + '%' : '—'],
  ];
  return (
    <div className="space-y-4">
      <PageHeader title="Plants and equipment" subtitle={
        <span>{freshness.tone !== 'unknown' && 'Latest reading · '}{freshness.label}{facilityCount > 1 && silentCount > 0 && <span className="ml-2 text-warn-text">{silentCount} without recent readings</span>}</span>
      } />
      {facilityCount > 0 && <dl className="metric-band rounded-lg border bg-card">
        {stats.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>}
    </div>
  );
}
