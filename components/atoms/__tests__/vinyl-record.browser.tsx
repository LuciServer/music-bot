import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import VinylRecord from '../vinyl-record';

describe('VinylRecord', () => {
  it('renders decorative vinyl layers and merges classes', () => {
    const { container } = render(<VinylRecord className='custom-vinyl' />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.getAttribute('aria-hidden')).toBe('true');
    expect(root.className).toContain('custom-vinyl');
    expect(root.className).toContain('rounded-full');
    expect(root.firstElementChild).not.toBeNull();
  });
});
