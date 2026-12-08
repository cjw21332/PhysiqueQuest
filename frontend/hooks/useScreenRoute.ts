'use client';

import { usePathname } from 'next/navigation';

const SCREEN_SCROLLERS = '.home-content, .coach-scroll, .scan-content, .quest-v2-scroll, .leaderboard-scroll, .me-scroll';

export function useScreenRoute<T extends string>(base: string, paths: Record<T, string>, fallback: T): [T, (view: T) => void] {
  const pathname = usePathname();
  const view = (Object.keys(paths) as T[]).find(key => `${base}${paths[key]}` === pathname) ?? fallback;
  return [view, next => {
    const url = `${base}${paths[next]}`;
    if (window.location.pathname === url) return;
    window.history.pushState(null, '', url);
    // Forward navigation opens the new screen at its top; Back (popstate) does not pass through here, so it keeps its position.
    requestAnimationFrame(() => { window.scrollTo(0, 0); document.querySelectorAll<HTMLElement>(SCREEN_SCROLLERS).forEach(element => element.scrollTo(0, 0)); });
  }];
}
