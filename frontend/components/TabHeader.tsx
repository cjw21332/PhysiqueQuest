import type { ReactNode } from 'react';
import { AskPhiq } from './PageBar';

/** Large title for the five main tabs, with optional actions and Ask Phiq on the right. Sub-pages use PageBar. */
export default function TabHeader({ title, as: Heading = 'h2', children }: { title: ReactNode; as?: 'h1' | 'h2'; children?: ReactNode }) {
  return <header className="k-top"><Heading>{title}</Heading>{children}<AskPhiq/></header>;
}
