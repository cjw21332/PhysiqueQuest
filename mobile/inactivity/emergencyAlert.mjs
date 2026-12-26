const ATTEMPTS = 3, RETRY_MS = 8000, RECORD_AFTER_MS = 20000, FOLLOW_UP_MS = 10000;

/** A number Android can text, or null. Short codes and emergency lines (911, 117) are refused. */
export function textableNumber(value) {
  if (typeof value !== 'string' || value.length > 30) return null;
  const number = value.replace(/[\s().-]/g, '');
  return /^\+?\d{7,15}$/.test(number) ? number : null;
}

/** `location` goes in as plain numbers: Globe drops person-to-person texts that hold a link, which would lose the whole alert. */
export function emergencyMessage({ person, exercise, at, location }) {
  const who = person?.trim().slice(0, 60) || 'Someone using PhysiqueQuest';
  // Android writes "3:42 PM" with a special space that would turn the whole text into costlier Unicode parts.
  const time = at.replace(/\s/g, ' ');
  return `PhysiqueQuest safety alert: ${who} stopped moving during ${exercise.slice(0, 60)} at ${time} and has not answered. Please call or check on them now.${place(location)} This message is automatic and does not confirm an emergency.`;
}

const located = location => Boolean(location) && Number.isFinite(location.lat) && Number.isFinite(location.lng);
const within = location => Number.isFinite(location.accuracyMeters) && location.accuracyMeters > 0 ? `, within ${Math.ceil(location.accuracyMeters)} m` : '';

/**
 * The second text, with a tappable map link, or null without a location. It is never part of the main alert:
 * if Globe drops it, the alert with the coordinates has already arrived.
 */
export function mapMessage(location) {
  if (!located(location)) return null;
  return `Map: https://maps.google.com/?q=${location.lat.toFixed(6)},${location.lng.toFixed(6)}${within(location)}`;
}

function place(location) {
  if (!located(location)) return '';
  const near = within(location);
  return ` Location for Google Maps: ${location.lat.toFixed(6)}, ${location.lng.toFixed(6)}${near}.`;
}

/**
 * One tracker alarm: the phone texts the contact itself, then the page records what happened.
 * Only a definite failure is tried again. An unclear result may have gone out, and a second text would be a false alarm.
 */
export function createEmergencyAlert({ sendText, setStatus, relay, wait = (run, ms) => setTimeout(run, ms) }) {
  let current = null;
  const record = run => { if (!run.recorded) { run.recorded = true; relay({ type: 'alarm', ...(run.number ? { phoneText: run.result ?? 'unknown' } : {}) }); } };
  return {
    /** True while the phone's own text decides the status shown; the server's answer must not replace it. */
    get ownsStatus() { return Boolean(current?.number); },
    /** A new session: an old alarm still waiting to be recorded must not pass for one of its own. */
    reset() { if (current) current.recorded = true; current = null; },
    /**
     * `message` may be a function that waits a moment for the location.
     * `followUp` makes a second text with a map link, sent once about 10 s after a text that was reported sent.
     * Two texts because the network may silently drop a text with a link: the plain-coordinates alert goes first and alone,
     * and the link follows when GPS has had time to settle on a better fix. Its outcome is never reported or retried.
     */
    async alarm({ number, message, followUp }) {
      const run = current = { number, result: undefined, recorded: false };
      setStatus('pending');
      if (!number) { record(run); return; }
      wait(() => record(run), RECORD_AFTER_MS);
      const text = typeof message === 'function' ? await message() : message;
      let result = 'failed';
      // Until an attempt has answered, a record made early says "unknown": the text may be on its way.
      for (let attempt = 1; attempt <= ATTEMPTS && result === 'failed'; attempt++) {
        if (attempt > 1) await new Promise(resolve => wait(resolve, RETRY_MS));
        if (current !== run) return; // stopped by the person: nothing more goes out
        result = await sendText(number, text);
        run.result = result === 'failed' && attempt < ATTEMPTS ? undefined : result;
      }
      if (current === run) setStatus(result);
      record(run);
      if (result !== 'sent' || !followUp || current !== run) return;
      await new Promise(resolve => wait(resolve, FOLLOW_UP_MS));
      if (current !== run) return;
      try {
        const link = await followUp();
        if (link && current === run) await sendText(number, link);
      } catch { /* Best effort: the alert itself has already gone out. */ }
    },
    stop() {
      if (current) record(current);
      relay({ type: 'stop' });
      current = null;
    },
  };
}
