import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { FocusedRound, MeterRound, useReadingSaved } from './MeterRound';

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

it('opens a named meter directly and skips explained or inactive checks',()=>{
 const items=meters.map(m=>({...m,inactive:m.id==='a',explained:m.id==='b'}));
 render(<FocusedRound.Provider value="d"><MeterRound meters={items} render={i=><Fields id={items[i].id}/>}/></FocusedRound.Provider>);
 expect(screen.getByRole('combobox')).toHaveValue('d');
 expect(screen.getAllByRole('option')).toHaveLength(2);
 fireEvent.click(screen.getByText('Save d'));
 expect(screen.getByRole('combobox')).toHaveValue('d');
 expect(screen.getByText(/All manual meters/)).toBeVisible();
});
it('does not silently fall back to another asset on an invalid deep link',()=>{
 render(<FocusedRound.Provider value="missing"><MeterRound meters={meters} render={i=><Fields id={meters[i].id}/>}/></FocusedRound.Provider>);
 expect(screen.getByRole('alert')).toHaveTextContent('unavailable');
 expect(screen.queryByRole('combobox')).toBeNull();
});
