type Option = { label: string; blurb: string; disabled?: boolean };

type Props<K extends string> = {
  legend: string;
  name: string;
  value: K;
  onChange: (value: K) => void;
  options: Record<K, Option>;
  /** Tailwind grid-cols classes. */
  columns: string;
};

/** Radio group drawn as cards. */
export function ChoiceCards<K extends string>({ legend, name, value, onChange, options, columns }: Props<K>) {
  return (
    <fieldset>
      <legend className="mb-3 font-semibold">{legend}</legend>
      <div className={`grid gap-3 ${columns}`}>
        {(Object.entries(options) as [K, Option][]).map(([key, { label, blurb, disabled }]) => (
          <label
            key={key}
            className="relative rounded-xl border border-line bg-surface px-4 py-3 transition-colors hover:border-pine has-checked:border-pine has-checked:bg-pine-soft has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-pine has-disabled:cursor-not-allowed has-disabled:opacity-60 has-disabled:hover:border-line"
          >
            <input
              type="radio"
              name={name}
              value={key}
              checked={value === key}
              disabled={disabled}
              onChange={() => onChange(key)}
              className="sr-only"
            />
            <span className="block font-semibold">{label}</span>
            <span className="block text-sm text-muted">{blurb}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
