// backend/src/foodscan/edge-scanner.ts, bundled through wrangler.toml [alias] and type-checked by the backend's own tsc.
declare module 'backend-scanner' {
  /** 'food-names' returns names before nutrition; 'nutrition' is its second half, with request id `nutrition:<scan id>`. */
  export type ScanKind = 'food' | 'food-names' | 'label' | 'nutrition' | 'web-food';
  /** A web search for one typed name is 'web-food'. */
  type Doc = Record<string, unknown>;
  export type FoodDb = { collection(name: string): {
    findOne(filter: Doc): Promise<Doc | null>; find(filter: Doc, options?: { sort?: Record<string, 1 | -1>; limit?: number }): Promise<Doc[]>; insertOne(doc: Doc): Promise<unknown>;
    updateOne(filter: Doc, update: Doc): Promise<{ matchedCount: number }>; findOneAndUpdate(filter: Doc, update: Doc, options: { upsert?: boolean; returnDocument: 'after' }): Promise<Doc | null>;
  } };
  export type FoodQuery = { q: string | undefined; page?: string } | { fdcId: string } | { since: string | undefined };
  export function learnedFoods(db: FoodDb): { vote(id: number, name: string, userId: string): Promise<boolean>; report(id: number, userId: string): Promise<boolean> };
  type Read = (key: string) => string | undefined;
  export type TokenUsage = { input: number | null; output: number | null; total: number | null };
  export type EdgeReply = { status: number; body: unknown; retryAfter?: number };
  export type EdgeScanReply = EdgeReply & { usage: TokenUsage | null; usageComplete: boolean; errorCode?: string };
  export type EdgePrepared = { ok: true; meals: Array<Record<string, unknown> & { id: string }>; consumptionIds: string[] } | { ok: false; status: number; message: string };
  export function edgeScan(kind: ScanKind, raw: ArrayBuffer, requestId: string, userId: string, read: Read, db?: FoodDb): Promise<EdgeScanReply>;
  export function edgeFoods(query: FoodQuery, requestId: string, read: Read, db?: FoodDb): Promise<EdgeReply>;
  export function edgePrepareSave(userId: string, dto: Record<string, unknown>, read: Read, db?: FoodDb): Promise<EdgePrepared>;
  export function scanSaveHash(dto: Record<string, unknown>): string;
}
