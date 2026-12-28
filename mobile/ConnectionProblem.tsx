import { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const RETRY_MS = 10_000;

/** Shown when the page itself could not open. Tries again by itself; `paused` holds that back while a camera session is running. */
export default function ConnectionProblem({ onRetry, paused }: { onRetry: () => void; paused: boolean }) {
  const insets = useSafeAreaInsets();
  const [online, setOnline] = useState<boolean | null>(null);
  const retry = useRef(onRetry);
  retry.current = onRetry;
  useEffect(() => {
    if (paused) return;
    let wasOffline = false;
    const unsubscribe = NetInfo.addEventListener(state => {
      const available = state.isConnected !== false && state.isInternetReachable !== false;
      setOnline(available);
      if (available && wasOffline) retry.current();
      wasOffline = !available;
    });
    // Connected, but the server or page failed: ask again every ten seconds while the app is in front.
    const timer = setInterval(() => { if (!wasOffline && AppState.currentState === 'active') retry.current(); }, RETRY_MS);
    return () => { unsubscribe(); clearInterval(timer); };
  }, [paused]);
  return <ScrollView style={styles.page} contentContainerStyle={[styles.content, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
    <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.line}>{online === false ? 'You’re offline. The app opens when you connect.' : 'The app did not open. We’re trying again.'}</Text>
    <Pressable accessibilityRole="button" onPress={onRetry} style={styles.button}><Text style={styles.buttonText}>Try again</Text></Pressable>
  </ScrollView>;
}

const styles = StyleSheet.create({
  page: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: '#faf7f1' },
  content: { flexGrow: 1, justifyContent: 'center', gap: 20, paddingHorizontal: 24 },
  line: { color: '#1f2421', fontSize: 20, lineHeight: 28, fontWeight: '700', textAlign: 'center' },
  button: { alignSelf: 'center', minHeight: 52, justifyContent: 'center', paddingHorizontal: 32, borderRadius: 16, backgroundColor: '#0b5d42' },
  buttonText: { color: '#ffffff', fontSize: 17, fontWeight: '600' },
});
