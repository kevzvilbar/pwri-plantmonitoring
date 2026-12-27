// Same plant clock for handheld displays and CSV files, independent of device time zone.
const clock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Manila',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function plantTimestamp(date: Date): string {
  return clock.format(date);
}
