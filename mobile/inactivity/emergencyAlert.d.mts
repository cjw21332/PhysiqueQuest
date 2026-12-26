export type TextResult = 'sent' | 'failed' | 'unknown';
export type AlertStatus = 'pending' | TextResult;
export function textableNumber(value: unknown): string | null;
export function emergencyMessage(details: { person?: string; exercise: string; at: string; location?: { lat: number; lng: number; accuracyMeters?: number } | null }): string;
export function mapMessage(location: { lat: number; lng: number; accuracyMeters?: number } | null | undefined): string | null;
export function createEmergencyAlert(options: {
  sendText: (number: string, message: string) => Promise<TextResult>;
  setStatus: (status: AlertStatus) => void;
  relay: (event: { type: 'alarm'; phoneText?: TextResult } | { type: 'stop' }) => void;
  wait?: (run: () => void, ms: number) => unknown;
}): { readonly ownsStatus: boolean; reset(): void; alarm(details: { number: string | null; message: string | (() => Promise<string>); followUp?: () => Promise<string | null> }): Promise<void>; stop(): void };
