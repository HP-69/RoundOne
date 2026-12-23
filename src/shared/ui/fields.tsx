"use client";

import { useId } from "react";

type Common = {
  label: string;
  optional?: boolean;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
};

const inputClass = "block w-full rounded-xl border border-line bg-surface px-4 focus:border-pine";

function Label({ htmlFor, label, optional }: { htmlFor: string; label: string; optional?: boolean }) {
  return (
    <label htmlFor={htmlFor} className="font-semibold">
      {label} {optional && <span className="font-normal text-muted">(optional)</span>}
    </label>
  );
}

type TextFieldProps = Common & { suggestions?: string[]; minLength?: number; required?: boolean; placeholder?: string };

export function TextField({ label, optional, value, onChange, suggestions, ...input }: TextFieldProps) {
  const id = useId();
  return (
    <div>
      <Label htmlFor={id} label={label} optional={optional} />
      <input
        id={id}
        type="text"
        list={suggestions && `${id}-list`}
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${inputClass} mt-2 h-13`}
        {...input}
      />
      {suggestions && (
        <datalist id={`${id}-list`}>
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      )}
    </div>
  );
}

type TextAreaProps = Common & { help: string; rows: number; action?: React.ReactNode };

export function TextArea({ label, optional, help, value, onChange, maxLength, rows, action }: TextAreaProps) {
  const id = useId();
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <Label htmlFor={id} label={label} optional={optional} />
        {action}
      </div>
      <p id={`${id}-help`} className="mt-1 mb-2.5 text-sm text-muted">
        {help}
      </p>
      <textarea
        id={id}
        aria-describedby={`${id}-help`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={maxLength}
        rows={rows}
        className={`${inputClass} resize-y py-3 leading-relaxed`}
      />
    </div>
  );
}
