import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { MeterRound, useReadingSaved } from './MeterRound';

const meters = [
  { id: 'a', name: 'A', recorded: true },
  { id: 'b', name: 'B', recorded: false },
  { id: 'c', name: 'C', recorded: false, derived: true },
  { id: 'd', name: 'D', recorded: false },
];

function Fields({ id }: { id: string }) {
  const saved = useReadingSaved();
  return <button onClick={() => saved?.(id, new Date().toISOString())}>Save {id}</button>;
}

it('starts at the first pending meter and skips derived and completed assets after save', () => {
  render(<MeterRound meters={meters} render={i => <Fields id={meters[i].id} />} />);
  expect(screen.getByRole('combobox')).toHaveValue('b');
  fireEvent.click(screen.getByText('Save b'));
  expect(screen.getByRole('combobox')).toHaveValue('d');
  expect(screen.getByRole('status')).toHaveTextContent('2 of 3 recorded today');
});

it('allows operators to stay with one asset and jump to a different meter', () => {
  render(<MeterRound meters={meters} render={i => <Fields id={meters[i].id} />} />);
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByText('Save b'));
  expect(screen.getByRole('combobox')).toHaveValue('b');
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'a' } });
  expect(screen.getByText('Save a')).toBeVisible();
});
