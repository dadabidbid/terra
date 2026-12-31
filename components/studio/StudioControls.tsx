'use client';

/**
 * Bespoke luxury-editorial Studio form primitives:
 * zero generic browser select boxes or chunky checkboxes.
 */

export function AtelierSlider({
  label,
  hint,
  value,
  min,
  max,
  step,
  display,
  light = false,
  onChange,
}: {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  light?: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <div title={hint} className="group">
      <div className="mb-2.5 flex items-baseline justify-between gap-3">
        <span
          className={`text-[11px] tracking-[0.14em] uppercase transition-colors ${
            light
              ? 'text-[var(--terra-java)]/72 group-hover:text-[var(--terra-java)]'
              : 'text-[var(--terra-cream)]/72 group-hover:text-[var(--terra-cream)]'
          }`}
        >
          {label}
        </span>
        <span
          className={`font-telemetry text-[11px] ${
            light ? 'text-[var(--terra-sceptre)]' : 'text-[var(--terra-cerulean)]'
          }`}
        >
          {display}
        </span>
      </div>
      <div className="flex items-center">
        <input
          type="range"
          className={`terra-slider ${light ? 'text-[var(--terra-java)]' : 'text-[var(--terra-cream)]'}`}
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(parseFloat(e.target.value))}
        />
      </div>
    </div>
  );
}

export function AtelierToggle({
  label,
  caption,
  checked,
  light = false,
  onChange,
}: {
  label: string;
  caption?: string;
  checked: boolean;
  light?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full cursor-pointer items-center justify-between gap-4 py-1 text-left"
    >
      <div>
        <span
          className={`block text-[11px] tracking-[0.14em] uppercase ${
            light ? 'text-[var(--terra-java)]' : 'text-[var(--terra-cream)]'
          }`}
        >
          {label}
        </span>
        {caption && (
          <span
            className={`mt-0.5 block text-[11px] leading-snug ${
              light ? 'text-[var(--terra-java)]/58' : 'text-[var(--terra-cream)]/52'
            }`}
          >
            {caption}
          </span>
        )}
      </div>

      <span
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors duration-200 ${
          checked
            ? 'border-[var(--terra-sceptre)] bg-[var(--terra-sceptre)]'
            : light
              ? 'border-[var(--terra-java)]/25 bg-transparent'
              : 'border-[var(--terra-cream)]/25 bg-transparent'
        }`}
      >
        <span
          className={`h-3 w-3 rounded-full transition-transform duration-200 ${
            checked
              ? 'translate-x-4.5 bg-[var(--terra-cream)]'
              : light
                ? 'translate-x-1 bg-[var(--terra-java)]/55'
                : 'translate-x-1 bg-[var(--terra-cream)]/55'
          }`}
        />
      </span>
    </button>
  );
}

export function AtelierOptionList<T extends string>({
  label,
  options,
  value,
  columns = 1,
  light = false,
  onChange,
}: {
  label: string;
  options: readonly { id: T; label: string }[];
  value: T;
  columns?: 1 | 2 | 3 | 4;
  light?: boolean;
  onChange: (value: T) => void;
}) {
  const gridCols =
    columns === 4
      ? 'grid-cols-4'
      : columns === 3
        ? 'grid-cols-3'
        : columns === 2
          ? 'grid-cols-2'
          : 'grid-cols-1';

  return (
    <div>
      <span
        className={`block text-[10px] tracking-[0.2em] uppercase ${
          light ? 'text-[var(--terra-java)]/58' : 'text-[var(--terra-cream)]/55'
        }`}
      >
        {label}
      </span>
      <div className={`mt-2.5 grid gap-1.5 ${gridCols}`}>
        {options.map((opt) => {
          const active = opt.id === value;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChange(opt.id)}
              className={`cursor-pointer rounded-full border px-3 py-1.5 text-center text-[10px] tracking-[0.12em] uppercase transition-all duration-200 ${
                active
                  ? 'border-[var(--terra-sceptre)] bg-[var(--terra-sceptre)] text-[var(--terra-cream)]'
                  : light
                    ? 'border-[var(--terra-java)]/18 text-[var(--terra-java)]/75 hover:border-[var(--terra-java)]/50 hover:text-[var(--terra-java)]'
                    : 'border-[var(--terra-cream)]/16 text-[var(--terra-cream)]/72 hover:border-[var(--terra-cerulean)] hover:text-[var(--terra-cream)]'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
