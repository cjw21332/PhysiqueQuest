import { requireOptionalNativeModule } from 'expo';
import { PermissionsAndroid } from 'react-native';

type EmergencyAlarmModule = {
  start(): boolean;
  stop(): void;
  /** Missing in builds made before 1.9.10. */
  canText?(): boolean;
  sendText?(number: string, message: string): Promise<'sent' | 'failed' | 'unknown'>;
};

// Custom native code is available in Android development/production builds.
// Expo Go and iOS retain the WebView sound at the device's available volume.
const nativeAlarm = requireOptionalNativeModule<EmergencyAlarmModule>('EmergencyAlarm');

export function startNativeAlarm(): boolean {
  try {
    return nativeAlarm?.start() ?? false;
  } catch (error) {
    console.warn('Native emergency sound unavailable; using browser audio.', error);
    return false;
  }
}

export function stopNativeAlarm(): void {
  try {
    nativeAlarm?.stop();
  } catch (error) {
    console.warn('Could not stop the native emergency sound.', error);
  }
}

/** Whether this phone may text on its own. `ask` opens Android's permission question, so use it only before tracking starts. */
export async function textAllowed(ask = false): Promise<boolean> {
  try {
    if (!nativeAlarm?.sendText || !nativeAlarm.canText?.()) return false;
    const permission = PermissionsAndroid.PERMISSIONS.SEND_SMS;
    if (await PermissionsAndroid.check(permission)) return true;
    return ask && await PermissionsAndroid.request(permission) === PermissionsAndroid.RESULTS.GRANTED;
  } catch { return false; }
}

export async function sendEmergencyText(number: string, message: string): Promise<'sent' | 'failed' | 'unknown'> {
  try { return await nativeAlarm?.sendText?.(number, message) ?? 'failed'; } catch { return 'failed'; }
}
