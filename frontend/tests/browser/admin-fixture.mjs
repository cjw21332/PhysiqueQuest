// A made-up admin backend for the console's tests. Nothing here reaches a server or sends an email.
const day = 86_400_000, ago = days => new Date(Date.now() - days * day).toISOString();
const people = () => [
  ['Mara', 'Santos', 'waiting', 9], ['Leo', 'Fernandez', 'waiting', 6], ['Ines', 'Okafor', 'waiting', 4], ['Tom', 'Whitfield', 'waiting', 2], ['Aya', 'Nakamura', 'waiting', 0],
  ['Rafa', 'Dominguez', 'invited', 8, 'sent'], ['Bea', 'Lindqvist', 'invited', 7, 'sent'], ['Noah', 'Abernathy-Villanueva', 'invited', 5, 'failed'],
  ['Kim', 'Reyes', 'joined', 16, 'sent'], ['Omar', 'Haddad', 'joined', 15, 'sent'], ['Sofia', 'Marchetti', 'joined', 14, 'sent'], ['Dan', 'Cole', 'joined', 13, 'sent'], ['Lia', 'Tan', 'joined', 12, 'sent'], ['Jonah', 'Weiss', 'joined', 11, 'sent'],
  ['Pia', 'Novak', 'off', 20, 'sent'],
].map(([firstName, lastName, stage, days, inviteEmail], i) => ({ _id: String(i + 1).padStart(24, '0'), firstName, lastName, email: `${firstName}.${lastName}@example.test`.toLowerCase(), stage, inviteEmail, createdAt: ago(days), invitedAt: ['invited', 'joined'].includes(stage) ? ago(days - 2) : null, joinedAt: ['joined', 'off'].includes(stage) ? ago(days - 3) : null, lastSignIn: stage === 'joined' ? ago(i % 3) : null }));

export async function adminBackend(page, { role = 'admin', signedIn = true, failEmailFor = [], slow = 0, down = [], undelivered = 0, twoStep = false, mustChangePassword = false, stopAt = '' } = {}) {
  const state = { people: people(), patches: [], down };
  const user = { mustChangePassword, id: 'admin-1', name: 'Admin', email: 'admin@example.test', role, emailVerified: true };
  const members = state.people.filter(p => p.joinedAt).map(p => ({ _id: p._id, name: `${p.firstName} ${p.lastName}`, email: p.email, isActive: p.stage === 'joined', createdAt: p.joinedAt, lastSignIn: p.lastSignIn }));
  const feedback = [['bug', 3, 'The rest timer keeps counting after I end the workout. I have to close the app to stop it.', 'new'], ['idea', 5, 'Please let me copy last week as this week.', 'in_progress'], ['praise', 5, 'The new badges look great.', 'resolved'], ['other', 4, 'Which protein target should I use on rest days?', 'new']].map(([category, rating, message, adminStatus], i) => ({ _id: `f${i}`, category, rating, message, adminStatus, platform: 'android', appVersion: '1.9.7', createdAt: ago(i) }));
  const answer = (path, query, method, body) => {
    if (path.endsWith('/admin/dashboard/early-access')) {
      const status = query.get('status') ?? '', term = (query.get('search') ?? '').toLowerCase(), all = state.people, is = stage => all.filter(p => p.stage === stage).length, unsent = p => p.stage === 'invited' && p.inviteEmail === 'failed';
      const items = all.filter(p => status === 'failed' ? unsent(p) : status === 'unused' ? p.stage === 'invited' : !status || p.stage === status).filter(p => `${p.firstName} ${p.lastName} ${p.email}`.toLowerCase().includes(term));
      return { items: items.map(p => ({ ...p, status: ['invited', 'joined'].includes(p.stage) ? 'invited' : 'pending', registered: Boolean(p.joinedAt), accountActive: p.joinedAt ? p.stage === 'joined' : null })), total: items.length, page: 1, pageSize: 25, gateOn: true,
        counts: { all: all.length, invited: is('invited') + is('joined'), waiting: is('waiting'), unused: is('invited'), joined: is('joined'), off: is('off'), failed: all.filter(unsent).length },
        signups: Array.from({ length: 30 }, (_, i) => { const date = ago(29 - i).slice(0, 10); return { date, count: all.filter(p => p.createdAt.slice(0, 10) === date).length }; }) };
    }
    const id = /early-access\/(\w+)$/.exec(path)?.[1];
    if (id && method === 'PATCH') {
      const person = state.people.find(p => p._id === id); state.patches.push([person.firstName, body.status]);
      if (body.status === 'pending') { const had = person.stage === 'joined'; Object.assign(person, { stage: had ? 'off' : 'waiting', invitedAt: null }); return { saved: true, emailed: false, accountDeactivated: had }; }
      const emailed = !failEmailFor.includes(person.firstName); Object.assign(person, { stage: person.joinedAt ? 'joined' : 'invited', invitedAt: ago(0), inviteEmail: emailed ? 'sent' : 'failed' }); return { saved: true, emailed };
    }
    if (path.endsWith('/admin/analytics')) return { rangeDays: 30, generatedAt: ago(0), usersTotal: 142, newUsers: 18, activeUsers: 87, completedSessions: 316, weeklyRetention: [62, 58, 66, 71], emergencyEvents: { total: 3 + undelivered, delivered: 3, failed: query.get('days') === '90' ? undelivered : 0, pending: 0 }, trend: Array.from({ length: 30 }, (_, i) => ({ date: ago(29 - i).slice(0, 10), newUsers: [0, 1, 0, 2, 1][i % 5], activeUsers: 18 + (i * 7) % 13, workouts: 8 + (i * 5) % 11 })), appFeedback: { count: 4, pending: 2, averageRating: 4.2, recent: feedback } };
    if (path.endsWith('/admin/dashboard/users')) { const term = (query.get('search') ?? '').toLowerCase(), items = members.filter(m => `${m.name} ${m.email}`.toLowerCase().includes(term)); return { items, total: items.length, page: 1, pageSize: 25 }; }
    if (path.endsWith('/admin/dashboard/photos')) return { photos: {} };
    if (/\/admin\/dashboard\/users\/\w+$/.test(path)) { const m = members.find(x => path.endsWith(x._id)); return { user: m, profile: { name: m.name, age: '27', height: '172', heightUnit: 'cm', weight: '68', weightUnit: 'kg', goal: 'Build muscle' }, photo: null, split: [{ label: 'Mon', isWorkoutDay: true, exercises: ['Bench press', 'Row'] }, { label: 'Tue', isWorkoutDay: false, exercises: [] }], badges: [{ id: 'a', title: 'First workout' }, { id: 'b', title: 'Seven Suns' }], badgeCoverageIncomplete: false }; }
    if (path.endsWith('/admin/dashboard/feedback')) { const status = query.get('status'), items = feedback.filter(f => !status || f.adminStatus === status); return { items, total: items.length, page: 1, pageSize: 25 }; }
    if (/feedback\/f\d$/.test(path)) { state.patches.push(['feedback', body.status, body.note]); return { saved: true }; }
    if (path.endsWith('/exercise-feedback')) return [['Bench press', 'manual', 42, 7.8, 4.2, 5, 30, 7], ['Squat', 'pose', 23, 8.4, 3.9, 1, 14, 8], ['Dumbbell row', 'manual', 19, 7.1, 4.5, 4, 14, 1]].map(([exercise, source, responses, averageRpe, averageEnjoyment, tooEasy, justRight, tooHard]) => ({ _id: { exercise, source }, responses, averageRpe, averageEnjoyment, tooEasy, justRight, tooHard }));
    const learned = /learned-foods(?:\/(\d+))?$/.exec(path);
    if (learned && method === 'PATCH') { state.patches.push([Number(learned[1]), body]); state.learned = state.learned.filter(food => food.id !== Number(learned[1]) || !['merge', 'remove'].includes(body.action)).map(food => food.id === Number(learned[1]) ? { ...food, ...body.values, status: 'approved', reports: 0 } : food); return { saved: true }; }
    if (learned) return { items: state.learned ??= [['Kare-kare', 160, 2, 'estimate'], ['Pares mami', 120, 0, 'checked'], ['Beef pares', 130, 0, 'approved']].map(([name, kcal, reports, status], i) => ({ id: 100000000001 + i, name, status, kcal, protein: 10, carbs: 8, fat: 9, fiber: null, urls: ['https://example.org/food'], version: 1, disputed: false, reports, editable: true })) };
    if (path.endsWith('/foods')) return { top: [['steamed rice', 214], ['chicken adobo', 96], ['fried egg', 88], ['banana', 61]].map(([_id, count]) => ({ _id, count })), meals: 1290, savedScanEntries: 402, scans: [{ status: 'success', count: 380 }, { status: 'no_food_found', count: 41 }, { status: 'failed', count: 12 }] };
    if (path.endsWith('/pose-evidence')) return method === 'POST' ? { saved: true } : [{ exercise: 'Squat', sets: 12, verified: 118, agreement: 93.2, zeroRepSets: 2, zeroRepFalsePositives: 0, lastReviewed: ago(3) }, { exercise: 'Push-up', sets: 7, verified: 64, agreement: 78.1, zeroRepSets: 1, zeroRepFalsePositives: 1, lastReviewed: ago(9) }];
    if (path.includes('/pose-tracker/')) { const one = config.find(c => path.includes(c.exerciseId)); if (one && method === 'GET') return one; if (method !== 'GET') { state.patches.push(['config', body]); return { ...config[0], ...body }; } return { totalCatalog: 1324, records: config }; }
    if (path.endsWith('/audit')) return { items: ['admin_early_access_invited', 'admin_early_access_viewed', 'admin_feedback_updated', 'admin_user_profile_viewed'].map((action, i) => ({ _id: `a${i}`, action, actorId: 'subject:abcdef123456789', targetId: i ? 'subject:fedcba987654321' : undefined, status: 200, occurredAt: ago(i / 8) })) };
    if (path.endsWith('/admin/alerts')) return Array.from({ length: undelivered + 3 }, (_, i) => ({ id: `s${i}`, userName: i < undelivered ? 'Kim Reyes' : 'Dan Cole', eventType: 'inactivity', status: i < undelivered ? 'failed' : 'delivered', errorCode: i < undelivered ? 'provider_unavailable' : null, occurredAt: ago(40 + i), resolvedAt: null, flagged: false, exerciseId: null, locationShared: true }));
    if (path.endsWith('/admin-login') && twoStep) return { twoFactorRequired: true, requestId: 'r1', email: 'a***@example.test' };
    if (path.endsWith('/admin-initial-password')) { state.patches.push(['password', body.newPassword.length]); return { updated: true }; }
    if (path.includes('/auth/session/')) return { access_token: 'made-up', expires_in: 3600, user };
    if (path.endsWith('/auth/me')) return user;
    return {};
  };
  const config = [['0001', 'Barbell squat', 'barbell', 'quads', 'verified', 'builtin'], ['0002', 'Push-up', 'body weight', 'chest', 'pending', 'unavailable'], ['0003', 'Dumbbell curl', 'dumbbell', 'biceps', 'disabled', 'reference']].map(([exerciseId, name, equipment, target, validationStatus, trackingMode]) => ({ exerciseId, name, equipment: [equipment], targetMuscles: [target], validationStatus, trackingMode, cameraOrientation: 'side', limitations: ['Side view only'], verificationNotes: '' }));
  if (signedIn) await page.addInitScript(() => localStorage.setItem('physiquequest-auth', JSON.stringify({ id: 'admin-1', token: 'made-up' })));
  await page.addInitScript(() => { try { sessionStorage.setItem('pq-whats-new-shown', '1'); } catch {} });
  await page.route(url => /\/(api\/|ready$)/.test(url.pathname), async route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname; if (slow) await new Promise(done => setTimeout(done, slow));
    if (path === '/ready') return route.fulfill({ json: { status: 'ready' } });
    if (stopAt && request.method() === 'PATCH' && state.people.find(p => path.endsWith(p._id))?.firstName === stopAt) { state.patches.push([stopAt, 'refused']); return route.fulfill({ status: 503, json: { message: 'Down.' } }); }
    if (state.down.some(part => path.includes(part))) return route.fulfill({ status: 503, json: { message: 'The server is waking up. Try again in a minute.' } });
    if (!signedIn && path.includes('/auth/session/') && request.method() !== 'GET' && !path.includes('login')) return route.fulfill({ status: 401, json: { message: 'Signed out.' } });
    return route.fulfill({ json: answer(path, url.searchParams, request.method(), request.postDataJSON?.() ?? {}) });
  });
  return state;
}
