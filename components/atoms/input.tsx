import type { InputHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';
import { Input as ShadcnInput } from '@/components/ui/input';

export default function Input({
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <ShadcnInput
      className={cn(
        'h-11 rounded-xl border-paper/20 bg-ink px-4 text-base text-paper shadow-[0_20px_50px_rgba(5,8,60,0.35)] placeholder:text-paper/50 focus-visible:border-lemon focus-visible:ring-lemon/40',
        className
      )}
      {...props}
    />
  );
}
