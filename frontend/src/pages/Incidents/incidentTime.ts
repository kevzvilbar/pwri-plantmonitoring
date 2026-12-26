// datetime-local has no offset. Interpret its wall time in Manila on every device.
export function manilaInput(at: Date) {
  return new Date(+at + 8 * 3600000).toISOString().slice(0, 16);
}

export function incidentTimestamp(value: string) {
  const local = value.replace(' ', 'T');
  const at = new Date(local + '+08:00');
  return Number.isFinite(+at) && manilaInput(at) === local ? at.toISOString() : null;
}
