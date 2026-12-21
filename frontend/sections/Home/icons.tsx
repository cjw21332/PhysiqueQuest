import type { ReactNode } from 'react';
import { Activity, History, ScanText, Award, CalendarCheck, ChartPie, ChevronsUp, Flag, Hourglass, Layers, ListTodo, Milestone, Pill, ArrowDown, ArrowLeft, ArrowUp, BicepsFlexed, BookOpen, Calendar, Camera, ChartColumn, Check, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, CircleMinus, ClipboardList, Clock, Crown, Delete, Download, Dumbbell, Ellipsis, Flame, Funnel, GlassWater, GripVertical, HeartPulse, House, Image, KeyRound, Lightbulb, ListChecks, Lock, LogOut, Mail, Medal, Minus, Pencil, Phone, Plus, RotateCcw, ScanEye, ScanLine, Search, Share2, ShieldCheck, Smartphone, Star, Sun, Sunrise, Trash2, TrendingDown, TrendingUp, TriangleAlert, Trophy, Upload, User, Utensils, Whistle, X, type LucideIcon } from 'lucide-react';

import { IconApple, IconBarbell, IconBowlSpoon, IconEgg, IconGlassFull, IconSalad, IconScaleOutline, IconStretching, type Icon as TablerIcon } from '@tabler/icons-react';

// Tabler fills gaps Lucide lacks (bathroom scale, barbell, meal times, bands).
const tabler: Record<string, TablerIcon> = {
  scale: IconScaleOutline, barbell: IconBarbell, band: IconStretching, glass: IconGlassFull,
  'meal-breakfast': IconEgg, 'meal-lunch': IconSalad, 'meal-dinner': IconBowlSpoon, 'meal-snack': IconApple,
};

// Context-matched Lucide icons; names missing here and in Tabler (gym machines, bell, filled play/pause) keep the hand-drawn paths below.
const lucide: Record<string, LucideIcon> = {
  home: House, coach: Whistle, 'coach-wand': Whistle, scan: ScanLine, camera: Camera, smartphone: Smartphone, 'phone-device': Smartphone, phone: Phone,
  upload: Upload, download: Download, share: Share2, image: Image, trash: Trash2, trophy: Trophy, user: User, fire: Flame, clock: Clock, calendar: Calendar,
  dumbbell: Dumbbell, close: X, 'check-circle': CircleCheck, warning: TriangleAlert, 'chart-bars': ChartColumn, retake: RotateCcw, meal: Utensils, water: GlassWater,
  // No bullseye: older data that still says 'target' (badges) gets a neutral award.
  target: Award, 'goal-milestones': Milestone, flag: Flag, sets: Layers, overtake: ChevronsUp, mission: ListTodo, 'in-progress': Hourglass,
  'calendar-check': CalendarCheck, macros: ChartPie, dose: Pill, 'catch-up': History, 'nutrition-label': ScanText, trend: TrendingUp, check: Check, arrow: ChevronRight, 'chevron-left': ChevronLeft, 'chevron-right': ChevronRight,
  'chevron-down': ChevronDown, 'arrow-up': ArrowUp, 'arrow-down': ArrowDown, 'arrow-left': ArrowLeft, plus: Plus, minus: Minus, 'minus-circle': CircleMinus,
  reorder: GripVertical, more: Ellipsis, backspace: Delete, search: Search, filter: Funnel, medal: Medal, 'book-open': BookOpen, lightbulb: Lightbulb,
  shield: ShieldCheck, clipboard: ClipboardList, health: HeartPulse, crown: Crown, sun: Sun, sunrise: Sunrise, lock: Lock, logout: LogOut, mail: Mail, key: KeyRound,
  pulse: Activity, 'weight-loss': TrendingDown, strength: BicepsFlexed, edit: Pencil, star: Star, alert: CircleAlert, 'form-tracking': ScanEye, tracking: ListChecks,
};

export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  const Lucide = lucide[name];
  if (Lucide) return <Lucide size={size} strokeWidth={1.8} aria-hidden="true" focusable="false"/>;
  const Tabler = tabler[name];
  if (Tabler) return <Tabler size={size} stroke={1.8} aria-hidden="true" focusable="false"/>;
  const paths: Record<string, ReactNode> = {
    bell: <><path d="M18 8a6 6 0 00-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/><circle cx="19" cy="5" r="3" className="icon-alert-dot"/></>,
    'ez-bar': <><path d="M2 12h3.5l1.5-1.5 2 3 2-3 2 3 2-3 2 3 1.5-1.5H22M5 8.5v7M19 8.5v7"/></>,
    kettlebell: <><path d="M9 9.5V7a3 3 0 0 1 6 0v2.5"/><circle cx="12" cy="15" r="6"/></>,
    cable: <><path d="M5 3v18M5 4h6"/><circle cx="13" cy="6" r="2"/><path d="M15 6v9M12 15h6M13 15v3M17 15v3"/></>,
    machine: <><path d="M5 3v18M19 3v18M5 4h14M12 4v8M8.5 13h7M8.5 16h7M8.5 19h7M3 21h4M17 21h4"/></>,
    'smith-machine': <><path d="M6 3v18M18 3v18M2 11h20M4 9v4M20 9v4M4 21h4M16 21h4"/></>,
    'pullup-bar': <><path d="M3 5h18M5 3v18M19 3v18M10 5v3M14 5v3M3 21h4M17 21h4"/></>,
    'library-dumbbells': <><path d="m4 12 8 8m-9-5 4-4m2 10 4-4m-9-2 3 3m0-8 3 3m4-10 8 8m-9-5 4-4m2 10 4-4m-9-2 3 3m0-8 3 3"/></>,
    // Equipment set: one line style, shaped so each piece of gear is recognisable at a glance.
    'eq-full-gym': <><path d="M3 10.5 12 4l9 6.5V20H3zM8 15h8M7.5 13.2v3.6M16.5 13.2v3.6M5.8 14v2M18.2 14v2"/></>,
    'eq-barbell': <><path d="M1.5 12h21M4.5 7.5v9M7 6v12M17 6v12M19.5 7.5v9M9 10.5v3M15 10.5v3"/></>,
    'eq-ez-bar': <><path d="M2 12h3.5l1.5-1.8 2 3.6 2-3.6 2 3.6 2-3.6 2 3.6 1.5-1.8H22M5 8.5v7M19 8.5v7"/></>,
    'eq-trap-bar': <><path d="M8 7h8l4 5-4 5H8l-4-5zM10 10v4M14 10v4M1 12h3M20 12h3"/></>,
    'eq-pullup-bar': <><path d="M5 21V5M19 21V5M3 21h4M17 21h4M5 7h14M9.5 7v3M14.5 7v3"/></>,
    'eq-dumbbell': <><rect x="3" y="8" width="5" height="8" rx="1.5"/><rect x="16" y="8" width="5" height="8" rx="1.5"/><path d="M8 12h8"/></>,
    'eq-kettlebell': <><path d="M9 9.5V7a3 3 0 0 1 6 0v2.5"/><circle cx="12" cy="15" r="6"/></>,
    'eq-weight-plate': <><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/><path d="M8.5 5.5a7.5 7.5 0 0 1 7 0"/></>,
    'eq-medicine-ball': <><circle cx="12" cy="12" r="8.5"/><path d="M4.2 9c5 2.2 10.6 2.2 15.6 0M4.2 15c5-2.2 10.6-2.2 15.6 0"/></>,
    'eq-cable': <><path d="M5 3v18M3 21h6M5 4h7"/><circle cx="13.5" cy="5.5" r="1.8"/><path d="M15 6.5v8.5M12 15h6M13 15v3M17 15v3"/></>,
    'eq-smith-machine': <><path d="M5 3v18M19 3v18M3 21h4M17 21h4M3 10h18M3 8.5v3M21 8.5v3"/></>,
    'eq-machine': <><path d="M4 21V3h7v18M2 21h10M6 7h3M6 10.5h3M6 14h3M11 5h6l3 4M14 21v-6h5v6M13 15h7"/></>,
    'eq-sled': <><path d="M3 19h18M6 19l1.5-7h9L18 19M9 12V6M15 12V6M8 6h8"/></>,
    'eq-assisted-machine': <><path d="M7 21V4M20 21V4M5 21h4M18 21h4M7 6h13M10 6v3M17 6v3M10.5 14h6v2.5h-6zM13.5 16.5V21M2 13h3M2 15.5h3M2 18h3"/></>,
    'eq-suspension-trainer': <><path d="M12 2v4M12 6 7 16M12 6l5 10M5 16h4M15 16h4M10 2h4"/></>,
    'eq-stationary-bike': <><circle cx="7.5" cy="16" r="3.5"/><path d="M7.5 16 11 8h3M9.5 8h-2M14 8l3 9M4 21h16M17 17v4M15 8l2-3h2"/></>,
    'eq-elliptical': <><path d="M3 20h18M6 20l6-8 6 8M12 12V4M9 4h6M7.5 15.5l4.5-3.5 4.5 3.5"/></>,
    'eq-stair-climber': <><path d="M3 21h18M3 21v-4h4v-4h4V9h4V5h6"/></>,
    'eq-skierg': <><path d="M12 21V3M9 21h6M9 3h6M10.5 3 7 12M13.5 3 17 12M5.5 12h3M15.5 12h3"/></>,
    'eq-arm-bike': <><circle cx="12" cy="8" r="3"/><path d="M12 11v10M8 21h8M9 8H6.5M15 8h2.5M6.5 6.5v3M17.5 6.5v3"/></>,
    'eq-bodyweight': <><circle cx="12" cy="4.5" r="2"/><path d="M12 7v7M5 10h14M12 14l-3.5 7M12 14l3.5 7"/></>,
    'eq-band': <><path d="M3 6h3M18 6h3M6 6c4 0 3 12 6 12s2-12 6-12M4.5 4.5v3M19.5 4.5v3"/></>,
    'eq-stability-ball': <><circle cx="12" cy="11" r="8"/><path d="M5 21h14M6 8c4 2 8 2 12 0"/></>,
    'eq-bosu': <><path d="M3 17a9 9 0 0 1 18 0zM3 20h18M7.5 13.5h9"/></>,
    'eq-foam-roller': <><path d="M5.5 9H18a3 3 0 0 1 0 6H5.5a3 3 0 0 1 0-6zM9.5 9v6M13.5 9v6"/><path d="M5.5 9a3 3 0 0 1 0 6"/></>,
    'eq-ab-wheel': <><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.5"/><path d="M2 12h4M18 12h4M2.5 10.5v3M21.5 10.5v3"/></>,
    'eq-battle-rope': <><path d="M3 9v6M3 10c3-3 5 3 8 0s5 3 8 0l2-1M3 14c3-3 5 3 8 0s5 3 8 0l2-1"/></>,
    'eq-towel': <><path d="M4 4h16M7 4v14a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2V4M7 15h10"/></>,
    'eq-massage-ball': <><circle cx="12" cy="12" r="6.5"/><path d="M9.5 10h.01M12 8.5h.01M14.5 10h.01M10 13.5h.01M14 13.5h.01M12 15.5h.01"/></>,
    'eq-tire': <><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/></>,
    'eq-sledgehammer': <><path d="M13 3.5 19 9.5 16.5 12l-6-6zM13.5 9 4 18.5 5.5 20 15 10.5"/></>,
    'chevron-left': <path d="m15 18-6-6 6-6"/>,
    'chevron-right': <path d="m9 18 6-6-6-6"/>,
    'arrow-down': <path d="M12 5v14m-7-7 7 7 7-7"/>,
    plus: <path d="M12 5v14M5 12h14"/>,
    'arrow-left': <path d="M20 12H4m7-7-7 7 7 7"/>,
    'chevron-down': <path d="m6 9 6 6 6-6"/>,
    minus: <path d="M5 12h14"/>,
    play: <><path d="M5 3l14 9-14 9V3z" fill="currentColor" stroke="none"/></>,
    pause: <><path d="M7 5h3v14H7zM14 5h3v14h-3z" fill="currentColor" stroke="none"/></>,
    pulse: <path d="M3 12h4l3-8 4 16 3-8h4"/>,
    'exercise-books': <><path d="M4 4v16m4-16v16m4-16v16m3-16 5 15M3 7h6m2 1h2"/></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name] ?? paths.star}</svg>;
}
