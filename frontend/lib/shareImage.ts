'use client';

export type ImageExportResult = 'device' | 'shared' | 'downloaded';

export const loadImage = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error('Could not load the image.')); img.src = src; });

export const canvasToPng = (canvas: HTMLCanvasElement) => new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not create the image.')), 'image/png'));

/**
 * Shares or saves a PNG. In the mobile app it goes through the native `badge-export` bridge (share sheet, copy in Pictures / PhysiqueQuest);
 * in a browser it uses the Web Share API or a download. Throws a user-facing Error, or an AbortError when the user cancels sharing.
 */
export async function exportImage(blob: Blob, name: string, action: 'share' | 'save', shareTitle: string): Promise<ImageExportResult> {
  const file = new File([blob], name, { type: 'image/png' });
  if (window.ReactNativeWebView) {
    const encoded = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read the image.')); reader.onerror = () => reject(new Error('Could not read the image.')); reader.readAsDataURL(blob); });
    const requestId = `badge-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => { window.removeEventListener('physiquequest:badge-export', handler); reject(new Error('The device did not respond. Please try again.')); }, 20000);
      const handler = (event: Event) => { const detail = (event as CustomEvent).detail; if (detail?.requestId !== requestId) return; clearTimeout(timeout); window.removeEventListener('physiquequest:badge-export', handler); if (detail.error) reject(new Error(detail.error)); else resolve(); };
      window.addEventListener('physiquequest:badge-export', handler);
      window.ReactNativeWebView!.postMessage(JSON.stringify({ type: 'badge-export', requestId, image: encoded, name, intent: action }));
    });
    return 'device';
  }
  if (action === 'share') {
    if (!navigator.share || !navigator.canShare?.({ files: [file] })) throw new Error('Image sharing is unavailable on this device. Save the image and share it from your gallery.');
    await navigator.share({ files: [file], title: shareTitle });
    return 'shared';
  }
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
  return 'downloaded';
}
