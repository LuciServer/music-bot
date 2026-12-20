"use client";

interface ViewToggleProps {
  value: "list" | "grid";
  onChange: (value: "list" | "grid") => void;
  label?: string;
}

export default function ViewToggle({
  value,
  onChange,
  label = "View",
}: ViewToggleProps) {
  const base =
    "cursor-pointer rounded-full border-0 bg-transparent px-3 py-[5px] text-[0.82rem] font-semibold transition";
  return (
    <div
      className="mb-3 inline-flex gap-1 rounded-full border border-paper/15 bg-ink/40 p-[3px]"
      role="group"
      aria-label={label}
    >
      <button
        type="button"
        className={`${base} ${value === "list" ? "bg-lemon text-ink" : "text-paper/70 hover:text-paper"}`}
        aria-pressed={value === "list"}
        onClick={() => onChange("list")}
      >
        List
      </button>
      <button
        type="button"
        className={`${base} ${value === "grid" ? "bg-lemon text-ink" : "text-paper/70 hover:text-paper"}`}
        aria-pressed={value === "grid"}
        onClick={() => onChange("grid")}
      >
        Grid
      </button>
    </div>
  );
}
