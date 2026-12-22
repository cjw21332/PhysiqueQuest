'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '../Home/icons';
import { api, ApiRequestError } from '../../lib/api';
import OutcomeDialog from '../../components/OutcomeDialog';
import PageBar from '../../components/PageBar';

export default function CameraCheck({ onBack, onStart }: { onBack: () => void; onStart: () => void }) {
  const [fileUrl, setFileUrl] = useState('');
  const [fileName, setFileName] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [analysis, setAnalysis] = useState<unknown>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [analysisBusy, setAnalysisBusy] = useState(false);
  const [analysisError, setAnalysisError] = useState('');
  const [duration, setDuration] = useState<number | null>(null);
  const [previewError, setPreviewError] = useState(false);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const recordingRef = useRef<HTMLVideoElement>(null);
  const analysisGeneration = useRef(0);
  const [cameraMessage, setCameraMessage] = useState('');
  const [poseAvailable, setPoseAvailable] = useState<boolean | null>(null);
  const [statusCheck, setStatusCheck] = useState(0);
  useEffect(() => { return () => { if (fileUrl) URL.revokeObjectURL(fileUrl); }; }, [fileUrl]);
  useEffect(() => () => { analysisGeneration.current++; }, []);
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = async () => {
      setPoseAvailable(null);
      setCameraMessage('Checking video analysis availability…');
      let available = false;
      try { available = (await api.getPoseStatus()).available === true; } catch { /* The next check can recover after a temporary outage. */ }
      if (!active) return;
      setPoseAvailable(available);
      setCameraMessage(available ? 'Your video is sent for analysis. Selected frames may also be sent to an AI service.' : 'Video analysis is temporarily unavailable. We’ll keep checking, or you can try again.');
      if (!available) timer = setTimeout(check, 10000);
    };
    void check();
    return () => { active = false; if (timer) clearTimeout(timer); };
  }, [statusCheck]);
  const retryAvailability = useCallback(() => setStatusCheck(value => value + 1), []);
  const chooseFile = (file?: File) => { if (!file) return; analysisGeneration.current++; setFileUrl(URL.createObjectURL(file)); setFileName(file.name); setSelectedFile(file); setDuration(null); setPreviewError(false); setAnalysisBusy(false); setAnalysis(null); setAnalysisError(''); };
  const analyzeVideo = async () => {
    if (!selectedFile) return;
    if (selectedFile.size > 20 * 1024 * 1024) { setAnalysisError('Choose a video smaller than 20 MB.'); return; }
    const mimeType = selectedFile.type;
    if (mimeType !== 'video/mp4' && mimeType !== 'video/quicktime') { setAnalysisError('Choose an MP4 or MOV video.'); return; }
    if (duration === null || !Number.isFinite(duration) || duration <= 0) { setAnalysisError('Could not read video duration. Choose a playable MP4 or MOV video.'); return; }
    if (duration > 120) { setAnalysisError('Choose a video no longer than 2 minutes.'); return; }
    const generation = ++analysisGeneration.current;
    setAnalysisBusy(true); setAnalysisError('');
    try {
      const mediaBase64 = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onerror = () => reject(new Error('Could not read selected video.')); reader.onload = () => resolve(String(reader.result).split(',')[1] ?? ''); reader.readAsDataURL(selectedFile); });
      const result = await api.analyzePose({ mediaBase64, mimeType, analysisType: 'workout', durationSeconds: Math.ceil(duration) });
      if (analysisGeneration.current === generation) { recordingRef.current?.pause(); setAnalysis(result); setReportOpen(true); }
    } catch (error) { if (analysisGeneration.current === generation) setAnalysisError(error instanceof ApiRequestError && error.statusCode >= 500 ? 'Video analysis is temporarily unavailable. Please try this recording again shortly.' : error instanceof Error ? error.message : 'Video analysis could not be completed. Please try again.'); }
    finally { if (analysisGeneration.current === generation) setAnalysisBusy(false); }
  };
  const continueWithoutCamera = () => onStart();

  return (
    <>
      <div hidden={reportOpen && Boolean(analysis)}>
        <PageBar title="Review a video" backLabel="Back to AI Coach" onBack={onBack}/>
        <section className="ch-stack" aria-label="Review recording">
          <input ref={videoInputRef} hidden type="file" aria-label="Choose a recorded exercise video" accept="video/mp4,video/quicktime,.mp4,.mov" onChange={e => { chooseFile(e.target.files?.[0]); e.target.value = ''; }}/>
          {fileUrl ? <>
            <div className="ch-video"><video ref={recordingRef} src={fileUrl} controls playsInline aria-label="Selected exercise recording" onLoadedMetadata={event => { setDuration(event.currentTarget.videoWidth > 0 ? event.currentTarget.duration : null); setPreviewError(false); }} onError={() => setPreviewError(true)}/></div>
            <p><strong>{fileName}</strong><br/><span className="k-note">{[duration && Number.isFinite(duration) ? `${Math.floor(duration / 60)}:${String(Math.floor(duration % 60)).padStart(2, '0')}` : '', previewError ? 'Preview unavailable on this device' : ''].filter(Boolean).join(' · ')}</span></p>
            {poseAvailable === true && <button type="button" className="pq-button is-primary" disabled={analysisBusy} onClick={() => void analyzeVideo()}>{analysisBusy ? 'Analyzing video…' : 'Analyze video'}</button>}
            {Boolean(analysis) && <button type="button" className="pq-button" onClick={() => { recordingRef.current?.pause(); setReportOpen(true); }}>View recording report</button>}
            <button type="button" className="pq-button" disabled={analysisBusy} onClick={() => videoInputRef.current?.click()}>Choose a different video</button>
          </> : <div className="ch-drop"><Icon name="upload" size={32}/><button type="button" className="pq-button is-primary" onClick={() => videoInputRef.current?.click()}>Choose a video</button><small>MP4 or MOV · up to 2 minutes · 20 MB max</small></div>}
          <p className="k-note" role="status">{cameraMessage}</p>
          {poseAvailable === false && <button type="button" className="pq-button" onClick={retryAvailability}>Try again</button>}
          {fileUrl && <button type="button" className="k-text" disabled={analysisBusy} onClick={continueWithoutCamera}>Continue with a manual session</button>}
        </section>
      {analysisError && !reportOpen && <OutcomeDialog kind="error" title="Video analysis unavailable" message={analysisError} actionLabel="Choose another video" onAction={() => { setAnalysisError(''); videoInputRef.current?.click(); }} secondaryLabel="Go back" onSecondary={() => setAnalysisError('')} onClose={() => setAnalysisError('')}/>}
      </div>
      {reportOpen && Boolean(analysis) && <AnalysisReport value={analysis} fileName={fileName} onBack={() => setReportOpen(false)} onStart={continueWithoutCamera} onRetry={() => void analyzeVideo()} retrying={analysisBusy} retryError={analysisError}/>}
    </>
  );
}

function AnalysisReport({ value, fileName, onBack, onStart, onRetry, retrying, retryError }: { value: unknown; fileName: string; onBack: () => void; onStart: () => void; onRetry: () => void; retrying: boolean; retryError: string }) {
  const data = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const metrics = data.metrics && typeof data.metrics === 'object' ? data.metrics as Record<string, unknown> : {};
  const observations = Array.isArray(data.observations) ? data.observations.filter((item): item is string => typeof item === 'string') : [];
  const review = data.exerciseReview && typeof data.exerciseReview === 'object' ? data.exerciseReview as Record<string, unknown> : null;
  const movement = data.movementEstimate && typeof data.movementEstimate === 'object' ? data.movementEstimate as Record<string, unknown> : null;
  const field = (name: string) => typeof review?.[name] === 'string' ? String(review[name]) : 'Unknown';
  const items = (name: string) => Array.isArray(review?.[name]) ? (review[name] as unknown[]).filter((item): item is string => typeof item === 'string') : [];
  const seconds = typeof metrics.durationSeconds === 'number' && Number.isFinite(metrics.durationSeconds) && metrics.durationSeconds > 0 ? Math.round(metrics.durationSeconds) : null;
  const duration = seconds === null ? 'Unavailable' : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  const reps = typeof movement?.estimatedReps === 'number' ? movement.estimatedReps : typeof review?.estimatedReps === 'number' ? review.estimatedReps : null;
  return <section aria-label="Video analysis">
    <PageBar title="Recording report" backLabel="Back to video" onBack={onBack}/>
    <h1 className="ch-title">{review && field('exercise') !== 'Unknown' ? field('exercise') : 'Exercise not identified'}</h1>
    <p className="k-note">{fileName}</p>
    <p className="k-note">Exercise identification is an estimate. Check it against your video.</p>
    <dl className="ch-stats is-large"><div><dt>Estimated reps</dt><dd>{reps === null ? 'Not clear' : reps}</dd></div><div><dt>Duration</dt><dd>{duration}</dd></div></dl>
    {review && [['formObservations', 'What we noticed'], ['corrections', 'Things to consider']].map(([key, title]) => items(key).length > 0 && <section className="k-block" key={key}><div className="k-head"><h3>{title}</h3></div><ul className="ch-list">{items(key).map((item, index) => <li key={index}>{item}</li>)}</ul></section>)}
    {!review && observations.length > 0 && <section className="k-block"><div className="k-head"><h3>Analysis notes</h3></div><ul className="ch-list">{observations.map((item, index) => <li key={index}>{item}</li>)}</ul></section>}
    {review && <details className="k-group k-block"><summary className="k-row"><span className="k-grow">Exercise details</span><Icon name="chevron-down" size={20}/></summary><dl className="ch-facts"><div><dt>Equipment</dt><dd>{field('equipment')}</dd></div><div><dt>Body area</dt><dd>{field('generalBodyPart')}</dd></div><div><dt>Muscles</dt><dd>{field('specificMuscles')}</dd></div></dl></details>}
    {!review && <div className="k-group is-pad k-block ch-stack"><h3>Exercise review unavailable</h3><button type="button" className="pq-button" disabled={retrying} onClick={onRetry}>{retrying ? 'Retrying analysis…' : 'Retry exercise review'}</button>{retryError && <p className="k-error" role="alert">{retryError}</p>}</div>}
    <p className="k-note k-block">Feedback is an estimate, not a form or safety assessment. Review your recording with a qualified coach. Your workout has not been changed.</p>
    <div className="k-dock"><button type="button" className="pq-button" onClick={onBack}>Back to video</button><button type="button" className="pq-button is-primary" onClick={onStart}>Start manual session</button></div>
  </section>;
}
