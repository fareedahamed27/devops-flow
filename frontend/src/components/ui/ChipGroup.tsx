import React from 'react';

interface ChipOption { value: string; label: string; hint?: string }

interface ChipGroupProps {
  label: string;
  options: readonly ChipOption[];
  value: string;
  onChange: (value: string) => void;
  error?: string;
  optional?: boolean;
  columns?: 2 | 3 | 4;
}

/** Labelled, tappable single-choice chips: clearer than a <select> on phones. */
export const ChipGroup: React.FC<ChipGroupProps> = ({ label, options, value, onChange, error, optional, columns }) => (
  <fieldset className="space-y-1.5">
    <legend className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
      {label} {optional && <span className="font-normal text-gray-400">(optional)</span>}
    </legend>
    <div role="radiogroup" className={columns ? `grid gap-2 ${columns === 2 ? 'grid-cols-2' : columns === 3 ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-4'}` : 'flex flex-wrap gap-2'}>
      {options.map((o) => {
        const active = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={o.hint ? `${o.label}: ${o.hint}` : o.label}
            onClick={() => onChange(active && optional ? '' : o.value)}
            className={`rounded-xl border-2 px-3 py-2 text-sm text-left transition-all
              ${active
                ? 'border-purple-600 bg-purple-50 dark:bg-purple-900/30 text-purple-900 dark:text-purple-100'
                : 'border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200 hover:border-purple-300'}`}
          >
            <span className="font-medium block">{o.label}</span>
            {o.hint && <span className="text-xs text-gray-500 dark:text-gray-400 block">{o.hint}</span>}
          </button>
        );
      })}
    </div>
    {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
  </fieldset>
);
