// Invited testers' download page. The personal token rides in the #fragment (never sent to Vercel);
// the PhysiqueQuest API checks it and returns the APK link only while the person is still invited.
(() => {
  // Local testing only: http://127.0.0.1:<port>/?api=http://127.0.0.1:4320/api
  const local = location.hostname === '127.0.0.1' && new URLSearchParams(location.search).get('api');
  const API = local || 'https://physiquequest-api.onrender.com/api';
  const $ = id => document.getElementById(id);
  const states = ['loading', 'ready', 'inactive', 'failed'];
  const show = name => states.forEach(s => { $(s).hidden = s !== name; });
  $('year').textContent = String(new Date().getFullYear());

  // Keep the token for retries/refreshes, but take it out of the address bar so screenshots don't leak it.
  const fromHash = new URLSearchParams(location.hash.slice(1)).get('t');
  if (fromHash) { sessionStorage.setItem('pq-dl', fromHash); history.replaceState(null, '', location.pathname + location.search); }
  const token = fromHash || sessionStorage.getItem('pq-dl');

  async function check() {
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return show('inactive');
    show('loading');
    const slow = setTimeout(() => { $('slow').hidden = false; }, 4000);
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 75000);
    try {
      const res = await fetch(`${API}/early-access/download`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }), signal: abort.signal });
      if (res.status === 404) { sessionStorage.removeItem('pq-dl'); return show('inactive'); }
      if (!res.ok) throw new Error(res.status === 429 ? 'Too many tries. Wait a minute, then try again.' : 'Our server had a problem. Please try again in a moment.');
      const data = await res.json();
      document.querySelectorAll('[data-name]').forEach(el => { el.textContent = data.firstName || 'there'; });
      document.querySelectorAll('[data-email]').forEach(el => { el.textContent = data.email || 'your invited email'; });
      $('download').href = data.url;
      if (data.version) $('meta').textContent = `Android · v${data.version}`;
      $('not-android').hidden = /Android/i.test(navigator.userAgent);
      show('ready');
    } catch (error) {
      $('failed-text').textContent = error instanceof Error && error.name !== 'AbortError' && error.name !== 'TypeError' ? error.message : 'Check your connection and try again.';
      show('failed');
    } finally { clearTimeout(slow); clearTimeout(timer); }
  }

  $('retry').addEventListener('click', check);
  check();
})();
