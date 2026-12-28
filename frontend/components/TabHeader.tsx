'use client';
import type { ReactNode } from 'react';
import { AskPhiq } from './PageBar';
import { useDarkTop } from './useDarkTop';

/** Large title for the five main tabs: the page's icon buttons, then Ask Phiq. Sub-pages use PageBar.
 *  `band` puts the title on emerald; pass what else belongs on it (the level, a photo), or `true` for the title alone.
 *  Do not render it together with a PageBar: the band would still colour the strip under the clock. */
export default function TabHeader({ title, as: Heading = 'h2', band = false, children }: { title: ReactNode; as?: 'h1' | 'h2'; band?: ReactNode; children?: ReactNode }) {
  useDarkTop(band ? true : undefined);
  const header = <header className="k-top"><Heading>{title}</Heading>{children}<AskPhiq/></header>;
  return band ? <div className="k-band">{header}{band}</div> : header;
}
