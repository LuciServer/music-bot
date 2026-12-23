import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import Select from '../select';

const options = [
  { value: 'one', label: 'One' },
  { value: 'two', label: 'Two' },
];

function Controlled() {
  const [value, setValue] = useState('');
  return (
    <Select
      value={value}
      onValueChange={setValue}
      options={options}
      placeholder='Pick one'
      aria-label='Pick'
    />
  );
}

describe('Select', () => {
  it('opens the popover and selects an option', async () => {
    render(<Controlled />);
    const trigger = screen.getByRole('combobox', { name: 'Pick' });
    expect(trigger.textContent).toContain('Pick one');
    fireEvent.click(trigger);

    const search = await screen.findByPlaceholderText('Search…');
    expect(search).toBeTruthy();
    fireEvent.click(screen.getByRole('option', { name: 'Two' }));
    await waitFor(() => expect(trigger.textContent).toContain('Two'));
  });

  it('filters options using the command input', async () => {
    render(<Controlled />);
    fireEvent.click(screen.getByRole('combobox', { name: 'Pick' }));
    const search = await screen.findByPlaceholderText('Search…');
    fireEvent.change(search, { target: { value: 'Two' } });
    await waitFor(() => {
      expect(screen.queryByRole('option', { name: 'One' })).toBeNull();
    });
    expect(screen.getByRole('option', { name: 'Two' })).toBeTruthy();
  });

  it('does not open when disabled', () => {
    render(
      <Select options={options} placeholder='Pick' disabled aria-label='Pick' />
    );
    fireEvent.click(screen.getByRole('combobox', { name: 'Pick' }));
    expect(screen.queryByPlaceholderText('Search…')).toBeNull();
  });
});
