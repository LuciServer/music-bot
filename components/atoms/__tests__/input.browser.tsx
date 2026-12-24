import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import Input from '../input';

describe('Input', () => {
  it('renders, forwards changes and merges className', () => {
    const onChange = vi.fn();
    render(
      <Input
        placeholder='Name'
        value=''
        onChange={onChange}
        className='extra-class'
      />
    );
    const input = screen.getByPlaceholderText('Name') as HTMLInputElement;
    expect(input.className).toContain('extra-class');
    expect(input.className).toContain('rounded-xl');
    fireEvent.change(input, { target: { value: 'abc' } });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('passes native attributes and disabled state', () => {
    render(<Input placeholder='Disabled' disabled type='email' />);
    const input = screen.getByPlaceholderText('Disabled') as HTMLInputElement;
    expect(input.disabled).toBe(true);
    expect(input.type).toBe('email');
  });
});
