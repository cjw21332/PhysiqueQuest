import { DurableObject } from 'cloudflare:workers';
import { edgeFoods, edgePrepareSave, edgeScan, type EdgePrepared, type EdgeReply, type EdgeScanReply, type FoodQuery, type ScanKind } from 'backend-scanner';
import { getDb } from '../db';
import type { Env } from '../env';

export interface Scanner {
  scan(kind: ScanKind, raw: ArrayBuffer, requestId: string, userId: string): Promise<EdgeScanReply>;
  foods(query: FoodQuery, requestId: string): Promise<EdgeReply>;
  prepareSave(userId: string, dto: Record<string, unknown>): Promise<EdgePrepared>;
}

/**
 * Runs the photo, OpenAI and USDA work. A Durable Object because a Free-plan Worker request gets 10 ms of CPU.
 * It opens no database connection of its own: learned foods are read and saved through the MongoHolder, so it is only billed while it works.
 */
export class FoodScanner extends DurableObject<Env> implements Scanner {
  private read = (key: string) => {
    const value = (this.env as unknown as Record<string, unknown>)[key];
    return typeof value === 'string' ? value : undefined;
  };
  scan(kind: ScanKind, raw: ArrayBuffer, requestId: string, userId: string) { return edgeScan(kind, raw, requestId, userId, this.read, getDb(this.env)); }
  foods(query: FoodQuery, requestId: string) { return edgeFoods(query, requestId, this.read, getDb(this.env)); }
  prepareSave(userId: string, dto: Record<string, unknown>) { return edgePrepareSave(userId, dto, this.read, getDb(this.env)); }
}

/** Placed in the western US: close to OpenAI and USDA, and never in a region OpenAI refuses (Asia can mean Hong Kong). */
export const getScanner = (env: Env): Scanner =>
  env.FOOD_SCANNER!.get(env.FOOD_SCANNER!.idFromName('main'), { locationHint: 'wnam' }) as unknown as Scanner;
