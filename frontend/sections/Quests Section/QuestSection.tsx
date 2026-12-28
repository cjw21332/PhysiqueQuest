'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BedDouble, CalendarDays, Dumbbell, GlassWater, History, Info, Medal, ScrollText, TrendingUp, Utensils } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Icon } from '../Home/icons';
import Ring from '../Home/Ring';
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
import { BADGE_CATEGORIES, TIER_LABEL, TIER_ORDER, badgeMeta, type BadgeCategory } from './badgeCatalog';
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
  { key: 'week', label: 'Week' },
  { key: 'month', label: 'Month' },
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
function Avatar({ name, photo, size }: { name: string; photo?: string; size?: number }) {
  return <span className="k-avatar qx-avatar" style={size ? { '--size': `${size}px` } as React.CSSProperties : undefined} aria-hidden="true">{photo ? <img src={photo} alt="" decoding="async"/> : getInitials(name) || '?'}</span>;
}

// Only a real change is worth a mark.
function MovementChip({ movement }: { movement: LeaderboardEntryRecord['movement'] | undefined }) {
  if (typeof movement !== 'number' || movement === 0) return null;
  return <span className={`qx-move is-${movement > 0 ? 'up' : 'down'}`} role="img" aria-label={movementLabel(movement)}><Icon name={movement > 0 ? 'arrow-up' : 'arrow-down'} size={14}/>{Math.abs(movement)}</span>;
}

/** Placed by position (first in the middle); the medal and number follow the real rank, so ties stay honest. */
function Podium({ label, rows }: { label: string; rows: RankRow[] }) {
  const order = [rows[1], rows[0], rows[2]].filter((row): row is RankRow => Boolean(row));
  return <section className="qx-podium" aria-label={label}>
    {order.map(row => <div className={`qx-place is-rank-${row.rank}${row === rows[0] ? ' is-first' : ''}${row.isYou ? ' is-you' : ''}`} key={row.id}>
      <span className="qx-medal"><Avatar name={row.name} photo={row.photo} size={row === rows[0] ? 96 : 72}/><span className="qx-step">{row.rank}</span></span>
      <strong>{row.isYou ? 'You' : row.name}</strong>
      {row.fallen && <FallenTag/>}
      <small>{row.value}</small>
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
        <span className="qx-value">{row.value.replace(/ pts$/, '')}</span>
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
  const [badgesSettled, setBadgesSettled] = useState(false);
  const [openBadge, setOpenBadge] = useState<ActivityBadge | null>(null);
  const [showInfo, setShowInfo] = useState(false);
  useEffect(() => {
    let active = true;
    Promise.allSettled([api.getLeaderboard('all'), api.getAllWorkouts(), api.getWorkoutSummary(), api.getNutrition()]).then(([rank, workouts, summary, nutrition]) => {
      if (active) setBadgeData({ ranking: rank.status === 'fulfilled' && rank.value?.self && Number.isFinite(rank.value.self.rank) && Number.isFinite(rank.value.self.points) ? rank.value : null, workouts: workouts.status === 'fulfilled' && Array.isArray(workouts.value) ? workouts.value : null, summary: summary.status === 'fulfilled' && Array.isArray(summary.value.trainingDates) && Array.isArray(summary.value.personalRecords) ? summary.value : null, nutrition: nutrition.status === 'fulfilled' && Array.isArray(nutrition.value.water) && Array.isArray(nutrition.value.meals) ? nutrition.value : null });
      if (active) setBadgesSettled(true);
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
  // Opening the page already loads the quests; only a new day while it is open needs a fresh copy.
  const loadedDay = useRef(today);
  useEffect(() => { if (loadedDay.current === today) return; loadedDay.current = today; void refresh(); }, [today, refresh]);
  // Others can pass you without the shared copy noticing, so each opening asks the server once, behind the saved copy.
  const askedServer = useRef(false);
  useEffect(() => { if (askedServer.current) return; askedServer.current = true; void api.getActivityNow().catch(() => {}); }, []);
  useEffect(() => { if (screen !== 'leaderboard' || ranking !== 'strength') return; let active = true; setStrengthLoading(true); setStrengthError(''); api.getStrengthLeaderboard(lift, measure).then(data => { if (active) setStrength(data); }).catch(error => { if (active) setStrengthError(error instanceof Error ? error.message : 'Could not load strength rankings.'); }).finally(() => { if (active) setStrengthLoading(false); }); return () => { active = false; }; }, [screen, ranking, lift, measure, strengthRetry]);
  const { data: leaderboard, loading: leaderboardLoading, error: leaderboardError, refresh: refreshLeaderboard } = useLeaderboard(screen === 'leaderboard' ? period : 'week');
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

  if (loading) return <section className="k-screen"><div className="k-scroll"><div className="k-page"><TabHeader title="Quests" band/><div className="qx-skeleton" role="status" aria-label="Loading quests" aria-busy="true">{[0, 1, 2].map(i => <i key={i} className="k-skel" aria-hidden="true"/>)}</div></div></div><BottomNav /></section>;
  if (error) return <section className="k-screen"><div className="k-scroll"><div className="k-page"><TabHeader title="Quests" band/><div className="k-empty" role="alert"><h2>Could not load quests</h2><p>{error}</p><button type="button" className="pq-button is-primary qx-retry" onClick={() => void refresh()}>Try again</button></div></div></div><BottomNav /></section>;

  if (screen === 'badges') return <BadgeVault badges={badges} settled={badgesSettled} onBack={() => setScreen('quests')}/>;
  if (screen === 'personal') return <PersonalQuestsPage onTrain={() => router.push('/coach')} quests={personalQuests} log={personalQuestLog} completed={activity?.personalQuestsCompleted ?? personalQuestLog.length} onBack={() => setScreen('quests')}/>;

  if (screen === 'leaderboard') {
    const strengthValue = (entry: StrengthStanding) => measure === 'relative' ? `${entry.score.toFixed(2)}× BW` : `${entry.maxKg.toFixed(1)} kg`;
    // Display only: the server also numbers people with no points (used by ranker quests), which would put them on the podium.
    const entries = leaderboard?.entries ?? [], scored = entries.filter(entry => entry.points > 0);
    const questRows: RankRow[] = scored.map(entry => ({ id: entry.userId, name: entry.name, rank: entry.rank, value: `${formatPoints(entry.points)} pts`, movement: entry.movement, isYou: entry.isCurrentUser, photo: rowPhoto(entry.userId, entry.isCurrentUser), fallen: entry.fallen }));
    const strengthRows: RankRow[] = (strength?.entries ?? []).map(entry => ({ id: entry.userId, name: entry.name, rank: entry.rank, value: strengthValue(entry), sub: `${entry.loadKg} kg × ${entry.reps} reps`, isYou: entry.isCurrentUser, photo: rowPhoto(entry.userId, entry.isCurrentUser) }));
    const questSelf = leaderboard?.self && settings.showLeaderboard && leaderboard.self.points > 0 ? leaderboard.self : null;
    const behind = leaderboard?.context;
    const mine = strength?.self;
    // How far the next person is. Strength has no server field, so it is only claimed when your own row is in the list.
    const strengthGap = () => {
      if (!mine || !strength?.entries.some(entry => entry.isCurrentUser)) return '';
      const above = strength.entries.filter(entry => entry.score > mine.score).at(-1);
      if (!above) return strength.entries.some(entry => !entry.isCurrentUser && entry.score === mine.score) ? 'Tied for first' : 'You lead';
      return measure === 'relative' ? `${(above.score - mine.score).toFixed(2)}× BW behind ${above.name}` : `${(above.maxKg - mine.maxKg).toFixed(1)} kg behind ${above.name}`;
    };
    const questGap = () => {
      if (!questSelf) return '';
      if (questSelf.rank === 1) return scored.some(entry => !entry.isCurrentUser && entry.rank === 1) ? 'Tied for first' : 'You lead';
      if (!behind) return '';
      return behind.pointsBehind > 0 ? `${formatPoints(behind.pointsBehind)} ${behind.pointsBehind === 1 ? 'point' : 'points'} behind ${behind.previousName}` : `Level with ${behind.previousName}`;
    };
    const self = ranking === 'quests'
      ? questSelf && { rank: questSelf.rank, value: `${formatPoints(questSelf.points)} pts`, gap: questGap(), movement: questSelf.movement }
      : mine && { rank: mine.rank, value: strengthValue(mine), gap: strength?.hidden ? 'Hidden from others' : strengthGap(), movement: undefined };
    const noRank = ranking === 'strength' ? 'Log this lift to get ranked.' : !settings.showLeaderboard ? 'Your ranking is hidden.' : 'Complete a daily mission to get ranked.';
    const [waiting, failure] = ranking === 'quests' ? [leaderboardLoading, leaderboardError] : [strengthLoading, strengthError];
    const standing = waiting ? 'loading' : failure ? 'error' : 'ready';
    return <section className="k-screen" aria-label="Leaderboard">
      <div className="k-scroll"><div className="k-page">
        <PageBar title="Leaderboard" onBack={() => setScreen('quests')} backLabel="Back to quests">
          <button type="button" className="k-icon" aria-label="How rankings work" aria-haspopup="dialog" onClick={() => setShowInfo(true)}><Info size={22} aria-hidden="true"/></button>
        </PageBar>
        <div><div className="k-tabs" role="group" aria-label="Leaderboard category">
          <button type="button" aria-pressed={ranking === 'quests'} onClick={() => setRanking('quests')}>Points</button>
          <button type="button" aria-pressed={ranking === 'strength'} onClick={() => setRanking('strength')}>Strength</button>
        </div></div>

        {ranking === 'quests' ? <div className="k-enter" key="quests">
          <div className="k-seg qx-period" role="tablist" aria-label="Leaderboard period">
            {periodLabels.map(option => <button key={option.key} type="button" role="tab" aria-selected={period === option.key} aria-pressed={period === option.key} onClick={() => setPeriod(option.key)}>{option.label}</button>)}
          </div>
          {leaderboardLoading ? <RankSkeleton/> : leaderboardError ? <div className="k-empty" role="alert"><h3>Could not load rankings</h3><p>{leaderboardError}</p><button type="button" className="pq-button qx-retry" onClick={() => void refreshLeaderboard()}>Try again</button></div>
            : scored.length === 0 ? <div className="k-empty" role="status"><h3>Nobody has points yet</h3><p>The first daily mission takes the lead.</p></div>
            : <Rankings label="Quest rankings" rows={questRows} unranked={entries.length - scored.length} reason="no points yet"/>}
          {!settings.showLeaderboard && <p className="k-note qx-note" role="status">Turn on leaderboard visibility in Settings to appear here.</p>}
        </div> : <div className="k-enter" key="strength">
          <StrengthFilters exercises={strength?.exercises ?? []} selected={lift || strength?.exerciseId || ''} onSelect={setLift} loading={strengthLoading} error={Boolean(strengthError)}/>
          <div className="k-seg qx-measure" role="group" aria-label="Strength ranking method">
            <button type="button" aria-pressed={measure === 'heaviest'} onClick={() => setMeasure('heaviest')}><strong>Heaviest lift</strong><small>Est. one-rep max</small></button>
            <button type="button" aria-pressed={measure === 'relative'} onClick={() => setMeasure('relative')}><strong>Pound for pound</strong><small>1RM ÷ bodyweight</small></button>
          </div>
          {strengthLoading ? <RankSkeleton/> : strengthError ? <div className="k-empty" role="alert"><h3>Could not load strength rankings</h3><p>{strengthError}</p><button type="button" className="pq-button qx-retry" onClick={() => setStrengthRetry(value => value + 1)}>Try again</button></div>
            : !strength?.entries.length ? <div className="k-empty" role="status"><h3>No rankings yet</h3><p>{measure === 'relative' ? 'This needs a saved bodyweight and a logged lift.' : 'Log a set with weight to join.'}</p></div>
            : <Rankings label="Strength rankings" rows={strengthRows} unranked={strength.participants?.length ?? 0} reason={measure === 'relative' ? 'no lift or bodyweight for this' : 'no lift for this yet'}/>}
        </div>}
      </div></div>
      {standing !== 'error' && <section className="qx-you" aria-label="Your standing" aria-busy={standing === 'loading'}>
        {self && <span className="qx-rank">{self.rank}</span>}
        <Avatar name={profile.name.trim() || 'You'} photo={profile.photo || undefined}/>
        <span className="qx-you-name"><strong>{self ? 'You' : standing === 'loading' ? 'Loading…' : ranking === 'quests' && !settings.showLeaderboard ? 'Hidden' : 'Not ranked yet'}</strong><small>{self ? self.value : standing === 'ready' && noRank}</small></span>
        <MovementChip movement={self?.movement}/>
        {self && self.gap && <span className="qx-gap">{self.gap}</span>}
      </section>}
      {showInfo && <Sheet title="How rankings work" onClose={() => setShowInfo(false)}><div className="qx-info">
        <p>Points come from workouts, meals, water and personal records. Weeks start on Monday.</p>
        <p>Strength: self-reported sets up to 30 reps. Single reps use the logged weight; other sets use an estimated one-rep max.</p>
        <p>Muscle groups may be estimated from exercise names.</p>
      </div></Sheet>}
      <BottomNav />
    </section>;
  }

  // The pill only claims a rank this week's board really gives.
  const weekRank = leaderboard?.self && !leaderboardError && settings.showLeaderboard && leaderboard.self.points > 0 && (leaderboard.period ?? 'week') === 'week' ? leaderboard.self.rank : null;
  // Earned first (rarest first), then the ones closest to being earned.
  const shelf = [...badges].sort((a, b) => Number(b.earned) - Number(a.earned) || (a.earned ? badgeRank(a) - badgeRank(b) : badgeShare(b) - badgeShare(a))).slice(0, 8);

  return <section className="k-screen" aria-label="Quests">
    <div className="k-scroll"><div className="k-page">
      <TabHeader title="Quests" band={<div className="qx-level">
        <span className="qx-level-ring" role="progressbar" aria-label="Level progress" aria-valuenow={Math.round(expProgress)} aria-valuemin={0} aria-valuemax={100}>
          <Ring size={84} stroke={8} parts={[{ share: expProgress / 100, color: 'var(--lime)' }]}><strong>{level}</strong></Ring>
        </span>
        <h3>Level {level}</h3>
        <p className="k-lead">{Math.max(0, nextLevelExp - currentExp)} XP to level {level + 1}</p>
        <button type="button" className="k-pill" onClick={() => setScreen('leaderboard')}><Medal size={20} aria-hidden="true"/>{weekRank ? `Rank ${weekRank} this week` : 'Leaderboard'}<Icon name="chevron-right" size={16}/></button>
      </div>}/>
      <QuestList id="missions" title="Today" items={dailyMissions} empty="No daily missions are available." onGo={path => router.push(path)}/>
      <section className="k-block" aria-labelledby="quest-badges-title">
        <div className="k-head"><h3 id="quest-badges-title">Badges</h3><button type="button" className="k-text" aria-label="See all badges" onClick={() => setScreen('badges')}>See all</button></div>
        {!badgesSettled ? <i className="k-skel" role="status" aria-label="Loading badges"/>
          : shelf.length ? <BadgeRow badges={shelf} onOpen={setOpenBadge}/> : <p className="k-empty">No badges are available right now.</p>}
      </section>
      {rankerQuest && <RankerQuestCard quest={rankerQuest}/>}
      <div className="k-group k-block">
        <Fold icon={<ScrollText size={22}/>} tone="violet" title="Personal quests" caption={countDone(personalQuests)}>
          {personalQuests?.length ? personalQuests.map(quest => <QuestRow key={quest.key} mission={quest} worth="XP" onGo={() => router.push('/coach')} goLabel="Coach"/>) : <p className="k-empty">{personalQuests ? 'Complete your profile to unlock personal quests.' : 'Personal quests appear after your next sync.'}</p>}
          <button type="button" className="k-text" onClick={() => setScreen('personal')}>Personal quest history</button>
        </Fold>
        <Fold icon={<CalendarDays size={22}/>} tone="green" title="Weekly challenges" caption={`${countDone(weeklyChallenges)} · Resets Monday`}>
          {weeklyChallenges.length ? weeklyChallenges.map(mission => { const go = missionDestination(mission.key); return <QuestRow key={mission.key} mission={mission} worth="pts" onGo={go ? () => router.push(go.path) : undefined} goLabel={go?.label}/>; }) : <p className="k-empty">No weekly challenges are available.</p>}
        </Fold>
        <Fold icon={<History size={22}/>} tone="amber" title="Activity history" caption={activity.dayStreak > 0 ? `${activity.dayStreak}-day streak` : weekLabel}>
          <div className="qx-week">
        <div className="qx-week-head"><button type="button" className="k-icon" aria-label="Previous week" disabled={!canPrevious} onClick={() => setWeekOffset(value => value + 1)}><Icon name="chevron-left" size={20}/></button><strong aria-live="polite">{weekLabel}</strong><button type="button" className="k-icon" aria-label="Next week" disabled={weekOffset === 0} onClick={() => setWeekOffset(value => Math.max(0, value - 1))}><Icon name="chevron-right" size={20}/></button></div>
        {accountDay && activity.activityDates ? <div className="qx-days" aria-label="Weekly activity">
          {weekDates.map((date, index) => { const day = formatLocalDate(date); const available = day >= accountDay && day <= today; const active = available && activeDates.has(day); return <div className="qx-day" key={day} aria-label={`${date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}: ${!available ? day > today ? 'future' : 'before account creation' : active ? 'activity recorded' : 'no activity'}`}><small>{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][index]}</small><span className={`${active ? 'is-active' : ''} ${!available ? 'is-unavailable' : ''}`}>{active && <Icon name="fire" size={16}/>}</span><small>{date.getDate()}</small></div>; })}
        </div> : <p className="k-note" role="status">Streak history is unavailable. Refresh to try again.</p>}
          </div>
        </Fold>
      </div>
    </div></div>
    {openBadge && <BadgeSheet badge={openBadge} onClose={() => setOpenBadge(null)}/>}
    <BottomNav />
  </section>;
}

const RANKER_TITLE: Record<RankerTier, string> = { 'hold-throne': 'Hold the throne', 'take-throne': 'Take the throne', podium: 'Break into the podium', climb: 'Climb the ranks' };
const rankerGoal = (quest: NonNullable<RankerQuestView['current']>) => quest.tier === 'hold-throne' ? `Stay #1 and beat your ${formatPoints(quest.startPoints)} pts from last week.`
  : quest.tier === 'podium' ? 'Finish the week in the top 3.'
  : quest.targetRank === 1 ? 'Finish the week at #1.'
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
    {(current || quest.completions > 0 || quest.streak > 0) && <details className="qx-rules"><summary className="k-text">Quest rules and record</summary>
    {current && <p className="qx-muted">Miss it and next week starts 15% of this week&apos;s points down (250 at most), and your crown streak resets.</p>}
    {(quest.completions > 0 || quest.streak > 0) && <p className="qx-muted">{quest.completions > 0 && <span>{quest.completions} completed</span>}{quest.completions > 0 && quest.streak > 0 && ' · '}{quest.streak > 0 && <span>{quest.streak} in a row</span>}</p>}
    </details>}
  </section>;
}

/** Where an unfinished mission is done: training and records in Coach, meals and water in Scan. */
const missionDestination = (key: string): { path: string; label: string } | null => /workout|train|plan|record|best|pr\b/.test(key) ? { path: '/coach', label: 'Coach' } : /meal|protein|water|hydrat/.test(key) ? { path: '/scan', label: 'Scan' } : null;

// The server writes its fixed mission names in Title Case.
const SENTENCE_CASE: Record<string, string> = { 'Log 1 Working Set': 'Log 1 working set', 'Log 3 Meals': 'Log 3 meals', 'Drink 8 Glasses of Water': 'Drink 8 glasses of water' };

/** The mission's own icon and colour: water, meals, a record, a rest day or training. */
function missionLook({ key, title, restDay }: DailyMission) {
  const text = `${key} ${title}`;
  if (restDay) return { Glyph: BedDouble, tone: 'sky' };
  if (/water|hydrat/i.test(text)) return { Glyph: GlassWater, tone: 'sky' };
  if (/meal|protein|calor/i.test(text)) return { Glyph: Utensils, tone: 'amber' };
  if (/record|beat|best/i.test(text)) return { Glyph: TrendingUp, tone: 'green' };
  return { Glyph: Dumbbell, tone: 'green' };
}

/** One quest, whichever list it is in: its icon, how far along or what it is worth, a tick when done. Tapping an open one goes where it is done. */
function QuestRow({ mission, worth, onGo, goLabel }: { mission: DailyMission; worth: string; onGo?: () => void; goLabel?: string }) {
  const { progress, target, complete, bonus, reason, points } = mission, title = SENTENCE_CASE[mission.title] ?? mission.title, open = !complete && onGo, Row = open ? 'button' : 'div';
  const { Glyph, tone } = missionLook(mission);
  const amount = !complete && target > 1 ? `${progress.toLocaleString('en-US')} of ${target.toLocaleString('en-US')}` : points > 0 ? `${points} ${worth}` : '';
  const facts = [bonus && 'Optional', !complete && target > 1 && points > 0 && `${points} ${worth}`].filter(Boolean).join(' · ');
  return <Row {...(open ? { type: 'button' as const, onClick: onGo } : {})} className={`k-row qx-mission${complete ? ' is-complete' : ''}`} aria-label={`${title}, ${progress} of ${target}${bonus ? ', optional' : ''}${points > 0 ? `, ${points} ${worth}` : ''}${open ? `. Opens ${goLabel}` : ''}`}>
    <span className="k-mark" data-tone={tone} aria-hidden="true"><Glyph size={22}/></span>
    <span className="k-grow">
      <strong>{title}</strong>
      {reason && !/^Starting target/.test(reason) && <small>{reason}</small>}
      {facts && <small>{facts}</small>}
    </span>
    <span className="qx-amount">{amount}</span>
    <span className={`qx-tick${complete ? ' is-done' : ''}`} style={!complete && progress > 0 ? { '--p': Math.min(1, progress / target) } as object : undefined} aria-hidden="true">{complete && <Icon name="check" size={14}/>}</span>
  </Row>;
}

const countDone = (quests: DailyMission[] | undefined) => quests?.length ? `${quests.filter(quest => quest.complete).length} of ${quests.length} done` : quests ? 'None yet' : 'Not synced yet';

/** A row that keeps what is not needed every day closed until it is tapped. */
function Fold({ icon, tone, title, caption, children }: { icon: ReactNode; tone: 'green' | 'amber' | 'violet'; title: string; caption: string; children: ReactNode }) {
  return <details className="qx-fold"><summary className="k-row"><span className="k-mark" data-tone={tone} aria-hidden="true">{icon}</span><span className="k-grow"><strong>{title}</strong><small>{caption}</small></span><Icon name="chevron-down" size={18}/></summary><div className="qx-fold-body">{children}</div></details>;
}

function QuestList({ id, title, items, empty, onGo }: { id: 'missions'; title: string; items: DailyMission[]; empty: string; onGo: (path: string) => void }) {
  return <section className="k-block" aria-labelledby={`quest-v2-${id}-title`}>
    <div className="k-head"><h3 id={`quest-v2-${id}-title`}>{title}</h3></div>
    {items.length ? <div className="k-group">{items.map(mission => { const go = missionDestination(mission.key); return <QuestRow key={mission.key} mission={mission} worth="pts" onGo={go ? () => onGo(go.path) : undefined} goLabel={go?.label}/>; })}</div> : <p className="k-empty">{empty}</p>}
  </section>;
}

const FAMILY_TONE: Record<BadgeCategory, string> = { rhythm: 'amber', forge: 'green', iron: 'iron', fuel: 'sky', questline: 'green', ascension: 'violet', personal: 'red' };
/** Streaks count the longest run so far, which is not the same as today's streak. */
const progressLine = (badge: ActivityBadge) => `${/^(streak|goal)-/.test(badge.id) ? 'Best so far: ' : ''}${badgeCount(badge)}`;

/** A row of badges that scrolls sideways; the name is read out, and shown when tapped. */
function BadgeRow({ badges, onOpen }: { badges: ActivityBadge[]; onOpen: (badge: ActivityBadge) => void }) {
  return <div className="qx-crests">{badges.map(badge => <button type="button" key={badge.id} className={`qx-crest ${badge.earned ? 'is-earned' : 'is-locked'}`} onClick={() => onOpen(badge)} aria-label={`${badge.title}, ${TIER_LABEL[badgeMeta(badge.id).tier]}, ${badge.earned ? 'earned' : badge.available === false ? 'unavailable' : `locked${badge.progress ? `, ${badgeCount(badge)}` : ''}`}`}>
    <BadgeCrest id={badge.id} earned={badge.earned} size={88}/>
  </button>)}</div>;
}

function BadgeSheet({ badge, onClose }: { badge: ActivityBadge; onClose: () => void }) {
  const meta = badgeMeta(badge.id);
  return <Sheet title={badge.title} onClose={onClose} footer={badge.earned && badge.available !== false ? <button type="button" className="pq-button is-primary" onClick={() => { onClose(); requestAnimationFrame(() => shareBadge(badge)); }}><Icon name="share" size={18}/> Share</button> : undefined}>
    <div className="qx-detail">
      <BadgeCrest id={badge.id} earned={badge.earned} size={200}/>
      <p>{badge.earned ? meta.feat : badge.description}</p>
      {!badge.earned && badge.available !== false && badge.progress && badge.progress.target > 1 && <><div className="k-track" role="progressbar" aria-label={`${badge.title} progress`} aria-valuemin={0} aria-valuemax={badge.progress.target} aria-valuenow={Math.min(badge.progress.current, badge.progress.target)}><span style={{ width: `${badgeShare(badge) * 100}%` }}/></div><p className="qx-muted">{progressLine(badge)}</p></>}
      {badge.progressText && !badge.earned && <p className="qx-muted">{badge.progressText}</p>}
      <p className="qx-muted">{TIER_LABEL[meta.tier]}, {badge.earned ? 'earned' : badge.available === false ? 'not available yet' : 'not earned yet'}</p>
    </div>
  </Sheet>;
}

/** The closest badge on top, then every family with the earned ones first. */
function BadgeVault({ badges, settled, onBack }: { badges: ActivityBadge[]; settled: boolean; onBack: () => void }) {
  const [open, setOpen] = useState<ActivityBadge | null>(null);
  const earned = badges.filter(badge => badge.earned);
  const next = badges.filter(badge => !badge.earned && badge.available !== false && (badge.progress?.target ?? 0) > 1 && badgeShare(badge) > 0).sort((a, b) => badgeShare(b) - badgeShare(a))[0];
  return <section className="k-screen" aria-label="Badges">
    <div className="k-scroll"><div className="k-page">
      <PageBar title="Badges" onBack={onBack} backLabel="Back to quests"/>
      {!settled ? <div className="qx-skeleton" role="status" aria-label="Loading badges">{[0, 1, 2].map(i => <i key={i} className="k-skel"/>)}</div> : <>
        {next && <button type="button" className="qx-next" data-tone={FAMILY_TONE[badgeMeta(next.id).category]} onClick={() => setOpen(next)}>
          <BadgeCrest id={next.id} earned size={96}/>
          <span className="k-grow"><small>{badgeShare(next) >= .5 ? 'Almost there' : 'Next badge'}</small><strong>{next.title}</strong><span className="k-track" aria-hidden="true"><span style={{ width: `${badgeShare(next) * 100}%` }}/></span><small>{progressLine(next)}</small></span>
        </button>}
        {badges.length > 0 && <p className="k-note qx-note">{earned.length ? `${earned.length} of ${badges.length} earned` : 'No badges yet. Your first workout earns one.'}</p>}
        {BADGE_CATEGORIES.map(group => {
          const all = badges.filter(badge => badgeMeta(badge.id).category === group.id);
          if (!all.length) return null;
          const count = all.filter(badge => badge.earned).length;
          return <section key={group.id} className="k-block" aria-labelledby={`bc-${group.id}`}>
            <div className="k-head"><h3 id={`bc-${group.id}`}>{group.name}</h3><span>{count} earned</span></div>
            <BadgeRow badges={[...all].sort((a, b) => Number(b.earned) - Number(a.earned))} onOpen={setOpen}/>
          </section>;
        })}
        {!badges.length && <p className="k-empty">No badges are available right now.</p>}
      </>}
    </div></div>
    {open && <BadgeSheet badge={open} onClose={() => setOpen(null)}/>}
    <BottomNav/>
  </section>;
}

// Each personal quest slot keeps its label for good: a finished quest is replaced in the same slot, so Quest 2 stays Quest 2.

/** View all: the three current personal quests and every finished one (latest 100 kept), newest first. */
function PersonalQuestsPage({ quests, log, completed, onBack, onTrain }: { quests: DailyMission[] | undefined; log: QuestLogEntry[]; completed: number; onBack: () => void; onTrain: () => void }) {
  const list = quests ?? [];
  const earned = log.reduce((sum, entry) => sum + entry.points, 0);
  return <section className="k-screen" aria-label="All personal quests">
    <div className="k-scroll"><div className="k-page">
      <PageBar title="Personal quests" onBack={onBack} backLabel="Back to quests"/>
      <section className="qx-totals" aria-label="Personal quest summary">
        <div data-tone="green"><strong>{completed}</strong><small>Finished</small></div><div data-tone="violet"><strong>{earned.toLocaleString('en-US')}</strong><small>XP earned</small></div>
      </section>
      <section className="k-block" aria-labelledby="pq-all-current"><div className="k-head"><h3 id="pq-all-current">In progress</h3></div>
        {list.length ? <div className="k-group">{list.map(quest => <QuestRow key={quest.key} mission={quest} worth="XP" onGo={onTrain} goLabel="Coach"/>)}</div> : <p className="k-empty">{quests ? 'Complete your profile to unlock personal quests.' : 'Personal quests appear after your account syncs. Connect to the internet and sign in.'}</p>}
        {completed < 3 && list.length > 0 && <p className="k-note qx-note">Finish 3 to earn a badge. {completed} done.</p>}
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
