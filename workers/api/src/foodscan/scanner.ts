import { DurableObject } from 'cloudflare:workers';
import { edgeFoods, edgePrepareSave, edgeScan, type EdgePrepared, type EdgeReply, type EdgeScanReply, type ScanKind } from 'backend-scanner';
import type { Env } from '../env';

export interface Scanner {
  scan(kind: ScanKind, raw: ArrayBuffer, requestId: string, userId: string): Promise<EdgeScanReply>;
  foods(query: { q: string | undefined } | { fdcId: string }, requestId: string): Promise<EdgeReply>;
  prepareSave(userId: string, dto: Record<string, unknown>): Promise<EdgePrepared>;
}

/**
 * Runs the photo, OpenAI and USDA work. A Durable Object because a Free-plan Worker request gets 10 ms of CPU.
 * It opens no database connection, so it is only billed while a scan runs.
 */
export class FoodScanner extends DurableObject<Env> implements Scanner {
  private read = (key: string) => {
    const value = (this.env as unknown as Record<string, unknown>)[key];
    return typeof value === 'string' ? value : undefined;
  };
  scan(kind: ScanKind, raw: ArrayBuffer, requestId: string, userId: string) { return edgeScan(kind, raw, requestId, userId, this.read); }
  foods(query: { q: string | undefined } | { fdcId: string }, requestId: string) { return edgeFoods(query, requestId, this.read); }
  prepareSave(userId: string, dto: Record<string, unknown>) { return edgePrepareSave(userId, dto, this.read); }
}

/** Placed in the western US: close to OpenAI and USDA, and never in a region OpenAI refuses (Asia can mean Hong Kong). */
export const getScanner = (env: Env): Scanner =>
  env.FOOD_SCANNER!.get(env.FOOD_SCANNER!.idFromName('main'), { locationHint: 'wnam' }) as unknown as Scanner;
