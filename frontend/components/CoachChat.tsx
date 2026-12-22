'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Icon } from '../sections/Home/icons';
import { api, ApiRequestError, ApiTimeoutError, getApiBaseUrl } from '../lib/api';
import { session } from '../lib/session';

type ChatMessage = {
  role: 'user' | 'assistant';
  text: string;
  sources?: string[];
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
  const opener = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [includePersonalData, setIncludePersonalData] = useState(false);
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

  useEffect(() => { bottom.current?.scrollIntoView({ block: 'nearest' }); }, [messages, busy]);
  // The launcher slides away while the page scrolls down (so it never covers rewards or links) and returns on scroll up.
  const [launcherTucked, setLauncherTucked] = useState(false);
  useEffect(() => {
    const last = new WeakMap<EventTarget, number>();
    const onScroll = (event: Event) => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || target.closest('dialog')) return;
      const previous = last.get(target) ?? 0, top = target.scrollTop;
      last.set(target, top);
      if (Math.abs(top - previous) < 6) return;
      setLauncherTucked(top > previous && top > 40);
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => document.removeEventListener('scroll', onScroll, { capture: true });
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
        setMessages(current => [...current, { role: 'assistant', ...parseReply(result.reply, result.sources?.map(source => source.label)) }]);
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
        requestAnimationFrame(() => input.current?.focus());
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
    requestAnimationFrame(() => input.current?.focus());
  };

  return <>
    <button ref={opener} type="button" className={`coach-chat-launcher${launcherTucked ? ' is-tucked' : ''}`} aria-label={offline ? 'Open Phiq coach (offline)' : 'Open Phiq coach'} onClick={() => { dialog.current?.showModal(); }}>
      <img src="/phiq-avatar.png" alt="" /><span aria-hidden="true" />
    </button>
    <dialog ref={dialog} className="coach-chat-dialog" aria-labelledby="coach-chat-title" onClose={() => opener.current?.focus()}>
      <header className="coach-chat-header">
        <span className="coach-chat-avatar"><img src="/phiq-avatar.png" alt="" /></span>
        <div><span className="coach-chat-eyebrow">Your AI guide</span><h2 id="coach-chat-title">Phiq</h2><p>Training, nutrition &amp; your app</p></div>
        <button type="button" className="coach-chat-clear" onClick={() => clearChat()}><Icon name="trash" size={16}/> <span>Clear chat</span></button>
        <button type="button" aria-label="Close Phiq" autoFocus onClick={() => dialog.current?.close()}><Icon name="close" size={20}/></button>
      </header>
      <p className="coach-chat-disclaimer">Guidance only, not medical advice.</p>
      <div className="coach-chat-messages" role="log" aria-live="polite" aria-relevant="additions">
        {!messages.length && <div className="coach-chat-welcome">
          <div className="coach-chat-welcome-heading"><span className="coach-chat-welcome-icon"><Icon name="coach" size={23}/></span><span>Your fitness companion</span><h3>How can I help today?</h3><p>Ask about training, nutrition, or finding your way around PhysiqueQuest.</p></div>
          <div className="coach-chat-prompt-label">Try asking</div>
          <div className="coach-chat-prompts" role="group" aria-label="Suggested questions">
            <button type="button" disabled={busy || offline} onClick={() => void ask('How do I use this page?')}><Icon name="book-open" size={18}/><span>Explain this page</span><Icon name="chevron-right" size={16}/></button>
            <button type="button" disabled={busy || offline} onClick={() => void ask('What can you do?')}><Icon name="scan" size={18}/><span>Explore app features</span><Icon name="chevron-right" size={16}/></button>
            <button type="button" disabled={busy || offline} onClick={() => void ask('What data can you access?')}><Icon name="shield" size={18}/><span>My data access</span><Icon name="chevron-right" size={16}/></button>
          </div>
        </div>}
        {messages.map((message, index) => <div className={`coach-chat-message ${message.role}`} key={index}>
          {message.role === 'assistant' && <span className="coach-chat-avatar"><img src="/phiq-avatar.png" alt="" /></span>}
          <div className="coach-chat-content"><p>{message.text}</p>{!!message.sources?.length && <details className="coach-chat-sources"><summary>Sources</summary><ul aria-label="Reply sources">{message.sources.map((source, i) => <li key={i}>{source}</li>)}</ul></details>}</div>
        </div>)}
        {busy && <div className="coach-chat-pending"><p className="coach-chat-privacy" role="status">Phiq is thinking…</p><button type="button" onClick={stopWaiting}>Stop waiting</button></div>}
        {error && <div className="coach-chat-retry"><p className="coach-chat-error" role="alert">{error}</p><button type="button" disabled={!text.trim()} onClick={() => void ask(text)}>Try again</button></div>}
        {notice && <p className="coach-chat-privacy" role="status">{notice}</p>}
        <div ref={bottom}/>
      </div>
      <footer className="coach-chat-dock">
          <div className={`coach-chat-access ${includePersonalData ? 'is-enabled' : ''}`}>
          <div className="coach-chat-access-row">
            <label className="coach-chat-consent"><input type="checkbox" checked={includePersonalData} onChange={event => { if (messages.length && !window.confirm('Changing this clears the current chat. Your unsent message stays. Continue?')) return; clearChat(true); setIncludePersonalData(event.target.checked); }} aria-describedby="coach-chat-consent-note" /><Icon name="shield" size={17}/><span>Use my saved fitness data</span></label>
            <span className="coach-chat-access-state" aria-live="polite">{includePersonalData ? 'On' : 'Off'}</span>
          </div>
          <p className="coach-chat-consent-note" id="coach-chat-consent-note">{includePersonalData ? 'Only relevant records from your account' : 'Turn on to ask about your saved records'}</p>
          <details className="coach-chat-access-details">
            <summary>What can Phiq access?</summary>
            <p>Phiq uses your messages to answer your questions. With access on, it can also use relevant saved fitness records from your account. Messages and relevant records may be processed outside PhysiqueQuest. Health and emergency contact details are handled separately by PhysiqueQuest when requested. Other accounts, passwords, photos and videos are excluded. PhysiqueQuest does not save chat history. Turning access off or changing accounts clears this chat.</p>
          </details>
        </div>
        {offline && <p className="coach-chat-privacy" role="status">Phiq needs a connection</p>}
        <form className="coach-chat-composer" onSubmit={send}><label className="visually-hidden" htmlFor="coach-chat-input">Ask Phiq a question</label><input ref={input} id="coach-chat-input" placeholder="Ask Phiq a question…" maxLength={2000} value={text} onChange={event => setText(event.target.value)} disabled={busy || offline} /><button type="submit" aria-label="Send message" disabled={busy || offline || !text.trim()}><Icon name="arrow-up" size={20}/></button></form>
      </footer>
    </dialog>
  </>;
}
