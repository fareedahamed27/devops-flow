import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft, ArrowRight, Check, CheckCircle, Clock, FlaskConical, Lock, RotateCcw, Shield, Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { api, getErrorMessage } from '../lib/api';
import type { Checkin, CheckinQuestion } from '../types';

const AUTO_ADVANCE_MS = 320;
const SAVE_DEBOUNCE_MS = 600;

type Phase = 'loading' | 'intro' | 'questions' | 'review' | 'generating' | 'done' | 'error';

const parseMulti = (v?: string): string[] => {
  if (!v) return [];
  try { const a = JSON.parse(v); return Array.isArray(a) ? a : []; } catch { return []; }
};

const bandLabel = (q: CheckinQuestion, value: number) =>
  q.scale?.bands?.find((b) => value <= b.upTo)?.label;

export const Questionnaire: React.FC = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { user, updateUser } = useAuth();

  const [phase, setPhase] = useState<Phase>('loading');
  const [checkin, setCheckin] = useState<Checkin | null>(null);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState(false);
  const [generatingStep, setGeneratingStep] = useState(0);

  // ── saving: answers are queued and sent in the background ──────
  const pendingRef = useRef<Map<number, string>>(new Map());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionRef = useRef<number | null>(null);
  sessionRef.current = sessionId;

  const flush = useCallback(async () => {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
    const sid = sessionRef.current;
    if (!sid || pendingRef.current.size === 0) return true;
    const batch = Array.from(pendingRef.current.entries());
    pendingRef.current.clear();
    let ok = true;
    await Promise.all(batch.map(async ([questionId, value]) => {
      try {
        await api.post(`/api/questionnaire/${sid}/answer`, { question_id: questionId, answer_text: value });
      } catch {
        ok = false;
        if (!pendingRef.current.has(questionId)) pendingRef.current.set(questionId, value);
      }
    }));
    setSaveError(!ok);
    return ok;
  }, []);

  useEffect(() => () => { void flush(); }, [flush]);

  // ── load questions + session (resumes where the user left off) ─
  const contextKeyId = checkin?.questions.find((q) => q.key === 'context')?.id;
  const selectedContext = useMemo(
    () => new Set(parseMulti(contextKeyId ? answers[contextKeyId] : undefined)),
    [answers, contextKeyId]
  );
  const visible = useMemo(
    () => (checkin?.questions ?? []).filter((q) => !q.module || selectedContext.has(q.module)),
    [checkin, selectedContext]
  );

  const load = useCallback(async () => {
    setPhase('loading');
    setError(null);
    try {
      const [qRes, sRes] = await Promise.all([
        api.get('/api/questions'),
        api.post('/api/questionnaire/start', {}),
      ]);
      const data: Checkin = qRes.data.data;
      const saved: Record<number, string> = {};
      for (const [k, v] of Object.entries(sRes.data.data.answers || {})) saved[Number(k)] = String(v);
      setCheckin(data);
      setSessionId(sRes.data.data.sessionId);
      setAnswers(saved);

      const ctx = new Set(parseMulti(saved[data.questions.find((q) => q.key === 'context')?.id ?? -1]));
      const vis = data.questions.filter((q) => !q.module || ctx.has(q.module));
      const firstOpen = vis.findIndex((q) => saved[q.id] === undefined && !q.optional);
      setIndex(firstOpen === -1 ? vis.length - 1 : firstOpen);

      // First visit: pre-tick what we already know from the profile (still editable, saved on Next)
      const contextQ = data.questions.find((q) => q.key === 'context');
      const fromProfile = { together: 'living_together', long_distance: 'long_distance' } as Record<string, string>;
      const preset = fromProfile[user?.livingArrangement ?? ''];
      if (contextQ && saved[contextQ.id] === undefined && preset) {
        setAnswers((prev) => ({ ...prev, [contextQ.id]: JSON.stringify([preset]) }));
        pendingRef.current.set(contextQ.id, JSON.stringify([preset]));
      }

      setPhase(Object.keys(saved).length === 0 ? 'intro' : firstOpen === -1 ? 'review' : 'questions');
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load the check-in. Please try again.'));
      setPhase('error');
    }
  }, [user?.livingArrangement]);

  useEffect(() => {
    const finishedCurrent = user?.questionnaireTaken && user?.checkinVersion === 'v2';
    if (finishedCurrent && params.get('retake') !== '1') setPhase('done');
    else void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const q = visible[index];
  const section = checkin?.sections.find((s) => s.key === q?.section);
  const sectionIndex = checkin?.sections.filter((s) => visible.some((v) => v.section === s.key)).findIndex((s) => s.key === q?.section) ?? 0;
  const sectionsInUse = checkin?.sections.filter((s) => visible.some((v) => v.section === s.key)) ?? [];
  const answeredCount = visible.filter((v) => answers[v.id] !== undefined).length;
  const progress = visible.length ? Math.round((answeredCount / visible.length) * 100) : 0;
  const isFirstInSection = index === 0 || visible[index - 1]?.section !== q?.section;

  // ── navigation ────────────────────────────────────────────────
  const goTo = useCallback((next: number) => {
    void flush();
    setDirection(next > index ? 1 : -1);
    if (next >= visible.length) { setPhase('review'); return; }
    setIndex(Math.max(0, next));
  }, [flush, index, visible.length]);

  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (advanceTimer.current) clearTimeout(advanceTimer.current); }, []);

  const setAnswer = (question: CheckinQuestion, value: string, opts: { advance?: boolean; immediate?: boolean } = {}) => {
    setAnswers((prev) => ({ ...prev, [question.id]: value }));
    pendingRef.current.set(question.id, value);
    if (timerRef.current) clearTimeout(timerRef.current);
    if (opts.immediate) void flush();
    else timerRef.current = setTimeout(() => { void flush(); }, SAVE_DEBOUNCE_MS);
    if (opts.advance) {
      if (advanceTimer.current) clearTimeout(advanceTimer.current);
      advanceTimer.current = setTimeout(() => goTo(index + 1), AUTO_ADVANCE_MS);
    }
  };

  const toggleMulti = (question: CheckinQuestion, value: string) => {
    const current = parseMulti(answers[question.id]);
    const option = question.options?.find((o) => o.value === value);
    let next: string[];
    if (current.includes(value)) next = current.filter((v) => v !== value);
    else if (option?.exclusive) next = [value];
    else {
      next = [...current.filter((v) => !question.options?.find((o) => o.value === v)?.exclusive), value];
      if (question.maxSelect && next.length > question.maxSelect) next = next.slice(next.length - question.maxSelect);
    }
    setAnswer(question, JSON.stringify(next));
  };

  // Keyboard: 1-5 / 0-9 pick, Enter / → next, ← back
  useEffect(() => {
    if (phase !== 'questions' || !q) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowLeft' && index > 0) { goTo(index - 1); return; }
      if ((e.key === 'Enter' || e.key === 'ArrowRight') && (answers[q.id] !== undefined || q.optional)) { goTo(index + 1); return; }
      const n = Number(e.key);
      if (Number.isNaN(n) || e.key === ' ') return;
      if ((q.type === 'likert' || q.type === 'frequency') && n >= 1 && n <= 5) setAnswer(q, String(n), { advance: true, immediate: true });
      if (q.type === 'choice' && q.options && n >= 1 && n <= q.options.length) setAnswer(q, q.options[n - 1].value, { advance: true, immediate: true });
      if (q.type === 'slider' && q.scale && n >= q.scale.min && n <= q.scale.max) setAnswer(q, String(n), { immediate: true });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ── finish ────────────────────────────────────────────────────
  const missingRequired = visible.filter((v) => !v.optional && answers[v.id] === undefined);

  const finish = async () => {
    if (!sessionId) return;
    setError(null);
    setPhase('generating');
    setGeneratingStep(0);
    const stepTimer = setInterval(() => setGeneratingStep((s) => Math.min(s + 1, 2)), 2500);
    try {
      if (!(await flush())) throw new Error('Some answers could not be saved. Check your connection and try again.');
      await api.post(`/api/questionnaire/${sessionId}/complete`, {});
      await api.post(`/api/ai/generate-report/${sessionId}`, {});
      updateUser({ questionnaireTaken: true, reportGenerated: true, checkinVersion: 'v2', reportVersion: 'v2' });
      navigate('/report');
    } catch (err) {
      setError(getErrorMessage(err, 'Something went wrong while creating your report. Please try again.'));
      setPhase('review');
    } finally {
      clearInterval(stepTimer);
    }
  };

  // ── screens ───────────────────────────────────────────────────
  if (phase === 'loading') {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="w-12 h-12 border-4 border-purple-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (phase === 'error') {
    return (
      <div className="max-w-md mx-auto px-4 py-16">
        <Card className="p-8 text-center">
          <p className="text-gray-700 dark:text-gray-300 mb-6">{error}</p>
          <Button onClick={() => void load()}>Try again</Button>
        </Card>
      </div>
    );
  }

  if (phase === 'done') {
    return (
      <div className="max-w-xl mx-auto px-4 py-16">
        <Card className="p-8 text-center">
          <CheckCircle className="w-14 h-14 text-green-500 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">You've done your check-in</h1>
          <p className="text-gray-600 dark:text-gray-300 mb-8">
            Relationships change. Retaking the check-in every 1–3 months shows you what's improving and what needs attention.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <Button onClick={() => navigate('/report')}>See my report</Button>
            <Button variant="outline" icon={RotateCcw} onClick={() => { setPhase('loading'); void load(); }}>
              Take it again
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  if (phase === 'intro') {
    return (
      <div className="max-w-2xl mx-auto px-4 py-10 sm:py-16">
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
          <p className="text-sm font-semibold text-purple-600 dark:text-purple-400 mb-2">Relationship check-in</p>
          <h1 className="text-3xl sm:text-4xl font-bold text-gray-900 dark:text-white mb-4">
            How are things, really{user?.name ? `, ${user.name.split(' ')[0]}` : ''}?
          </h1>
          <p className="text-lg text-gray-600 dark:text-gray-300 mb-8">
            Answer about your relationship as it is now, not how it was or how you'd like it to be. There are no right answers.
          </p>
          <div className="grid sm:grid-cols-3 gap-3 mb-10">
            {[
              { icon: Clock, title: 'About 8 minutes', text: 'Mostly one tap per question. Your progress saves automatically.' },
              { icon: FlaskConical, title: 'Research-based', text: 'Built on what decades of relationship research says matters most.' },
              { icon: Shield, title: 'Private by default', text: 'A connected partner only ever sees area scores, never your answers.' },
            ].map(({ icon: Icon, title, text }) => (
              <div key={title} className="rounded-xl border border-gray-200 dark:border-gray-700 p-4 bg-white/60 dark:bg-gray-800/60">
                <Icon className="w-5 h-5 text-purple-600 dark:text-purple-400 mb-2" />
                <p className="font-semibold text-gray-900 dark:text-white text-sm">{title}</p>
                <p className="text-sm text-gray-600 dark:text-gray-400">{text}</p>
              </div>
            ))}
          </div>
          <Button size="lg" icon={ArrowRight} onClick={() => setPhase('questions')}>Start</Button>
        </motion.div>
      </div>
    );
  }

  if (phase === 'generating') {
    const steps = ['Scoring your answers', 'Matching them to research findings', 'Writing your personal report'];
    return (
      <div className="min-h-[60vh] flex items-center justify-center px-4">
        <div className="max-w-sm w-full">
          <Sparkles className="w-10 h-10 text-purple-600 mx-auto mb-6 animate-pulse" />
          <ul className="space-y-3">
            {steps.map((s, i) => (
              <li key={s} className={`flex items-center gap-3 ${i <= generatingStep ? 'text-gray-900 dark:text-white' : 'text-gray-400'}`}>
                {i < generatingStep
                  ? <Check className="w-5 h-5 text-green-500" />
                  : i === generatingStep
                    ? <div className="w-5 h-5 border-2 border-purple-600 border-t-transparent rounded-full animate-spin" />
                    : <div className="w-5 h-5 rounded-full border-2 border-gray-300 dark:border-gray-600" />}
                {s}
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

  if (phase === 'review') {
    return (
      <div className="max-w-xl mx-auto px-4 py-12">
        <Card className="p-8">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">
            {missingRequired.length ? 'Almost there' : 'All done!'}
          </h1>
          <p className="text-gray-600 dark:text-gray-300 mb-6">
            {missingRequired.length
              ? `${missingRequired.length} question${missingRequired.length === 1 ? ' still needs' : 's still need'} an answer.`
              : `You answered ${answeredCount} questions. Your report takes a few seconds to create.`}
          </p>
          {error && <p className="mb-4 text-sm text-red-600 dark:text-red-400">{error}</p>}
          <div className="flex flex-col sm:flex-row gap-3">
            {missingRequired.length ? (
              <Button onClick={() => { setPhase('questions'); setIndex(visible.indexOf(missingRequired[0])); }}>
                Answer remaining
              </Button>
            ) : (
              <Button icon={Sparkles} onClick={() => void finish()}>Create my report</Button>
            )}
            <Button variant="ghost" icon={ArrowLeft} onClick={() => { setPhase('questions'); setIndex(visible.length - 1); }}>
              Back to questions
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  if (!q) return null;
  const value = answers[q.id];

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 sm:py-10">
      {/* Progress by section */}
      <div className="mb-6">
        <div className="flex gap-1 mb-2" aria-hidden>
          {sectionsInUse.map((s, i) => {
            const qs = visible.filter((v) => v.section === s.key);
            const done = qs.filter((v) => answers[v.id] !== undefined).length / qs.length;
            return (
              <div key={s.key} className="h-1.5 flex-1 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden" title={s.title}>
                <div
                  className={`h-full rounded-full transition-all duration-300 ${i === sectionIndex ? 'bg-purple-600' : 'bg-purple-400/70'}`}
                  style={{ width: `${done * 100}%` }}
                />
              </div>
            );
          })}
        </div>
        <div className="flex justify-between text-xs text-gray-500 dark:text-gray-400">
          <span>{section?.title} · {sectionIndex + 1} of {sectionsInUse.length}</span>
          <span>{progress}%{saveError && <span className="text-amber-600 ml-2">· retrying save…</span>}</span>
        </div>
      </div>

      <AnimatePresence mode="wait" custom={direction}>
        <motion.div
          key={q.id}
          custom={direction}
          initial={{ opacity: 0, x: direction * 40 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: direction * -40 }}
          transition={{ duration: 0.2 }}
        >
          {isFirstInSection && section && (
            <p className="text-sm text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-900/20 rounded-lg px-3 py-2 mb-5">
              {section.subtitle}
            </p>
          )}

          <h2 className="text-2xl sm:text-3xl font-semibold text-gray-900 dark:text-white leading-snug mb-2">{q.text}</h2>
          {q.hint && <p className="text-gray-600 dark:text-gray-400 mb-2">{q.hint}</p>}
          {q.sensitive && (
            <p className="flex items-center gap-1.5 text-sm text-gray-500 dark:text-gray-400 mb-2">
              <Lock className="w-4 h-4" /> Only you see this answer. Skip it if you prefer.
            </p>
          )}

          <div className="mt-6">
            {(q.type === 'likert' || q.type === 'frequency') && (
              <div role="radiogroup" aria-label={q.text} className="grid gap-2 sm:grid-cols-5">
                {q.options!.map((o, i) => {
                  const active = value === o.value;
                  return (
                    <button
                      key={o.value}
                      role="radio"
                      aria-checked={active}
                      onClick={() => setAnswer(q, o.value, { advance: true, immediate: true })}
                      className={`flex sm:flex-col items-center sm:justify-center gap-3 sm:gap-1 rounded-xl border-2 px-4 py-3.5 sm:py-5 text-left sm:text-center transition-all
                        ${active
                          ? 'border-purple-600 bg-purple-600 text-white shadow-lg'
                          : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-200 hover:border-purple-400'}`}
                    >
                      <span className={`flex-none w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${active ? 'bg-white/20' : 'bg-gray-100 dark:bg-gray-700'}`}>
                        {i + 1}
                      </span>
                      <span className="font-medium text-sm">{o.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {q.type === 'slider' && q.scale && (
              <div>
                <div className="text-center mb-5 h-16">
                  {value !== undefined ? (
                    <>
                      <div className="text-4xl font-bold text-purple-600 dark:text-purple-400">{value}<span className="text-lg text-gray-400">/{q.scale.max}</span></div>
                      <div className="text-gray-700 dark:text-gray-300 font-medium">{bandLabel(q, Number(value))}</div>
                    </>
                  ) : (
                    <div className="text-gray-400 pt-5">Tap a number</div>
                  )}
                </div>
                <div role="radiogroup" aria-label={q.text} className="grid gap-1 sm:gap-1.5" style={{ gridTemplateColumns: `repeat(${q.scale.max - q.scale.min + 1}, minmax(0, 1fr))` }}>
                  {Array.from({ length: q.scale.max - q.scale.min + 1 }, (_, i) => q.scale!.min + i).map((n) => {
                    const active = value === String(n);
                    const t = (n - q.scale!.min) / (q.scale!.max - q.scale!.min);
                    return (
                      <button
                        key={n}
                        role="radio"
                        aria-checked={active}
                        aria-label={`${n}${bandLabel(q, n) ? `: ${bandLabel(q, n)}` : ''}`}
                        onClick={() => setAnswer(q, String(n), { immediate: true })}
                        className={`aspect-square sm:aspect-auto sm:h-12 rounded-lg text-sm font-semibold border-2 transition-all
                          ${active ? 'border-purple-600 bg-purple-600 text-white scale-110 shadow-lg' : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 hover:border-purple-400'}`}
                        style={!active ? { boxShadow: `inset 0 -3px 0 hsl(${Math.round(t * 140)} 70% 55% / .55)` } : undefined}
                      >
                        {n}
                      </button>
                    );
                  })}
                </div>
                <div className="flex justify-between text-xs sm:text-sm text-gray-500 dark:text-gray-400 mt-2">
                  <span>{q.scale.minLabel}</span>
                  <span>{q.scale.maxLabel}</span>
                </div>
              </div>
            )}

            {q.type === 'choice' && (
              <div role="radiogroup" aria-label={q.text} className="grid gap-2">
                {q.options!.map((o) => {
                  const active = value === o.value;
                  return (
                    <button
                      key={o.value}
                      role="radio"
                      aria-checked={active}
                      onClick={() => setAnswer(q, o.value, { advance: true, immediate: true })}
                      className={`flex items-center justify-between rounded-xl border-2 px-4 py-3.5 text-left transition-all
                        ${active ? 'border-purple-600 bg-purple-50 dark:bg-purple-900/30' : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:border-purple-400'}`}
                    >
                      <span className="font-medium text-gray-800 dark:text-gray-100">{o.label}</span>
                      <span className={`flex-none ml-3 w-5 h-5 rounded-full border-2 flex items-center justify-center ${active ? 'border-purple-600 bg-purple-600' : 'border-gray-300 dark:border-gray-600'}`}>
                        {active && <Check className="w-3 h-3 text-white" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {q.type === 'multi' && (
              <div>
                {q.maxSelect && !q.hint && <p className="text-sm text-gray-500 dark:text-gray-400 mb-3">Pick up to {q.maxSelect}.</p>}
                <div className="flex flex-wrap gap-2" role="group" aria-label={q.text}>
                  {q.options!.map((o) => {
                    const active = parseMulti(value).includes(o.value);
                    return (
                      <button
                        key={o.value}
                        aria-pressed={active}
                        onClick={() => toggleMulti(q, o.value)}
                        className={`inline-flex items-center gap-2 rounded-full border-2 px-4 py-2.5 text-sm font-medium transition-all
                          ${active ? 'border-purple-600 bg-purple-600 text-white' : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-200 hover:border-purple-400'}`}
                      >
                        {active && <Check className="w-4 h-4" />}
                        {o.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </motion.div>
      </AnimatePresence>

      {/* Nav */}
      <div className="flex items-center justify-between mt-10">
        <Button variant="ghost" icon={ArrowLeft} onClick={() => goTo(index - 1)} disabled={index === 0}>
          Back
        </Button>
        <div className="flex items-center gap-2">
          {q.optional && value === undefined && (
            <Button variant="ghost" onClick={() => goTo(index + 1)}>Skip</Button>
          )}
          <Button
            onClick={() => goTo(index + 1)}
            disabled={value === undefined || (q.type === 'multi' && parseMulti(value).length === 0)}
          >
            {index === visible.length - 1 ? 'Finish' : 'Next'}
            <ArrowRight className="w-4 h-4 ml-2" />
          </Button>
        </div>
      </div>
      <p className="hidden sm:block text-center text-xs text-gray-400 mt-6">
        Tip: use number keys to answer and ← → to move.
      </p>
    </div>
  );
};

export default Questionnaire;
