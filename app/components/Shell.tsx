"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export default function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const login = pathname === "/login";
  return (
    <main
      className={
        login
          ? "relative z-[2] mx-auto flex w-full min-w-[324px] max-w-[880px] flex-1 flex-col items-center justify-center px-5 py-6 pb-14"
          : "relative z-[2] mx-auto w-full min-w-[324px] max-w-[1040px] flex-1 px-5 py-6 pb-28 md:px-8"
      }
    >
      {children}
    </main>
  );
}
