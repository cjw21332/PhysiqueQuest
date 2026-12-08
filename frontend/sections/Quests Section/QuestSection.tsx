'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '../Home/icons';
import BottomNav from '../Home/BottomNav';
import TabHeader from '../../components/TabHeader';
import type { Profile } from '../Home/types';
import { useActivity, type ActivityBadge, type DailyMission, type QuestLogEntry, type RankerQuestView, type RankerTier } from '../../hooks/useActivity';
import { useLeaderboard } from '../../hooks/useLeaderboard';
import { useLeaderboardPhotos } from '../../hooks/useLeaderboardPhotos';
import { useSettings } from '../../hooks/useSettings';
import { api, type LeaderboardEntryRecord, type LeaderboardPeriod, type StrengthLeaderboardRecord, type StrengthStanding } from '../../lib/api';
import { useScreenRoute } from '../../hooks/useScreenRoute';
import { formatLocalDate } from '../../lib/localDate.mjs';
import './leaderboard.css';
import './quests-reference.css';
import StrengthFilters from './StrengthFilters';
import { buildBadgeCollection } from './badgeProgress';
import BadgeCrest from './BadgeCrest';
import { BADGE_CATEGORIES, TIER_LABEL, TIER_ORDER, badgeMeta } from './badgeCatalog';
import './badge-collection.css';
import type { LeaderboardRecord, WorkoutSessionRecord, WorkoutSummary } from '../../lib/api';

type Screen = 'quests' | 'leaderboard' | 'badges' | 'personal';
const featuredBadgeIds = ['oath-1', 'self-made-3', 'streak-3', 'first-workout', 'personal-record', 'seven-suns', 'hydration-1', 'goal-1'];

/** Badge art: an original crest whose shape shows the category and whose rim shows the rarity. */
export function BadgeIcon({ badge, size }: { badge: ActivityBadge; size?: number }) {
  return <BadgeCrest id={badge.id} earned={badge.earned} size={size}/>;
}

function BadgeMark({ badge }: { badge: ActivityBadge }) {
  return <><BadgeIcon badge={badge}/>{!badge.earned && <span className={`badge-lock ${badge.available === false ? 'badge-lock-unavailable' : ''}`} aria-hidden="true"><Icon name="lock" size={12}/></span>}</>;
}

function openBadgeCard(badge: ActivityBadge) {
  if (badge.earned && badge.available !== false) window.dispatchEvent(new CustomEvent('physiquequest:show-badge-card', { detail: badge }));
}

const periodLabels: { key: LeaderboardPeriod; label: string }[] = [
  { key: 'week', label: 'This week' },
  { key: 'month', label: 'This month' },
  { key: 'all', label: 'All time' },
];

function formatPoints(points: number) {
  return new Intl.NumberFormat('en-US').format(points);
}

function getInitials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase() ?? '').join('');
}

function movementClass(movement: LeaderboardEntryRecord['movement']) {
  return typeof movement === 'number' && movement !== 0 ? (movement > 0 ? 'up' : 'down') : 'same';
}

function movementLabel(movement: LeaderboardEntryRecord['movement']) {
  return typeof movement === 'number' && movement !== 0 ? `${movement > 0 ? 'Up' : 'Down'} ${Math.abs(movement)} ${Math.abs(movement) === 1 ? 'place' : 'places'} since last period` : 'No change since last period';
}

type RankRow = { id: string; name: string; rank: number; value: string; sub?: string; movement?: LeaderboardEntryRecord['movement']; isYou?: boolean; photo?: string; fallen?: boolean };
const FallenTag = () => <em className="lb-fallen" title="Lost last week's ranker quest">Fallen</em>;

// Profile photo when the member has one; otherwise initials on a stable hue per name.
function Avatar({ name, photo, size = 'md' }: { name: string; photo?: string; size?: 'md' | 'lg' }) {
  let hue = 0;
  for (const char of name) hue = (hue * 31 + char.charCodeAt(0)) % 360;
  return <span className={`lb-avatar is-${size}${photo ? ' has-photo' : ''}`} aria-hidden="true" style={{ '--h': hue } as CSSProperties}>{photo ? <img src={photo} alt="" decoding="async"/> : getInitials(name) || '?'}</span>;
}

function MovementChip({ movement }: { movement: LeaderboardEntryRecord['movement'] }) {
  const kind = movementClass(movement);
  return <span className={`leaderboard-movement lb-move is-${kind}`} role="img" aria-label={movementLabel(movement)} title={movementLabel(movement)}>
    {typeof movement === 'number' && movement !== 0 ? <><Icon name={movement > 0 ? 'arrow-up' : 'arrow-down'} size={12}/>{Math.abs(movement)}</> : <Icon name="minus" size={12}/>}
  </span>;
}

function Podium({ label, rows }: { label: string; rows: RankRow[] }) {
  const order = [rows[1], rows[0], rows[2]].filter((row): row is RankRow => Boolean(row));
  return <section className="leaderboard-podium lb-podium" aria-label={label}>
    {order.map(row => <div className={`podium-player podium-rank-${row.rank}${row.isYou ? ' is-you' : ''}`} key={row.id}>
      {row.rank === 1 ? <span className="lb-crown"><Icon name="crown" size={20}/></span> : <span className="lb-crown-space"/>}
      <span className="lb-podium-avatar"><Avatar name={row.name} photo={row.photo} size="lg"/><span className="lb-medal">{row.rank}</span></span>
      <strong>{row.isYou ? 'You' : row.name}{row.fallen && <FallenTag/>}</strong>
      <small>{row.value}</small>
      <div className="podium-step" aria-hidden="true"/>
    </div>)}
  </section>;
}

function RankList({ label, rows, total }: { label: string; rows: RankRow[]; total: number }) {
  if (!rows.length) return null;
  return <section className="lb-list" aria-label={`${label} list`}>
    <div className="lb-list-head"><h3>Standings</h3><span>{total} {total === 1 ? 'member' : 'members'}</span></div>
    <div className="leaderboard-rankings" role="list" aria-label={label}>
      {rows.map(row => <div className={`lb-row${row.isYou ? ' is-you' : ''}`} role="listitem" key={row.id}>
        <span className="lb-rank">{row.rank}</span>
        <Avatar name={row.name} photo={row.photo}/>
        <span className="lb-person"><strong>{row.name}{row.isYou && <em>You</em>}{row.fallen && <FallenTag/>}</strong>{row.sub && <small>{row.sub}</small>}</span>
        <span className="lb-value">{row.value}</span>
        {row.movement !== undefined && <MovementChip movement={row.movement}/>}
      </div>)}
    </div>
  </section>;
}

function RankSkeleton() {
  return <div className="lb-skeleton" role="status" aria-label="Loading rankings…">
    <div className="lb-skel-podium">{[70, 96, 56].map((h, i) => <span key={i}><i className="lb-skel round"/><i className="lb-skel" style={{ height: h }}/></span>)}</div>
    {[0, 1, 2, 3].map(i => <i key={i} className="lb-skel row"/>)}
  </div>;
}

export default function QuestSection({ profile, onLogoutRequest: _onLogoutRequest }: { profile: Profile; onLogoutRequest?: () => void }) {
  const { activity, dailyMissions, personalQuests, personalQuestLog, rankerQuest, weeklyChallenges, badges: savedBadges, loading, error, refresh } = useActivity();
  const [badgeData, setBadgeData] = useState<{ ranking: LeaderboardRecord | null; workouts: WorkoutSessionRecord[] | null; summary: WorkoutSummary | null; nutrition: { water: {date: string; glasses: number}[]; meals: {id?: string; date?: string; scanSavedAt?: string; scanGroupId?: string}[]; scanSaveReceipts?: {key: string; mealIds: string[]}[] } | null }>({ ranking: null, workouts: null, summary: null, nutrition: null });
  const { settings } = useSettings();
  const router = useRouter();
  const [screen, setScreen] = useScreenRoute<Screen>('/quests', { quests: '', leaderboard: '/leaderboard', badges: '/badges', personal: '/personal' }, 'quests');
  const [period, setPeriod] = useState<LeaderboardPeriod>('week');
  const [ranking, setRanking] = useState<'quests' | 'strength'>('quests');
  const [lift, setLift] = useState('');
  const [measure, setMeasure] = useState<'heaviest' | 'relative'>('heaviest');
  const [strength, setStrength] = useState<StrengthLeaderboardRecord | null>(null);
  const [strengthError, setStrengthError] = useState('');
  const [strengthLoading, setStrengthLoading] = useState(false);
  const [strengthRetry, setStrengthRetry] = useState(0);
  const [today, setToday] = useState(() => formatLocalDate());
  const [weekOffset, setWeekOffset] = useState(0);
  useEffect(() => {
    let active = true;
    Promise.allSettled([api.getLeaderboard('all'), api.getAllWorkouts(), api.getWorkoutSummary(), api.getNutrition()]).then(([rank, workouts, summary, nutrition]) => {
      if (active) setBadgeData({ ranking: rank.status === 'fulfilled' && rank.value?.self && Number.isFinite(rank.value.self.rank) && Number.isFinite(rank.value.self.points) ? rank.value : null, workouts: workouts.status === 'fulfilled' && Array.isArray(workouts.value) ? workouts.value : null, summary: summary.status === 'fulfilled' && Array.isArray(summary.value.trainingDates) && Array.isArray(summary.value.personalRecords) ? summary.value : null, nutrition: nutrition.status === 'fulfilled' && Array.isArray(nutrition.value.water) && Array.isArray(nutrition.value.meals) ? nutrition.value : null });
    });
    return () => { active = false; };
  }, [today, screen]);
  const badges = buildBadgeCollection({ activity, saved: savedBadges, profile, ...badgeData });
  useEffect(() => {
    const update = () => setToday(formatLocalDate());
    const timer = window.setInterval(update, 30_000);
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', update); document.removeEventListener('visibilitychange', update); };
  }, []);
  useEffect(() => { void refresh(); }, [today, refresh]);
  useEffect(() => { if (screen !== 'leaderboard' || ranking !== 'strength') return; let active = true; setStrengthLoading(true); setStrengthError(''); api.getStrengthLeaderboard(lift, measure).then(data => { if (active) setStrength(data); }).catch(error => { if (active) setStrengthError(error instanceof Error ? error.message : 'Could not load strength rankings.'); }).finally(() => { if (active) setStrengthLoading(false); }); return () => { active = false; }; }, [screen, ranking, lift, measure, strengthRetry]);
  const { data: leaderboard, loading: leaderboardLoading, error: leaderboardError, refresh: refreshLeaderboard } = useLeaderboard(period);
  // Only fetched while the leaderboard is open; your own photo comes from your profile.
  const photoOf = useLeaderboardPhotos(screen === 'leaderboard' ? [...(ranking === 'quests' ? leaderboard?.entries ?? [] : [...(strength?.entries ?? []), ...(strength?.participants ?? [])])].filter(entry => !entry.isCurrentUser).map(entry => entry.userId) : []);
  const rowPhoto = (id: string, isYou: boolean) => isYou ? profile.photo || undefined : photoOf(id);
  const level = activity.level;
  const currentExp = activity.currentExp;
  const nextLevelExp = activity.nextLevelExp;
  const expProgress = nextLevelExp ? Math.min(currentExp / nextLevelExp * 100, 100) : 0;
  const todayDate = new Date(`${today}T12:00:00`);
  const weekStart = new Date(todayDate);
  weekStart.setDate(weekStart.getDate() - weekStart.getDay() - weekOffset * 7);
  const createdDate = activity.accountCreatedAt ? new Date(activity.accountCreatedAt) : null;
  const accountDay = createdDate && Number.isFinite(createdDate.getTime()) ? formatLocalDate(createdDate) : null;
  const firstSunday = accountDay ? new Date(`${accountDay}T12:00:00`) : null;
  if (firstSunday) firstSunday.setDate(firstSunday.getDate() - firstSunday.getDay());
  const canPrevious = firstSunday !== null && formatLocalDate(weekStart) > formatLocalDate(firstSunday);
  const activeDates = new Set(activity.activityDates ?? []);
  const weekDates = Array.from({ length: 7 }, (_, index) => { const date = new Date(weekStart); date.setDate(date.getDate() + index); return date; });
  const weekLabel = `${weekDates[0].toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} – ${weekDates[6].toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;

  if (loading) return <section className="quest-section"><TabHeader className="quest-v2-header" eyebrow="Challenges & rewards" title="Quests"/><div className="profile-load-state" role="status" aria-label="Loading quests" aria-busy="true"><div className="section-placeholder" aria-hidden="true" /></div><BottomNav /></section>;
  if (error) return <section className="quest-section"><div className="profile-load-state" role="alert"><h2>Could not load quests</h2><p>{error}</p><button type="button" onClick={() => void refresh()}>Try again</button></div><BottomNav /></section>;

  if (screen === 'badges') return <BadgeVault badges={badges} onBack={() => setScreen('quests')}/>;
  if (screen === 'personal') return <PersonalQuestsPage quests={personalQuests} log={personalQuestLog} completed={activity?.personalQuestsCompleted ?? personalQuestLog.length} onBack={() => setScreen('quests')}/>;

  if (screen === 'leaderboard') {
    const entries = leaderboard?.entries ?? [];
    const currentName = profile.name.trim() || 'You';
    const strengthValue = (entry: StrengthStanding) => measure === 'relative' ? `${entry.score.toFixed(2)}× BW` : `${entry.maxKg.toFixed(1)} kg`;
    // Display only: equal points share a rank and say "Tied"; the server ranks (used by ranker quests) are unchanged.
    const shownRank = (points: number) => 1 + entries.filter(other => other.points > points).length;
    const isTied = (points: number) => entries.filter(other => other.points === points).length > 1;
    const nobodyScored = entries.length > 0 && entries.every(entry => entry.points === 0);
    const questRows: RankRow[] = entries.map(entry => ({ id: entry.userId, name: entry.name, rank: shownRank(entry.points), value: `${formatPoints(entry.points)} pts`, sub: !nobodyScored && isTied(entry.points) ? 'Tied' : undefined, movement: nobodyScored ? undefined : entry.movement, isYou: entry.isCurrentUser, photo: rowPhoto(entry.userId, entry.isCurrentUser), fallen: entry.fallen }));
    const strengthRows: RankRow[] = (strength?.entries ?? []).map(entry => ({ id: entry.userId, name: entry.name, rank: entry.rank, value: strengthValue(entry), sub: `${entry.loadKg} kg × ${entry.reps} reps`, isYou: entry.isCurrentUser, photo: rowPhoto(entry.userId, entry.isCurrentUser) }));
    const questSelf = leaderboard && settings.showLeaderboard ? leaderboard.self : null;
    const behind = ranking === 'quests' ? leaderboard?.context : undefined;
    const self = ranking === 'quests'
      ? questSelf && { rank: shownRank(questSelf.points), value: `${formatPoints(questSelf.points)} pts`, sub: nobodyScored ? 'New period: no points yet' : `${isTied(questSelf.points) ? 'Tied · ' : ''}${activity.dayStreak}-day streak`, movement: nobodyScored ? undefined : questSelf.movement }
      : strength?.self && { rank: strength.self.rank, value: strengthValue(strength.self), sub: strength.hidden ? 'Hidden from others' : `${strength.self.loadKg} kg × ${strength.self.reps} reps`, movement: undefined };
    const selfPoints = questSelf?.points ?? 0;
    return <section className="quest-section leaderboard-screen lb2" aria-label="Leaderboard">
      <header className="leaderboard-header pq-page-heading">
        <button className="coach-back" type="button" onClick={() => setScreen('quests')} aria-label="Back to quests"><Icon name="arrow" size={20}/></button>
        <h2>Leaderboard</h2>
      </header>
      <div className="leaderboard-scroll">
        <div className="lb-tabs" role="group" aria-label="Leaderboard category">
          <button type="button" aria-pressed={ranking === 'quests'} onClick={() => setRanking('quests')}><Icon name="trophy" size={17}/>Quests</button>
          <button type="button" aria-pressed={ranking === 'strength'} onClick={() => setRanking('strength')}><Icon name="dumbbell" size={17}/>Strength</button>
        </div>

        <section className={`lb-you${self ? '' : ' is-empty'}`} aria-label="Your standing">
          <span className="lb-you-avatar">{profile.photo ? <img src={profile.photo} alt=""/> : getInitials(currentName)}</span>
          <div className="lb-you-main">
            <span className="lb-eyebrow">Your rank · {ranking === 'quests' ? periodLabels.find(item => item.key === period)?.label : 'Strength'}</span>
            <strong>{self ? `#${self.rank}` : '—'}</strong>
            <small>{self ? <>{self.value}<span aria-hidden="true"> · </span>{self.sub}</> : ranking === 'quests' ? (settings.showLeaderboard ? 'Rank unavailable' : 'Your ranking is hidden') : 'Log a lift to get ranked'}</small>
          </div>
          {self?.movement !== undefined && <MovementChip movement={self.movement}/>}
          {behind && questSelf && behind.pointsBehind > 0 && <div className="lb-you-next">
            <div className="lb-you-next-copy"><Icon name="target" size={14}/><span><b>{formatPoints(behind.pointsBehind)} pts</b> to pass {behind.previousName}</span></div>
            <div className="lb-you-track" aria-hidden="true"><i style={{ width: `${Math.max(6, Math.min(100, selfPoints / Math.max(1, selfPoints + behind.pointsBehind) * 100))}%` }}/></div>
          </div>}
        </section>

        {ranking === 'quests' ? <>
          <div className="leaderboard-periods lb-periods" role="tablist" aria-label="Leaderboard period">
            {periodLabels.map(option => <button key={option.key} type="button" role="tab" aria-selected={period === option.key} aria-pressed={period === option.key} className={period === option.key ? 'selected' : ''} onClick={() => setPeriod(option.key)}>{option.label}</button>)}
          </div>
          {leaderboardLoading ? <RankSkeleton/> : leaderboardError ? <div className="lb-state is-error" role="alert"><span className="lb-state-icon"><Icon name="warning" size={22}/></span><h3>Could not load rankings</h3><p>{leaderboardError}</p><button type="button" onClick={() => void refreshLeaderboard()}>Try again</button></div> : entries.length === 0 ? <div className="lb-state" role="status"><span className="lb-state-icon"><Icon name="trophy" size={22}/></span><h3>No rankings yet</h3><p>No ranked activity in this period yet. Complete a quest to claim the top spot.</p></div> : <>
            {nobodyScored ? <>
              <div className="lb-state lb-fresh-period" role="status"><span className="lb-state-icon"><Icon name="crown" size={22}/></span><h3>Nobody has points yet</h3><p>Complete a daily mission to earn the first points and take the lead.</p></div>
              <RankList label="Leaderboard rankings" rows={questRows} total={entries.length}/>
            </> : <>
              <Podium label="Top three players" rows={questRows}/>
              <RankList label="Leaderboard rankings" rows={questRows.slice(3)} total={entries.length}/>
            </>}
          </>}
          {!settings.showLeaderboard && <p className="lb-note" role="status"><Icon name="lock" size={14}/>Your ranking is hidden. Turn on leaderboard visibility in privacy settings to show your profile.</p>}
          <p className="leaderboard-privacy lb-note"><Icon name="shield" size={14}/>Your ranking is hidden if you turn the leaderboard off in privacy settings.</p>
        </> : <>
          <StrengthFilters exercises={strength?.exercises ?? []} selected={lift || strength?.exerciseId || ''} onSelect={setLift} loading={strengthLoading} error={Boolean(strengthError)}/>
          <div className="lb-tabs lb-measure" role="group" aria-label="Strength ranking method">
            <button type="button" aria-pressed={measure === 'heaviest'} onClick={() => setMeasure('heaviest')}><span><strong>Heaviest lift</strong><small>Est. one-rep max</small></span></button>
            <button type="button" aria-pressed={measure === 'relative'} onClick={() => setMeasure('relative')}><span><strong>Pound for pound</strong><small>1RM ÷ bodyweight</small></span></button>
          </div>
          {strengthLoading ? <RankSkeleton/> : strengthError ? <div className="lb-state is-error" role="alert"><span className="lb-state-icon"><Icon name="warning" size={22}/></span><h3>Could not load strength rankings</h3><p>{strengthError}</p><button type="button" className="strength-retry" onClick={() => setStrengthRetry(value => value + 1)}>Try again</button></div> : !strength?.entries.length ? <div className="lb-state leaderboard-strength-empty" role="status"><span className="lb-state-icon"><Icon name="dumbbell" size={22}/></span><h3>No rankings yet</h3><p>{measure === 'relative' ? 'A saved bodyweight and a logged lift are needed for this ranking.' : 'Complete a workout with a recorded weight to join the leaderboard.'}</p></div> : <>
            <Podium label="Top three lifters" rows={strengthRows}/>
            <RankList label="Strength rankings" rows={strengthRows.slice(3)} total={strengthRows.length}/>
          </>}
          {!strengthLoading && !strengthError && !!strength?.participants?.length && <section className="lb-list lb-unranked" aria-labelledby="strength-unranked-title">
            <div className="lb-list-head"><h3 id="strength-unranked-title">Community members</h3><span>Not yet ranked</span></div>
            <div role="list">{strength.participants.map(person => <div className="lb-row is-muted" role="listitem" key={person.userId}><span className="lb-rank">—</span><Avatar name={person.name} photo={rowPhoto(person.userId, person.isCurrentUser)}/><span className="lb-person"><strong>{person.isCurrentUser ? `You · ${person.name}` : person.name}</strong><small>{measure === 'relative' ? 'No eligible lift or bodyweight' : 'No eligible lift yet'}</small></span></div>)}</div>
          </section>}
          <p className="leaderboard-privacy lb-note"><Icon name="lightbulb" size={14}/>Self-reported completed sets, up to 30 reps. Single reps use the logged weight; other sets use an estimated one-rep max. Pound for pound divides that estimate by your current bodyweight.</p>
        </>}
      </div>
      <BottomNav />
    </section>;
  }

  return <section className="quest-section quests-reference" aria-label="Quests">
    <TabHeader className="quest-v2-header" eyebrow="Challenges & rewards" title="Quests"><button className="quest-v2-leaderboard-link pq-header-action" type="button" onClick={() => setScreen('leaderboard')}><Icon name="trophy" size={16}/>Leaderboard</button></TabHeader>
    <div className="quest-v2-scroll">
      <section className="quest-v2-level-card" aria-label={`Level ${level}, ${activity.dayStreak} day streak`}>
        <div className="quest-v2-level-top"><div><h3>Level {level}</h3><p>{currentExp} / {nextLevelExp} XP to level {level + 1}</p></div><div className="quest-v2-streak"><strong><Icon name="fire" size={17}/>{activity.dayStreak}</strong><small>day streak</small></div></div>
        <div className="quest-v2-exp-track"><span style={{ width: `${expProgress}%` }} role="progressbar" aria-label="Level progress" aria-valuenow={expProgress} aria-valuemin={0} aria-valuemax={100}/></div>
        {weekOffset === 0 && <div className="streak-week-current">This week</div>}
        <div className="streak-week-heading"><button type="button" aria-label="Previous week" disabled={!canPrevious} onClick={() => setWeekOffset(value => value + 1)}><Icon name="chevron-left" size={20}/></button><strong aria-live="polite">{weekLabel}</strong><button type="button" aria-label="Next week" disabled={weekOffset === 0} onClick={() => setWeekOffset(value => Math.max(0, value - 1))}><Icon name="chevron-right" size={20}/></button></div>
        {accountDay && activity.activityDates ? <div className="quest-v2-streak-days" aria-label="Weekly activity">
          {weekDates.map((date, index) => { const day = formatLocalDate(date); const available = day >= accountDay && day <= today; const active = available && activeDates.has(day); return <div className="streak-week-day" key={day} aria-label={`${date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}: ${!available ? day > today ? 'future' : 'before account creation' : active ? 'activity recorded' : 'no activity'}`}><small>{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][index]}</small><span className={`${active ? 'active' : ''} ${!available ? 'unavailable' : ''}`}>{active && <Icon name="fire" size={14}/>}</span><small>{date.getDate()}</small></div>; })}
        </div> : <p role="status">Streak history is unavailable. Refresh to try again.</p>}
        <p className="streak-legend" aria-hidden="true"><span><i className="active"><Icon name="fire" size={10}/></i>Activity saved</span><span><i/>No activity</span><span><i className="unavailable"/>Not yet</span></p>
        <p>Your streak tracks consecutive days with saved activity. <b>Points</b> from missions rank you on the leaderboard; <b>XP</b> raises your level.</p>
      </section>
      <nav className="quest-jump" aria-label="Jump to a section">
        {[['quests-missions', 'Today'], ['quests-personal', 'Personal'], ['quests-weekly', 'Weekly'], ['quests-badges', 'Badges']].map(([target, label]) => <button type="button" key={target} onClick={() => document.getElementById(target)?.scrollIntoView({ block: 'start' })}>{label}</button>)}
      </nav>
      {rankerQuest && <RankerQuestCard quest={rankerQuest}/>}
      <QuestList id="missions" title="Daily missions" note="Same for everyone · resets daily" items={dailyMissions} empty="No daily missions are available." onGo={path => router.push(path)}/>
      <PersonalJournal quests={personalQuests} log={personalQuestLog} onViewAll={() => setScreen('personal')} onTrain={() => router.push('/coach')}/>
      <QuestList id="weekly" title="Weekly challenges" note="Targets grow with last week · resets Monday" items={weeklyChallenges} empty="No weekly challenges are available." onGo={path => router.push(path)}/>
      <section id="quests-badges" className="quest-v2-badges" aria-labelledby="quest-v2-badges-title">
        <div className="quest-v2-section-heading quest-badge-heading"><h3 id="quest-v2-badges-title">Badges</h3><div><span>{badges.filter(badge => badge.earned).length} of {badges.length} earned</span><button type="button" onClick={() => setScreen('badges')}>View all <Icon name="chevron-right" size={16}/></button></div></div>
        <div className="quest-v2-badge-grid">{featuredBadgeIds.map(id => badges.find(badge => badge.id === id)).filter((badge): badge is ActivityBadge => Boolean(badge)).map(badge => <button type="button" key={badge.id} className={`quest-v2-badge ${badge.earned ? 'earned' : 'locked'}`} title={badge.description} disabled={!badge.earned || badge.available === false} onClick={() => openBadgeCard(badge)} aria-label={`${badge.title}: ${badge.available === false ? 'unavailable' : badge.earned ? 'earned, view achievement card' : 'locked'}${badge.description ? `. ${badge.description}` : ''}`}><span><BadgeMark badge={badge}/></span><small>{badge.title}{badge.available === false && <><br/>Unavailable</>}{!badge.earned && badge.available !== false && badge.progress && <span className="quest-v2-badge-progress">{Math.min(badge.progress.current, badge.progress.target)} / {badge.progress.target}{badge.progress.unit ? ` ${badge.progress.unit}` : ''}</span>}</small></button>)}</div>
      </section>
    </div>
    <BottomNav />
  </section>;
}

const questIcon = (key: string) => /workout|train|plan/.test(key) ? 'dumbbell' : /meal|protein/.test(key) ? 'meal' : /water|hydrat/.test(key) ? 'water' : 'trophy';

const RANKER_TITLE: Record<RankerTier, string> = { 'hold-throne': 'Hold the Throne', 'take-throne': 'Take the Throne', podium: 'Break into the Podium', climb: 'Climb the Ranks' };
const rankerGoal = (quest: NonNullable<RankerQuestView['current']>) => quest.tier === 'hold-throne' ? `Stay #1 and beat your ${formatPoints(quest.startPoints)} pts from last week.`
  : quest.tier === 'podium' ? `Finish the week in the top 3. You were #${quest.startRank}.`
  : `Finish the week at #${quest.targetRank} or higher. You were #${quest.startRank}.`;

/** This week's ranker quest: the goal, the live gap to the named rival, the time left and what failing costs. */
function RankerQuestCard({ quest }: { quest: RankerQuestView }) {
  const { current, live, last, penalty } = quest;
  const daysLeft = Math.max(0, Math.ceil((Date.parse(quest.endsAt) - Date.now()) / 86_400_000));
  const danger = !!current && !!live && !live.onTrack && daysLeft <= 1;
  const gap = live && live.rivalPoints !== undefined ? live.rivalPoints - live.points : null;
  return <section className={`ranker-card${danger ? ' is-danger' : ''}${!current && last?.outcome === 'won' ? ' is-won' : ''}`} aria-labelledby="ranker-title">
    <div className="ranker-head">
      <span className="ranker-icon" aria-hidden="true"><Icon name="crown" size={20}/></span>
      <div><small>Ranker quest{current ? ` · ${daysLeft === 0 ? 'ends today' : `${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left`}` : ''}</small><h3 id="ranker-title">{current ? RANKER_TITLE[current.tier] : last?.outcome === 'won' ? 'Crown defended' : 'Ranker quest failed'}</h3></div>
      {current && live && <span className={`ranker-status ${live.onTrack ? 'is-on' : 'is-off'}`}>{live.onTrack ? 'On track' : 'Behind'}</span>}
    </div>
    {current && <p className="ranker-goal">{rankerGoal(current)}</p>}
    {current && live && <p className="ranker-live">You are <b>#{live.rank}</b> with <b>{formatPoints(live.points)} pts</b>{live.rivalName && gap !== null ? <>. {live.rivalName} (#{live.rivalRank}) is {gap > 0 ? <><b>{formatPoints(gap)} pts ahead</b> of you</> : gap < 0 ? <><b>{formatPoints(-gap)} pts behind</b> you</> : 'level with you'}.</> : '.'}</p>}
    {!current && last?.outcome === 'won' && <p className="ranker-goal">You completed last week&apos;s quest. Finish near the top again to get a new one.</p>}
    {penalty && <p className="ranker-penalty" role="note"><Icon name="warning" size={16}/>You lost last week&apos;s quest: −{formatPoints(penalty.points)} pts on this week&apos;s board, and your row shows Fallen until Monday.</p>}
    {current && <p className="ranker-stakes">If you fail: −15% of this week&apos;s points (max 250) on next week&apos;s board, and your crown streak resets.</p>}
    <div className="ranker-foot"><span><Icon name="crown" size={14}/>{quest.completions} completed</span><span><Icon name="fire" size={14}/>{quest.streak} in a row</span></div>
  </section>;
}

/** Where an unfinished mission is done: training and records in Coach, meals and water in Scan. */
const missionDestination = (key: string): { path: string; label: string } | null => /workout|train|plan|record|best|pr\b/.test(key) ? { path: '/coach', label: 'Coach' } : /meal|protein|water|hydrat/.test(key) ? { path: '/scan', label: 'Scan' } : null;

function QuestList({ id, title, note, items, empty, onGo }: { id: string; title: string; note: string; items: DailyMission[]; empty: string; onGo: (path: string) => void }) {
  return <section id={`quests-${id}`} className="quest-v2-missions" aria-labelledby={`quest-v2-${id}-title`}>
    <div className="quest-v2-section-heading quest-v2-heading-stacked"><h3 id={`quest-v2-${id}-title`}>{title}</h3><span>{note}</span></div>
    {items.length ? <div className="quest-v2-mission-list">{items.map(mission => {
      const go = mission.complete ? null : missionDestination(mission.key);
      const Row = go ? 'button' : 'div';
      return <Row key={mission.key} {...(go ? { type: 'button' as const, onClick: () => onGo(go.path) } : {})} className={`quest-v2-mission ${mission.complete ? 'complete' : ''}${mission.bonus ? ' bonus' : ''}${go ? ' is-actionable' : ''}`} aria-label={`${mission.title}, ${mission.progress} of ${mission.target}${mission.bonus ? ', optional' : ''}${mission.points > 0 ? `, ${mission.points} points` : ''}${go ? `. Opens ${go.label}` : ''}`}>
      <span className="quest-v2-mission-icon"><Icon name={mission.complete ? 'check' : questIcon(mission.key)} size={17}/></span>
      <span className="quest-v2-mission-main"><strong>{mission.title}</strong>{mission.reason && <small className="quest-v2-mission-reason">{mission.reason}</small>}<span className="quest-v2-mission-progress"><i><b style={{ width: `${Math.min(mission.progress / mission.target * 100, 100)}%` }}/></i><small>{mission.progress}/{mission.target}</small></span></span>
      {mission.points > 0 && <strong className="quest-v2-mission-points">+{mission.points}<small> pts</small></strong>}
      {go && <Icon name="chevron-right" size={16}/>}
    </Row>; })}</div> : <p className="quest-v2-empty">{empty}</p>}
  </section>;
}

/** The badge vault: a showcase of your rarest crest, rarity totals, filters, and one section per category. */
function BadgeVault({ badges, onBack }: { badges: ActivityBadge[]; onBack: () => void }) {
  const [filter, setFilter] = useState<'all' | 'earned' | 'locked'>('all');
  const [open, setOpen] = useState<ActivityBadge | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (open && !dialog.current?.open) dialog.current?.showModal(); }, [open]);
  const earned = badges.filter(badge => badge.earned);
  const rank = (badge: ActivityBadge) => TIER_ORDER.indexOf(badgeMeta(badge.id).tier);
  const showcase = [...earned].sort((a, b) => rank(a) - rank(b))[0];
  const percent = badges.length ? Math.round(earned.length / badges.length * 100) : 0;
  const visible = (badge: ActivityBadge) => filter === 'all' || (filter === 'earned' ? badge.earned : !badge.earned);
  const meta = open ? badgeMeta(open.id) : null;
  const category = meta ? BADGE_CATEGORIES.find(item => item.id === meta.category) : null;
  return <section className="quest-section badge-collection bc" aria-label="Badge vault">
    <header className="leaderboard-header pq-page-heading"><button className="coach-back" type="button" onClick={onBack} aria-label="Back to quests"><Icon name="arrow" size={20}/></button><h2>Badge vault</h2></header>
    <div className="leaderboard-scroll badge-collection-scroll bc-scroll">
      <section className="bc-hero" aria-label="Collection summary">
        <div className="bc-hero-crest">{showcase ? <BadgeCrest id={showcase.id} earned size={104}/> : <BadgeCrest id="first-workout" earned={false} size={104}/>}</div>
        <div className="bc-hero-copy">
          <small>{showcase ? `Rarest crest · ${TIER_LABEL[badgeMeta(showcase.id).tier]}` : 'Your vault is waiting'}</small>
          <h3>{showcase?.title ?? 'Earn your first crest'}</h3>
          <div className="bc-hero-bar" role="progressbar" aria-label="Badges earned" aria-valuemin={0} aria-valuemax={badges.length} aria-valuenow={earned.length}><span style={{ width: `${percent}%` }}/></div>
          <p><strong>{earned.length}</strong> of {badges.length} crests · {percent}%</p>
        </div>
      </section>
      <div className="bc-rarity" aria-label="Earned by rarity">{TIER_ORDER.map(tier => <span key={tier} className={`bc-rarity-${tier}`}><i aria-hidden="true"/>{earned.filter(badge => badgeMeta(badge.id).tier === tier).length} {TIER_LABEL[tier]}</span>)}</div>
      <div className="bc-filters" role="group" aria-label="Filter badges">{(['all', 'earned', 'locked'] as const).map(key => <button type="button" key={key} aria-pressed={filter === key} className={filter === key ? 'active' : ''} onClick={() => setFilter(key)}>{key === 'all' ? 'All' : key === 'earned' ? 'Earned' : 'Locked'}</button>)}</div>
      {BADGE_CATEGORIES.map(group => {
        const all = badges.filter(badge => badgeMeta(badge.id).category === group.id);
        const entries = all.filter(visible);
        if (!entries.length) return null;
        const got = all.filter(badge => badge.earned).length;
        return <section key={group.id} className={`bc-category bc-category-${group.id}`} style={{ '--bc-hue': group.hue } as CSSProperties} aria-labelledby={`bc-${group.id}`}>
          <header><span className="bc-category-icon" aria-hidden="true"><Icon name={group.glyph} size={18}/></span><div><h3 id={`bc-${group.id}`}>{group.name}</h3><p>{group.tagline}</p></div><strong>{got}<small>/{all.length}</small></strong></header>
          <div className="bc-category-bar" aria-hidden="true"><span style={{ width: `${all.length ? got / all.length * 100 : 0}%` }}/></div>
          <div className="bc-grid">{entries.map(badge => { const tier = badgeMeta(badge.id).tier; return <button type="button" key={badge.id} className={`bc-tile ${badge.earned ? 'earned' : 'locked'} tier-${tier}`} onClick={() => setOpen(badge)} aria-label={`${badge.title}, ${TIER_LABEL[tier]}, ${badge.earned ? 'earned' : badge.available === false ? 'unavailable' : 'locked'}`}>
            <span className="bc-tile-crest"><BadgeCrest id={badge.id} earned={badge.earned} size={64}/>{!badge.earned && <span className="bc-lock" aria-hidden="true"><Icon name="lock" size={11}/></span>}</span>
            <strong>{badge.title}</strong>
            <small className={`bc-tier bc-tier-${tier}`}>{TIER_LABEL[tier]}</small>
            {!badge.earned && badge.progress && badge.available !== false && <span className="bc-mini-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, badge.progress.current / badge.progress.target * 100)}%` }}/></span>}
          </button>; })}</div>
        </section>;
      })}
      {!badges.length && <p className="badge-collection-empty">No badges are available right now.</p>}
    </div>
    {open && meta && <dialog ref={dialog} className="bc-detail" aria-labelledby="bc-detail-title" onClose={() => setOpen(null)} style={{ '--bc-hue': category?.hue } as CSSProperties}>
      <button type="button" className="bc-detail-x" onClick={() => dialog.current?.close()} aria-label="Close badge details"><Icon name="close" size={18}/></button>
      <div className="bc-detail-crest"><BadgeCrest id={open.id} earned={open.earned} size={148}/></div>
      <div className="bc-detail-tags"><span>{category?.name}</span><span className={`bc-tier bc-tier-${meta.tier}`}>{TIER_LABEL[meta.tier]}</span></div>
      <h3 id="bc-detail-title">{open.title}</h3>
      <p>{open.description || (open.earned ? 'Achievement earned.' : 'Keep going to unlock this crest.')}</p>
      {open.progress && open.available !== false && !open.earned && <><div className="bc-detail-bar" role="progressbar" aria-label={`${open.title} progress`} aria-valuemin={0} aria-valuemax={open.progress.target} aria-valuenow={Math.min(open.progress.current, open.progress.target)}><span style={{ width: `${Math.min(100, open.progress.current / open.progress.target * 100)}%` }}/></div><small>{open.progress.current.toLocaleString('en-US')} / {open.progress.target.toLocaleString('en-US')} {open.progress.unit}</small></>}
      {open.progressText && <small>{open.progressText}</small>}
      <div className="bc-detail-status">{open.earned ? <><Icon name="check-circle" size={16}/> Earned</> : open.available === false ? 'Not available yet' : <><Icon name="lock" size={14}/> Locked</>}</div>
      {open.earned && open.available !== false && <button type="button" className="bc-detail-share" onClick={() => { const badge = open; dialog.current?.close(); openBadgeCard(badge); }}><Icon name="share" size={17}/> Share this crest</button>}
    </dialog>}
    <BottomNav/>
  </section>;
}

// Each personal quest slot keeps its label for good: a finished quest is replaced in the same slot, so Quest 2 stays Quest 2.
const QUEST_NUMBER: Record<string, number> = { record: 1, routine: 2, volume: 3 };
const questLabel = (slot: string | undefined, index = 0) => `Quest ${slot && QUEST_NUMBER[slot] ? QUEST_NUMBER[slot] : index + 1}`;
const personalIcon = (key: string) => ({ record: 'trophy', routine: 'dumbbell', volume: 'chart-bars' } as Record<string, string>)[key] ?? 'target';

function PersonalQuestCard({ quest, index }: { quest: DailyMission; index: number }) {
  const share = Math.min(1, quest.progress / Math.max(1, quest.target));
  return <li className={quest.complete ? 'done' : ''} aria-label={`${questLabel(quest.key, index)}: ${quest.title}, ${quest.progress} of ${quest.target}`}>
    <span className="pq-ring" aria-hidden="true"><svg className="pq-ring-svg" viewBox="0 0 44 44"><circle cx="22" cy="22" r="18" className="pq-ring-track"/><circle cx="22" cy="22" r="18" className="pq-ring-fill" strokeDasharray={`${(share * 113.1).toFixed(1)} 113.1`}/></svg><Icon name={quest.complete ? 'check' : personalIcon(quest.key)} size={17}/></span>
    <div><span className="pq-level">{questLabel(quest.key, index)}{(quest.level ?? 1) > 1 ? <i> · Level {quest.level}</i> : null}</span><strong>{quest.title}</strong>{quest.reason && <small>{quest.reason}</small>}<em>{quest.target > 1 ? `${quest.progress.toLocaleString('en-US')} / ${quest.target.toLocaleString('en-US')}` : quest.progress ? 'Done' : 'Not yet'}</em></div>
    <span className="pq-xp">+{quest.points}<small>XP</small></span>
  </li>;
}

/** View all: the three current personal quests and every finished one (latest 100 kept), newest first. */
function PersonalQuestsPage({ quests, log, completed, onBack }: { quests: DailyMission[] | undefined; log: QuestLogEntry[]; completed: number; onBack: () => void }) {
  const list = quests ?? [];
  const earned = log.reduce((sum, entry) => sum + entry.points, 0);
  return <section className="quest-section badge-collection pq-all" aria-label="All personal quests">
    <header className="leaderboard-header pq-page-heading"><button className="coach-back" type="button" onClick={onBack} aria-label="Back to quests"><Icon name="arrow" size={20}/></button><h2>Personal quests</h2></header>
    <div className="leaderboard-scroll badge-collection-scroll">
      <section className="pq-all-summary" aria-label="Personal quest summary">
        <div><strong>{completed}</strong><small>Finished</small></div><div><strong>{list.length}</strong><small>In progress</small></div><div><strong>+{earned.toLocaleString('en-US')}</strong><small>XP earned</small></div>
      </section>
      <section className="pq-journal" aria-labelledby="pq-all-current"><header><span className="pq-journal-sigil" aria-hidden="true"><Icon name="target" size={20}/></span><div><h3 id="pq-all-current">In progress</h3><p>Finish one and the next, a little harder, takes its place</p></div></header>
        {list.length ? <ul>{list.map((quest, index) => <PersonalQuestCard key={quest.key} quest={quest} index={index}/>)}</ul> : <p className="pq-journal-empty">{quests ? 'Complete your profile to unlock personal quests.' : 'Personal quests appear after your account syncs. Connect to the internet and sign in.'}</p>}
      </section>
      <section className="pq-journal" aria-labelledby="pq-all-finished"><header><span className="pq-journal-sigil" aria-hidden="true"><Icon name="check" size={20}/></span><div><h3 id="pq-all-finished">Finished</h3><p>{log.length ? `Newest first${completed > log.length ? ` · latest ${log.length} of ${completed}` : ''}` : 'Your finished quests will be listed here'}</p></div></header>
        {log.length ? <ul className="pq-all-history">{log.map(entry => <li key={entry.completedAt + entry.title}>
          <span className="pq-ring" aria-hidden="true"><Icon name="check" size={16}/></span>
          <div><span className="pq-level">{entry.slot ? questLabel(entry.slot) : 'Personal quest'}{(entry.level ?? 1) > 1 ? <i> · Level {entry.level}</i> : null}</span><strong>{entry.title}</strong><small>Finished {new Date(entry.completedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</small></div>
          <span className="pq-xp">+{entry.points}<small>XP</small></span>
        </li>)}</ul> : <p className="pq-journal-empty">No finished quests yet. Beat one of your current quests to start your record.</p>}
      </section>
    </div>
    <BottomNav/>
  </section>;
}

/** Personal quests look and read differently from the shared lists: a violet journal with rings and a "why it's yours" line. */
function PersonalJournal({ quests, log, onViewAll, onTrain }: { quests: DailyMission[] | undefined; log: QuestLogEntry[]; onViewAll: () => void; onTrain: () => void }) {
  const list = quests ?? [];
  return <section id="quests-personal" className="pq-journal" aria-labelledby="pq-journal-title">
    <header>
      <span className="pq-journal-sigil" aria-hidden="true"><Icon name="user" size={20}/></span>
      <div><h3 id="pq-journal-title">Personal quests</h3><p>Built from your own training · each win unlocks the next</p></div>
      <button type="button" className="pq-view-all" onClick={onViewAll}>View all <Icon name="chevron-right" size={14}/></button>
    </header>
    {list.length ? <><ul>{list.map((quest, index) => <PersonalQuestCard key={quest.key} quest={quest} index={index}/>)}</ul>
      {list.some(quest => !quest.complete) && <button type="button" className="pq-train" onClick={onTrain}><Icon name="play" size={15}/>Train now to progress these</button>}</> : <p className="pq-journal-empty">{quests ? 'Complete your profile to unlock personal quests.' : 'Personal quests appear after your account syncs. Connect to the internet and sign in.'}</p>}
    {log.length > 0 && <div className="pq-log" aria-label="Recently completed personal quests"><h4>Recently completed</h4><ul>{log.slice(0, 3).map(entry => <li key={entry.completedAt + entry.title}><Icon name="check" size={13}/><span>{entry.title}</span><b>+{entry.points}</b></li>)}</ul></div>}
    <footer><Icon name="medal" size={14}/><span>Beat a quest and the next one unlocks, a little harder. Complete 3 to forge your <b>Self-Made</b> crest.</span></footer>
  </section>;
}
