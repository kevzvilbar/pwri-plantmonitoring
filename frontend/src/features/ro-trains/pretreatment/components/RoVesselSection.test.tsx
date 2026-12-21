import { render, screen, fireEvent } from '@testing-library/react';
import { it, expect } from 'vitest';
import { usePretreatmentFormState } from '../hooks/usePretreatmentFormState';
import { usePretreatmentCalculations } from '../hooks/usePretreatmentCalculations';
import { RoVesselContainer, type RoVesselContainerProps } from './RoVesselContainer';

function TestRound({
  complete,
  focused = false,
  qualityFreq = 'shift',
  powerFreq = 'daily',
}: {
  complete: boolean;
  focused?: boolean;
  qualityFreq?: 'hourly' | 'shift';
  powerFreq?: 'hourly' | 'daily';
}) {
  const form = usePretreatmentFormState('t1', null);
  const calc = usePretreatmentCalculations(form.roValues, 500, 350, 150, 200, 60,
    null, null, null, '', '', '', true, true, true, true, { minutes: 1440, priorVolume: 500, online: true });
  return <RoVesselContainer train={{ id: 't1' }} meterCfg={{ ro_quality_frequency: qualityFreq, ro_power_frequency: powerFreq }} siblingTrains={[]}
    data={{ autoDurationMin: 60, prevFeedMeter: 500, prevPermMeter: 350, prevRejMeter: 150,
      prevPowerMeter: 200 } as RoVesselContainerProps['data']}
    form={form} calc={calc} showFeedMeter showPermeateMeter showRejectMeter
    feedIsEM permIsEM rejIsEM showQuality={!focused} showPowerMeter={!focused} isSharedPowerMeter={false}
    sharedPowerGroup={null} productionLabel="Permeate"
    onFieldChange={key => ({ value: form.roValues[key] ?? '', onChange: e => {
      const value = e.target.value;
      form.setRoValues(old => ({ ...old, [key]: value }));
    } })}
    powerMinutes={1440} qualityTime={complete ? '07:10' : undefined}
    powerRecorded={complete} pretreatment={<h3>Pretreatment</h3>} />;
}

it('keeps non-hourly shift quality and daily power collapsed by default and opens on click', () => {
  render(<TestRound complete={false} />);
  const tds = screen.getByLabelText('Feed TDS');
  expect(screen.getByText('Pretreatment')).toBeVisible();
  fireEvent.change(tds, { target: { value: '345' } });
  expect(tds).toHaveValue(345);
  expect(screen.getByLabelText('Feed pH')).not.toBeVisible();
  expect(screen.getByLabelText('Current reading (kWh)')).not.toBeVisible();

  fireEvent.click(screen.getByText(/Optional: Shift quality/i));
  expect(screen.getByLabelText('Feed pH')).toBeVisible();

  fireEvent.click(screen.getByText(/Optional: Daily power meter/i));
  expect(screen.getByLabelText('Current reading (kWh)')).toBeVisible();
});

it('shows quality and power immediately when configured as hourly', () => {
  render(<TestRound complete={false} qualityFreq="hourly" powerFreq="hourly" />);
  expect(screen.getByLabelText('Feed pH')).toBeVisible();
  expect(screen.getByLabelText('Current reading (kWh)')).toBeVisible();
});

it('does not mount separately scheduled forms during focused RO entry', () => {
  render(<TestRound complete={false} focused />);
  expect(screen.getByLabelText('Feed TDS')).toBeVisible();
  expect(screen.queryByLabelText('Feed pH')).toBeNull();
  expect(screen.queryByLabelText('Current reading (kWh)')).toBeNull();
});
