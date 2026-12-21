"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2Icon, SearchIcon } from "lucide-react";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import Input from "./Input";

interface SearchFormProps {
  action?: string;
  param?: string;
  defaultValue?: string;
  placeholder?: string;
  label?: string;
  id?: string;
  autoFocus?: boolean;
  busy?: boolean;
  delay?: number;
}

export default function SearchForm({
  action = "/",
  param = "q",
  defaultValue = "",
  placeholder = "Search",
  label = "Search",
  id = "q",
  autoFocus = false,
  busy = false,
  delay = 350,
}: SearchFormProps) {
  const router = useRouter();
  const [value, setValue] = useState(defaultValue);
  const debounced = useDebouncedValue(value.trim(), delay);
  const lastPushed = useRef(defaultValue.trim());

  useEffect(() => {
    setValue(defaultValue);
    lastPushed.current = defaultValue.trim();
  }, [defaultValue]);

  useEffect(() => {
    if (debounced === lastPushed.current) return;
    lastPushed.current = debounced;
    const url = debounced
      ? `${action}?${param}=${encodeURIComponent(debounced)}`
      : action;
    router.replace(url, { scroll: false });
  }, [debounced, action, param, router]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
  }

  return (
    <form className="relative" role="search" onSubmit={onSubmit}>
      <label className="sr-only" htmlFor={id}>
        {label}
      </label>
      <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-paper/50" />
      <Input
        id={id}
        name={param}
        type="search"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder={placeholder}
        autoFocus={autoFocus}
        className="pr-10 pl-10"
      />
      {busy ? (
        <Loader2Icon className="absolute top-1/2 right-3.5 size-4 -translate-y-1/2 animate-spin text-lemon" />
      ) : null}
    </form>
  );
}
