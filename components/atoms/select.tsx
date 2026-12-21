'use client';

import { useState } from 'react';
import { CheckIcon, ChevronDownIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';

export interface SelectOption {
  value: string;
  label: string;
}

interface SelectProps {
  value?: string;
  onValueChange?: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
  'aria-label'?: string;
}

export default function Select({
  value,
  onValueChange,
  options,
  placeholder = 'Select',
  disabled,
  id,
  className,
  ...rest
}: SelectProps) {
  const [open, setOpen] = useState(false);
  const selected = options.find(option => option.value === value);

  return (
    <Popover
      open={open}
      onOpenChange={next => {
        if (!disabled) setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          id={id}
          type='button'
          variant='outline'
          role='combobox'
          aria-expanded={open}
          aria-label={rest['aria-label']}
          disabled={disabled}
          className={cn(
            'h-11 min-w-[180px] max-w-60 justify-between rounded-xl border-paper/20 bg-ink px-3.5 text-[0.95rem] font-medium text-paper hover:bg-blue-deep hover:text-paper',
            className
          )}
        >
          <span className='truncate'>
            {selected ? selected.label : placeholder}
          </span>
          <ChevronDownIcon className='size-4 shrink-0 opacity-60' />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align='start'
        className='w-[var(--radix-popover-trigger-width)] min-w-[220px] rounded-xl border-paper/15 bg-ink p-0 text-paper'
      >
        <Command className='bg-transparent'>
          <CommandInput placeholder='Search…' className='text-paper' />
          <CommandList>
            <CommandEmpty>No results.</CommandEmpty>
            <CommandGroup>
              {options.map(option => (
                <CommandItem
                  key={option.value}
                  value={`${option.label} ${option.value}`}
                  onSelect={() => {
                    onValueChange?.(option.value);
                    setOpen(false);
                  }}
                  className='text-paper'
                >
                  <CheckIcon
                    className={cn(
                      'size-4',
                      option.value === value ? 'opacity-100' : 'opacity-0'
                    )}
                  />
                  {option.label}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
