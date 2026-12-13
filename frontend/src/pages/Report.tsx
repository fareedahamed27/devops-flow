import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { AlertCircle, ArrowRight, Copy, Heart, MessageCircle, RotateCcw, Sparkles, Target, ThumbsUp, Users } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { api, getErrorMessage } from '../lib/api';
import type { CheckinReport } from '../types';
import { LegacyReport } from './LegacyReport';
import { BandChip, BAND_STYLES, Disclaimer, ExerciseCard, ResearchNote, SafetyPanel, ScoreBar, ScoreRing } from '../components/report/ReportParts';

const fade = (i = 0) => ({ initial: { opacity: 0, y: 16 }, animate: { opacity: 1, y: 0 }, transition: { delay: 0.05 * i } });

const AttachmentMap: React.FC<{ anxiety: number; avoidance: number }> = ({ anxiety, avoidance }) => (
  <div className="relative w-full max-w-[220px] aspect-square rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden text-[10px] text-gray-500 dark:text-gray-400" role="img" aria-label={`Attachment map: anxiety ${anxiety}, avoidance ${avoidance}`}>
    <div className="absolute inset-0 grid grid-cols-2 grid-rows-2">
      <div className="border-r border-b border-dashed border-gray-200 dark:border-gray-700 p-1.5">Anxious</div>
      <div className="border-b border-dashed border-gray-200 dark:border-gray-700 p-1.5 text-right">Anxious + avoidant</div>
      <div className="border-r border-dashed border-gray-200 dark:border-gray-700 p-1.5 flex items-end bg-emerald-50/60 dark:bg-emerald-900/10">Secure</div>
      <div className="p-1.5 flex items-end justify-end">Avoidant</div>
    </div>
    <div
      className="absolute w-4 h-4 -ml-2 -mt-2 rounded-full bg-purple-600 ring-4 ring-purple-300/50"
      style={{ left: `${avoidance}%`, top: `${100 - anxiety}%` }}
    />
  </div>
);

const V2Report: React.FC<{ report: CheckinReport; createdAt: string }> = ({ report, createdAt }) => {
  const navigate = useNavigate();
  const [copied, setCopied] = useState<string | null>(null);
  const dims = [...report.dimensions].sort((a, b) => b.score - a.score);
  const byKey = new Map(report.dimensions.map((d) => [d.key, d]));

  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(text); setTimeout(() => setCopied(null), 1500); } catch { /* ignore */ }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 sm:py-12 space-y-6">
      {/* Header */}
      <motion.div {...fade()} className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-purple-600 dark:text-purple-400">Your relationship check-in</p>
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white">Here's where things stand</h1>
        </div>
        <p className="text-sm text-gray-500 dark:text-gray-400">{new Date(createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}</p>
      </motion.div>

      {report.safety && <motion.div {...fade(1)}><SafetyPanel safety={report.safety} /></motion.div>}

      {/* Overview */}
      <motion.div {...fade(1)}>
        <Card className="p-6 sm:p-8">
          <div className="flex flex-col md:flex-row gap-6 md:items-center">
            {report.overall && (
              <div className="flex flex-col items-center gap-2 md:pr-6 md:border-r border-gray-200 dark:border-gray-700">
                <ScoreRing score={report.overall.score} band={report.overall.band} label="Relationship health" />
                <BandChip band={report.overall.band} label={report.overall.bandLabel} />
              </div>
            )}
            <div className="flex-1">
              <p className="text-gray-800 dark:text-gray-200 leading-relaxed">{report.narrative.summary}</p>
              {report.narrative.strengths_note && (
                <p className="mt-3 flex gap-2 text-emerald-700 dark:text-emerald-300 text-sm">
                  <ThumbsUp className="w-4 h-4 flex-none mt-0.5" />{report.narrative.strengths_note}
                </p>
              )}
              {report.ai && (
                <p className="mt-4 flex items-center gap-1.5 text-xs text-gray-400"><Sparkles className="w-3.5 h-3.5" /> Personalised with AI, grounded in your scores</p>
              )}
            </div>
          </div>
        </Card>
      </motion.div>

      {/* Focus areas */}
      {report.narrative.focus.length > 0 && (
        <motion.section {...fade(2)}>
          <h2 className="flex items-center gap-2 text-xl font-bold text-gray-900 dark:text-white mb-3"><Target className="w-5 h-5 text-purple-600" /> Where to focus</h2>
          <div className="space-y-4">
            {report.narrative.focus.map((f, i) => {
              const d = byKey.get(f.dimension);
              return (
                <Card key={f.dimension} className="p-6">
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div>
                      <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Focus {i + 1}</p>
                      <h3 className="text-lg font-semibold text-gray-900 dark:text-white">{f.label}</h3>
                    </div>
                    {d && <div className="text-right"><span className={`text-2xl font-bold ${BAND_STYLES[d.band].text}`}>{d.score}</span><span className="text-sm text-gray-400">/100</span></div>}
                  </div>
                  <p className="text-gray-700 dark:text-gray-300 mb-3">{f.personal_note || f.why}</p>
                  {f.this_week && (
                    <p className="rounded-lg bg-gray-50 dark:bg-gray-800 px-4 py-3 text-sm text-gray-800 dark:text-gray-200 mb-3">
                      <strong>This week:</strong> {f.this_week}
                    </p>
                  )}
                  <ul className="space-y-1.5 mb-4">
                    {f.tips.map((t) => <li key={t} className="flex gap-2 text-sm text-gray-700 dark:text-gray-300"><span className="text-purple-500">•</span>{t}</li>)}
                  </ul>
                  <ExerciseCard exercise={f.exercise} />
                  {d && <ResearchNote text={d.research} />}
                </Card>
              );
            })}
          </div>
        </motion.section>
      )}

      {/* All areas */}
      <motion.section {...fade(3)}>
        <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-3">All areas</h2>
        <Card className="p-2 sm:p-4">
          <ul className="divide-y divide-gray-100 dark:divide-gray-800">
            {dims.map((d) => (
              <li key={d.key}>
                <details className="group px-3 py-3">
                  <summary className="flex items-center gap-3 cursor-pointer list-none">
                    <span className="w-40 sm:w-52 flex-none font-medium text-gray-800 dark:text-gray-200 text-sm">{d.label}</span>
                    <ScoreBar score={d.score} band={d.band} className="flex-1" />
                    <span className={`w-9 text-right font-semibold text-sm ${BAND_STYLES[d.band].text}`}>{d.score}</span>
                  </summary>
                  {d.insight && (
                    <div className="mt-3 pl-0 sm:pl-[13.75rem] text-sm text-gray-600 dark:text-gray-400 space-y-2">
                      <p>{d.insight.summary}</p>
                      <ul className="space-y-1">{d.insight.tips.map((t) => <li key={t}>• {t}</li>)}</ul>
                      <ResearchNote text={d.research} />
                    </div>
                  )}
                </details>
              </li>
            ))}
          </ul>
          <p className="px-3 pt-2 pb-1 text-xs text-gray-400">Tap an area for what it means and what to try.</p>
        </Card>
      </motion.section>

      {/* Attachment */}
      {report.attachment && (
        <motion.section {...fade(4)}>
          <Card className="p-6">
            <h2 className="flex items-center gap-2 text-xl font-bold text-gray-900 dark:text-white mb-1"><Heart className="w-5 h-5 text-pink-500" /> How you tend to love</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">Private to you, never shown to your partner.</p>
            <div className="flex flex-col sm:flex-row gap-6">
              <AttachmentMap anxiety={report.attachment.anxiety} avoidance={report.attachment.avoidance} />
              <div className="flex-1">
                <p className="font-semibold text-gray-900 dark:text-white mb-1">{report.attachment.label}</p>
                <p className="text-gray-700 dark:text-gray-300 text-sm mb-3">{report.attachment.summary}</p>
                <ul className="space-y-1.5">{report.attachment.tips.map((t) => <li key={t} className="text-sm text-gray-700 dark:text-gray-300">• {t}</li>)}</ul>
                <ResearchNote text={report.attachment.research} />
              </div>
            </div>
          </Card>
        </motion.section>
      )}

      {/* Conversation starters */}
      {report.narrative.conversation_starters.length > 0 && (
        <motion.section {...fade(5)}>
          <Card className="p-6">
            <h2 className="flex items-center gap-2 text-xl font-bold text-gray-900 dark:text-white mb-3"><MessageCircle className="w-5 h-5 text-teal-500" /> Questions to ask your partner</h2>
            <div className="space-y-2">
              {report.narrative.conversation_starters.map((s) => (
                <button key={s} onClick={() => void copy(s)} className="w-full flex items-center justify-between gap-3 text-left rounded-xl border border-gray-200 dark:border-gray-700 px-4 py-3 hover:border-teal-400 group">
                  <span className="text-gray-800 dark:text-gray-200">"{s}"</span>
                  <span className="flex-none text-xs text-gray-400 group-hover:text-teal-600 flex items-center gap-1"><Copy className="w-3.5 h-3.5" />{copied === s ? 'Copied' : 'Copy'}</span>
                </button>
              ))}
            </div>
            {report.narrative.encouragement && <p className="mt-4 text-gray-600 dark:text-gray-400 italic">{report.narrative.encouragement}</p>}
          </Card>
        </motion.section>
      )}

      {/* Next steps */}
      <motion.div {...fade(6)} className="grid sm:grid-cols-3 gap-3">
        <Button icon={MessageCircle} onClick={() => navigate('/chatbot')}>Talk it through with the coach</Button>
        <Button variant="secondary" icon={Users} onClick={() => navigate('/pair')}>Compare with your partner</Button>
        <Button variant="outline" icon={RotateCcw} onClick={() => navigate('/questionnaire?retake=1')}>Retake check-in</Button>
      </motion.div>

      <Disclaimer />
    </div>
  );
};

export const Report: React.FC = () => {
  const navigate = useNavigate();
  const [state, setState] = useState<{ loading: boolean; error?: string; report?: CheckinReport | null; createdAt?: string; legacy?: boolean }>({ loading: true });

  useEffect(() => {
    api.get('/api/ai/report')
      .then((res) => {
        const a = res.data.data.analysis;
        if (a?.version === 'v2') setState({ loading: false, report: a, createdAt: res.data.data.createdAt });
        else setState({ loading: false, legacy: true });
      })
      .catch((err) => setState({ loading: false, error: getErrorMessage(err, 'No report yet') }));
  }, []);

  if (state.loading) {
    return <div className="min-h-[60vh] flex items-center justify-center"><div className="w-12 h-12 border-4 border-purple-600 border-t-transparent rounded-full animate-spin" /></div>;
  }
  if (state.legacy) {
    return (
      <>
        <div className="max-w-4xl mx-auto px-4 pt-6">
          <div className="rounded-xl bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-800 p-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
            <p className="text-sm text-purple-900 dark:text-purple-200">This report is from the old questionnaire. The new check-in is shorter, research-based and fits every kind of relationship.</p>
            <Button size="sm" onClick={() => navigate('/questionnaire?retake=1')}>Take the new check-in</Button>
          </div>
        </div>
        <LegacyReport />
      </>
    );
  }
  if (state.error || !state.report) {
    return (
      <div className="max-w-md mx-auto px-4 py-16">
        <Card className="p-8 text-center">
          <AlertCircle className="w-12 h-12 text-purple-500 mx-auto mb-4" />
          <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">No report yet</h2>
          <p className="text-gray-600 dark:text-gray-300 mb-6">Take the 8-minute check-in to get your personal relationship report.</p>
          <Button icon={ArrowRight} onClick={() => navigate('/questionnaire')}>Start the check-in</Button>
        </Card>
      </div>
    );
  }
  return <V2Report report={state.report} createdAt={state.createdAt!} />;
};

export default Report;
