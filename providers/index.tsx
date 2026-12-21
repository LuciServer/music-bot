'use client';

import type { ReactNode } from 'react';
import ToastProvider from './toast-provider';

const Providers = ({ children }: { children: ReactNode }) => (
  <ToastProvider>{children}</ToastProvider>
);

export default Providers;
