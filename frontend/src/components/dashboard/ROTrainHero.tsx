export interface ROTrainHeroProps {
  plantName?: string;
  totalTrains: number;
  onlineCount: number;
  maintCount?: number;
  offlineCount?: number;
  permeateFlow: number | null;
  feedFlow: number | null;
  fleetRecovery: number | null;
  avgPermTDS?: number | null;
  avgDp?: number | null;
  avgRejection?: number | null;
  permTdsLimit?: number;
  recoveryMin?: number;
}

export function ROTrainHero({
  plantName,
  totalTrains,
  onlineCount,
  maintCount = 0,
  offlineCount = 0,
  permeateFlow,
  feedFlow,
  fleetRecovery,
  avgPermTDS,
  avgDp,
  avgRejection,
  permTdsLimit,
  recoveryMin,
}: ROTrainHeroProps) {
  const metrics = [
    { name: 'Feed flow', value: feedFlow, unit: 'm³/h' },
    { name: 'Permeate flow', value: permeateFlow, unit: 'm³/h' },
    { name: 'Recovery', value: fleetRecovery, unit: '%', min: recoveryMin },
    { name: 'Permeate TDS', value: avgPermTDS, unit: 'ppm', max: permTdsLimit },
    { name: 'Differential pressure', value: avgDp, unit: 'psi' },
    { name: 'Salt rejection', value: avgRejection, unit: '%' },
  ];
  return (
    <section className="rounded-lg border bg-card" aria-label="Train summary">
      <div className="flex flex-wrap gap-x-5 gap-y-1 border-b px-4 py-3 text-sm">
        <strong>{onlineCount} of {totalTrains} running</strong>
        <span>{offlineCount} offline</span>
        <span>{maintCount} under maintenance</span>
      </div>
      <dl className="metric-band [--metrics:3]">
        {metrics.map(({ name, value, unit, min, max }) => {
          const outside = value != null && ((min != null && value < min) || (max != null && value > max));
          return <div key={name}>
            <dt>{name}</dt>
            <dd className={outside ? 'text-destructive' : ''}>
              {value == null ? '—' : value.toLocaleString('en-PH', { maximumFractionDigits: 2 })}<small>{unit}</small>
            </dd>
            {min != null && <span className="text-xs text-muted-foreground">Minimum {min}%</span>}
            {max != null && <span className="text-xs text-muted-foreground">Limit {max} ppm</span>}
          </div>;
        })}
      </dl>
    </section>
  );
}
