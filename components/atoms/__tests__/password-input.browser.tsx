import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import PasswordInput from '../password-input';

describe('PasswordInput', () => {
  it('toggles visibility and updates its accessible label', () => {
    render(<PasswordInput placeholder='Password' wrapperClassName='wrap' />);
    const input = screen.getByPlaceholderText('Password') as HTMLInputElement;
    expect(input.type).toBe('password');
    expect(input.parentElement?.className).toContain('wrap');

    const show = screen.getByRole('button', { name: 'Show password' });
    expect(show.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(show);
    expect(input.type).toBe('text');

    const hide = screen.getByRole('button', { name: 'Hide password' });
    expect(hide.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(hide);
    expect(input.type).toBe('password');
  });

  it('disables the visibility toggle', () => {
    render(<PasswordInput placeholder='Password' disabled />);
    const input = screen.getByPlaceholderText('Password') as HTMLInputElement;
    const toggle = screen.getByRole('button', {
      name: 'Show password',
    }) as HTMLButtonElement;
    expect(toggle.disabled).toBe(true);
    fireEvent.click(toggle);
    expect(input.type).toBe('password');
  });
});
