export default function VinylRecord({
  className = "",
}: {
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={`relative aspect-square rounded-full shadow-[0_30px_60px_rgba(0,0,0,0.55)] ${className}`}
    >
      <div className="absolute inset-0 grid animate-[spin_9s_linear_infinite] place-items-center rounded-full bg-[repeating-radial-gradient(circle_at_center,#0a0a0f_0_2px,#1d1d2a_3px_4px)]">
        <div className="relative grid aspect-square w-[34%] place-items-center rounded-full bg-lemon after:block after:aspect-square after:w-[9%] after:rounded-full after:bg-ink" />
      </div>
      <div className="pointer-events-none absolute inset-0 rounded-full bg-[conic-gradient(from_20deg,transparent_0_18%,rgba(255,255,255,0.12)_25%,transparent_32%_68%,rgba(255,255,255,0.08)_75%,transparent_82%)]" />
    </div>
  );
}
