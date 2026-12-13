import React, { useState } from 'react';
import { ChevronDown, Clock, FlaskConical, Phone } from 'lucide-react';
import type { Band, Exercise, SafetyResources } from '../../types';

export const BAND_STYLES: Record<Band, { bar: string; text: string; chip: string; label: string }> = {
  strong: { bar: 'bg-emerald-500', text: 'text-emerald-600 dark:text-emerald-400', chip: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300', label: 'Strong' },
  mixed: { bar: 'bg-amber-500', text: 'text-amber-600 dark:text-amber-400', chip: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300', label: 'Mixed' },
  needs_attention: { bar: 'bg-rose-500', text: 'text-rose-600 dark:text-rose-400', chip: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300', label: 'Needs attention' },
};

export const BandChip: React.FC<{ band: Band; label?: string }> = ({ band, label }) => (
  <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${BAND_STYLES[band].chip}`}>
    {label ?? BAND_STYLES[band].label}
  </span>
);

/** Circular score out of 100 */
export const ScoreRing: React.FC<{ score: number; band: Band; size?: number; label?: string }> = ({ score, band, size = 132, label }) => {
  const r = (size - 14) / 2;
  const c = 2 * Math.PI * r;
  const color = band === 'strong' ? '#10b981' : band === 'mixed' ? '#f59e0b' : '#f43f5e';
  return (
    <div className="relative" style={{ width: size, height: size }} role="img" aria-label={`${label ?? 'Score'}: ${score} out of 100`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} strokeWidth={10} className="stroke-gray-200 dark:stroke-gray-700" fill="none" />
        <circle
          cx={size / 2} cy={size / 2} r={r} strokeWidth={10} fill="none" stroke={color} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - score / 100)} style={{ transition: 'stroke-dashoffset 1s ease' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-3xl font-bold text-gray-900 dark:text-white">{score}</span>
        <span className="text-xs text-gray-500 dark:text-gray-400">out of 100</span>
      </div>
    </div>
  );
};

export const ScoreBar: React.FC<{ score: number; band: Band; className?: string }> = ({ score, band, className = '' }) => (
  <div className={`h-2 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden ${className}`}>
    <div className={`h-full rounded-full ${BAND_STYLES[band].bar}`} style={{ width: `${score}%`, transition: 'width .8s ease' }} />
  </div>
);

export const ExerciseCard: React.FC<{ exercise: Exercise }> = ({ exercise }) => (
  <div className="rounded-xl bg-purple-50 dark:bg-purple-900/20 border border-purple-100 dark:border-purple-800 p-4">
    <div className="flex items-center justify-between mb-2">
      <p className="font-semibold text-purple-900 dark:text-purple-200">Try together: {exercise.title}</p>
      <span className="flex items-center gap-1 text-xs text-purple-700 dark:text-purple-300"><Clock className="w-3.5 h-3.5" />{exercise.minutes} min</span>
    </div>
    <ol className="list-decimal list-inside space-y-1 text-sm text-gray-700 dark:text-gray-300">
      {exercise.steps.map((s) => <li key={s}>{s}</li>)}
    </ol>
  </div>
);

export const ResearchNote: React.FC<{ text: string }> = ({ text }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-3">
      <button onClick={() => setOpen(!open)} className="flex items-center gap-1 text-xs font-medium text-gray-500 dark:text-gray-400 hover:text-purple-600" aria-expanded={open}>
        <FlaskConical className="w-3.5 h-3.5" /> Why this matters
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{text}</p>}
    </div>
  );
};

export const SafetyPanel: React.FC<{ safety: SafetyResources }> = ({ safety }) => (
  <div className="rounded-2xl border-2 border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-900/20 p-5">
    <p className="font-semibold text-rose-900 dark:text-rose-200 mb-2">Your safety comes first</p>
    <p className="text-sm text-rose-900/90 dark:text-rose-100/90 mb-3">{safety.message}</p>
    <div className="flex flex-wrap gap-2 mb-2">
      {safety.contacts.map((c) => (
        <a key={c.value} href={`tel:${c.value}`} className="inline-flex items-center gap-1.5 rounded-full bg-white dark:bg-gray-900 border border-rose-200 dark:border-rose-700 px-3 py-1.5 text-sm font-medium text-rose-800 dark:text-rose-200">
          <Phone className="w-3.5 h-3.5" /> {c.label}: <strong>{c.value}</strong>
        </a>
      ))}
    </div>
    <p className="text-xs text-rose-900/70 dark:text-rose-200/70">{safety.note}</p>
  </div>
);

export const Disclaimer: React.FC = () => (
  <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
    RelationSync is a self-reflection tool, not therapy or a diagnosis. Scores describe how you answered today and change as
    your relationship does. Questions are inspired by published relationship research (satisfaction, commitment,
    responsiveness, conflict and attachment studies) but this check-in is not a clinically validated instrument. If things
    feel heavy, a licensed couples counsellor can help.
  </p>
);
