// core/events.ts — OWNER: Lead. In-process, synchronous, typed event bus: how modules react to each other
// without importing each other. A handler that throws is logged and does NOT break the emitter.
import { log } from './logger.ts';

export interface Events {
  'ledger.posted': { entryId: number; kind: string; refType: string | null; refId: string | null; lines: Array<{ account: string; amountMinor: number }> };
  'config.changed': { path: string; oldValue: unknown; newValue: unknown; actorId: string };

  // identity (Agent 5)
  'client.registered': { userId: string; referralCode: string | null; campaign: string | null };
  'client.status_changed': { userId: string };                       // KYC / appropriateness / category changed
  'review.decided': { reviewId: string; userId: string; type: 'kyc' | 'professional' | 'partner'; status: 'approved' | 'rejected'; decidedBy: string };

  // funding (Agent 4)
  'account.created': { accountId: string; userId: string };
  'account.updated': { accountId: string };                           // leverage / status changed
  'deposit.completed': { depositId: string; userId: string; currency: string; amountMinor: number; isFirstDeposit: boolean };
  'withdrawal.updated': { withdrawalId: string; userId: string; status: string };

  // trading (Agent 3)
  'position.opened': { positionId: string; accountId: string; userId: string; symbol: string; side: 'buy' | 'sell'; volumeCl: number; fillId: string; isDemo: boolean };
  /** Emitted once per closing fill (full or partial). volumeCl is the volume closed by THIS fill. */
  'position.closed': { positionId: string; fillId: string; accountId: string; userId: string; symbol: string; side: 'buy' | 'sell'; volumeCl: number;
    reason: string; openTime: number; closeTime: number; pnlMinor: number; currency: string; accountType: 'standard' | 'raw' | 'demo'; isDemo: boolean };
  'margin.call': { accountId: string; userId: string; marginLevel: number };
  'margin.stop_out': { accountId: string; userId: string; marginLevel: number; closedPositionIds: string[] };
  'margin.nbp_reset': { accountId: string; userId: string; amountMinor: number };

  // partners (Agent 6)
  'commission.booked': { commissionId: string; partnerId: string; amountMinor: number; kind: string };
}

type Handler<K extends keyof Events> = (payload: Events[K]) => void;
const handlers = new Map<string, Array<(p: any) => void>>();

export const bus = {
  on<K extends keyof Events>(event: K, handler: Handler<K>): void {
    const list = handlers.get(event) ?? [];
    list.push(handler); handlers.set(event, list);
  },
  emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    for (const h of handlers.get(event) ?? []) {
      try { h(payload); } catch (e) { log.error(`event handler failed: ${event}`, e); }
    }
  },
  /** tests only */
  reset(): void { handlers.clear(); },
};
