// shared/i18n.tsx — OWNER: Lead. English + Arabic on every screen, with right-to-left layout for Arabic (GEN-01).
//
// Usage:
//   registerMessages({ en: { 'wallet.title': 'Wallet' }, ar: { 'wallet.title': 'المحفظة' } });   // once, at module top level
//   const { t, lang, setLang, tr, dir } = useLang();
//   t('wallet.title')                      → string in the current language
//   t('wallet.min', { amount: '$100' })    → replaces {amount}
//   tr({ en: '…', ar: '…' })               → pick from a bilingual object (API notifications, config, content)
// Every visible string MUST go through t() or tr(). A missing Arabic key shows the key in the UI on purpose, so QA catches it.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type Lang = 'en' | 'ar';
type Dict = Record<string, string>;
const messages: Record<Lang, Dict> = { en: {}, ar: {} };

export function registerMessages(m: { en: Dict; ar: Dict }): void {
  Object.assign(messages.en, m.en);
  Object.assign(messages.ar, m.ar);
}

function format(s: string, vars?: Record<string, string | number>): string {
  return vars ? s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`)) : s;
}
export function translate(lang: Lang, key: string, vars?: Record<string, string | number>): string {
  const s = messages[lang][key];
  return s === undefined ? key : format(s, vars);
}

interface LangCtx {
  lang: Lang; dir: 'ltr' | 'rtl'; setLang(l: Lang): void;
  t(key: string, vars?: Record<string, string | number>): string;
  tr(obj: { en: string; ar: string } | null | undefined): string;
}
const Ctx = createContext<LangCtx | null>(null);
const STORAGE_KEY = 'mm.lang';

function initialLang(): Lang {
  const q = new URLSearchParams(location.search).get('lang');
  if (q === 'ar' || q === 'en') return q;
  const s = localStorage.getItem(STORAGE_KEY);
  if (s === 'ar' || s === 'en') return s;
  return navigator.language?.toLowerCase().startsWith('ar') ? 'ar' : 'en';
}

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    localStorage.setItem(STORAGE_KEY, lang);
  }, [lang, dir]);
  // Switching language never navigates or reloads, so open screens keep their state (PLT-10).
  const setLang = useCallback((l: Lang) => setLangState(l), []);
  const value = useMemo<LangCtx>(() => ({
    lang, dir, setLang,
    t: (key, vars) => translate(lang, key, vars),
    tr: (obj) => (obj ? obj[lang] || obj.en || '' : ''),
  }), [lang, dir, setLang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLang(): LangCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useLang outside LangProvider');
  return c;
}

// Strings used by the shared shell.
registerMessages({
  en: {
    'common.brand': 'Mena Markets', 'common.openAccount': 'Open account', 'common.tryDemo': 'Try demo', 'common.login': 'Log in', 'common.logout': 'Log out',
    'common.menu': 'Menu', 'common.skip': 'Skip to main content', 'common.language': 'العربية', 'common.languageLabel': 'Switch language to Arabic',
    'common.loading': 'Loading…', 'common.save': 'Save', 'common.cancel': 'Cancel', 'common.confirm': 'Confirm', 'common.close': 'Close', 'common.back': 'Back', 'common.next': 'Next',
    'common.submit': 'Submit', 'common.search': 'Search', 'common.retry': 'Try again', 'common.yes': 'Yes', 'common.no': 'No', 'common.none': 'Nothing to show yet',
    'common.error': 'Something went wrong. Please try again.', 'common.riskWarning': 'Risk warning', 'common.placeholderNote': 'Values in [brackets] are placeholders awaiting confirmation.',
    'footer.regulated': '{entity} is authorised and regulated by {regulator}, licence no. {licence}.', 'footer.office': 'Registered office: {address}',
    'footer.legal': 'Legal documents', 'footer.rights': 'All rights reserved.',
    'nav.portal': 'Client portal', 'nav.trader': 'MenaTrader', 'nav.partner': 'Partner portal', 'nav.backoffice': 'Back office',
  },
  ar: {
    'common.brand': 'مينا ماركتس', 'common.openAccount': 'افتح حساباً', 'common.tryDemo': 'جرّب الحساب التجريبي', 'common.login': 'تسجيل الدخول', 'common.logout': 'تسجيل الخروج',
    'common.menu': 'القائمة', 'common.skip': 'انتقل إلى المحتوى الرئيسي', 'common.language': 'English', 'common.languageLabel': 'تغيير اللغة إلى الإنجليزية',
    'common.loading': 'جارٍ التحميل…', 'common.save': 'حفظ', 'common.cancel': 'إلغاء', 'common.confirm': 'تأكيد', 'common.close': 'إغلاق', 'common.back': 'رجوع', 'common.next': 'التالي',
    'common.submit': 'إرسال', 'common.search': 'بحث', 'common.retry': 'أعد المحاولة', 'common.yes': 'نعم', 'common.no': 'لا', 'common.none': 'لا يوجد ما يُعرض حتى الآن',
    'common.error': 'حدث خطأ ما. يرجى المحاولة مرة أخرى.', 'common.riskWarning': 'تحذير المخاطر', 'common.placeholderNote': 'القيم بين [قوسين] مؤقتة بانتظار التأكيد.',
    'footer.regulated': '{entity} مرخّصة وخاضعة لرقابة {regulator}، ترخيص رقم {licence}.', 'footer.office': 'المكتب المسجّل: {address}',
    'footer.legal': 'المستندات القانونية', 'footer.rights': 'جميع الحقوق محفوظة.',
    'nav.portal': 'بوابة العميل', 'nav.trader': 'مينا تريدر', 'nav.partner': 'بوابة الشركاء', 'nav.backoffice': 'المكتب الخلفي',
  },
});
