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
    home: <><path d="m3 10 9-7 9 7v10a1 1 0 01-1 1h-5v-7H9v7H4a1 1 0 01-1-1z"/></>,
    coach: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="m19 15 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z"/></>,
    scan: <><path d="M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3"/><path d="M7 12h10"/></>,
    camera: <><path d="M4 7h3l1.5-2h7L17 7h3a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1V8a1 1 0 011-1z"/><circle cx="12" cy="13" r="3.5"/></>,
    smartphone: <><rect x="6.5" y="2" width="11" height="20" rx="1.8"/><path d="M10.5 18.5h3"/></>,
    upload: <><path d="M12 16V3m-4 4 4-4 4 4M4 14v6h16v-6"/></>,
    share: <><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.5 6.8-4m-6.8 7 6.8 4"/></>,
    image: <><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.5"/><path d="m21 15-5-5L5 20"/></>,
    trash: <><path d="M4 7h16M10 4h4M7 7l1 13h8l1-13M10 10v7M14 10v7"/></>,
    trophy: <><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0zM7 6H4v2a4 4 0 004 4M17 6h3v2a4 4 0 01-4 4"/></>,
    user: <><circle cx="12" cy="8" r="3.5"/><path d="M5 21a7 7 0 0114 0"/></>,
    fire: <><path d="M12 22a7 7 0 007-7c0-4-3-6-4-10-2 2-2 4-2 5-2-2-3-4-3-7-4 4-5 8-5 12a7 7 0 007 7z"/><path d="M12 22a3 3 0 003-3c0-2-2-3-3-5-1 2-3 3-3 5a3 3 0 003 3z"/></>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/></>,
    scale: <><rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8a4 4 0 0 1 8 0M12 8l2-2M8 16h8"/></>,
    dumbbell: <><path d="M6.5 8v8M4 9.5v5M17.5 8v8M20 9.5v5M6.5 12h11"/></>,
    barbell: <><path d="M2 12h20M6 7v10M8.5 8.5v7M18 7v10M15.5 8.5v7"/></>,
    'ez-bar': <><path d="M2 12h3.5l1.5-1.5 2 3 2-3 2 3 2-3 2 3 1.5-1.5H22M5 8.5v7M19 8.5v7"/></>,
    kettlebell: <><path d="M9 9.5V7a3 3 0 0 1 6 0v2.5"/><circle cx="12" cy="15" r="6"/></>,
    cable: <><path d="M5 3v18M5 4h6"/><circle cx="13" cy="6" r="2"/><path d="M15 6v9M12 15h6M13 15v3M17 15v3"/></>,
    machine: <><path d="M5 3v18M19 3v18M5 4h14M12 4v8M8.5 13h7M8.5 16h7M8.5 19h7M3 21h4M17 21h4"/></>,
    'smith-machine': <><path d="M6 3v18M18 3v18M2 11h20M4 9v4M20 9v4M4 21h4M16 21h4"/></>,
    'pullup-bar': <><path d="M3 5h18M5 3v18M19 3v18M10 5v3M14 5v3M3 21h4M17 21h4"/></>,
    band: <><path d="M7 6h10a3 3 0 0 1 0 6H7a3 3 0 0 0 0 6h10"/><path d="M4 6v.01M20 18v.01"/></>,
    'library-dumbbells': <><path d="m4 12 8 8m-9-5 4-4m2 10 4-4m-9-2 3 3m0-8 3 3m4-10 8 8m-9-5 4-4m2 10 4-4m-9-2 3 3m0-8 3 3"/></>,
    close: <><path d="m6 6 12 12M18 6 6 18"/></>,
    'check-circle': <><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></>,
    warning: <><path d="m12 3 10 18H2L12 3zM12 9v5"/><circle cx="12" cy="17" r=".7" fill="currentColor"/></>,
    glass: <><path d="m6 4 2 16h8l2-16H6zM7 9h10M10 12l3 2 2-2"/></>,
    'chart-bars': <><path d="M4 3v17h17M8 16v-5M12 16V6M16 16V9M20 16v-3"/></>,
    retake: <><path d="M4 10a8 8 0 111 8M4 4v6h6"/></>,
    meal: <><path d="M4 4v7M7 4v7M4 8h3M5.5 11v9M14 4v16M14 4c4 3 4 7 0 9"/></>,
    'meal-breakfast': <><path d="M4 10h12v4a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM16 11h2a2 2 0 0 1 0 4h-2M3 21h15M8 3v3M12 3v3"/></>,
    'meal-lunch': <><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="3"/><path d="M3 5v5M5 5v5M3 8h2M4 10v9M21 5v14M21 5c-2 1-3 3-3 5h3"/></>,
    'meal-dinner': <><path d="M3 18h18M5 17a7 7 0 0 1 14 0M12 8V6M3 20h18M18 3a3 3 0 0 0 3 4 3 3 0 0 1-3-4z"/></>,
    'meal-snack': <><path d="M12 8c-2-2-6-1-7 2-1 4 2 10 5 10 1 0 1.5-.5 2-.5s1 .5 2 .5c3 0 6-6 5-10-1-3-5-4-7-2zM12 8c0-3 1-5 4-5M12 6C10 4 8 4 7 4"/></>,
    water: <><path d="M12 3s7 8 7 12a7 7 0 01-14 0c0-4 7-12 7-12z"/><path d="M9 16a3 3 0 003 3"/></>,
    target: <><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></>,
    'goal-milestones': <><path d="M20 12a8 8 0 1 1-8-8"/><path d="M16 12a4 4 0 1 1-4-4"/><path d="m12 12 8-8M16 4h4v4"/></>,
    trend: <><path d="m4 16 6-6 4 4 6-7"/><path d="M14 7h6v6"/></>,
    check: <><path d="m5 12 4 4L19 6"/></>,
    arrow: <><path d="m9 18 6-6-6-6"/></>,
    'chevron-left': <path d="m15 18-6-6 6-6"/>,
    'chevron-right': <path d="m9 18 6-6-6-6"/>,
    'arrow-up': <><path d="M12 19V5m-7 7 7-7 7 7"/></>,
    'arrow-down': <path d="M12 5v14m-7-7 7 7 7-7"/>,
    plus: <path d="M12 5v14M5 12h14"/>,
    'arrow-left': <path d="M20 12H4m7-7-7 7 7 7"/>,
    reorder: <><path d="M8 20V4m-4 4 4-4 4 4M16 4v16m-4-4 4 4 4-4"/></>,
    more: <><circle cx="5" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="19" cy="12" r="1.5" fill="currentColor"/></>,
    'chevron-down': <path d="m6 9 6 6 6-6"/>,
    backspace: <><path d="M20 5H9.4a2 2 0 0 0-1.5.7L3 12l4.9 6.3a2 2 0 0 0 1.5.7H20a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1Z"/><path d="m12.5 9.5 5 5m0-5-5 5"/></>,
    minus: <path d="M5 12h14"/>,
    search: <><circle cx="10.8" cy="10.8" r="6.3"/><path d="m16 16 4.5 4.5"/></>,
    filter: <><path d="M4 6h16M7 12h10M10 18h4"/><circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="12" r="1.5"/></>,
    download: <><path d="M12 3v11m0 0 4-4m-4 4-4-4"/><path d="M5 15v4a2 2 0 002 2h10a2 2 0 002-2v-4"/></>,
    medal: <><circle cx="12" cy="8" r="5"/><path d="m8 12-2 9 6-3 6 3-2-9"/></>,
    'book-open': <><path d="M12 5C9 3 5 3 3 4v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-2-1-6-1-9 1zM12 5v15"/></>,
    'coach-wand': <><path d="m4 20 9-9 3 3-9 9zM10 14l3 3M16 2l1.4 3.6L21 7l-3.6 1.4L16 12l-1.4-3.6L11 7l3.6-1.4zM5 3v4M3 5h4M20 16v4M18 18h4"/></>,
    lightbulb: <><path d="M9 17h6M9.5 20h5M10 23h4M8.5 14.5a6 6 0 117 0c-1 .8-1.5 1.5-1.5 2.5h-4c0-1-.5-1.7-1.5-2.5z"/></>,
    shield: <><path d="M12 3 20 6v5c0 5-3.5 8-8 10-4.5-2-8-5-8-10V6z"/><path d="m9 12 2 2 4-4"/></>,
    clipboard: <><rect x="5" y="5" width="14" height="16" rx="2"/><path d="M9 5.5V4a1 1 0 011-1h4a1 1 0 011 1v1.5M8 10h8M8 14h8M8 18h5"/></>,
    'minus-circle': <><circle cx="12" cy="12" r="9"/><path d="M8 12h8"/></>,
    phone: <><path d="M7 3h3l2 5-2.2 1.8a14 14 0 004.4 4.4L16 12l5 2v3c0 1.1-.9 2-2 2C10.2 19 5 13.8 5 5c0-1.1.9-2 2-2z"/></>,
    'phone-device': <><rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/></>,
    health: <><path d="M20.4 8.8c0 4-8.4 10-8.4 10s-8.4-6-8.4-10a4.6 4.6 0 018.4-2.1 4.6 4.6 0 018.4 2.1z"/><path d="M6.7 11.5h3l1.5-2.7 2.2 5 1.4-2.6h2.7"/></>,
    crown: <><path d="m3 7 5 4 4-7 4 7 5-4-2 12H5L3 7z"/><path d="M6 22h12"/></>,
    sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></>,
    sunrise: <><path d="M3 18h18M5 15h14M7 15a5 5 0 0 1 10 0M12 2v3M4.9 7.4l2.1 2.1M19.1 7.4 17 9.5M2 12h2M20 12h2"/></>,
    lock: <><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 018 0v3m-4 5v2"/></>,
    play: <><path d="M5 3l14 9-14 9V3z" fill="currentColor" stroke="none"/></>,
    pause: <><path d="M7 5h3v14H7zM14 5h3v14h-3z" fill="currentColor" stroke="none"/></>,
    logout: <><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/></>,
    mail: <><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/></>,
    key: <><circle cx="16" cy="7" r="4"/><path d="m13 10-9 9v3h4v-3h3v-3l4-4M17 6h.01"/></>,
    pulse: <path d="M3 12h4l3-8 4 16 3-8h4"/>,
    'weight-loss': <><path d="m3 5 6 6 4-4 7 7M14 14h6V8"/></>,
    strength: <><path d="M8 4c-3 2-4 6-4 11 0 4 3 6 7 6h5c3 0 5-3 4-6s-4-3-6-1l-3 2-3-1 2-7 4 1 1-4-5-2z"/></>,
    'exercise-books': <><path d="M4 4v16m4-16v16m4-16v16m3-16 5 15M3 7h6m2 1h2"/></>,
    edit: <><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/></>,
    star: <><path d="m12 2 3 6.6 7 .8-5.2 4.8 1.4 7L12 17.7 5.8 21.2l1.4-7L2 9.4l7-.8z"/></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name] ?? paths.star}</svg>;
}
