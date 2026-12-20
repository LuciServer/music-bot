import type { SelectHTMLAttributes } from "react";

export default function Select({
  className = "",
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={`max-w-60 rounded-2xl border border-paper/20 bg-ink px-3.5 py-2.5 text-[0.95rem] font-medium text-paper shadow-[0_20px_50px_rgba(5,8,60,0.35)] transition focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-lemon disabled:opacity-60 ${className}`}
      {...props}
    >
      {children}
    </select>
  );
}
