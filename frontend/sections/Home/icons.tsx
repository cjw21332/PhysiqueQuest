import { Activity, History, ScanText, Award, CalendarCheck, ChartPie, ChevronsUp, Flag, Hourglass, Layers, ListTodo, MessageCircle, Milestone, NotebookText, Pill, PillBottle, Salad, ScrollText, ArrowDown, ArrowLeft, ArrowUp, BicepsFlexed, BookOpen, Calendar, Camera, ChartColumn, Check, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, CircleMinus, ClipboardList, Clock, Crown, Delete, Download, Dumbbell, Ellipsis, Flame, Funnel, GlassWater, GripVertical, HeartPulse, House, Image, KeyRound, Lightbulb, ListChecks, Lock, LogOut, Mail, Medal, Minus, Pencil, Phone, Plus, RotateCcw, ScanEye, ScanLine, Search, Share2, ShieldCheck, Smartphone, Star, Sun, Sunrise, Trash2, TrendingDown, TrendingUp, TriangleAlert, Trophy, Upload, User, X, type LucideIcon, Bell, Eye, EyeOff, LayoutGrid, Library, UserCheck, UserX, Users, Inbox, RefreshCw, SlidersHorizontal, Menu, ArrowRight, LayoutDashboard, Square, Zap, Apple, Coffee, Settings, Soup, Utensils } from 'lucide-react';
import { PauseIcon } from '@phosphor-icons/react/Pause';
import { PlayIcon } from '@phosphor-icons/react/Play';
import { StarIcon } from '@phosphor-icons/react/Star';
import { TireIcon } from '@phosphor-icons/react/Tire';
import { TowelIcon } from '@phosphor-icons/react/Towel';
import type { Icon as PhosphorIcon, IconWeight } from '@phosphor-icons/react';
import { IconBallTennis, IconBarbell, type Icon as TablerIcon } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { healthIcons } from './healthIcons';

// Approved sources only: Lucide for screens, Phosphor for anything with an on/off state, Health Icons for food, body and devices, Tabler for gaps.
const tabler: Record<string, TablerIcon> = { 'eq-barbell': IconBarbell, 'eq-massage-ball': IconBallTennis };

// "fill" and "bold" match the weight of a 2px Lucide stroke; stars pass their own weight.
const phosphor: Record<string, [PhosphorIcon, IconWeight]> = {
  play: [PlayIcon, 'fill'], pause: [PauseIcon, 'fill'], rating: [StarIcon, 'regular'], 'eq-tire': [TireIcon, 'bold'], 'eq-towel': [TowelIcon, 'bold'],
};

const health: Record<string, string> = {
  scale: 'weight',
  'eq-bodyweight': 'body', 'eq-stationary-bike': 'exercise-bicycle',
};

const lucide: Record<string, LucideIcon> = {
  meal: Utensils, food: Utensils, 'meal-breakfast': Coffee, 'meal-lunch': Soup, 'meal-dinner': Utensils, 'meal-snack': Apple, diet: Salad, supplement: PillBottle, 'food-log': NotebookText, quest: ScrollText, settings: Settings,
  // The tab bar sets its own line weight in bottomNav.css.
  'tab-home': House, 'tab-coach': Dumbbell, 'tab-scan': ScanLine, 'tab-quests': Trophy, 'tab-me': User,
  home: House, flash: Zap, scan: ScanLine, camera: Camera, smartphone: Smartphone, 'phone-device': Smartphone, phone: Phone,
  upload: Upload, download: Download, share: Share2, image: Image, trash: Trash2, trophy: Trophy, user: User, fire: Flame, clock: Clock, calendar: Calendar,
  dumbbell: Dumbbell, close: X, 'check-circle': CircleCheck, warning: TriangleAlert, 'chart-bars': ChartColumn, retake: RotateCcw, water: GlassWater,
  // No bullseye: older data that still says 'target' (badges) gets a neutral award.
  target: Award, 'goal-milestones': Milestone, flag: Flag, sets: Layers, overtake: ChevronsUp, mission: ListTodo, 'in-progress': Hourglass,
  'calendar-check': CalendarCheck, macros: ChartPie, dose: Pill, 'catch-up': History, 'nutrition-label': ScanText, trend: TrendingUp, check: Check, arrow: ChevronRight, 'chevron-left': ChevronLeft, 'chevron-right': ChevronRight,
  'chevron-down': ChevronDown, 'arrow-up': ArrowUp, 'arrow-down': ArrowDown, 'arrow-left': ArrowLeft, plus: Plus, minus: Minus, 'minus-circle': CircleMinus,
  reorder: GripVertical, more: Ellipsis, backspace: Delete, search: Search, filter: Funnel, medal: Medal, 'book-open': BookOpen, lightbulb: Lightbulb,
  shield: ShieldCheck, clipboard: ClipboardList, health: HeartPulse, crown: Crown, sun: Sun, sunrise: Sunrise, lock: Lock, logout: LogOut, mail: Mail, chat: MessageCircle, key: KeyRound,
  pulse: Activity, 'weight-loss': TrendingDown, strength: BicepsFlexed, edit: Pencil, star: Star, alert: CircleAlert, 'form-tracking': ScanEye, tracking: ListChecks,
  bell: Bell, eye: Eye, eyeOff: EyeOff, 'user-check': UserCheck, 'user-remove': UserX, users: Users, inbox: Inbox, refresh: RefreshCw, sliders: SlidersHorizontal, menu: Menu,
   accuracy: ScanEye, left: ChevronLeft, right: ChevronRight, unchecked: Square, overview: LayoutDashboard, 'arrow-right': ArrowRight, 'exercise-books': Library, 'library-dumbbells': Dumbbell, 'eq-dumbbell': Dumbbell, 'eq-full-gym': LayoutGrid,
};

// Material Symbols, Rounded (https://github.com/google/material-design-icons, Apache 2.0), path copied unchanged: mountain_flag.
const GOAL = 'm8.7 12.925l1.375.925l1.475-.75q.2-.125.45-.125t.45.125l1.475.75l1.325-.875l-1-1.975h-4.6zM5.225 20H18.75l-2.6-5.225l-1.6 1.075q-.225.15-.487.163t-.513-.113L12 15.125l-1.55.775q-.25.125-.513.1t-.487-.175L7.8 14.75zM3.6 22q-.575 0-.862-.475T2.7 20.55l5.15-10.425q.25-.5.738-.813T9.65 9H11V3q0-.425.288-.712T12 2h5.2q.275 0 .425.238t.025.487l-.55 1.05q-.05.125-.05.225t.05.225l.55 1.05q.125.25-.025.487T17.2 6H13v3h1.25q.575 0 1.05.3t.75.8l5.225 10.45q.25.5-.037.975t-.863.475zm8.4-6.875';

// Not in any approved library: the older drawings stay until the owner supplies or approves art. Do not add to this list.
const unsourced: Record<string, ReactNode> = {
  'eq-ez-bar': <><path d="M2 12h3.5l1.5-1.8 2 3.6 2-3.6 2 3.6 2-3.6 2 3.6 1.5-1.8H22M5 8.5v7M19 8.5v7"/></>,
  'eq-trap-bar': <><path d="M8 7h8l4 5-4 5H8l-4-5zM10 10v4M14 10v4M1 12h3M20 12h3"/></>,
  'eq-pullup-bar': <><path d="M5 21V5M19 21V5M3 21h4M17 21h4M5 7h14M9.5 7v3M14.5 7v3"/></>,
  'eq-kettlebell': <><path d="M9 9.5V7a3 3 0 0 1 6 0v2.5"/><circle cx="12" cy="15" r="6"/></>,
  'eq-weight-plate': <><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/><path d="M8.5 5.5a7.5 7.5 0 0 1 7 0"/></>,
  'eq-medicine-ball': <><circle cx="12" cy="12" r="8.5"/><path d="M4.2 9c5 2.2 10.6 2.2 15.6 0M4.2 15c5-2.2 10.6-2.2 15.6 0"/></>,
  'eq-cable': <><path d="M5 3v18M3 21h6M5 4h7"/><circle cx="13.5" cy="5.5" r="1.8"/><path d="M15 6.5v8.5M12 15h6M13 15v3M17 15v3"/></>,
  'eq-smith-machine': <><path d="M5 3v18M19 3v18M3 21h4M17 21h4M3 10h18M3 8.5v3M21 8.5v3"/></>,
  'eq-machine': <><path d="M4 21V3h7v18M2 21h10M6 7h3M6 10.5h3M6 14h3M11 5h6l3 4M14 21v-6h5v6M13 15h7"/></>,
  'eq-sled': <><path d="M3 19h18M6 19l1.5-7h9L18 19M9 12V6M15 12V6M8 6h8"/></>,
  'eq-assisted-machine': <><path d="M7 21V4M20 21V4M5 21h4M18 21h4M7 6h13M10 6v3M17 6v3M10.5 14h6v2.5h-6zM13.5 16.5V21M2 13h3M2 15.5h3M2 18h3"/></>,
  'eq-suspension-trainer': <><path d="M12 2v4M12 6 7 16M12 6l5 10M5 16h4M15 16h4M10 2h4"/></>,
  'eq-elliptical': <><path d="M3 20h18M6 20l6-8 6 8M12 12V4M9 4h6M7.5 15.5l4.5-3.5 4.5 3.5"/></>,
  'eq-stair-climber': <><path d="M3 21h18M3 21v-4h4v-4h4V9h4V5h6"/></>,
  'eq-skierg': <><path d="M12 21V3M9 21h6M9 3h6M10.5 3 7 12M13.5 3 17 12M5.5 12h3M15.5 12h3"/></>,
  'eq-arm-bike': <><circle cx="12" cy="8" r="3"/><path d="M12 11v10M8 21h8M9 8H6.5M15 8h2.5M6.5 6.5v3M17.5 6.5v3"/></>,
  'eq-band': <><path d="M3 6h3M18 6h3M6 6c4 0 3 12 6 12s2-12 6-12M4.5 4.5v3M19.5 4.5v3"/></>,
  'eq-stability-ball': <><circle cx="12" cy="11" r="8"/><path d="M5 21h14M6 8c4 2 8 2 12 0"/></>,
  'eq-bosu': <><path d="M3 17a9 9 0 0 1 18 0zM3 20h18M7.5 13.5h9"/></>,
  'eq-foam-roller': <><path d="M5.5 9H18a3 3 0 0 1 0 6H5.5a3 3 0 0 1 0-6zM9.5 9v6M13.5 9v6"/><path d="M5.5 9a3 3 0 0 1 0 6"/></>,
  'eq-ab-wheel': <><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.5"/><path d="M2 12h4M18 12h4M2.5 10.5v3M21.5 10.5v3"/></>,
  'eq-battle-rope': <><path d="M3 9v6M3 10c3-3 5 3 8 0s5 3 8 0l2-1M3 14c3-3 5 3 8 0s5 3 8 0l2-1"/></>,
  'eq-sledgehammer': <><path d="M13 3.5 19 9.5 16.5 12l-6-6zM13.5 9 4 18.5 5.5 20 15 10.5"/></>,
};

export function Icon({ name, size = 24, weight }: { name: string; size?: number; weight?: IconWeight }) {
  const hidden = { 'aria-hidden': true, focusable: false } as const;
  if (phosphor[name]) { const [Phosphor, standard] = phosphor[name]; return <Phosphor size={size} weight={weight ?? standard} {...hidden}/>; }
  if (health[name]) return <svg width={size} height={size} viewBox="0 0 48 48" fill="currentColor" stroke="currentColor" strokeWidth={1} {...hidden}>{healthIcons[health[name]].map(d => <path key={d} d={d} fillRule="evenodd" clipRule="evenodd"/>)}</svg>;
  if (name === 'goal') return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" {...hidden}><path d={GOAL}/></svg>;
  if (tabler[name]) { const Tabler = tabler[name]; return <Tabler size={size} stroke={2} {...hidden}/>; }
  if (unsourced[name]) return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...hidden}>{unsourced[name]}</svg>;
  const Lucide = lucide[name] ?? Star;
  return <Lucide size={size} strokeWidth={2} {...hidden}/>;
}
