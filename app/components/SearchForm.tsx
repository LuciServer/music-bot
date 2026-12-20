"use client";

import { useEffect, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2Icon, SearchIcon } from "lucide-react";
import Input from "./Input";
import { Button } from "./ui/button";

interface SearchFormProps {
  action?: string;
  param?: string;
  defaultValue?: string;
  placeholder?: string;
  label?: string;
  id?: string;
  autoFocus?: boolean;
  busy?: boolean;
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
}: SearchFormProps) {
  const router = useRouter();
  const [value, setValue] = useState(defaultValue);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    setValue(defaultValue);
  }, [defaultValue]);

  const isBusy = isPending || busy;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = value.trim();
    if (!term || isBusy) return;
    startTransition(() => {
      router.push(`${action}?${param}=${encodeURIComponent(term)}`);
    });
  }

  return (
    <form className="flex gap-2.5" role="search" onSubmit={onSubmit}>
      <label className="sr-only" htmlFor={id}>
        {label}
      </label>
      <Input
        id={id}
        name={param}
        type="search"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder={placeholder}
        required
        autoFocus={autoFocus}
        disabled={isBusy}
      />
      <Button type="submit" disabled={isBusy} className="h-11 px-5 text-base">
        {isBusy ? (
          <Loader2Icon className="size-4 animate-spin" />
        ) : (
          <SearchIcon className="size-4" />
        )}
        {isBusy ? "Searching" : "Search"}
      </Button>
    </form>
  );
}
