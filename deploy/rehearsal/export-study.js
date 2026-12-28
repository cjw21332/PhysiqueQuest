// mongosh script: study data for consented participants only, without names, emails, ids or typed text.
// Run it on a restored LOCAL copy, never on the live database. CONSENTED = their sign-in emails, comma separated.
//   docker exec -i -e CONSENTED="a@x.com,b@y.com" <container> mongosh --quiet "<restored db>" --file /dev/stdin < deploy/rehearsal/export-study.js > study.json
const emails = (process.env.CONSENTED || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean);
if (!emails.length) throw new Error('Set CONSENTED to the emails of the people who agreed');

const participants = db.users.find({ email: { $in: emails }, role: { $ne: 'admin' } }, { _id: 1 }).toArray().map((user, i) => {
  const userId = user._id, code = 'P' + String(i + 1).padStart(3, '0');
  const profile = db.profiles.findOne({ userId }, { _id: 0, age: 1, gender: 1, goal: 1, activity: 1 });
  const meals = (db.nutrition.findOne({ userId })?.meals ?? []).map(m => ({ date: m.date, meal: m.meal, calories: m.calories, protein: m.protein, carbs: m.carbs, fat: m.fat, source: m.source }));
  const workouts = db.workout_sessions.find({ userId, status: 'completed' }).sort({ startedAt: 1 }).toArray().map(w => ({
    date: w.activityDate, durationSeconds: w.durationSeconds,
    sets: (w.sets ?? []).map(s => ({ exerciseId: s.exerciseId, reps: s.reps, loadKg: s.loadKg, status: s.status, source: s.source, fullReps: s.form?.full, shortReps: s.form?.short })),
  }));
  return { code, profile, meals, workouts };
});
print(JSON.stringify({ asked: emails.length, found: participants.length, participants }, null, 1));
