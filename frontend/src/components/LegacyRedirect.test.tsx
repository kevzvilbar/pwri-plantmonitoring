import { expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { LegacyRedirect } from './LegacyRedirect';

function Target() {
  const { pathname, search, hash } = useLocation();
  return <p>{pathname + search + hash}</p>;
}

it('preserves old link context and lets the explicit hourly path choose its tab', () => {
  render(
    <MemoryRouter initialEntries={['/logbook/hourly?plant=p1&tab=wrong&train=t1&date=2026-12-31#readings']}>
      <Routes>
        <Route path="/logbook/hourly" element={<LegacyRedirect to="/ro-trains?tab=pretreat-ro" />} />
        <Route path="/ro-trains" element={<Target />} />
      </Routes>
    </MemoryRouter>,
  );
  expect(
    screen.getByText('/ro-trains?plant=p1&tab=pretreat-ro&train=t1&date=2026-12-31#readings'),
  ).toBeInTheDocument();
});
