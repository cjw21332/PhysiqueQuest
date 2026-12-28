'use client';

import { useEffect, useRef, useState } from 'react';
import { foodPhotoCrop } from '../../../shared/foodCamera';
import { Icon } from '../Home/icons';
import { useDarkTop } from '../../components/useDarkTop';

/** The light stays the way the user left it, also after Retake from the results or closing the camera. */
let flashChoice = false;

export default function FoodCamera({ onClose, onCapture, onGallery, label = false }: {
  onClose: () => void; onCapture: (file: File, description: string) => void; onGallery: () => void; label?: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const nativeCapture = useRef<(() => void) | null>(null);
  /** Turns the open camera's light on or off; null when this camera has none we can control. */
  const light = useRef<((on: boolean) => void) | null>(null);
  const [flash, setFlash] = useState(flashChoice);
  const [canFlash, setCanFlash] = useState(false);
  const flashOn = useRef(false); flashOn.current = flash;
  const [attempt, setAttempt] = useState(0);
  useDarkTop(true);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [preview, setPreview] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [error, setError] = useState('');
  const [description, setDescription] = useState('');
  const [ready, setReady] = useState(false);
  const callbacks = useRef({ onClose, onGallery });
  callbacks.current = { onClose, onGallery };

  useEffect(() => {
    if (preview) return;
    let cancelled = false;
    let stream: MediaStream | undefined;
    setReady(false);
    setCanFlash(false);
    setError('');
    const bridge = (window as Window & { ReactNativeWebView?: { postMessage(message: string): void } }).ReactNativeWebView;
    if (bridge) {
      const requestId = `food-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      let completed = false;
      const frame = () => {
        const r = viewport.current!.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      };
      const receive = (event: Event) => {
        const detail = (event as CustomEvent).detail;
        if (cancelled || completed || detail?.requestId !== requestId) return;
        if (detail.type === 'ready') { setReady(true); return; }
        completed = true;
        if (detail.type === 'error') { setReady(false); setError(detail.message || 'Could not open the camera.'); return; }
        if (detail.type === 'cancel') callbacks.current.onClose();
        else if (detail.type === 'manual') callbacks.current.onGallery();

        else if (detail.type === 'photo' && typeof detail.base64 === 'string' && detail.base64.length <= 24_000_000) {
          try {
            const photo = new Image();
            const capturedFrame = frame();
            photo.onload = () => {
              if (cancelled) return;
              const crop = foodPhotoCrop(photo.naturalWidth, photo.naturalHeight, capturedFrame.width, capturedFrame.height);
              const canvas = document.createElement('canvas');
              canvas.width = Math.min(1600, Math.round(crop.width));
              canvas.height = Math.round(canvas.width * crop.height / crop.width);
              canvas.getContext('2d')!.drawImage(photo,crop.x,crop.y,crop.width,crop.height,0,0,canvas.width,canvas.height);
              canvas.toBlob(blob => { if (!cancelled && blob) setPreview(blob); }, 'image/jpeg', 0.9);
            };
            photo.onerror = () => { if (!cancelled) setError('Could not read the captured photo. Reopen the camera.'); };
            photo.src = 'data:image/jpeg;base64,' + detail.base64;
          } catch { setError('Could not read the captured photo. Close the camera and try again.'); }
        }
      };
      window.addEventListener('physiquequest-food-camera', receive);
      bridge.postMessage(JSON.stringify({ type: 'food-camera-start', requestId, frame: frame(), facing: facing === 'user' ? 'front' : 'back', mode: 'photo', label, torch: flashOn.current }));
      light.current = on => bridge.postMessage(JSON.stringify({ type: 'food-camera-torch', requestId, torch: on }));
      setCanFlash(facing === 'environment');
      nativeCapture.current = () => { setReady(false); bridge.postMessage(JSON.stringify({ type: 'food-camera-capture', requestId })); };
      const resize = new ResizeObserver(() => bridge.postMessage(JSON.stringify({ type: 'food-camera-frame', requestId, frame: frame() })));
      resize.observe(viewport.current!);
      return () => {
        cancelled = true;
        nativeCapture.current = null; light.current = null;
        resize.disconnect();
        window.removeEventListener('physiquequest-food-camera', receive);
        bridge.postMessage(JSON.stringify({ type: 'food-camera-stop', requestId }));
      };
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera access is unavailable. Use a secure connection or choose a photo from your device.');
      return;
    }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing } }, audio: false })
      .then(async result => {
        if (cancelled) { result.getTracks().forEach(track => track.stop()); return; }
        stream = result;
        if (video.current) {
          video.current.srcObject = result;
          await video.current.play();
          if (cancelled) return;
          setReady(true);
          const track = result.getVideoTracks()[0];
          if ((track?.getCapabilities?.() as { torch?: boolean } | undefined)?.torch) {
            light.current = on => { track.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] }).catch(() => setFlash(false)); };
            setCanFlash(true);
            if (flashOn.current) light.current(true);
          }
        }
      }).catch((failure: unknown) => {
        stream?.getTracks().forEach(track => track.stop());
        if (!cancelled) setError(failure instanceof DOMException && failure.name === 'NotAllowedError' ? 'Camera permission is off. Allow the camera in your phone settings, or choose a photo from your device.' : 'Could not open the camera. Check camera permission or choose a photo from your device.');
      });
    return () => { cancelled = true; light.current = null; stream?.getTracks().forEach(track => track.stop()); };
  }, [facing, preview, attempt]);

  useEffect(() => {
    if (!preview) { setPreviewUrl(''); return; }
    const url = URL.createObjectURL(preview);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [preview]);

  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [onClose]);


  const capture = () => {
    if (nativeCapture.current) { nativeCapture.current(); return; }
    const element = video.current;
    if (!element?.videoWidth || !element.videoHeight) return;
    const canvas = document.createElement('canvas');
    const rect = viewport.current!.getBoundingClientRect();
    const crop = foodPhotoCrop(element.videoWidth,element.videoHeight,rect.width,rect.height);
    canvas.width = Math.round(crop.width); canvas.height = Math.round(crop.height);
    const context = canvas.getContext('2d');
    if (!context) { setError('Could not capture the photo. Please try again.'); return; }
    context.drawImage(element,crop.x,crop.y,crop.width,crop.height,0,0,canvas.width,canvas.height);
    canvas.toBlob(blob => { if (blob) setPreview(blob); else setError('Could not capture the photo. Please try again.'); }, 'image/jpeg', 0.9);
  };

  return <div className="sn-cam-overlay" role="dialog" aria-modal="true" aria-labelledby="food-camera-title">
    <div className="sn-cam">
      <header className="sn-cam-head"><button type="button" className="k-icon" onClick={onClose} aria-label="Close camera"><Icon name="close" size={22}/></button><h2 id="food-camera-title">{label ? 'Label scanner' : 'Food scanner'}</h2>{canFlash && !preview && !error ? <button type="button" className="sn-cam-side sn-cam-flash" aria-pressed={flash} onClick={() => { flashChoice = !flash; setFlash(!flash); light.current?.(!flash); }}><Icon name="flash" size={20}/>Flash</button> : <span aria-hidden="true" />}</header>
      <div ref={viewport} className="sn-cam-view">
        {previewUrl ? <img src={previewUrl} alt={label ? 'Captured label preview' : 'Captured meal preview'} /> : <video ref={video} playsInline muted aria-label="Live camera preview" />}
        {!preview && !error && <><div className="sn-cam-frame" aria-hidden="true" /><span className="sn-cam-guide">{label ? 'Fit the Nutrition Facts panel inside the frame.' : 'Only food inside the frame is scanned.'}</span></>}
        {!ready && !error && !preview && <p role="status">Opening camera…</p>}
        {error && <div className="sn-cam-error"><p role="alert">{error}</p><button type="button" className="pq-button" onClick={() => setAttempt(value => value + 1)}>Try again</button></div>}
      </div>
      {preview ? <div className="sn-cam-review"><div><strong>Ready to scan?</strong>{!label && <label className="k-field"><span className="k-label">Food description (optional)</span><textarea className="k-input sn-describe-field" rows={2} maxLength={2000} value={description} onChange={event => setDescription(event.target.value)} placeholder="e.g. 1 cup rice, fried egg"/></label>}<p>{label ? 'Your photo will be sent to our AI service to read the label.' : 'Your photo will be sent to our AI service to identify the food.'}</p></div><div><button type="button" className="pq-button" onClick={() => setPreview(null)}><Icon name="retake" size={18}/> Retake</button><button type="button" className="pq-button is-primary" onClick={() => onCapture(new File([preview], 'meal.jpg', { type: 'image/jpeg' }), description.trim())}>{label ? 'Read label' : 'Analyse meal'}</button></div></div> : <div className="sn-cam-controls"><button type="button" className="sn-cam-side" onClick={onGallery}><Icon name="image" size={24}/>Gallery</button><button type="button" className="sn-cam-shutter" disabled={!ready} onClick={capture} aria-label="Capture photo"><span /></button><button type="button" className="sn-cam-side" onClick={() => setFacing(value => value === 'environment' ? 'user' : 'environment')}><Icon name="retake" size={24}/>Flip</button></div>}
    </div>
  </div>;
}
