import { describe, expect, it } from 'vitest';
import {
  buildOperationProblemLink,
  buildROProblemLink,
  extractPlantIdFromPath,
  resolveProblemLink,
} from './notificationNavigation';

describe('notificationNavigation', () => {
  it('builds direct-to-problem RO links with plant, train, log tab, and highlight id', () => {
    expect(
      buildROProblemLink({
        plantId: 'plant-1',
        trainId: 'train-2',
        mode: 'log',
        logTab: 'ro',
        highlightId: 'reading-99',
      }),
    ).toBe('/ro-trains?tab=overview&plant=plant-1&train=train-2&log=1&logTab=ro&highlight=reading-99');

    expect(
      buildROProblemLink({
        plantId: 'plant-1',
        trainId: 'train-2',
        mode: 'log',
        logTab: 'pretreat',
        highlightId: 'pre-77',
      }),
    ).toBe('/ro-trains?tab=overview&plant=plant-1&train=train-2&log=1&logTab=pretreat&highlight=pre-77');

    expect(
      buildROProblemLink({ plantId: 'plant-1', trainId: 'train-2', mode: 'hourly' }),
    ).toBe('/ro-trains?tab=pretreat-ro&plant=plant-1&train=train-2');

    expect(buildROProblemLink({ plantId: 'plant-1', mode: 'dosing' })).toBe(
      '/ro-trains?tab=chemical-dosing&plant=plant-1',
    );
  });

  it('builds plant-scoped operations links and extracts plant ids', () => {
    const link = buildOperationProblemLink({
      tab: 'well',
      plantId: 'plant-42',
      highlightId: 'well-9',
    });
    expect(link).toBe('/operations?tab=well&plant=plant-42&highlight=well-9');
    expect(extractPlantIdFromPath(link)).toBe('plant-42');
    expect(extractPlantIdFromPath('/ro-trains?tab=overview')).toBeNull();
    expect(extractPlantIdFromPath('https://evil.example/?plant=p1')).toBeNull();
  });

  it('injects plant scope into valid relative links and falls back from generic /alerts or empty paths', () => {
    expect(
      resolveProblemLink({ linkPath: '/operations?tab=power', plantId: 'p-1' }),
    ).toBe('/operations?tab=power&plant=p-1');

    expect(
      resolveProblemLink({ linkPath: '/alerts', plantId: 'p-1', alertType: 'train_offline' }),
    ).toBe('/ro-trains?tab=overview&plant=p-1');

    expect(
      resolveProblemLink({ linkPath: null, plantId: 'p-2', alertType: 'derived_meter_review' }),
    ).toBe('/operations?tab=locator&plant=p-2');

    expect(
      resolveProblemLink({ linkPath: null, plantId: 'p-3', source: 'NRW' }),
    ).toBe('/?plant=p-3#overview');
  });

  it('rejects unsafe external URLs and falls back cleanly', () => {
    expect(
      resolveProblemLink({ linkPath: 'https://attacker.test/phish', plantId: 'p-1', source: 'Wells' }),
    ).toBe('/operations?tab=well&plant=p-1');

    expect(resolveProblemLink({ linkPath: '//attacker.test/x' })).toBeNull();
    expect(resolveProblemLink({ linkPath: 'javascript:alert(1)' })).toBeNull();
  });
});
