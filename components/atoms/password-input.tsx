'use client';

import { EyeIcon, EyeOffIcon } from 'lucide-react';
import { useState, type InputHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';
import Input from './input';

interface PasswordInputProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type'
> {
  wrapperClassName?: string;
}

const PasswordInput = ({
  className,
  wrapperClassName,
  ...props
}: PasswordInputProps) => {
  const [visible, setVisible] = useState(false);

  return (
    <div className={cn('relative min-w-0 flex-1', wrapperClassName)}>
      <Input
        {...props}
        type={visible ? 'text' : 'password'}
        className={cn('w-full pr-11', className)}
      />
      <button
        type='button'
        onClick={() => setVisible(v => !v)}
        disabled={props.disabled}
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        title={visible ? 'Hide password' : 'Show password'}
        className='absolute top-1/2 right-3 grid size-6 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-paper/50 transition hover:bg-paper/10 hover:text-paper disabled:pointer-events-none disabled:opacity-40'
      >
        {visible ? (
          <EyeOffIcon className='size-4' />
        ) : (
          <EyeIcon className='size-4' />
        )}
      </button>
    </div>
  );
};

export default PasswordInput;
