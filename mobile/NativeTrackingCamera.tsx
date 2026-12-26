import { isRunningInExpoGo, requireOptionalNativeModule } from 'expo';
import { poseModel, rememberPoseSpeed, type PoseModel } from './poseModel';
import { Asset } from 'expo-asset';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Text, View, type ViewStyle } from 'react-native';
import type { PoseCameraViewProps, PoseFrame, PosePerformanceMetrics } from 'expo-mediapipe-pose';
import { jointIndices, type TrackingKind, type TrackingSide } from '../shared/repCounter';
import { readinessPolicy, validateReadinessObservation, type NativeReadinessContext, type ReadinessReason } from '../shared/cameraReadiness';
import { CAMERA_CONFIDENCE, TRACKING_FRAME_RATES } from '../shared/poseConfig';
import { createPoseSubjectSelector } from '../shared/poseSubject';

export type NativeTrackingOptions = { mode?: 'tracking'; requestId: string; kind: TrackingKind; side: TrackingSide; active: boolean; fullLandmarks?: boolean; targetFps?: number };
export type NativeReadinessOptions = NativeReadinessContext;
export const nativePoseAvailable = !isRunningInExpoGo() && !!requireOptionalNativeModule('ExpoMediaPipePose');
// Expo Go keeps the normal camera usable without loading an unavailable native view.
const PoseCamera = nativePoseAvailable ? (require('expo-mediapipe-pose') as typeof import('expo-mediapipe-pose')).PoseCameraView : null;

// The full model draws a steadier, closer skeleton but takes about twice as long. Only phones that proved fast in an earlier set get it.
const MODELS = { lite: () => require('./assets/pose_landmarker_lite.task'), full: () => require('./assets/pose_landmarker_full.task') };
const SPEED_FRAMES = 30;

export function poseScript(detail: Record<string, unknown>) {
  return `(function(){window.dispatchEvent(new CustomEvent('physiquequest-pose',{detail:${JSON.stringify(detail).replace(/</g, '\\u003c')}}));})();true;`;
}

// Captures one camera job's identity; obsolete callbacks never read replacement options.
export function createNativeCameraCallbacks(options: NativeTrackingOptions | NativeReadinessOptions, facing: 'front'|'back',
  emit: (detail:Record<string,unknown>)=>void, deactivate:()=>void, throttle:(fps:number)=>void, current:()=>boolean=()=>true,
  now:()=>number=()=>performance.now(), onSpeed:(ms:number)=>void=()=>{}) {
  let disposed=false, lastFrame=-1, lastAt=-Infinity, geometry='', configured=false;
  let inferenceErrors = 0, timed = 0, timedMs = 0;
  let lastFrameAt = now();
  const subject = createPoseSubjectSelector();
  const readiness=options.mode==='readiness';
  const requestedFps = options.mode === 'readiness' ? TRACKING_FRAME_RATES.normal : (options.targetFps ?? TRACKING_FRAME_RATES.normal);
  const fast = !readiness && requestedFps > TRACKING_FRAME_RATES.normal;
  let interval=readiness ? readinessPolicy.samplingMs : 1000 / requestedFps;
  const baseInterval=interval;
  const recent:number[]=[];
  let degraded=false, strainedAt=-Infinity;
  const pace=(inferenceMs:number,hot:boolean,at:number)=>{
    const rates=TRACKING_FRAME_RATES;
    recent.push(inferenceMs);if(recent.length>rates.paceFrames)recent.shift();
    // The middle value, so one slow frame cannot slow the set.
    const typical=recent.length===rates.paceFrames ? [...recent].sort((a,b)=>a-b)[rates.paceFrames>>1] : 0;
    // Only the 15 fps pace is out of reach for a slow phone. At the lower rates a cut would only add waiting, so those react to heat alone.
    const strained=hot || (fast && typical>(degraded?rates.recoveredInferenceMs:rates.slowInferenceMs));
    if(strained)strainedAt=at;
    const next=strained || (degraded && at-strainedAt<rates.recoverAfterMs);
    if(next===degraded)return;
    degraded=next;
    const lower=readiness?rates.readinessDegraded:fast?rates.fastDegraded:rates.normalDegraded;
    interval=degraded?1000/lower:baseInterval;
    throttle(degraded?lower:readiness?rates.readiness:requestedFps);
  };
  const valid=()=>!disposed && current() && options.active;
  const send=(detail:Record<string,unknown>)=>{
    if(!valid())return;
    emit(readiness ? {...detail,sessionId:options.sessionId,geometryGeneration:options.geometryGeneration} : {...detail,requestId:options.requestId,side:options.side});
  };
  const fail=(reason:ReadinessReason='model-error',thermal=false,timeout=false)=>{
    if(!valid())return;
    send({type:'error',reason,...(timeout?{code:'timeout'}:{}),message:timeout?'Camera acquisition timed out. Restart the camera or continue manually.':thermal?'Camera paused because the phone is too warm. Let it cool down or continue manually.':reason==='interrupted'?'Camera interrupted. Restart the camera or continue manually.':'Camera tracking unavailable. Restart the camera or continue manually.'});
    disposed=true;deactivate();
  };
  return {
    inferenceError() { if (readiness || ++inferenceErrors >= 3) fail(); },
    watchdog() {
      if (configured && valid() && now() - lastFrameAt > 6000) fail('interrupted');
    },
    dispose(){disposed=true;}, fail,
    lifecycle(){fail('interrupted');},
    configured(){if(!valid())return false;if(configured){if(readiness)fail('interrupted');return false;}configured=true;lastFrameAt=now();send({type:'reset',reason:'pending'});return true;},
    frame(frame:PoseFrame) {
      if(!valid())return;
      lastFrameAt=now();
      inferenceErrors = 0;
      const data=frame.additionalData, at=now();
      if(data.thermalState==='critical'){fail('interrupted',true);return;}
      if(!readiness && timed<SPEED_FRAMES){ timedMs+=data.inferenceDurationMs; if(++timed===SPEED_FRAMES)onSpeed(timedMs/timed); }
      if(!Number.isFinite(at) || !Number.isFinite(data.inferenceDurationMs) || data.inferenceDurationMs<0 ||
        !['front','back'].includes(data.cameraFacing) || data.cameraFacing!==facing || !['wide','ultraWide'].includes(data.cameraLens) ||
        !Number.isFinite(data.cameraZoomFactor) || data.cameraZoomFactor<1 || data.cameraZoomFactor>100 || typeof data.cameraMirrored!=='boolean' ||
        !Number.isSafeInteger(data.frameNumber) || data.frameNumber<0) {
        // A bad tracking frame is not a camera failure. Discard it without
        // tearing down a working preview; readiness remains fail-closed.
        if (readiness) fail();
        return;
      }
      pace(data.inferenceDurationMs,data.thermalState==='serious',at);
      const identity=JSON.stringify([data.width,data.height,data.cameraFacing,data.cameraLens,data.cameraMirrored,data.cameraZoomFactor]);
      if(geometry && geometry!==identity){
        if(readiness){fail('interrupted');return;}
        lastFrame=-1;lastAt=-Infinity;send({type:'geometry-changed'});
      }
      geometry=identity;
      if(data.frameNumber<=lastFrame || at-lastAt<interval*(readiness?1:.7))return; // The camera already keeps the pace; arriving a few ms early is not a reason to drop a frame.
      if(readiness) {
        const observation={platform:'native' as const,sessionId:options.sessionId,geometryGeneration:options.geometryGeneration,
          frameId:data.frameNumber,sourceWidth:data.width,sourceHeight:data.height,previewWidth:options.previewWidth,previewHeight:options.previewHeight,
          coordinatesMirrored:data.cameraMirrored,previewMirrored:data.cameraMirrored,poseCount:data.poseCount,
          landmarks:frame.landmarks.length<=33 ? frame.landmarks.map(p=>({x:p.x,y:p.y,...(p.visibility===undefined?{}:{visibility:p.visibility}),...(p.presence===undefined?{}:{presence:p.presence})})) : [],
          luminance:data.luminance};
        if(frame.landmarks.length>33 || (data.luminance!==undefined && (!Number.isFinite(data.luminance) || data.luminance<0 || data.luminance>1)) ||
          !validateReadinessObservation({...observation,receivedAt:at})){fail();return;}
        send({type:'observation',observation});
      } else {
        // Exercise engine patterns need all 33 points; legacy preview modes keep the four joints.
        const selected = subject.select(frame.poses?.map(pose => pose.landmarks) ?? [frame.landmarks]);
        if (selected.changed) send({type:'subject-changed'});
        const joints = options.fullLandmarks ? selected.landmarks : selected.landmarks.length ? jointIndices(options.kind,options.side).map(index=>selected.landmarks[index]) : [];
        // The patched camera (patch-pose-camera.mjs) reports when the picture was taken here, not when it was received.
        const age=Date.now()-data.receivedAtMs;
        const latencyMs=Number.isFinite(age)?Math.min(1000,Math.max(0,age)):0;
        send({type:'frame',frame:{joints,aspect:data.width/data.height,width:data.width,height:data.height,timestamp:at,latencyMs}});
      }
      lastFrame=data.frameNumber;lastAt=at;
    },
    metrics(data:PosePerformanceMetrics){if(!readiness)send({type:'metrics',fps:data.inferenceFps});},
  };
}

export default function NativeTrackingCamera({ options, facing, style, emit, ready }: { options: NativeTrackingOptions | NativeReadinessOptions; facing: 'front' | 'back'; style: ViewStyle[]; emit: (detail: Record<string, unknown>) => void; ready: () => void }) {
  const [model,setModel]=useState<{path:string;variant:PoseModel}|null>(null), [failed,setFailed]=useState(false);
  const baseLimit=options.mode==='readiness'?TRACKING_FRAME_RATES.readiness:(options.targetFps ?? TRACKING_FRAME_RATES.normal);
  const [limit,setLimit]=useState<number>(baseLimit);
  const identity=JSON.stringify([options,facing]);
  const liveIdentity=useRef(identity);liveIdentity.current=identity;
  const emitRef=useRef(emit);emitRef.current=emit;
  const startupTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const clearStartup=()=>{if(startupTimer.current!==null){clearTimeout(startupTimer.current);startupTimer.current=null;}};
  const used=useRef<PoseModel>('lite');
  const callbacks=useMemo(()=>createNativeCameraCallbacks(options,facing,detail=>emitRef.current(detail),()=>{clearStartup();setFailed(true);},setLimit,()=>liveIdentity.current===identity,undefined,ms=>{console.log(`Pose model: ${used.current}, ${Math.round(ms)} ms per frame`);void rememberPoseSpeed(used.current,ms);}),[identity]);
  useEffect(()=>{
    let active=true;
    setModel(null);setFailed(false);setLimit(baseLimit);
    if(!nativePoseAvailable){callbacks.fail('unsupported');return ()=>callbacks.dispose();}
    const timeout=setTimeout(()=>{active=false;callbacks.fail('model-error',false,true);},readinessPolicy.initializationMs);
    startupTimer.current=timeout;
    const load=(variant:PoseModel)=>{used.current=variant;return Asset.fromModule(MODELS[variant]()).downloadAsync();};
    (options.mode==='readiness'?load('lite'):poseModel().then(load)).then(asset=>{
      if(!active || liveIdentity.current!==identity)return;
      if(!asset.localUri)throw new Error('Model unavailable');
      setModel({path:asset.localUri,variant:used.current});
    }).catch(()=>{if(active)callbacks.fail();});
    const change=AppState.addEventListener('change',state=>{if(state!=='active')callbacks.lifecycle();});
    const blur=AppState.addEventListener('blur',()=>{if(options.mode==='readiness')callbacks.lifecycle();});
    if(AppState.currentState!=='active')callbacks.lifecycle();
    return ()=>{active=false;clearTimeout(timeout);if(startupTimer.current===timeout)startupTimer.current=null;callbacks.dispose();change.remove();blur.remove();};
  },[callbacks,identity]);
  useEffect(()=>{
    const timer=setInterval(()=>callbacks.watchdog(),2000);
    return()=>clearInterval(timer);
  },[callbacks]);
  const isActive=options.active && !failed;
  if (!PoseCamera || !model || failed) return <View style={style}><Text>{failed ? 'Camera tracking unavailable. Continue manually.' : 'Loading camera tracking…'}</Text></View>;
  const props: PoseCameraViewProps = {
    cameraFacing: facing, isActive, poseModelVariant: model.variant, poseModelAssetPath: model.path,
    previewFps: TRACKING_FRAME_RATES.preview, frameLimit: limit, callbackFps: limit,
    // Asking for more people turns off the model's own smoothing and nearly doubles its work: the skeleton shook and slow phones restarted the camera.
    maxPoses: 1,
    segmentationEnabled: false, skeleton: false,
    minPoseDetectionConfidence: CAMERA_CONFIDENCE, minPosePresenceConfidence: CAMERA_CONFIDENCE, minTrackingConfidence: CAMERA_CONFIDENCE,
    onLandmark:callbacks.frame, onPerformanceMetrics:callbacks.metrics,
    onCameraConfigured:()=>{if(callbacks.configured() && liveIdentity.current===identity){clearStartup();ready();}},
    onInferenceError:()=>callbacks.inferenceError(),
  };
  return <PoseCamera {...props} style={style}/>;
}
