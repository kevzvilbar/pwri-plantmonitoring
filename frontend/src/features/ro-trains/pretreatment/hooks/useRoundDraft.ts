import { useEffect, useState, type MutableRefObject } from 'react';
import type { PretreatmentFormState } from './usePretreatmentFormState';

// Keep numeric readings only. Never replay status transitions, event times or staff remarks.
export function useRoundDraft(key: string, form: PretreatmentFormState, dirty: MutableRefObject<boolean>) {
  const [available, setAvailable] = useState(false);
  const { roValues, boosters, housings, cartridgeHousings, afmmf } = form;
  useEffect(() => {
    try { setAvailable(!!key && !!sessionStorage.getItem(key)); } catch { setAvailable(false); }
  }, [key]);

  useEffect(() => {
    if (!key || !dirty.current || !form.trainOnline || available) return;
    const pressures = Object.fromEntries(Object.entries(afmmf)
      .filter(([, unit]) => !unit.bw && (unit.pressureIn || unit.pressureOut))
      .map(([id, unit]) => [id, { pressureIn: unit.pressureIn, pressureOut: unit.pressureOut }]));
    const values = { roValues, boosters, housings, cartridgeHousings, pressures };
    try {
      if (Object.values(roValues).some(Boolean) || Object.keys(boosters).length || Object.keys(housings).length ||
          Object.keys(cartridgeHousings).length || Object.keys(pressures).length) {
        sessionStorage.setItem(key, JSON.stringify(values));
      } else sessionStorage.removeItem(key);
    } catch { /* Storage is optional on shared devices. */ }
  }, [key, dirty, form.trainOnline, available, roValues, boosters, housings, cartridgeHousings, afmmf]);

  function clear() {
    try { if (key) sessionStorage.removeItem(key); } catch { /* disabled */ }
    setAvailable(false);
  }

  function restore() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null');
      const record = (value: unknown): value is Record<string, unknown> =>
        !!value && typeof value === 'object' && !Array.isArray(value);
      const validRows = (rows: unknown, fields: string[]) => record(rows) &&
        Object.entries(rows).every(([id, row]) => /^\d+$/.test(id) && record(row) &&
          fields.every(field => typeof row[field] === (field === 'psiMode' ? 'boolean' : 'string')));
      if (!record(saved?.roValues) || !Object.values(saved.roValues).every(v => typeof v === 'string') ||
          !validRows(saved.boosters, ['hz', 'target', 'amp', 'psiMode']) ||
          !validRows(saved.housings, ['inP', 'outP']) || !validRows(saved.cartridgeHousings, ['inP', 'outP']) ||
          !validRows(saved.pressures, ['pressureIn', 'pressureOut'])) {
        clear();
        return;
      }
      dirty.current = true;
      form.setRoValues(saved.roValues);
      form.setBoosters(saved.boosters);
      form.setHousings(saved.housings);
      form.setCartridgeHousings(saved.cartridgeHousings);
      for (const id of Object.keys(saved.pressures)) form.setAfmmfField(Number(id), saved.pressures[id]);
      setAvailable(false);
    } catch { clear(); }
  }
  return { available, restore, clear };
}
