import { useEffect } from 'react';
import { tellPhone } from '../lib/notices';

/** What lies under the phone's status bar, bottom to top: a page, then a full-screen dialog over it. The last one decides. */
const layers: { dark: boolean }[] = [];
const tell = () => tellPhone({ type: 'dark-page', on: layers.at(-1)?.dark ?? false });

/** Light clock and battery icons over a dark area (emerald band, photo), dark ones over a light full-screen dialog (`false`).
 *  Leave `dark` undefined for a screen that has no say. */
export function useDarkTop(dark: boolean | undefined) {
  useEffect(() => {
    if (dark === undefined) return;
    const layer = { dark };
    layers.push(layer); tell();
    return () => { layers.splice(layers.indexOf(layer), 1); tell(); };
  }, [dark]);
}
