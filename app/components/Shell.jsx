"use client";

import { usePathname } from "next/navigation";

export default function Shell({ children }) {
  const pathname = usePathname();
  const login = pathname === "/login";
  return <main className={login ? "shell login-shell" : "shell"}>{children}</main>;
}
