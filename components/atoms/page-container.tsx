'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

const PageContainer = ({ children }: { children: ReactNode }) => {
  const pathname = usePathname();
  const login = pathname === '/login';
  return (
    <main
      className={
        login
          ? 'relative z-[2] mx-auto flex w-full min-w-[324px] max-w-[880px] flex-1 flex-col items-center justify-center px-5 py-6 pb-14'
          : 'relative z-[2] w-full min-w-[324px] flex-1 px-5 py-6 md:px-10'
      }
    >
      {children}
    </main>
  );
};

export default PageContainer;
