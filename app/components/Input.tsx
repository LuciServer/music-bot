import type { InputHTMLAttributes } from "react";

export default function Input({
  className = "",
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={`min-w-0 flex-1 rounded-2xl border border-paper/20 bg-ink px-4 py-3 text-base font-medium text-paper shadow-[0_20px_50px_rgba(5,8,60,0.35)] transition placeholder:text-paper/50 focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-lemon disabled:opacity-60 ${className}`}
      {...props}
    />
  );
}
