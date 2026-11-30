/** Тонка смужка прогресу (0..1) */
export function ProgressBar({ value, className = '' }: { value: number; className?: string }) {
  const v = Math.min(1, Math.max(0, value))
  return (
    <div
      className={`progress ${className}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v * 100)}
    >
      <div className="progress__fill" style={{ transform: `scaleX(${v})` }} />
    </div>
  )
}
