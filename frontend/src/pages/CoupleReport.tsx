import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CalendarHeart, Eye, HeartHandshake, Lock, MessagesSquare, RefreshCw, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { api, getErrorMessage } from '../lib/api';
import { formatInr, openCheckout, type CheckoutOrder } from '../lib/razorpay';
import { useAuth } from '../context/AuthContext';
import type { CoupleCheckinReport } from '../types';
import { LegacyCoupleReport } from './LegacyCoupleReport';
import { BAND_STYLES, Disclaimer, ExerciseCard, ScoreRing } from '../components/report/ReportParts';

interface PairStatus { isConnected: boolean; partnerName: string | null; partnerReportGenerated: boolean }
interface Access { required: boolean; unlocked: boolean; amountPaise: number; currency: string; testMode: boolean }

const PERCEPTION_TEXT = {
  you_about_partner: {
    accurate: (p: string) => `You read ${p}'s happiness accurately. That kind of attunement is a real strength.`,
    happier_than_you_think: (p: string) => `${p} is happier in the relationship than you guessed. Good news, and worth telling each other more often.`,
    less_happy_than_you_think: (p: string) => `${p} is less happy than you guessed. A gentle, curious conversation ("How are you really feeling about us?") could help.`,
  },
  partner_about_you: {
    accurate: (p: string) => `${p} read your happiness accurately.`,
    happier_than_you_think: (p: string) => `You're happier than ${p} guessed. Letting them know could be a lovely surprise.`,
    less_happy_than_you_think: (p: string) => `${p} thinks you're happier than you said you are. It may be worth sharing what's on your mind.`,
  },
} as const;

const Comparison: React.FC<{ report: CoupleCheckinReport; partner: string }> = ({ report, partner }) => (
  <Card className="p-6">
    <div className="flex items-center justify-between mb-4">
      <h2 className="text-xl font-bold text-gray-900 dark:text-white">Side by side</h2>
      <div className="flex gap-4 text-xs text-gray-500 dark:text-gray-400">
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-purple-600" />You</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-teal-500" />{partner}</span>
      </div>
    </div>
    <ul className="space-y-4">
      {report.comparison.map((c) => (
        <li key={c.key}>
          <div className="flex justify-between text-sm mb-1.5">
            <span className="font-medium text-gray-800 dark:text-gray-200">{c.label}</span>
            {c.gap >= 20 && <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">You see this differently</span>}
          </div>
          <div className="relative h-3 rounded-full bg-gray-100 dark:bg-gray-800">
            <div className="absolute top-1/2 h-1 -translate-y-1/2 bg-gray-300 dark:bg-gray-600 rounded" style={{ left: `${Math.min(c.you, c.partner)}%`, width: `${c.gap}%` }} />
            <span className="absolute top-1/2 -translate-y-1/2 -ml-2 w-4 h-4 rounded-full bg-purple-600 ring-2 ring-white dark:ring-gray-900" style={{ left: `${c.you}%` }} title={`You: ${c.you}`} />
            <span className="absolute top-1/2 -translate-y-1/2 -ml-2 w-4 h-4 rounded-full bg-teal-500 ring-2 ring-white dark:ring-gray-900" style={{ left: `${c.partner}%` }} title={`${partner}: ${c.partner}`} />
          </div>
        </li>
      ))}
    </ul>
    <p className="text-xs text-gray-400 mt-4">Each dot is that person's score out of 100. Only area scores are shared, never individual answers.</p>
  </Card>
);

const V2CoupleReport: React.FC<{ report: CoupleCheckinReport; partner: string; canRefresh: boolean; onRefresh: () => void; refreshing: boolean }> = ({ report, partner, canRefresh, onRefresh, refreshing }) => {
  const navigate = useNavigate();
  const band = report.compatibility_score >= 70 ? 'strong' : report.compatibility_score >= 45 ? 'mixed' : 'needs_attention';
  const perceptionLines = [
    report.perception.you_about_partner && PERCEPTION_TEXT.you_about_partner[report.perception.you_about_partner](partner),
    report.perception.partner_about_you && PERCEPTION_TEXT.partner_about_you[report.perception.partner_about_you](partner),
  ].filter(Boolean) as string[];

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 sm:py-12 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-purple-600 dark:text-purple-400">Couple report</p>
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white">You & {partner}</h1>
        </div>
        {canRefresh && <Button size="sm" variant="outline" icon={RefreshCw} loading={refreshing} onClick={onRefresh}>Update with latest check-ins</Button>}
      </div>

      <Card className="p-6 sm:p-8">
        <div className="flex flex-col md:flex-row gap-6 md:items-center">
          <div className="flex flex-col items-center gap-2 md:pr-6 md:border-r border-gray-200 dark:border-gray-700">
            <ScoreRing score={report.compatibility_score} band={band} label="Couple score" />
            <span className={`font-semibold ${BAND_STYLES[band].text}`}>{report.compatibility_level}</span>
          </div>
          <div className="flex-1">
            <p className="text-gray-800 dark:text-gray-200 leading-relaxed">{report.couple_summary}</p>
            <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-lg bg-gray-50 dark:bg-gray-800 p-3">
                <p className="text-gray-500 dark:text-gray-400 text-xs">Relationship health</p>
                <p className="font-semibold text-gray-900 dark:text-white">{report.health}/100</p>
              </div>
              {report.alignment !== null && (
                <div className="rounded-lg bg-gray-50 dark:bg-gray-800 p-3">
                  <p className="text-gray-500 dark:text-gray-400 text-xs">How aligned you are</p>
                  <p className="font-semibold text-gray-900 dark:text-white">{report.alignment}/100</p>
                </div>
              )}
            </div>
            {report.ai && <p className="mt-4 flex items-center gap-1.5 text-xs text-gray-400"><Sparkles className="w-3.5 h-3.5" /> Personalised with AI, grounded in both your scores</p>}
          </div>
        </div>
      </Card>

      {perceptionLines.length > 0 && (
        <Card className="p-6">
          <h2 className="flex items-center gap-2 text-xl font-bold text-gray-900 dark:text-white mb-3"><Eye className="w-5 h-5 text-purple-600" /> How well you read each other</h2>
          <ul className="space-y-2">{perceptionLines.map((l) => <li key={l} className="text-gray-700 dark:text-gray-300">{l}</li>)}</ul>
        </Card>
      )}

      {report.shared_strengths.length > 0 && (
        <Card className="p-6">
          <h2 className="flex items-center gap-2 text-xl font-bold text-gray-900 dark:text-white mb-3"><HeartHandshake className="w-5 h-5 text-emerald-500" /> What you share</h2>
          <div className="flex flex-wrap gap-2">
            {report.shared_strengths.map((k) => (
              <span key={k} className="rounded-full bg-emerald-100 dark:bg-emerald-900/30 text-emerald-800 dark:text-emerald-300 px-3 py-1 text-sm font-medium">
                {report.comparison.find((c) => c.key === k)?.label}
              </span>
            ))}
          </div>
        </Card>
      )}

      {report.talk_about.length > 0 && (
        <section>
          <h2 className="flex items-center gap-2 text-xl font-bold text-gray-900 dark:text-white mb-3"><MessagesSquare className="w-5 h-5 text-teal-500" /> Worth talking about</h2>
          <div className="space-y-4">
            {report.talk_about.map((t) => (
              <Card key={t.dimension} className="p-6">
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-1">{t.label}</h3>
                <p className="text-gray-700 dark:text-gray-300 mb-3">{t.why}</p>
                <p className="rounded-lg bg-gray-50 dark:bg-gray-800 px-4 py-3 text-sm text-gray-800 dark:text-gray-200 mb-3">
                  <strong>Start with:</strong> "{t.starter}"
                </p>
                <ExerciseCard exercise={t.exercise} />
              </Card>
            ))}
          </div>
        </section>
      )}

      <Comparison report={report} partner={partner} />

      {report.date_idea && (
        <Card className="p-6">
          <h2 className="flex items-center gap-2 text-xl font-bold text-gray-900 dark:text-white mb-2"><CalendarHeart className="w-5 h-5 text-pink-500" /> A date idea for you two</h2>
          <p className="text-gray-700 dark:text-gray-300">{report.date_idea}</p>
        </Card>
      )}

      <div className="grid sm:grid-cols-2 gap-3">
        <Button onClick={() => navigate('/chatbot')}>Get coaching on this</Button>
        <Button variant="outline" onClick={() => navigate('/report')}>My own report</Button>
      </div>
      <Disclaimer />
    </div>
  );
};

export const CoupleReport: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [status, setStatus] = useState<PairStatus | null>(null);
  const [report, setReport] = useState<CoupleCheckinReport | null>(null);
  const [legacy, setLegacy] = useState(false);
  const [canRefresh, setCanRefresh] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [access, setAccess] = useState<Access | null>(null);
  const [paying, setPaying] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const s = (await api.get('/api/pair/status')).data.data as PairStatus;
      setStatus(s);
      if (s.isConnected) {
        try { setAccess((await api.get('/api/payments/couple-report')).data.data as Access); } catch { setAccess(null); }
        try {
          const r = (await api.get('/api/ai/couple-report')).data.data;
          if (r.analysis?.version === 'v2') { setReport(r.analysis); setCanRefresh(!!r.canRefresh); } else setLegacy(true);
        } catch { /* no report yet */ }
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load your couple report'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const generate = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = (await api.post('/api/ai/generate-couple-report', {})).data.data;
      if (r.analysis?.version === 'v2') { setReport(r.analysis); setCanRefresh(false); } else { setLegacy(true); }
    } catch (err) {
      if ((err as { response?: { status?: number } }).response?.status === 402) {
        setAccess((a) => (a ? { ...a, required: true, unlocked: false } : a));
      }
      setError(getErrorMessage(err, 'Could not create the couple report'));
    } finally {
      setBusy(false);
    }
  };

  const partner = (status?.partnerName || 'your partner').split(' ')[0];

  const unlock = async () => {
    setPaying(true);
    setError(null);
    try {
      const order = (await api.post('/api/payments/couple-report/order', {})).data.data as CheckoutOrder;
      const result = await openCheckout(order, `Couple report with ${partner}`);
      if (!result) return; // closed the payment window
      await api.post('/api/payments/couple-report/verify', result);
      setAccess((a) => (a ? { ...a, unlocked: true } : a));
      await generate();
    } catch (err) {
      if ((err as { response?: { status?: number } }).response?.status === 409) {
        setAccess((a) => (a ? { ...a, unlocked: true } : a)); // partner already paid
      } else {
        setError(err instanceof Error && !(err as { response?: unknown }).response ? err.message : getErrorMessage(err, 'Payment did not go through'));
      }
    } finally {
      setPaying(false);
    }
  };
  const locked = !!access?.required && !access.unlocked;

  if (loading) return <div className="min-h-[60vh] flex items-center justify-center"><div className="w-12 h-12 border-4 border-purple-600 border-t-transparent rounded-full animate-spin" /></div>;
  if (legacy) return <LegacyCoupleReport />;
  if (report) return <V2CoupleReport report={report} partner={partner} canRefresh={canRefresh} onRefresh={() => void generate()} refreshing={busy} />;

  const youReady = !!user?.reportGenerated;
  const partnerReady = !!status?.partnerReportGenerated;

  return (
    <div className="max-w-lg mx-auto px-4 py-16">
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
        <Card className="p-8 text-center">
          <Users className="w-12 h-12 text-purple-500 mx-auto mb-4" />
          {!status?.isConnected ? (
            <>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">Connect with your partner</h1>
              <p className="text-gray-600 dark:text-gray-300 mb-6">Once you're paired and you've both done the check-in, you'll see how your views compare and what's worth talking about.</p>
              <Button onClick={() => navigate('/pair')}>Pair with your partner</Button>
            </>
          ) : (
            <>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-4">Your couple report with {partner}</h1>
              <ul className="text-left space-y-2 mb-6 text-sm">
                <li className={youReady ? 'text-emerald-600' : 'text-gray-500'}>{youReady ? '✓' : '○'} Your check-in report</li>
                <li className={partnerReady ? 'text-emerald-600' : 'text-gray-500'}>{partnerReady ? '✓' : '○'} {partner}'s check-in report</li>
              </ul>
              {error && <p className="text-sm text-red-600 dark:text-red-400 mb-4">{error}</p>}
              {youReady && partnerReady && locked ? (
                <div className="space-y-3">
                  <p className="text-gray-600 dark:text-gray-300 text-sm">
                    See where you agree, where you see things differently, what to talk about and a date idea, written for the two of you.
                    One payment unlocks it for both of you, including updates when you retake the check-in.
                  </p>
                  <Button icon={Lock} loading={paying || busy} onClick={() => void unlock()}>
                    Unlock for {formatInr(access!.amountPaise)}
                  </Button>
                  <p className="flex items-center justify-center gap-1 text-xs text-gray-500 dark:text-gray-400">
                    <ShieldCheck className="w-3.5 h-3.5" /> Secure payment by Razorpay · UPI, cards, netbanking
                  </p>
                  {access!.testMode && <p className="text-xs text-amber-600">Test mode: no real money is charged.</p>}
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    <Link to="/refunds" className="underline">Refund policy</Link> · <Link to="/terms" className="underline">Terms</Link>
                  </p>
                </div>
              ) : youReady && partnerReady
                ? <Button icon={Sparkles} loading={busy} onClick={() => void generate()}>Create our couple report</Button>
                : !youReady
                  ? <Button onClick={() => navigate('/questionnaire')}>Do my check-in</Button>
                  : <p className="text-gray-600 dark:text-gray-300">We'll be ready as soon as {partner} finishes their check-in.</p>}
            </>
          )}
        </Card>
      </motion.div>
    </div>
  );
};

export default CoupleReport;
