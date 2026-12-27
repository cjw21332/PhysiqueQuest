'use client';
import type { useFoodSearch } from '../../hooks/useFoodSearch';
import { Icon } from '../Home/icons';

/** Under a list of foods: the rest of the matches, then a web search when none of ours is what was typed. */
export default function FoodSearchMore({ search, query, disabled = false, onFound }: { search: ReturnType<typeof useFoodSearch>; query: string; disabled?: boolean; onFound: (food: { fdc_id: number; source?: string; description: string; data_type: string }) => void }) {
  const searching = search.web === 'searching';
  return <div className="sn-stack sn-more">
    {search.canShowMore && <button type="button" className="k-text" disabled={disabled || search.loading} onClick={search.showMore}>{search.loading ? 'Loading more…' : 'Show more'}</button>}
    {search.canSearchWeb && (searching ? <p className="k-note" role="status">Searching the web. This can take 30 seconds…</p> : <>
      <button type="button" className="pq-button" disabled={disabled} onClick={() => void search.searchWeb().then(food => { if (food) onFound(food); })}><Icon name="search" size={18}/>Search the web for “{query.trim()}”</button>
      <p className="sn-small">What it finds is saved, so the next search is instant.</p></>)}
    {search.web === 'none' && <p className="k-note" role="status">No page was good enough to trust. Check the spelling or try another name.</p>}
    {search.web === 'limited' && <p className="k-note" role="status">You have used today’s web searches. Try again tomorrow, or pick a close match.</p>}
    {search.web === 'failed' && <p className="k-error" role="alert">The web search did not finish. Check your connection and try again.</p>}
  </div>;
}
