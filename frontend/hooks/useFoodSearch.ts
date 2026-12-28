import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type FoodCandidate } from '../lib/api';
import { hasExact, mergeFoods, phoneFoods, refreshLearned } from '../lib/foodLibrary';

const STEP = 8;
/** Food search for Add food and Change food: the phone's foods at once, then the server's, page by page. Typing never searches the web. */
export function useFoodSearch(query: string, enabled = true) {
  const typed = query.trim();
  const [foods, setFoods] = useState<FoodCandidate[]>([]);
  const [shown, setShown] = useState(STEP);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [web, setWeb] = useState<'idle' | 'searching' | 'none' | 'limited' | 'failed'>('idle');
  const latest = useRef('');
  useEffect(() => { if (enabled) void refreshLearned(since => api.getLearnedFoods(since)); }, [enabled]);

  const fetchPage = useCallback(async (search: string, next: number) => {
    setLoading(true); setError('');
    try {
      const result = await api.searchFoods(search, next);
      if (latest.current !== search) return;
      if (!Array.isArray(result?.candidates)) throw new Error('Food search is unavailable. Try again.');
      setFoods(current => mergeFoods(current, result.candidates)); setMore(result.more === true); setPage(next);
    } catch (err) { if (latest.current === search) setError(err instanceof Error ? err.message : 'Food search is unavailable. Try again.'); }
    finally { if (latest.current === search) setLoading(false); }
  }, []);
  useEffect(() => {
    latest.current = typed;
    setShown(STEP); setPage(0); setMore(false); setError(''); setWeb('idle');
    setFoods(typed && enabled ? phoneFoods(typed) : []);
    setLoading(Boolean(typed) && enabled);
    if (!typed || !enabled) return;
    const timer = setTimeout(() => void fetchPage(typed, 1), 450);
    return () => clearTimeout(timer);
  }, [typed, enabled, fetchPage]);

  const showMore = () => { setShown(count => count + STEP); if (foods.length <= shown + STEP && more && !loading) void fetchPage(typed, page + 1); };
  /** Resolves with the food the web search found and saved. */
  const searchWeb = async () => {
    setWeb('searching');
    try {
      const { food, limited } = await api.searchFoodOnWeb(typed);
      if (latest.current !== typed) return null;
      if (!food) { setWeb(limited ? 'limited' : 'none'); return null; }
      const candidate = { fdc_id: food.fdc_id, source: food.source, description: food.description, data_type: food.data_type };
      setFoods(current => [candidate, ...current.filter(item => item.fdc_id !== food.fdc_id)]); setWeb('idle');
      return candidate;
    } catch { if (latest.current === typed) setWeb('failed'); return null; }
  };
  return { results: foods.slice(0, shown), total: foods.length, canShowMore: foods.length > shown || more, showMore, loading, error: foods.length ? '' : error, retry: () => void fetchPage(typed, 1),
    web, searchWeb, canSearchWeb: typed.length >= 3 && !loading && !hasExact(typed, foods) };
}
