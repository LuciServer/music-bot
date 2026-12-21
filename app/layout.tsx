import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import PageContainer from '@/components/atoms/page-container';
import Nav from '@/components/organisms/nav';
import { siteConfig } from '@/config';
import Providers from '@/providers';
import './globals.css';

export const metadata: Metadata = {
  title: siteConfig.name,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang='en'>
      <head>
        <link rel='preconnect' href='https://fonts.googleapis.com' />
        <link
          rel='preconnect'
          href='https://fonts.gstatic.com'
          crossOrigin=''
        />
        <link
          href='https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wdth,wght@12..96,75..100,500..800&display=swap'
          rel='stylesheet'
        />
      </head>
      <body>
        <Providers>
          <div className='flex min-h-screen'>
            <Nav />
            <div className='flex min-w-0 flex-1 flex-col'>
              <PageContainer>{children}</PageContainer>
            </div>
          </div>
        </Providers>
      </body>
    </html>
  );
}
