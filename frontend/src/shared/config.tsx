// shared/config.tsx — OWNER: Lead. Business config from GET /api/public/config: the SAME source the trading system uses
// (WEB-03, GEN-02). Never hard-code a business value, legal name, spread, leverage or the risk warning in a component.
//   const cfg = useConfig();
//   <Ph path="accountTypes.standard.minDepositMinor">${money(cfg.accountTypes.standard.minDepositMinor)}</Ph>
//        → renders "[$100.00]" with a dashed highlight while the path is listed in config.unconfirmed, plain text once confirmed.
//   Legal strings such as cfg.legal.regulatorName are already "[REGULATOR NAME]" until the owner fills them in.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';
import { Spinner } from './ui';

export interface PublicConfig {
  legal: Record<string, any>;
  riskWarning: { en: string; ar: string };
  currencies: string[];
  accountTypes: any; leverageCaps: Record<'retail' | 'professional', Record<string, number>>; risk: any; limits: any; appropriateness: any; partners: any;
  instruments: Record<string, { name: string; class: string; base: string; quote: string; contractSize: number; digits: number; pipSize: number;
    rawSpreadPips: number; standardMarkupPips: number; swapLongPips: number; swapShortPips: number; hours: string; refPrice: number }>;
  tradingHours: any;
  unconfirmed: string[];
}

const Ctx = createContext<{ cfg: PublicConfig; reload(): void } | null>(null);

export function ConfigProvider({ children }: { children: ReactNode }) {
  const [cfg, setCfg] = useState<PublicConfig | null>(null);
  const [err, setErr] = useState(false);
  const load = () => { api.get<PublicConfig>('/api/public/config').then((c) => { setCfg(c); setErr(false); }).catch(() => setErr(true)); };
  useEffect(load, []);
  if (!cfg) return <div className="page-center">{err ? <button className="btn" onClick={load}>Retry / أعد المحاولة</button> : <Spinner />}</div>;
  return <Ctx.Provider value={{ cfg, reload: load }}>{children}</Ctx.Provider>;
}

export function useConfig(): PublicConfig { return useContext(Ctx)!.cfg; }
export function useConfigReload(): () => void { return useContext(Ctx)!.reload; }

export function isUnconfirmed(cfg: PublicConfig, path: string): boolean {
  return cfg.unconfirmed.some((u) => path === u || path.startsWith(u + '.'));
}

/** Wraps a config-driven value; shows it in [brackets] while the owner has not confirmed it. */
export function Ph({ path, children }: { path: string; children: ReactNode }) {
  const cfg = useConfig();
  if (!isUnconfirmed(cfg, path)) return <>{children}</>;
  return <span className="placeholder" title="Placeholder — to be confirmed by the owner">[{children}]</span>;
}

export const assetGroupOf = (cls: string): 'fx' | 'bullion' | 'energy' => (cls === 'gold' || cls === 'silver' ? 'bullion' : cls === 'energy' ? 'energy' : 'fx');
