'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { BookOpen, ChevronRight, Info, Phone, ShieldAlert, TrendingUp, Trophy, Utensils } from 'lucide-react';
import { Icon } from '../sections/Home/icons';
import { api, ApiRequestError, ApiTimeoutError, getApiBaseUrl } from '../lib/api';
import { session } from '../lib/session';
import { useDarkTop } from './useDarkTop';
import './coach-chat.css';

// The only numbers that become call buttons; a link is never built from reply text.
const CRISIS_NUMBERS = ['911', '1553', '1800-1888-1553'];
const crisisNumbers = (text: string) => CRISIS_NUMBERS.filter(number => new RegExp(`(?<![\\d-])${number}(?![\\d-])`).test(text));

type ChatMessage = {
  role: 'user' | 'assistant';
  text: string;
  sources?: string[];
  /** A fixed health or safety reply: shown so it stands out. */
  safety?: boolean;
};

// Replies are plain text. A trailing "Sources:" part and the API's sources list go into a collapsible footer.
function parseReply(reply: string, labels: string[] = []) {
  const footer = /(?:^|\s)(?:sources?|references?)\s*:/i.exec(reply);
  const stripped = footer ? reply.slice(footer.index).replace(/^\s*(?:sources?|references?)\s*:/i, '').trim() : '';
  const sources = labels.length ? labels : stripped ? [stripped] : [];
  return { text: (footer ? reply.slice(0, footer.index) : reply).trim() || 'Ask me about a PhysiqueQuest page or your saved records.', sources };
}

function sessionIdentity() {
  try {
    const base = getApiBaseUrl();
    const current = session.current(base);
    return current ? `${base}:${current.id}:${current.sessionKey}` : null;
  } catch { return null; }
}

export default function CoachChat({ offline = false }: { offline?: boolean }) {
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [includePersonalData, setIncludePersonalData] = useState(false);
  const [open, setOpen] = useState(false);
  const [showAccess, setShowAccess] = useState(false);
  // A light full-screen page: the clock needs dark text, even when opened over an emerald band.
  useDarkTop(open ? false : undefined);
  const bottom = useRef<HTMLDivElement>(null);
  const generation = useRef(0);
  const pending = useRef(false);
  const activeRequest = useRef<AbortController | null>(null);
  const submitted = useRef<{ text: string; previous: ChatMessage[] } | null>(null);

  const clearChat = (keepDraft = false) => {
    generation.current++;
    activeRequest.current?.abort();
    activeRequest.current = null;
    submitted.current = null;
    pending.current = false;
    setMessages([]);
    setShowAccess(false);
    if (!keepDraft) setText('');
    setError('');
    setNotice('');
    setBusy(false);
  };

  useEffect(() => {
    let identity = sessionIdentity();
    const endSession = () => {
      clearChat();
      setIncludePersonalData(false);
      dialog.current?.close();
    };
    const checkSession = () => {
      const nextIdentity = sessionIdentity();
      // Access-token refresh keeps the same account and session generation.
      if (identity !== nextIdentity) endSession();
      identity = nextIdentity;
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === 'physiquequest-runtime-api-url') checkSession();
    };
    const unsubscribe = session.subscribe(checkSession);
    window.addEventListener('physiquequest:session-ended', endSession);
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', checkSession);
    return () => {
      generation.current++;
      activeRequest.current?.abort();
      unsubscribe();
      window.removeEventListener('physiquequest:session-ended', endSession);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', checkSession);
    };
  }, []);

  useEffect(() => {
    // A safety reply is read from its first line; anything else keeps the newest text in view.
    if (messages.at(-1)?.safety && !busy) bottom.current?.previousElementSibling?.scrollIntoView({ block: 'start' });
    else bottom.current?.scrollIntoView({ block: 'nearest' });
  }, [messages, busy]);
  // On a phone, focus would open the keyboard again over the answer.
  const refocus = () => { if (!window.matchMedia('(pointer: coarse)').matches) requestAnimationFrame(() => input.current?.focus()); };
  // Android slides the page up behind its keyboard instead of shrinking it: the chat takes the visible part, so its header stays.
  useEffect(() => {
    const view = window.visualViewport, page = dialog.current;
    if (!open || !view || !page) return;
    let typing = false;
    const fit = () => {
      const keyboard = window.innerWidth < 760 && view.scale === 1 && window.innerHeight - view.height > 120;
      page.style.height = keyboard ? `${view.height}px` : '';
      page.style.top = keyboard ? `${view.offsetTop}px` : '';
      if (keyboard !== typing) { typing = keyboard; if (keyboard) bottom.current?.scrollIntoView({ block: 'nearest' }); }
    };
    fit();
    view.addEventListener('resize', fit); view.addEventListener('scroll', fit);
    return () => { view.removeEventListener('resize', fit); view.removeEventListener('scroll', fit); page.style.height = page.style.top = ''; };
  }, [open]);
  // Every page header has an "Ask Phiq" button that opens this chat and gets focus back.
  useEffect(() => {
    const open = () => { if (dialog.current?.open) return; opener.current = document.activeElement as HTMLElement | null; dialog.current?.showModal(); setOpen(true); };
    window.addEventListener('physiquequest:open-phiq', open);
    return () => window.removeEventListener('physiquequest:open-phiq', open);
  }, []);


  const ask = async (question: string) => {
    const value = question.trim();
    if (!value || pending.current || offline) return;
    const currentGeneration = generation.current;
    const next: ChatMessage[] = [...messages, { role: 'user', text: value }];
    pending.current = true;
    const controller = new AbortController();
    activeRequest.current = controller;
    submitted.current = { text: value, previous: messages };
    setMessages(next);
    setText('');
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const result = await api.chat(next.slice(-11).map(({ role, text }) => ({ role, text })), includePersonalData, pathname ?? undefined, controller.signal);
      if (currentGeneration === generation.current) {
        setMessages(current => [...current, { role: 'assistant', safety: result.sources?.some(source => source.id === 'system-safety'), ...parseReply(result.reply, result.sources?.map(source => source.label)) }]);
      }
    } catch (failure) {
      if (currentGeneration === generation.current) {
        setError(failure instanceof ApiRequestError && failure.statusCode === 503
          ? 'Phiq is unavailable right now. Please try again later.'
          : failure instanceof ApiRequestError && failure.statusCode === 429
            ? failure.message === 'Phiq is still answering your previous message.' ? 'Phiq is finishing your previous question. Please try again in a moment.' : 'Phiq couldn’t respond right now. Please try again shortly.'
            : failure instanceof ApiTimeoutError
              ? 'Phiq took too long to respond. Please try again.'
              : 'Phiq couldn’t respond right now. Please try again.');
        setText(value);
        setMessages(messages);
      }
    } finally {
      if (currentGeneration === generation.current) {
        pending.current = false;
        activeRequest.current = null;
        submitted.current = null;
        setBusy(false);
        refocus();
      }
    }
  };

  const send = (event: React.FormEvent) => { event.preventDefault(); void ask(text); };
  const stopWaiting = () => {
    const current = submitted.current;
    generation.current++;
    activeRequest.current?.abort();
    activeRequest.current = null;
    submitted.current = null;
    pending.current = false;
    setBusy(false);
    setError('');
    setNotice('Stopped waiting for this response. You can edit your question and try again.');
    if (current) { setMessages(current.previous); setText(current.text); }
    refocus();
  };

  // Questions about saved records are offered only while Phiq may read them.
  const examples = [
    ...(includePersonalData ? [{ Glyph: Utensils, label: 'Ano ang kinain ko kahapon?' }, { Glyph: Trophy, label: 'Ano ang personal record ko?' }] : [{ Glyph: Utensils, label: 'Paano mag-log ng pagkain?' }]),
    { Glyph: TrendingUp, label: 'How do I break a plateau?' },
    { Glyph: BookOpen, label: 'Explain this page', question: 'How do I use this page?' },
  ];
  const started = messages.length > 0;
  const accessText = <p>Phiq uses your messages to answer your questions. With access on, it can also use relevant saved fitness records from your account. Messages and relevant records may be processed outside PhysiqueQuest. Health and emergency contact details are handled separately by PhysiqueQuest when requested. Other accounts, passwords, photos and videos are excluded. PhysiqueQuest does not save chat history. Turning access off or changing accounts clears this chat.</p>;
  const avatar = <span className="phiq-avatar"><img src="/phiq-avatar.png" alt="" /></span>;

  return <>
    <dialog ref={dialog} className="phiq" aria-labelledby="phiq-title" onClose={() => { setOpen(false); opener.current?.focus(); }}>
      <header className="phiq-header">
        <button type="button" className="k-icon" aria-label="Close Phiq" autoFocus onClick={() => dialog.current?.close()}><Icon name="arrow-left"/></button>
        {avatar}
        <div><h2 id="phiq-title">Phiq</h2><p>Guidance only, not medical advice.</p></div>
        <button type="button" className="k-icon" aria-label="Clear chat" title="Clear chat" disabled={!messages.length && !text && !error && !notice} onClick={() => clearChat()}><Icon name="trash" size={20}/></button>
      </header>
      <div className="phiq-messages" role="log" aria-live="polite" aria-relevant="additions">
        {!messages.length && <div className="phiq-welcome">
          {avatar}
          <h3>How can I help today?</h3>
          <div className="phiq-prompts" role="group" aria-label="Suggested questions">
            {examples.map(({ Glyph, label, question = label }) => <button type="button" key={label} disabled={busy || offline} onClick={() => void ask(question)}><Glyph size={20} aria-hidden="true"/><span>{label}</span><ChevronRight size={18} aria-hidden="true"/></button>)}
          </div>
        </div>}
        {messages.map((message, index) => <div className={`phiq-message ${message.role}${message.safety ? ' is-safety' : ''}`} key={index}>
          {message.role === 'assistant' && avatar}
          <div className="phiq-bubble">
            {message.safety && <strong className="phiq-safety-label"><ShieldAlert size={18} aria-hidden="true"/>Health and safety</strong>}
            <p>{message.safety ? message.text.split(/(\d+(?:-\d+)+)/).map((part, i) => i % 2 ? <span className="phiq-number" key={i}>{part}</span> : part) : message.text}</p>
            {message.safety && crisisNumbers(message.text).map(number => <a className="phiq-call" key={number} href={`tel:${number.replace(/-/g, '')}`}><Phone size={20} aria-hidden="true"/>Call {number}</a>)}
            {!message.safety && !!message.sources?.length && <details className="phiq-sources"><summary>Sources</summary><ul aria-label="Reply sources">{message.sources.map((source, i) => <li key={i}>{source}</li>)}</ul></details>}
          </div>
        </div>)}
        {busy && <div className="phiq-pending">{avatar}<p role="status">Phiq is thinking…</p><button type="button" className="k-text" onClick={stopWaiting}>Stop waiting</button></div>}
        {error && <div className="phiq-retry"><p role="alert">{error}</p><button type="button" className="k-pill" disabled={!text.trim()} onClick={() => void ask(text)}>Try again</button></div>}
        {notice && <p className="phiq-note" role="status">{notice}</p>}
        <div ref={bottom}/>
      </div>
      <footer className="phiq-dock">
        <div className="phiq-access">
          <div className="phiq-consent-row">
            <label className="phiq-consent"><span>Use my saved fitness data</span><input type="checkbox" checked={includePersonalData} onChange={event => { if (messages.length && !window.confirm('Changing this clears the current chat. Your unsent message stays. Continue?')) return; clearChat(true); setIncludePersonalData(event.target.checked); }} aria-describedby="phiq-consent-note" /></label>
            {started && <button type="button" className="k-icon" aria-label="What can Phiq access?" aria-expanded={showAccess} onClick={() => setShowAccess(shown => !shown)}><Info size={22} aria-hidden="true"/></button>}
          </div>
          <p className="phiq-consent-note" id="phiq-consent-note" hidden={started && !showAccess}>{includePersonalData ? 'Only relevant records from your account. Your questions are sent to our AI service.' : 'Turn on to ask about your saved records. Your questions are sent to our AI service.'}</p>
          {!started ? <details className="phiq-access-details"><summary>What can Phiq access?</summary>{accessText}</details>
            : showAccess && <div className="phiq-access-details">{accessText}</div>}
        </div>
        {offline && <p className="phiq-offline" role="status">Phiq needs a connection</p>}
        <form className="phiq-composer" onSubmit={send}><label className="visually-hidden" htmlFor="phiq-input">Ask Phiq a question</label><input ref={input} id="phiq-input" className="k-input" placeholder="Ask Phiq a question…" maxLength={2000} value={text} onChange={event => setText(event.target.value)} disabled={busy || offline} /><button type="submit" aria-label="Send message" disabled={busy || offline || !text.trim()}><Icon name="arrow-up" size={22}/></button></form>
      </footer>
    </dialog>
  </>;
}
