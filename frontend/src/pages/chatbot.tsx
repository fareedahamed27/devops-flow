import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUp, Info, Sparkles, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, getErrorMessage } from '../lib/api';

interface Message { id: string | number; role: 'user' | 'assistant'; content: string; created_at?: string; fallback?: boolean }

const MAX_LEN = 2000;

// Minimal, safe formatting for coach replies: paragraphs, bullet / numbered lists and **bold**.
const inline = (text: string) =>
  text.split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/g).map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) return <em key={i}>{part.slice(1, -1)}</em>;
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });

const Formatted: React.FC<{ text: string }> = ({ text }) => {
  const blocks = text.trim().split(/\n{2,}/);
  return (
    <>
      {blocks.map((block, bi) => {
        const lines = block.split('\n').filter(Boolean);
        if (lines.every((l) => /^\s*>/.test(l))) {
          return (
            <blockquote key={bi} className="my-2 border-l-4 border-purple-300 dark:border-purple-600 pl-3 text-gray-700 dark:text-gray-200">
              {lines.map((l, i) => <React.Fragment key={i}>{i > 0 && <br />}{inline(l.replace(/^\s*>\s?/, ''))}</React.Fragment>)}
            </blockquote>
          );
        }
        const bullets = lines.every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l));
        if (bullets) {
          const ordered = /^\s*\d/.test(lines[0]);
          const items = lines.map((l, i) => <li key={i}>{inline(l.replace(/^\s*([-*•]|\d+[.)])\s+/, ''))}</li>);
          return ordered
            ? <ol key={bi} className="list-decimal pl-5 space-y-1 my-2">{items}</ol>
            : <ul key={bi} className="list-disc pl-5 space-y-1 my-2">{items}</ul>;
        }
        return (
          <p key={bi} className="my-2 first:mt-0 last:mb-0">
            {lines.map((l, i) => {
              // A quote line inside a paragraph (e.g. "Try saying:\n> ...")
              const quote = /^\s*>/.test(l);
              const content = inline(l.replace(/^\s*>\s?/, ''));
              return (
                <React.Fragment key={i}>
                  {i > 0 && <br />}
                  {quote ? <span className="block border-l-4 border-purple-300 dark:border-purple-600 pl-3 my-1">{content}</span> : content}
                </React.Fragment>
              );
            })}
          </p>
        );
      })}
    </>
  );
};

export const Chatbot: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [messages, setMessages] = useState<Message[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [personalised, setPersonalised] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const firstName = user?.name?.split(' ')[0] || 'there';

  useEffect(() => {
    api.get('/api/chatbot/history')
      .then((res) => {
        const d = res.data.data;
        setMessages(d.messages);
        setSuggestions(d.suggestions);
        setPersonalised(d.personalised);
      })
      .catch(() => setError('Could not load your conversation.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages, sending]);

  // Grow the textarea with its content
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [input]);

  const send = async (text: string) => {
    const message = text.trim();
    if (!message || sending) return;
    setError(null);
    setInput('');
    setMessages((m) => [...m, { id: `local-${Date.now()}`, role: 'user', content: message }]);
    setSending(true);
    try {
      const d = (await api.post('/api/chatbot/message', { message })).data.data;
      setMessages((m) => [...m, { id: d.id ?? `bot-${Date.now()}`, role: 'assistant', content: d.response, fallback: d.fallback }]);
    } catch (err) {
      setError(getErrorMessage(err, 'Message failed to send.'));
      setInput(message);
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  const clear = async () => {
    if (!window.confirm('Clear this conversation? The coach will forget it.')) return;
    try {
      await api.delete('/api/chatbot/history');
      setMessages([]);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not clear the conversation.'));
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 flex flex-col h-[calc(100dvh-4rem)]">
      {/* Header */}
      <div className="flex items-center justify-between py-4 border-b border-gray-200 dark:border-gray-800">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-purple-600 to-pink-500 flex items-center justify-center">
            <Sparkles className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="font-semibold text-gray-900 dark:text-white">Relationship coach</h1>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {personalised ? 'Knows your latest check-in results' : 'General advice. Take the check-in for personal coaching'}
            </p>
          </div>
        </div>
        {messages.length > 0 && (
          <button onClick={() => void clear()} className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-red-600 px-2 py-1 rounded-lg" title="Clear conversation">
            <Trash2 className="w-4 h-4" /><span className="hidden sm:inline">Clear</span>
          </button>
        )}
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto py-6 space-y-4" aria-live="polite">
        {loading ? (
          <div className="flex justify-center pt-10"><div className="w-8 h-8 border-4 border-purple-600 border-t-transparent rounded-full animate-spin" /></div>
        ) : messages.length === 0 ? (
          <div className="text-center pt-6 sm:pt-12">
            <h2 className="text-2xl font-semibold text-gray-900 dark:text-white mb-2">Hi {firstName}, what's on your mind?</h2>
            <p className="text-gray-600 dark:text-gray-400 max-w-md mx-auto">
              {personalised
                ? 'I can see your check-in results, so we can get specific. Ask about anything, big or small.'
                : 'Ask about communication, conflict, trust, dating, living together, anything. Taking the check-in lets me tailor advice to you.'}
            </p>
            {!personalised && (
              <button onClick={() => navigate('/questionnaire')} className="mt-3 text-sm font-medium text-purple-600 hover:underline">Take the 8-minute check-in →</button>
            )}
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {messages.map((m) => (
              <motion.div key={m.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-3 text-[15px] leading-relaxed
                  ${m.role === 'user'
                    ? 'bg-purple-600 text-white rounded-br-md whitespace-pre-wrap'
                    : 'bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 border border-gray-200 dark:border-gray-700 rounded-bl-md'}`}>
                  {m.role === 'assistant' ? <Formatted text={m.content} /> : m.content}
                  {m.fallback && <p className="mt-2 flex items-center gap-1 text-xs text-gray-400"><Info className="w-3 h-3" /> Offline tip: the AI coach is temporarily unavailable</p>}
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        )}
        {sending && (
          <div className="flex justify-start" aria-label="Coach is typing">
            <div className="rounded-2xl rounded-bl-md bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 px-4 py-3 flex gap-1">
              {[0, 1, 2].map((i) => <span key={i} className="w-2 h-2 rounded-full bg-gray-400 animate-bounce" style={{ animationDelay: `${i * 150}ms` }} />)}
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Suggestions + input */}
      <div className="pb-4 pt-2">
        {!sending && suggestions.length > 0 && messages.length < 2 && (
          <div className="flex gap-2 overflow-x-auto pb-3 -mx-1 px-1">
            {suggestions.map((s) => (
              <button key={s} onClick={() => void send(s)} className="flex-none rounded-full border border-purple-200 dark:border-purple-800 bg-purple-50 dark:bg-purple-900/20 px-3.5 py-2 text-sm text-purple-800 dark:text-purple-200 hover:bg-purple-100">
                {s}
              </button>
            ))}
          </div>
        )}
        {error && <p className="text-sm text-red-600 dark:text-red-400 mb-2">{error}</p>}
        <form
          onSubmit={(e) => { e.preventDefault(); void send(input); }}
          className="flex items-end gap-2 rounded-2xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 p-2 focus-within:ring-2 focus-within:ring-purple-500"
        >
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value.slice(0, MAX_LEN))}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(input); } }}
            rows={1}
            placeholder="Message the coach…"
            aria-label="Message"
            className="flex-1 resize-none bg-transparent px-2 py-2 text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none"
          />
          <button type="submit" disabled={!input.trim() || sending} aria-label="Send" className="flex-none w-10 h-10 rounded-xl bg-purple-600 text-white flex items-center justify-center disabled:opacity-40">
            <ArrowUp className="w-5 h-5" />
          </button>
        </form>
        <p className="text-[11px] text-gray-400 mt-2 text-center">
          The coach can make mistakes and isn't a therapist. In an emergency call 112 (India) or your local emergency number.
        </p>
      </div>
    </div>
  );
};

export default Chatbot;
