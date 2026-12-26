// backend/src/foodscan/edge-scanner.ts, bundled through wrangler.toml [alias] and type-checked by the backend's own tsc.
declare module 'backend-scanner' {
  /** 'food-names' returns names before nutrition; 'nutrition' is its second half, with request id `nutrition:<scan id>`. */
  export type ScanKind = 'food' | 'food-names' | 'label' | 'nutrition';
  type Read = (key: string) => string | undefined;
  export type TokenUsage = { input: number | null; output: number | null; total: number | null };
  export type EdgeReply = { status: number; body: unknown; retryAfter?: number };
  export type EdgeScanReply = EdgeReply & { usage: TokenUsage | null; usageComplete: boolean; errorCode?: string };
  export type EdgePrepared = { ok: true; meals: Array<Record<string, unknown> & { id: string }>; consumptionIds: string[] } | { ok: false; status: number; message: string };
  export function edgeScan(kind: ScanKind, raw: ArrayBuffer, requestId: string, userId: string, read: Read): Promise<EdgeScanReply>;
  export function edgeFoods(query: { q: string | undefined } | { fdcId: string }, requestId: string, read: Read): Promise<EdgeReply>;
  export function edgePrepareSave(userId: string, dto: Record<string, unknown>, read: Read): Promise<EdgePrepared>;
  export function scanSaveHash(dto: Record<string, unknown>): string;
}
