"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Input from "./Input";

export default function SearchForm({
  action = "/",
  param = "q",
  defaultValue = "",
  placeholder = "Search",
  label = "Search",
  id = "q",
  autoFocus = false,
  busy = false,
}) {
  const router = useRouter();
  const [value, setValue] = useState(defaultValue);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    setValue(defaultValue);
  }, [defaultValue]);

  const isBusy = isPending || busy;

  function onSubmit(event) {
    event.preventDefault();
    const term = value.trim();
    if (!term || isBusy) return;
    startTransition(() => {
      router.push(`${action}?${param}=${encodeURIComponent(term)}`);
    });
  }

  return (
    <form className="search-form" role="search" onSubmit={onSubmit}>
      <label className="sr-only" htmlFor={id}>
        {label}
      </label>
      <Input
        className="search-input"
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
      <button className="btn search-btn" type="submit" disabled={isBusy}>
        {isBusy ? <span className="spinner" aria-hidden="true" /> : null}
        {isBusy ? "Searching" : "Search"}
      </button>
    </form>
  );
}
