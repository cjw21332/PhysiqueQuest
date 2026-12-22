'use client';
import { useCallback } from 'react';
import { api, type AnalyticsKind, type AnalyticsRange, type AnalyticsResult } from '../lib/api';
import { useAppResource } from './useAppResource';

export function useAnalytics<K extends AnalyticsKind>(kind: K, range: AnalyticsRange) {
  const load = useCallback((force?: boolean) => api.getAnalytics(kind, range, force), [kind, range]);
  return useAppResource<AnalyticsResult[K]>(`analytics:${kind}:${range}`, load);
}
