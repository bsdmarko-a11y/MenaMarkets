// core/registry.ts — OWNER: Lead. Service locator. Each module registers its implementation in register();
// other modules read `services.<name>` at CALL time (never at import time), so start-up order does not matter.
import type { Services } from './contracts.ts';

const impl: Partial<Services> = {};

export const services: Services = new Proxy({} as Services, {
  get(_t, name: string) {
    const s = (impl as any)[name];
    if (!s) throw new Error(`Service "${name}" is not registered yet`);
    return s;
  },
  has(_t, name: string) { return name in impl; },
});

export function provide<K extends keyof Services>(name: K, service: Services[K]): void { impl[name] = service; }
export function hasService(name: keyof Services): boolean { return !!impl[name]; }
/** tests only */
export function clearServices(): void { for (const k of Object.keys(impl)) delete (impl as any)[k]; }
