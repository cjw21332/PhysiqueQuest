import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StatusBar, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import BellRing from 'lucide-react-native/icons/bell-ring';
import Check from 'lucide-react-native/icons/check';
import CircleExclamationPoint from 'lucide-react-native/icons/circle-exclamation-point';
import Send from 'lucide-react-native/icons/send';
import TriangleAlert from 'lucide-react-native/icons/triangle-alert';

export type Delivery = 'idle' | 'pending' | 'delivered' | 'sent' | 'unknown' | 'failed';
// The alarm: Daylight's light red ground, ink and emerald. Every pair passes 4.5:1.
const L = { bg: '#fbe9e5', raised: '#ffffff', soft: '#f1ede4', text: '#1f2421', muted: '#5f665f', green: '#0b5d42', greenTint: '#e3eee5', red: '#b3372b' };
const HOLD_MS = 3000, RING = 188, STROKE = 12;

/** Both safety screens: what is happening scrolls, the one action that ends it never leaves the screen. */
function SafetyScreen({ children, action, alarm }: { children: ReactNode; action: ReactNode; /** The alarm's own bright ground, so people nearby notice it. */ alarm?: boolean }) {
  const insets = useSafeAreaInsets();
  return <View style={[styles.screen, alarm && styles.alarm, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]} accessibilityViewIsModal>
    {alarm && <StatusBar barStyle="dark-content"/>}
    <ScrollView style={styles.grow} contentContainerStyle={[styles.content, alarm && styles.alarmContent]} showsVerticalScrollIndicator={false}>{children}</ScrollView>
    <View style={[styles.dock, alarm && styles.alarmDock, { paddingBottom: Math.max(insets.bottom, 8) + 12 }]}>{action}</View>
  </View>;
}

function Step({ icon, title, detail, tone = C.text }: { icon: ReactNode; title: string; detail: string; tone?: string }) {
  return <View style={styles.step} accessible>
    <View style={styles.stepIcon}>{icon}</View>
    <View style={styles.grow}><Text style={[styles.stepTitle, { color: tone }]}>{title}</Text><Text style={styles.stepDetail}>{detail}</Text></View>
  </View>;
}

/** Shown before anything is sent: one question, the time left to answer it, and what happens at zero. */
export function SafetyCheckScreen({ exercise, contactName, willText, stillSeconds, seconds, total, onOkay }: { exercise: string; contactName?: string; willText?: boolean; stillSeconds: number; seconds: number; total: number; onOkay: () => void }) {
  const { height, width } = useWindowDimensions(), sideways = width > height;
  const size = height < 720 ? 128 : RING, radius = (size - STROKE) / 2, length = 2 * Math.PI * radius;
  return <SafetyScreen action={<>
    <Pressable accessibilityRole="button" style={({ pressed }) => [styles.button, styles.okay, pressed && styles.okayPressed]} onPress={onOkay}><Text style={styles.buttonText}>I’m okay</Text></Pressable>
    <Text style={styles.hint}>Moving also stops this.</Text>
  </>}>
    <View style={sideways && styles.sideways}>
    <View style={sideways && styles.grow}>
      <Text style={styles.title} accessibilityRole="header">Are you okay?</Text>
      <Text style={styles.lead}>No movement for {stillSeconds} seconds during {exercise}.</Text>
    </View>
    <View style={[styles.ring, sideways && styles.ringSideways, { width: size, height: size }]} accessible accessibilityRole="timer" accessibilityLabel={`${seconds} seconds left`}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={C.line} strokeWidth={STROKE}/>
        <Circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={C.red} strokeWidth={STROKE} strokeLinecap="round" strokeDasharray={length} strokeDashoffset={length * (1 - Math.min(1, seconds / total))} transform={`rotate(-90 ${size / 2} ${size / 2})`}/>
      </Svg>
      <Text style={[styles.seconds, size < RING && styles.secondsSmall]} maxFontSizeMultiplier={1}>{seconds}</Text>
      <Text style={styles.secondsLabel} maxFontSizeMultiplier={1.2}>seconds</Text>
    </View>
    </View>
    <Text style={styles.section} accessibilityRole="header">If you don’t answer</Text>
    <Step icon={<BellRing size={22} color={C.text}/>} title="A loud alarm sounds" detail="So people near you can hear it."/>
    <Step icon={<CircleExclamationPoint size={22} color={C.text}/>} title={willText ? `This phone texts ${contactName || 'your emergency contact'}` : 'Nobody is texted'} detail={willText ? 'It says you stopped moving and gives your location, if the phone can find it.' : 'Save an emergency contact and allow SMS to change this.'}/>
  </SafetyScreen>;
}

const DELIVERY: Record<Delivery, { icon: typeof Check; tone: string; tint: string; title: string; detail: string }> = {
  idle: { icon: Send, tone: L.text, tint: L.soft, title: 'Sending alert to', detail: 'Sending now.' },
  pending: { icon: Send, tone: L.text, tint: L.soft, title: 'Sending alert to', detail: 'Sending now.' },
  delivered: { icon: Check, tone: L.green, tint: L.greenTint, title: 'Alert delivered to', detail: 'Delivery confirmed. Your location was not shared.' },
  sent: { icon: Check, tone: L.green, tint: L.greenTint, title: 'Text sent to', detail: 'We can’t tell if they have read it.' },
  unknown: { icon: TriangleAlert, tone: L.red, tint: L.bg, title: 'Not sure the text reached', detail: 'Call them, or ask someone near you.' },
  failed: { icon: TriangleAlert, tone: L.red, tint: L.bg, title: 'Could not alert', detail: 'Nobody has been told. Call them, or ask someone near you.' },
};

/** The alarm itself. Written for two readers: the lifter, and whoever hears it and picks up the phone. */
export default function PoseAlarmScreen({ exercise, contactName, deliveryStatus, alarmSound, onStop }: { exercise: string; contactName?: string; deliveryStatus: Delivery; alarmSound: boolean; onStop: () => void }) {
  // Short screens and very large text: who was told needs the room more than the pictures do.
  const { height, fontScale } = useWindowDimensions(), roomy = height >= 720 && fontScale < 1.5;
  const [startedAt] = useState(() => new Date());
  const [progress, setProgress] = useState(0);
  const [early, setEarly] = useState(false);
  const holdStart = useRef<number | null>(null);
  const holdInterval = useRef<ReturnType<typeof setInterval> | null>(null);
  const completed = useRef(false);
  const clearHold = () => {
    if (holdInterval.current) clearInterval(holdInterval.current);
    if (holdStart.current !== null && !completed.current) setEarly(true);
    holdInterval.current = null;
    holdStart.current = null;
    setProgress(0);
  };
  useEffect(() => () => { if (holdInterval.current) clearInterval(holdInterval.current); }, []);
  const beginHold = () => {
    if (holdInterval.current || completed.current) return;
    setEarly(false);
    holdStart.current = performance.now();
    holdInterval.current = setInterval(() => {
      const value = Math.min(1, (performance.now() - (holdStart.current ?? performance.now())) / HOLD_MS);
      setProgress(value);
      if (value >= 1 && !completed.current) {
        completed.current = true;
        if (holdInterval.current) clearInterval(holdInterval.current);
        holdInterval.current = null;
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        onStop();
      }
    }, 50);
  };
  const delivery = DELIVERY[deliveryStatus], DeliveryIcon = delivery.icon;

  return <SafetyScreen alarm action={<>
    <Pressable accessibilityRole="button" accessibilityLabel="Hold for three seconds to stop the alarm and end the session" accessibilityHint="Keep holding until the alarm stops. Screen reader users can activate the stop action." accessibilityActions={[{ name: 'activate', label: 'Start stopping the alarm' }]} onAccessibilityAction={event => { if (event.nativeEvent.actionName === 'activate') beginHold(); }} style={[styles.button, styles.stop]} onPressIn={beginHold} onPressOut={clearHold}>
      <View pointerEvents="none" style={[styles.stopFill, { width: `${progress * 100}%` }]}/>
      <Text style={styles.buttonText} maxFontSizeMultiplier={1.25}>{progress > 0 ? `Keep holding, ${Math.max(1, Math.ceil(HOLD_MS * (1 - progress) / 1000))}` : 'Hold 3 seconds to stop alarm'}</Text>
    </Pressable>
    <Text style={[styles.hint, styles.onLight]} maxFontSizeMultiplier={1.4} accessibilityLiveRegion="polite">{early ? 'Too soon. Keep holding for 3 seconds.' : 'This ends your session.'}</Text>
  </>}>
    {roomy && <View style={styles.bell}><BellRing size={34} color="#fff" strokeWidth={2} accessible={false}/></View>}
    <Text style={[styles.title, styles.ink]} accessibilityRole="header" maxFontSizeMultiplier={1}>Emergency detected</Text>
    <Text style={[styles.lead, styles.onLight]} maxFontSizeMultiplier={1.4}>{alarmSound ? 'The alarm is on' : 'The alarm has no sound. Call out for help.'}</Text>
    <View style={[styles.status, !roomy && styles.statusTight]} accessible accessibilityLiveRegion="polite">
      {roomy && <View style={[styles.mark, { backgroundColor: delivery.tint }]}><DeliveryIcon size={24} color={delivery.tone}/></View>}
      <View style={styles.grow}>
        <Text style={[styles.statusTitle, { color: delivery.tone }]} maxFontSizeMultiplier={1.6}>{delivery.title}</Text>
        <Text style={styles.contact} maxFontSizeMultiplier={1.5}>{contactName || 'your emergency contact'}</Text>
        <Text style={styles.statusDetail} maxFontSizeMultiplier={1.6}>{delivery.detail}</Text>
      </View>
    </View>
    <Text style={[styles.detail, styles.onLight]}>No movement during {exercise}. Alarm started at {startedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.</Text>
    <Text style={[styles.section, styles.ink]} accessibilityRole="header">If you found this phone</Text>
    <Text style={[styles.help, styles.ink]}>1. Check on the person. Ask loudly if they can hear you.</Text>
    <Text style={[styles.help, styles.ink]}>2. If they don’t answer or can’t breathe normally, call your local emergency number.</Text>
    <Text style={[styles.help, styles.ink]}>3. If a weight is on them, get help to lift it off.</Text>
    <Text style={[styles.note, styles.onLight]}>This alert does not confirm a medical emergency.</Text>
  </SafetyScreen>;
}

// The "Are you okay?" check: the camera screens' dark ground.
const C = { bg: '#161b18', line: '#38403b', text: '#fbf8f1', muted: '#c3c9c2', green: '#7fdcae', amber: '#ffc46b', red: '#d5392c' };
const styles = StyleSheet.create({
  screen: { ...StyleSheet.absoluteFill, zIndex: 101, elevation: 101, backgroundColor: C.bg },
  grow: { flex: 1 },
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 24, paddingVertical: 24 },
  title: { color: C.text, fontSize: 34, lineHeight: 40, letterSpacing: -1, fontWeight: '700' },
  lead: { color: C.muted, fontSize: 18, lineHeight: 26, marginTop: 8 },
  ring: { alignSelf: 'center', alignItems: 'center', justifyContent: 'center', marginVertical: 28 },
  sideways: { flexDirection: 'row', alignItems: 'center', gap: 24 },
  ringSideways: { marginVertical: 0 },
  seconds: { color: C.text, fontSize: 76, lineHeight: 82, letterSpacing: -3, fontWeight: '700', fontVariant: ['tabular-nums'] },
  secondsSmall: { fontSize: 48, lineHeight: 52, letterSpacing: -2 },
  secondsLabel: { color: C.muted, fontSize: 15 },
  section: { color: C.text, fontSize: 18, lineHeight: 24, fontWeight: '700', marginTop: 8, marginBottom: 4 },
  step: { flexDirection: 'row', gap: 14, paddingVertical: 12 },
  stepIcon: { width: 24, paddingTop: 2, alignItems: 'center' },
  stepTitle: { fontSize: 17, lineHeight: 24, fontWeight: '600' },
  stepDetail: { color: C.muted, fontSize: 15, lineHeight: 21 },
  alarm: { backgroundColor: L.bg },
  alarmDock: { borderTopWidth: 0, paddingTop: 10 },
  alarmContent: { paddingVertical: 14 },
  ink: { color: L.text },
  onLight: { color: L.muted },
  bell: { width: 76, height: 76, borderRadius: 38, marginTop: 12, marginBottom: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: L.red },
  status: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 20, padding: 18, borderRadius: 24, backgroundColor: L.raised },
  statusTight: { marginTop: 14, paddingVertical: 12, paddingHorizontal: 16 },
  mark: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  statusTitle: { fontSize: 15, lineHeight: 20, fontWeight: '600' },
  contact: { color: L.text, fontSize: 20, lineHeight: 25, fontWeight: '700' },
  statusDetail: { color: L.muted, fontSize: 14, lineHeight: 20, marginTop: 3 },
  detail: { fontSize: 15, lineHeight: 22, marginTop: 16, marginBottom: 16 },
  help: { color: C.text, fontSize: 17, lineHeight: 25, marginTop: 8 },
  note: { color: C.muted, fontSize: 14, lineHeight: 20, marginTop: 20 },
  dock: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 24, paddingTop: 14, borderTopWidth: 1, borderColor: C.line, gap: 8 },
  button: { minHeight: 72, borderRadius: 16, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  buttonText: { color: '#fff', fontSize: 21, lineHeight: 28, fontWeight: '700', textAlign: 'center', fontVariant: ['tabular-nums'] },
  okay: { backgroundColor: '#0f7a57' },
  okayPressed: { backgroundColor: '#0b5d42' },
  stop: { backgroundColor: L.red, borderRadius: 22 },
  stopFill: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: '#7a1a12' },
  hint: { color: C.muted, fontSize: 15, lineHeight: 21, textAlign: 'center' },
});
