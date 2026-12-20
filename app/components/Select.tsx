"use client";

import { cn } from "../../lib/utils";
import {
  Select as UiSelect,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";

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
  name?: string;
  id?: string;
  className?: string;
  "aria-label"?: string;
}

export default function Select({
  value,
  onValueChange,
  options,
  placeholder = "Select",
  disabled,
  name,
  id,
  className,
  ...rest
}: SelectProps) {
  return (
    <UiSelect
      value={value}
      onValueChange={onValueChange}
      disabled={disabled}
      name={name}
    >
      <SelectTrigger
        id={id}
        aria-label={rest["aria-label"]}
        className={cn(
          "h-11 min-w-[180px] max-w-60 rounded-xl border-paper/20 bg-ink text-paper data-[placeholder]:text-paper/50",
          className,
        )}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent className="rounded-xl border-paper/15 bg-ink text-paper">
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </UiSelect>
  );
}
