import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { ConnectionList } from './ConnectionList';

it('keeps both ends of a connection readable while filtering the diagram', () => {
  const nodes = ['Intake', 'Train 1', 'Tank'].map((label, i) => ({ label, id: String(i) }));
  const links = [
    { from: '0', to: '1' },
    { from: '1', to: '2' },
  ];
  const { rerender } = render(<ConnectionList nodes={nodes} links={links} filter="train" />);
  expect(screen.getAllByRole('article')).toHaveLength(1);
  expect(screen.getByText('From').parentElement).toHaveTextContent('Intake');
  expect(screen.getByText('To').parentElement).toHaveTextContent('Tank');
  rerender(<ConnectionList nodes={nodes} links={links} filter="not found" />);
  expect(screen.getByRole('status')).toHaveTextContent('No equipment matches');
});
