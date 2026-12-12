// shared/ui.tsx — OWNER: Lead. Shared building blocks so all 8 screens look like one product.
// Shell (navy header + risk warning + footer with legal details), Card, Stat, Badge/StatusBadge, DataTable, Field, Modal, Tabs, toast(), Spinner.
import { lazy, Suspense, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { useLang } from './i18n';
import { useConfig } from './config';
import { useAuth, homeFor } from './auth';

const Bell = lazy(() => import('./notifications/Bell'));

export function Spinner() { return <div className="spinner" role="status" aria-label="Loading" />; }

/** The CFD risk warning, from config, in the current language. Shown on every page by Shell. */
export function RiskWarning({ compact = true }: { compact?: boolean }) {
  const { tr, t } = useLang();
  const cfg = useConfig();
  const text = tr(cfg.riskWarning).replace('{pct}', String(cfg.legal.retailLossPercent));
  return (
    <aside className={compact ? 'risk-banner' : 'alert warn'} role="note" aria-label={t('common.riskWarning')} data-testid="risk-warning">
      <div className={compact ? 'container' : undefined}><strong>{t('common.riskWarning')}: </strong>{text}</div>
    </aside>
  );
}

export interface NavItem { to: string; label: string; end?: boolean; }

/**
 * Page frame used by EVERY screen: skip link, navy header, language switch, notifications bell (signed-in users),
 * risk warning (visible without scrolling), main landmark, footer with the legal entity details from config.
 */
export function Shell({ nav = [], subnav, actions, children, wide }: { nav?: NavItem[]; subnav?: NavItem[]; actions?: ReactNode; children: ReactNode; wide?: boolean }) {
  const { t, lang, setLang } = useLang();
  const cfg = useConfig();
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const L = cfg.legal;
  return (
    <div className="app">
      <a className="skip-link" href="#main">{t('common.skip')}</a>
      <header className="header">
        <div className={`container header-inner${wide ? ' wide' : ''}`}>
          <Link to="/" className="brand" aria-label={t('common.brand')}><span className="brand-mark" aria-hidden="true">M</span><span>{t('common.brand')}</span></Link>
          <nav className={`nav${open ? ' open' : ''}`} aria-label={t('common.menu')} onClick={() => setOpen(false)}>
            {nav.map((n) => <NavLink key={n.to} to={n.to} end={n.end}>{n.label}</NavLink>)}
          </nav>
          <span className="spacer" />
          {actions}
          {user && <Suspense fallback={null}><Bell /></Suspense>}
          <button className="icon-btn lang-btn" onClick={() => setLang(lang === 'en' ? 'ar' : 'en')} aria-label={t('common.languageLabel')} data-testid="lang-switch">{t('common.language')}</button>
          {user
            ? <><Link className="btn small" to={homeFor(user.role)} data-testid="home-link">{t(user.role === 'client' ? 'nav.portal' : user.role === 'ib_partner' ? 'nav.partner' : 'nav.backoffice')}</Link>
                <button className="icon-btn" onClick={() => void logout()} data-testid="logout">{t('common.logout')}</button></>
            : null}
          {nav.length > 0 && <button className="menu-btn" aria-expanded={open} aria-label={t('common.menu')} onClick={() => setOpen(!open)}>☰</button>}
        </div>
        {subnav && subnav.length > 0 && (
          <div className="subnav"><div className={`container${wide ? ' wide' : ''}`}>{subnav.map((n) => <NavLink key={n.to} to={n.to} end={n.end}>{n.label}</NavLink>)}</div></div>
        )}
      </header>
      <RiskWarning />
      <main id="main" className="app-main" tabIndex={-1}>{children}</main>
      <footer className="footer">
        <div className={`container stack${wide ? ' wide' : ''}`}>
          <div className="legal-line" data-testid="footer-legal">{t('footer.regulated', { entity: L.entityName, regulator: L.regulatorName, licence: L.licenceNumber })} {t('footer.office', { address: L.registeredOffice })}</div>
          <div>{useLang().tr(cfg.riskWarning).replace('{pct}', String(L.retailLossPercent))}</div>
          <div className="row between"><span>© {new Date().getFullYear()} {L.entityName}. {t('footer.rights')}</span><Link to="/legal">{t('footer.legal')}</Link></div>
          <div className="small">{t('common.placeholderNote')}</div>
        </div>
      </footer>
    </div>
  );
}

export function Card({ title, actions, children, flush, className = '', ...rest }: { title?: ReactNode; actions?: ReactNode; children?: ReactNode; flush?: boolean; className?: string } & Record<string, any>) {
  return (
    <section className={`card${flush ? ' flush' : ''} ${className}`} {...rest}>
      {(title || actions) && <h2 className="card-title"><span>{title}</span>{actions}</h2>}
      {children}
    </section>
  );
}
export function Stat({ label, value, sub, tone }: { label: ReactNode; value: ReactNode; sub?: ReactNode; tone?: 'ok' | 'warn' | 'bad' }) {
  return <div className="card stat"><span className="label">{label}</span><span className={`value num${tone === 'ok' ? ' up' : tone === 'bad' ? ' down' : ''}`}>{value}</span>{sub && <span className="small muted">{sub}</span>}</div>;
}

export type Tone = 'ok' | 'warn' | 'bad' | 'buy' | 'sell' | 'neutral';
export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`badge${tone === 'neutral' ? '' : ' ' + tone}`}>{children}</span>;
}
const STATUS_TONE: Record<string, Tone> = {
  approved: 'ok', completed: 'ok', paid: 'ok', active: 'ok', passed: 'ok', filled: 'ok', open: 'ok', clear: 'ok', booked: 'ok', ok: 'ok', done: 'ok', verified: 'ok', pass: 'ok',
  pending: 'warn', pending_approval: 'warn', awaiting_confirmation: 'warn', not_started: 'warn', not_taken: 'warn', queued: 'warn', margin_call: 'warn', close_only: 'warn', in_review: 'warn', flagged: 'warn',
  rejected: 'bad', failed: 'bad', cancelled: 'bad', disabled: 'bad', suspended: 'bad', stop_out: 'bad', match: 'bad', locked: 'bad', closed: 'neutral', expired: 'neutral', breaks: 'bad', fail: 'bad',
};
/** Green / yellow / red label for any backend status value. `label` overrides the text (pass a translated string). */
export function StatusBadge({ status, label }: { status: string; label?: ReactNode }) {
  return <Badge tone={STATUS_TONE[status] ?? 'neutral'}>{label ?? status.replace(/_/g, ' ')}</Badge>;
}

export interface Column<T> { key: string; header: ReactNode; render: (row: T) => ReactNode; end?: boolean; }
export function DataTable<T>({ columns, rows, rowKey, empty, caption, onRowClick }: { columns: Column<T>[]; rows: T[]; rowKey: (row: T) => string | number; empty?: ReactNode; caption?: string; onRowClick?: (row: T) => void }) {
  const { t } = useLang();
  return (
    <div className="table-wrap">
      <table className="table">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead><tr>{columns.map((c) => <th key={c.key} scope="col" className={c.end ? 'end' : undefined}>{c.header}</th>)}</tr></thead>
        <tbody>
          {rows.length === 0
            ? <tr><td colSpan={columns.length} className="empty">{empty ?? t('common.none')}</td></tr>
            : rows.map((r) => (
              <tr key={rowKey(r)} onClick={onRowClick ? () => onRowClick(r) : undefined} style={onRowClick ? { cursor: 'pointer' } : undefined}>
                {columns.map((c) => <td key={c.key} className={c.end ? 'end' : undefined}>{c.render(r)}</td>)}
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}

/** Labelled form control with hint and error, wired for screen readers. Pass the input as a render function. */
export function Field({ label, hint, error, children }: { label: ReactNode; hint?: ReactNode; error?: ReactNode; children: (props: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }) => ReactNode }) {
  const id = useId();
  const describedBy = [hint ? `${id}-h` : '', error ? `${id}-e` : ''].filter(Boolean).join(' ') || undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined })}
      {hint && <span id={`${id}-h`} className="hint">{hint}</span>}
      {error && <span id={`${id}-e`} className="error" role="alert">{error}</span>}
    </div>
  );
}

export function Modal({ title, onClose, children, footer }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const { t } = useLang();
  const titleId = useId();
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} ref={ref}>
        <div className="row between" style={{ marginBottom: 10 }}>
          <h2 id={titleId} style={{ margin: 0 }}>{title}</h2>
          <button className="btn secondary small" onClick={onClose} aria-label={t('common.close')}>✕</button>
        </div>
        {children}
        {footer && <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>{footer}</div>}
      </div>
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: Array<{ id: T; label: ReactNode }>; value: T; onChange: (id: T) => void }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((tb) => <button key={tb.id} role="tab" aria-selected={value === tb.id} onClick={() => onChange(tb.id)}>{tb.label}</button>)}
    </div>
  );
}

// ── toasts ──
type ToastItem = { id: number; text: string; tone?: 'ok' | 'bad' | 'warn' };
let pushToast: ((t: ToastItem) => void) | null = null;
let toastSeq = 0;
/** Show a short message in the corner (announced to screen readers). */
export function toast(text: string, tone?: 'ok' | 'bad' | 'warn'): void { pushToast?.({ id: ++toastSeq, text, tone }); }
export function ToastHost() {
  const [items, setItems] = useState<ToastItem[]>([]);
  useEffect(() => {
    pushToast = (t) => { setItems((x) => [...x.slice(-3), t]); setTimeout(() => setItems((x) => x.filter((i) => i.id !== t.id)), 5000); };
    return () => { pushToast = null; };
  }, []);
  return <div className="toast-host" role="status" aria-live="polite">{items.map((i) => <div key={i.id} className={`toast ${i.tone ?? ''}`}>{i.text}</div>)}</div>;
}
