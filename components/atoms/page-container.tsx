'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import VinylRecord from '@/components/atoms/vinyl-record';

const VINYL_HIDDEN_PREFIXES = ['/albums/', '/songs/'];

const PageContainer = ({ children }: { children: ReactNode }) => {
  const pathname = usePathname();
  const login = pathname === '/login';
  const showVinyl =
    !login &&
    !VINYL_HIDDEN_PREFIXES.some(prefix => pathname.startsWith(prefix));
  return (
    <main
      className={
        login
          ? 'relative z-[2] mx-auto flex w-full min-w-[324px] max-w-[880px] flex-1 flex-col items-center justify-center px-5 py-6 pb-14'
          : 'relative z-[2] w-full min-w-[324px] flex-1 px-5 py-6 md:px-10'
      }
    >
      {showVinyl ? (
        <VinylRecord className='pointer-events-none fixed top-6 right-6 z-0 w-[320px] opacity-70 blur-lg md:top-8 md:right-10 md:w-[440px] lg:w-[500px]' />
      ) : null}
      {children}
    </main>
  );
};

export default PageContainer;
