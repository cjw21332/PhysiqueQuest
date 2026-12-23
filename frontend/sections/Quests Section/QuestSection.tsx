'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '../Home/icons';
import BottomNav from '../Home/BottomNav';
import TabHeader from '../../components/TabHeader';
import PageBar from '../../components/PageBar';
import Sheet from '../../components/Sheet';
import type { Profile } from '../Home/types';
import { useActivity, type ActivityBadge, type DailyMission, type QuestLogEntry, type RankerQuestView, type RankerTier } from '../../hooks/useActivity';
import { useLeaderboard } from '../../hooks/useLeaderboard';
import { useLeaderboardPhotos } from '../../hooks/useLeaderboardPhotos';
import { useSettings } from '../../hooks/useSettings';
import { api, type LeaderboardEntryRecord, type LeaderboardPeriod, type StrengthLeaderboardRecord, type StrengthStanding } from '../../lib/api';
import { useScreenRoute } from '../../hooks/useScreenRoute';
import { formatLocalDate } from '../../lib/localDate.mjs';
import './quests.css';
import StrengthFilters from './StrengthFilters';
import { buildBadgeCollection } from './badgeProgress';
import BadgeCrest from './BadgeCrest';
import { BADGE_CATEGORIES, TIER_LABEL, TIER_ORDER, badgeMeta } from './badgeCatalog';
import type { LeaderboardRecord, WorkoutSessionRecord, WorkoutSummary } from '../../lib/api';

type Screen = 'quests' | 'leaderboard' | 'badges' | 'personal';
const badgeRank = (badge: ActivityBadge) => TIER_ORDER.indexOf(badgeMeta(badge.id).tier);
const badgeShare = (badge: ActivityBadge) => badge.progress ? Math.min(1, badge.progress.current / badge.progress.target) : 0;
const badgeCount = ({ progress }: ActivityBadge) => !progress ? '' : progress.unit.startsWith('%') ? `${Math.min(progress.current, progress.target)}${progress.unit}` : `${Math.min(progress.current, progress.target).toLocaleString('en-US')} of ${progress.target.toLocaleString('en-US')}${progress.target > 1 ? ` ${progress.unit}` : ''}`;

/** Opens the share image for an earned badge. */
function shareBadge(badge: ActivityBadge) {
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

const movementLabel = (movement: number) => `${movement > 0 ? 'Up' : 'Down'} ${Math.abs(movement)} ${Math.abs(movement) === 1 ? 'place' : 'places'} since last period`;

type RankRow = { id: string; name: string; rank: number; value: string; sub?: string; movement?: LeaderboardEntryRecord['movement']; isYou?: boolean; photo?: string; fallen?: boolean };
const FallenTag = () => <em className="qx-tag is-fallen" title="Lost last week's ranker quest">Fallen</em>;

// Profile photo when the member has one; otherwise initials.
function Avatar({ name, photo }: { name: string; photo?: string }) {
  return <span className="qx-avatar" aria-hidden="true">{photo ? <img src={photo} alt="" decoding="async"/> : getInitials(name) || '?'}</span>;
}

// Only a real change is worth a mark.
function MovementChip({ movement }: { movement: LeaderboardEntryRecord['movement'] | undefined }) {
  if (typeof movement !== 'number' || movement === 0) return null;
  return <span className={`qx-move is-${movement > 0 ? 'up' : 'down'}`} role="img" aria-label={movementLabel(movement)}><Icon name={movement > 0 ? 'arrow-up' : 'arrow-down'} size={14}/>{Math.abs(movement)}</span>;
}

function Podium({ label, rows }: { label: string; rows: RankRow[] }) {
  const order = [rows[1], rows[0], rows[2]].filter((row): row is RankRow => Boolean(row));
  return <section className="qx-podium k-block" aria-label={label}>
    {order.map(row => <div className={`qx-place is-rank-${row.rank}${row.isYou ? ' is-you' : ''}`} key={row.id}>
      {row.rank === 1 && <span className="qx-crown"><Icon name="crown" size={22}/></span>}
      <Avatar name={row.name} photo={row.photo}/>
      <strong>{row.isYou ? 'You' : row.name}{row.fallen && <FallenTag/>}</strong>
      <small>{row.value}</small>
      <span className="qx-step">{row.rank}</span>
    </div>)}
  </section>;
}

/** Three or more ranked people get a podium above the list; fewer are simply listed. Members without a score are counted, not ranked. */
function Rankings({ label, rows, unranked, reason }: { label: string; rows: RankRow[]; unranked: number; reason: string }) {
  const podium = rows.length >= 3, rest = podium ? rows.slice(3) : rows;
  return <>
    {podium && <Podium label={`${label}: top three`} rows={rows}/>}
    {rest.length > 0 && <div className="k-group k-block" role="list" aria-label={label}>
      {rest.map(row => <div className={`k-row qx-rank-row${row.isYou ? ' is-you' : ''}`} role="listitem" key={row.id}>
        <span className="qx-rank">{row.rank}</span>
        <Avatar name={row.name} photo={row.photo}/>
        <span className="k-grow"><strong><span className="qx-name">{row.isYou ? 'You' : row.name}</span>{row.fallen && <FallenTag/>}</strong>{row.sub && <small>{row.sub}</small>}</span>
        <MovementChip movement={row.movement}/>
        <span className="qx-value">{row.value}</span>
      </div>)}
    </div>}
    {unranked > 0 && <p className="k-note qx-note">{unranked} {unranked === 1 ? 'member has' : 'members have'} {reason}.</p>}
  </>;
}

function RankSkeleton() {
  return <div className="qx-skeleton k-block" role="status" aria-label="Loading rankings…">
    {[0, 1, 2, 3].map(i => <i key={i} className="k-skel"/>)}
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
  // Weeks start on Monday, matching Coach and Scan.
  weekStart.setDate(weekStart.getDate() - (weekStart.getDay() + 6) % 7 - weekOffset * 7);
  const createdDate = activity.accountCreatedAt ? new Date(activity.accountCreatedAt) : null;
  const accountDay = createdDate && Number.isFinite(createdDate.getTime()) ? formatLocalDate(createdDate) : null;
  const firstSunday = accountDay ? new Date(`${accountDay}T12:00:00`) : null;
  if (firstSunday) firstSunday.setDate(firstSunday.getDate() - (firstSunday.getDay() + 6) % 7);
  const canPrevious = firstSunday !== null && formatLocalDate(weekStart) > formatLocalDate(firstSunday);
  const activeDates = new Set(activity.activityDates ?? []);
  const weekDates = Array.from({ length: 7 }, (_, index) => { const date = new Date(weekStart); date.setDate(date.getDate() + index); return date; });
  const [from, to] = [weekDates[0], weekDates[6]].map(date => date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
  const weekLabel = weekOffset === 0 ? 'This week' : `${from} to ${weekDates[0].getMonth() === weekDates[6].getMonth() ? weekDates[6].getDate() : to}`;

  if (loading) return <section className="k-screen"><div className="k-scroll"><div className="k-page"><TabHeader title="Quests"/><div className="qx-skeleton" role="status" aria-label="Loading quests" aria-busy="true">{[0, 1, 2].map(i => <i key={i} className="k-skel" aria-hidden="true"/>)}</div></div></div><BottomNav /></section>;
  if (error) return <section className="k-screen"><div className="k-scroll"><div className="k-page"><TabHeader title="Quests"/><div className="k-empty" role="alert"><h2>Could not load quests</h2><p>{error}</p><button type="button" className="pq-button qx-retry" onClick={() => void refresh()}>Try again</button></div></div></div><BottomNav /></section>;

  if (screen === 'badges') return <BadgeVault badges={badges} onBack={() => setScreen('quests')}/>;
  if (screen === 'personal') return <PersonalQuestsPage quests={personalQuests} log={personalQuestLog} completed={activity?.personalQuestsCompleted ?? personalQuestLog.length} onBack={() => setScreen('quests')}/>;

  if (screen === 'leaderboard') {
    const strengthValue = (entry: StrengthStanding) => measure === 'relative' ? `${entry.score.toFixed(2)}× BW` : `${entry.maxKg.toFixed(1)} kg`;
    // Display only: the server also numbers people with no points (used by ranker quests), which would put them on the podium.
    const entries = leaderboard?.entries ?? [], scored = entries.filter(entry => entry.points > 0);
    const questRows: RankRow[] = scored.map(entry => ({ id: entry.userId, name: entry.name, rank: entry.rank, value: `${formatPoints(entry.points)} pts`, movement: entry.movement, isYou: entry.isCurrentUser, photo: rowPhoto(entry.userId, entry.isCurrentUser), fallen: entry.fallen }));
    const strengthRows: RankRow[] = (strength?.entries ?? []).map(entry => ({ id: entry.userId, name: entry.name, rank: entry.rank, value: strengthValue(entry), sub: `${entry.loadKg} kg × ${entry.reps} reps`, isYou: entry.isCurrentUser, photo: rowPhoto(entry.userId, entry.isCurrentUser) }));
    const questSelf = leaderboard && settings.showLeaderboard && leaderboard.self.points > 0 ? leaderboard.self : null;
    const behind = ranking === 'quests' ? leaderboard?.context : undefined;
    const self = ranking === 'quests'
      ? questSelf && { rank: questSelf.rank, value: `${formatPoints(questSelf.points)} pts`, sub: activity.dayStreak > 0 ? `${activity.dayStreak}-day streak` : '', movement: questSelf.movement }
      : strength?.self && { rank: strength.self.rank, value: strengthValue(strength.self), sub: strength.hidden ? 'Hidden from others' : `${strength.self.loadKg} kg × ${strength.self.reps} reps`, movement: undefined };
    const noRank = ranking === 'strength' ? 'Log this lift to get ranked.' : !settings.showLeaderboard ? 'Your ranking is hidden.' : 'Complete a daily mission to get ranked.';
    const [waiting, failure] = ranking === 'quests' ? [leaderboardLoading, leaderboardError] : [strengthLoading, strengthError];
    const standing = waiting ? 'loading' : failure ? 'error' : 'ready';
    return <section className="k-screen" aria-label="Leaderboard">
      <div className="k-scroll"><div className="k-page">
        <PageBar title="Leaderboard" onBack={() => setScreen('quests')} backLabel="Back to quests"/>
        <div><div className="k-seg" role="group" aria-label="Leaderboard category">
          <button type="button" aria-pressed={ranking === 'quests'} onClick={() => setRanking('quests')}>Quests</button>
          <button type="button" aria-pressed={ranking === 'strength'} onClick={() => setRanking('strength')}>Strength</button>
        </div></div>

        {standing !== 'error' && <section className="k-group is-pad qx-you" aria-label="Your standing" aria-busy={standing === 'loading'}>
          <Avatar name={profile.name.trim() || 'You'} photo={profile.photo || undefined}/>
          <div className="k-grow">
            <span className="qx-muted">Your rank</span>
            <strong className={self ? 'k-figure' : 'qx-unranked'}>{self ? `#${self.rank}` : standing === 'loading' ? 'Loading…' : 'Not ranked yet'}</strong>
            <span className="qx-muted">{self ? [self.value, self.sub].filter(Boolean).join(' · ') : standing === 'ready' && noRank}</span>
          </div>
          <MovementChip movement={self?.movement}/>
          {behind && questSelf && behind.pointsBehind > 0 && <div className="qx-next">
            <p><b>{formatPoints(behind.pointsBehind)} pts</b> to pass {behind.previousName}</p>
            <span className="k-track" aria-hidden="true"><span style={{ width: `${Math.max(6, Math.min(100, questSelf.points / (questSelf.points + behind.pointsBehind) * 100))}%` }}/></span>
          </div>}
        </section>}

        {ranking === 'quests' ? <div className="k-enter" key="quests">
          <div className="k-chips qx-filters" role="tablist" aria-label="Leaderboard period">
            {periodLabels.map(option => <button key={option.key} type="button" role="tab" aria-selected={period === option.key} aria-pressed={period === option.key} className="k-chip" onClick={() => setPeriod(option.key)}>{option.label}</button>)}
          </div>
          {leaderboardLoading ? <RankSkeleton/> : leaderboardError ? <div className="k-empty" role="alert"><h3>Could not load rankings</h3><p>{leaderboardError}</p><button type="button" className="pq-button qx-retry" onClick={() => void refreshLeaderboard()}>Try again</button></div>
            : scored.length === 0 ? <div className="k-empty" role="status"><h3>Nobody has points yet</h3><p>The first daily mission takes the lead.</p></div>
            : <Rankings label="Quest rankings" rows={questRows} unranked={entries.length - scored.length} reason="no points yet"/>}
          {!settings.showLeaderboard && <p className="k-note qx-note" role="status">Turn on leaderboard visibility in Profile to appear here.</p>}
        </div> : <div className="k-enter" key="strength">
          <StrengthFilters exercises={strength?.exercises ?? []} selected={lift || strength?.exerciseId || ''} onSelect={setLift} loading={strengthLoading} error={Boolean(strengthError)}/>
          <div className="k-seg qx-measure" role="group" aria-label="Strength ranking method">
            <button type="button" aria-pressed={measure === 'heaviest'} onClick={() => setMeasure('heaviest')}><strong>Heaviest lift</strong><small>Est. one-rep max</small></button>
            <button type="button" aria-pressed={measure === 'relative'} onClick={() => setMeasure('relative')}><strong>Pound for pound</strong><small>1RM ÷ bodyweight</small></button>
          </div>
          {strengthLoading ? <RankSkeleton/> : strengthError ? <div className="k-empty" role="alert"><h3>Could not load strength rankings</h3><p>{strengthError}</p><button type="button" className="pq-button qx-retry" onClick={() => setStrengthRetry(value => value + 1)}>Try again</button></div>
            : !strength?.entries.length ? <div className="k-empty" role="status"><h3>No rankings yet</h3><p>{measure === 'relative' ? 'This needs a saved bodyweight and a logged lift.' : 'Log a set with weight to join.'}</p></div>
            : <Rankings label="Strength rankings" rows={strengthRows} unranked={strength.participants?.length ?? 0} reason={measure === 'relative' ? 'no lift or bodyweight for this' : 'no lift for this yet'}/>}
          <p className="k-note qx-note">Self-reported sets up to 30 reps. Single reps use the logged weight; other sets use an estimated one-rep max.</p>
        </div>}
      </div></div>
      <BottomNav />
    </section>;
  }

  return <section className="k-screen" aria-label="Quests">
    <div className="k-scroll"><div className="k-page">
      <TabHeader title="Quests"><button className="k-text" type="button" onClick={() => setScreen('leaderboard')}>Leaderboard</button></TabHeader>
      <section className="k-dark qx-level" aria-label={`Level ${level}, ${activity.dayStreak} day streak`}>
        <div className="qx-level-top"><h3 className="k-figure"><small>Level</small> {level}</h3>{activity.dayStreak > 0 && <p className="qx-streak"><Icon name="fire" size={20}/><span><strong>{activity.dayStreak}</strong>-day streak</span></p>}</div>
        <div className="k-track"><span style={{ width: `${expProgress}%` }} role="progressbar" aria-label="Level progress" aria-valuenow={expProgress} aria-valuemin={0} aria-valuemax={100}/></div>
        <p>{Math.max(0, nextLevelExp - currentExp)} XP to level {level + 1}</p>
      </section>
      <div className="qx-week">
        <div className="qx-week-head"><button type="button" className="k-icon" aria-label="Previous week" disabled={!canPrevious} onClick={() => setWeekOffset(value => value + 1)}><Icon name="chevron-left" size={20}/></button><strong aria-live="polite">{weekLabel}</strong><button type="button" className="k-icon" aria-label="Next week" disabled={weekOffset === 0} onClick={() => setWeekOffset(value => Math.max(0, value - 1))}><Icon name="chevron-right" size={20}/></button></div>
        {accountDay && activity.activityDates ? <div className="qx-days" aria-label="Weekly activity">
          {weekDates.map((date, index) => { const day = formatLocalDate(date); const available = day >= accountDay && day <= today; const active = available && activeDates.has(day); return <div className="qx-day" key={day} aria-label={`${date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}: ${!available ? day > today ? 'future' : 'before account creation' : active ? 'activity recorded' : 'no activity'}`}><small>{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][index]}</small><span className={`${active ? 'is-active' : ''} ${!available ? 'is-unavailable' : ''}`}>{active && <Icon name="fire" size={16}/>}</span><small>{date.getDate()}</small></div>; })}
        </div> : <p className="k-note" role="status">Streak history is unavailable. Refresh to try again.</p>}
      </div>
      {rankerQuest && <RankerQuestCard quest={rankerQuest}/>}
      <QuestList id="missions" title="Daily missions" note="Resets daily" items={dailyMissions} empty="No daily missions are available." onGo={path => router.push(path)}/>
      <PersonalJournal quests={personalQuests} completed={activity.personalQuestsCompleted ?? personalQuestLog.length} onViewAll={() => setScreen('personal')} onTrain={() => router.push('/coach')}/>
      <QuestList id="weekly" title="Weekly challenges" note="Resets Monday" items={weeklyChallenges} empty="No weekly challenges are available." onGo={path => router.push(path)}/>
      <BadgeShelf badges={badges} onAll={() => setScreen('badges')}/>
    </div></div>
    <BottomNav />
  </section>;
}

const RANKER_TITLE: Record<RankerTier, string> = { 'hold-throne': 'Hold the throne', 'take-throne': 'Take the throne', podium: 'Break into the podium', climb: 'Climb the ranks' };
const rankerGoal = (quest: NonNullable<RankerQuestView['current']>) => quest.tier === 'hold-throne' ? `Stay #1 and beat your ${formatPoints(quest.startPoints)} pts from last week.`
  : quest.tier === 'podium' ? 'Finish the week in the top 3.'
  : `Finish the week at #${quest.targetRank} or higher.`;

/** This week's ranker quest: the goal, the live gap to the named rival, the time left and what failing costs. */
function RankerQuestCard({ quest }: { quest: RankerQuestView }) {
  const { current, live, last, penalty } = quest;
  const daysLeft = Math.max(0, Math.ceil((Date.parse(quest.endsAt) - Date.now()) / 86_400_000));
  const danger = !!current && !!live && !live.onTrack && daysLeft <= 1;
  const gap = live && live.rivalPoints !== undefined ? live.rivalPoints - live.points : null;
  return <section className="k-group is-pad k-block qx-ranker" aria-labelledby="ranker-title">
    <div className="k-head">
      <h3 id="ranker-title">{current ? RANKER_TITLE[current.tier] : last?.outcome === 'won' ? 'Crown defended' : 'Ranker quest failed'}</h3>
      {current && live && <span className={`qx-status${live.onTrack ? ' is-done' : ' is-behind'}`}><Icon name={live.onTrack ? 'check' : 'warning'} size={14}/>{live.onTrack ? 'On track' : 'Behind'}</span>}
    </div>
    {current && <p className={`qx-muted${danger ? ' is-danger' : ''}`}>{daysLeft === 0 ? 'Ends today' : `${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left`}</p>}
    {current && <p>{rankerGoal(current)}</p>}
    {current && live && <p>You are <b>#{live.rank}</b> with <b>{formatPoints(live.points)} pts</b>{live.rivalName && gap !== null ? <>. {live.rivalName} (#{live.rivalRank}) is {gap > 0 ? <><b>{formatPoints(gap)} pts ahead</b> of you</> : gap < 0 ? <><b>{formatPoints(-gap)} pts behind</b> you</> : 'level with you'}.</> : '.'}</p>}
    {!current && last?.outcome === 'won' && <p>You completed last week&apos;s quest. Finish near the top again to get a new one.</p>}
    {penalty && <p className="k-notice is-danger" role="note">You lost last week&apos;s quest: −{formatPoints(penalty.points)} pts on this week&apos;s board, and your row shows Fallen until Monday.</p>}
    {current && <p className="qx-muted">Miss it and next week starts 15% of this week&apos;s points down (250 at most), and your crown streak resets.</p>}
    {(quest.completions > 0 || quest.streak > 0) && <p className="qx-muted">{quest.completions > 0 && <span>{quest.completions} completed</span>}{quest.completions > 0 && quest.streak > 0 && ' · '}{quest.streak > 0 && <span>{quest.streak} in a row</span>}</p>}
  </section>;
}

/** Where an unfinished mission is done: training and records in Coach, meals and water in Scan. */
const missionDestination = (key: string): { path: string; label: string } | null => /workout|train|plan|record|best|pr\b/.test(key) ? { path: '/coach', label: 'Coach' } : /meal|protein|water|hydrat/.test(key) ? { path: '/scan', label: 'Scan' } : null;

/** One quest, whichever list it is in: a tick when done, how far along it is, what it is worth. Tapping an open one goes where it is done. */
function QuestRow({ mission, worth, onGo, goLabel }: { mission: DailyMission; worth: string; onGo?: () => void; goLabel?: string }) {
  const { title, progress, target, complete, bonus, reason, points } = mission, open = !complete && onGo, Row = open ? 'button' : 'div';
  return <Row {...(open ? { type: 'button' as const, onClick: onGo } : {})} className={`k-row qx-mission${complete ? ' is-complete' : ''}`} aria-label={`${title}, ${progress} of ${target}${bonus ? ', optional' : ''}${points > 0 ? `, ${points} ${worth}` : ''}${open ? `. Opens ${goLabel}` : ''}`}>
    <span className={`qx-tick${complete ? ' is-done' : ''}`} aria-hidden="true">{complete && <Icon name="check" size={14}/>}</span>
    <span className="k-grow">
      <strong>{title}</strong>
      {reason && !/^Starting target/.test(reason) && <small>{reason}</small>}
      {target > 1 && !complete && <span className="k-track" aria-hidden="true"><span style={{ width: `${Math.min(progress / target * 100, 100)}%` }}/></span>}
      <small className="qx-facts">{[complete ? 'Done' : target > 1 ? `${progress.toLocaleString('en-US')} of ${target.toLocaleString('en-US')}` : '', bonus && 'Optional', points > 0 && `${points} ${worth}`].filter(Boolean).join(' · ')}</small>
    </span>
    {open && <Icon name="chevron-right" size={20}/>}
  </Row>;
}

function QuestList({ id, title, note, items, empty, onGo }: { id: 'missions' | 'weekly'; title: string; note: string; items: DailyMission[]; empty: string; onGo: (path: string) => void }) {
  return <section className="k-block" aria-labelledby={`quest-v2-${id}-title`}>
    <div className="k-head"><h3 id={`quest-v2-${id}-title`}>{title}</h3><span>{note}</span></div>
    {items.length ? <div className="k-group">{items.map(mission => { const go = missionDestination(mission.key); return <QuestRow key={mission.key} mission={mission} worth="pts" onGo={go ? () => onGo(go.path) : undefined} goLabel={go?.label}/>; })}</div> : <p className="k-empty">{empty}</p>}
  </section>;
}

/** On Quests: the rarest badges so far, then the two closest to being earned. */
function BadgeShelf({ badges, onAll }: { badges: ActivityBadge[]; onAll: () => void }) {
  const earned = badges.filter(badge => badge.earned).sort((a, b) => badgeRank(a) - badgeRank(b)), next = badges.filter(badge => !badge.earned && badge.available !== false && badge.progress).sort((a, b) => badgeShare(b) - badgeShare(a)).slice(0, 2);
  return <section className="k-block" aria-labelledby="quest-v2-badges-title">
    <div className="k-head"><h3 id="quest-v2-badges-title">Badges</h3><button type="button" className="k-text" onClick={onAll}>All badges</button></div>
    <p className="k-note">{earned.length} of {badges.length} earned</p>
    {earned.length > 0 && <div className="qx-shelf">{earned.slice(0, 4).map(badge => <button type="button" key={badge.id} aria-label={`${badge.title}, earned. Share`} onClick={() => shareBadge(badge)}><BadgeCrest id={badge.id} earned size={84}/></button>)}</div>}
    {next.length > 0 && <div className="k-group">{next.map(badge => <button type="button" className="k-row qx-next-badge" key={badge.id} onClick={onAll} aria-label={`Next: ${badge.title}, ${badgeCount(badge)}`}>
      <BadgeCrest id={badge.id} earned={false} size={56}/>
      <span className="k-grow"><strong>{badge.title}</strong><span className="k-track" aria-hidden="true"><span style={{ width: `${badgeShare(badge) * 100}%` }}/></span><small>{badgeCount(badge)}</small></span>
    </button>)}</div>}
  </section>;
}

/** Every badge by family: earned ones in enamel, the rest pressed blank into the page. */
function BadgeVault({ badges, onBack }: { badges: ActivityBadge[]; onBack: () => void }) {
  const [filter, setFilter] = useState<'all' | 'earned' | 'locked'>('all');
  const [open, setOpen] = useState<ActivityBadge | null>(null);
  const earned = badges.filter(badge => badge.earned), showcase = [...earned].sort((a, b) => badgeRank(a) - badgeRank(b))[0];
  const visible = (badge: ActivityBadge) => filter === 'all' || (filter === 'earned') === badge.earned;
  const meta = open ? badgeMeta(open.id) : null;
  return <section className="k-screen" aria-label="Badges">
    <div className="k-scroll"><div className="k-page is-wide">
      <PageBar title="Badges" onBack={onBack} backLabel="Back to quests"/>
      <section className="qx-hero" aria-label="Collection">
        <div className="k-grow">
          <p className="k-figure">{earned.length}<small>of {badges.length}</small></p>
          <div className="k-track" role="progressbar" aria-label="Badges earned" aria-valuemin={0} aria-valuemax={badges.length} aria-valuenow={earned.length}><span style={{ width: `${badges.length ? earned.length / badges.length * 100 : 0}%` }}/></div>
          {earned.length > 0 && <p className="qx-muted">{TIER_ORDER.map(tier => ({ tier, count: earned.filter(badge => badgeMeta(badge.id).tier === tier).length })).filter(row => row.count > 0).map(row => `${row.count} ${TIER_LABEL[row.tier].toLowerCase()}`).join(', ')}</p>}
        </div>
        <BadgeCrest id={showcase?.id ?? 'first-workout'} earned={Boolean(showcase)} size={132}/>
      </section>
      <div className="qx-filter"><div className="k-seg" role="group" aria-label="Filter badges">{(['all', 'earned', 'locked'] as const).map(key => <button type="button" key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>{key === 'all' ? 'All' : key === 'earned' ? 'Earned' : 'Locked'}</button>)}</div></div>
      {BADGE_CATEGORIES.map(group => {
        const all = badges.filter(badge => badgeMeta(badge.id).category === group.id), entries = all.filter(visible);
        if (!entries.length) return null;
        return <section key={group.id} className="k-block" aria-labelledby={`bc-${group.id}`}>
          <div className="k-head"><h3 id={`bc-${group.id}`}>{group.name}</h3><span>{all.filter(badge => badge.earned).length} of {all.length}</span></div>
          <div className="qx-crests">{entries.map(badge => <button type="button" key={badge.id} className={`qx-crest ${badge.earned ? 'is-earned' : 'is-locked'}`} onClick={() => setOpen(badge)} aria-label={`${badge.title}, ${TIER_LABEL[badgeMeta(badge.id).tier]}, ${badge.earned ? 'earned' : badge.available === false ? 'unavailable' : `locked${badge.progress ? `, ${badgeCount(badge)}` : ''}`}`}>
            <BadgeCrest id={badge.id} earned={badge.earned} size={108}/>
            <strong>{badge.title}</strong>
            {!badge.earned && badge.available !== false && badgeShare(badge) > 0 && <span className="k-track" aria-hidden="true"><span style={{ width: `${badgeShare(badge) * 100}%` }}/></span>}
          </button>)}</div>
        </section>;
      })}
      {!badges.length && <p className="k-empty">No badges are available right now.</p>}
      {badges.length > 0 && !badges.some(visible) && <p className="k-empty">{filter === 'earned' ? 'No badges yet. Your first workout earns one.' : 'You have earned them all.'}</p>}
    </div></div>
    {open && meta && <Sheet title={open.title} onClose={() => setOpen(null)} footer={open.earned && open.available !== false ? <button type="button" className="pq-button is-primary" onClick={() => { const badge = open; setOpen(null); requestAnimationFrame(() => shareBadge(badge)); }}><Icon name="share" size={18}/> Share</button> : undefined}>
      <div className="qx-detail">
        <BadgeCrest id={open.id} earned={open.earned} size={224}/>
        <p>{open.earned ? meta.feat : open.description}</p>
        {!open.earned && open.available !== false && open.progress && open.progress.target > 1 && <><div className="k-track" role="progressbar" aria-label={`${open.title} progress`} aria-valuemin={0} aria-valuemax={open.progress.target} aria-valuenow={Math.min(open.progress.current, open.progress.target)}><span style={{ width: `${badgeShare(open) * 100}%` }}/></div><p className="qx-muted">{badgeCount(open)}</p></>}
        {open.progressText && !open.earned && <p className="qx-muted">{open.progressText}</p>}
        <p className="qx-muted">{TIER_LABEL[meta.tier]}, {open.earned ? 'earned' : open.available === false ? 'not available yet' : 'not earned yet'}</p>
      </div>
    </Sheet>}
    <BottomNav/>
  </section>;
}

// Each personal quest slot keeps its label for good: a finished quest is replaced in the same slot, so Quest 2 stays Quest 2.

/** View all: the three current personal quests and every finished one (latest 100 kept), newest first. */
function PersonalQuestsPage({ quests, log, completed, onBack }: { quests: DailyMission[] | undefined; log: QuestLogEntry[]; completed: number; onBack: () => void }) {
  const list = quests ?? [];
  const earned = log.reduce((sum, entry) => sum + entry.points, 0);
  return <section className="k-screen" aria-label="All personal quests">
    <div className="k-scroll"><div className="k-page">
      <PageBar title="Personal quests" onBack={onBack} backLabel="Back to quests"/>
      <section className="qx-totals" aria-label="Personal quest summary">
        <div><strong>{completed}</strong><small>Finished</small></div><div><strong>{earned.toLocaleString('en-US')}</strong><small>XP earned</small></div>
      </section>
      <section className="k-block" aria-labelledby="pq-all-current"><div className="k-head"><h3 id="pq-all-current">In progress</h3></div>
        {list.length ? <div className="k-group">{list.map(quest => <QuestRow key={quest.key} mission={quest} worth="XP"/>)}</div> : <p className="k-empty">{quests ? 'Complete your profile to unlock personal quests.' : 'Personal quests appear after your account syncs. Connect to the internet and sign in.'}</p>}
      </section>
      <section className="k-block" aria-labelledby="pq-all-finished"><div className="k-head"><h3 id="pq-all-finished">Finished</h3>{completed > log.length && log.length > 0 && <span>{`Latest ${log.length} of ${completed}`}</span>}</div>
        {log.length ? <ul className="k-group">{log.map(entry => <li className="k-row" key={entry.completedAt + entry.title}>
          <span className="k-grow"><strong>{entry.title}</strong><small>{[new Date(entry.completedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), `${entry.points} XP`].filter(Boolean).join(' · ')}</small></span>
        </li>)}</ul> : <p className="k-empty">No finished quests yet.</p>}
      </section>
    </div></div>
    <BottomNav/>
  </section>;
}

function PersonalJournal({ quests, completed, onViewAll, onTrain }: { quests: DailyMission[] | undefined; completed: number; onViewAll: () => void; onTrain: () => void }) {
  const list = quests ?? [];
  return <section className="k-block" aria-labelledby="pq-journal-title">
    <div className="k-head"><h3 id="pq-journal-title">Personal quests</h3><button type="button" className="k-text" onClick={onViewAll}>View all</button></div>
    {list.length ? <div className="k-group">{list.map(quest => <QuestRow key={quest.key} mission={quest} worth="XP" onGo={onTrain} goLabel="Coach"/>)}</div> : <p className="k-empty">{quests ? 'Complete your profile to unlock personal quests.' : 'Personal quests appear after your account syncs. Connect to the internet and sign in.'}</p>}
    {completed < 3 && list.length > 0 && <p className="k-note qx-note">Finish 3 to earn the Self-Made badge. {completed} done.</p>}
  </section>;
}
