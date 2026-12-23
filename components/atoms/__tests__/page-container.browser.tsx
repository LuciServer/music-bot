import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ pathname: '/' }));

vi.mock('next/navigation', () => ({
  usePathname: () => nav.pathname,
}));

vi.mock('@/components/atoms/vinyl-record', () => ({
  default: ({ className }: { className?: string }) => (
    <div data-testid='vinyl' data-class={className} />
  ),
}));

import PageContainer from '../page-container';

describe('PageContainer', () => {
  beforeEach(() => {
    nav.pathname = '/';
  });

  it('renders children and backdrop on normal pages', () => {
    render(
      <PageContainer>
        <p>child</p>
      </PageContainer>
    );
    expect(screen.getByText('child')).toBeTruthy();
    expect(screen.getByTestId('vinyl')).toBeTruthy();
    const main = screen.getByRole('main');
    expect(main.className).toContain('px-5');
  });

  it('hides the backdrop and centers content on the login page', () => {
    nav.pathname = '/login';
    render(<PageContainer>login child</PageContainer>);
    expect(screen.queryByTestId('vinyl')).toBeNull();
    expect(screen.getByRole('main').className).toContain('justify-center');
  });

  it('hides the backdrop on album and song pages', () => {
    nav.pathname = '/albums/1';
    const first = render(<PageContainer>album</PageContainer>);
    expect(screen.queryByTestId('vinyl')).toBeNull();
    first.unmount();

    nav.pathname = '/songs/2';
    render(<PageContainer>song</PageContainer>);
    expect(screen.queryByTestId('vinyl')).toBeNull();
  });
});
