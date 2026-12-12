// App.tsx — OWNER: Lead. Top-level routing. Each area is owned by one agent and lazy-loaded.
//   /                site        Agent 2   public website
//   /login /signup /onboarding /portal/*   Agent 2   client portal (src/portal)
//   /trader/*        trader      Agent 2   MenaTrader
//   /partner/*       partner     Agent 6   IB / affiliate portal (incl. partner sign-up)
//   /backoffice/*    backoffice  Agent 7   staff dashboard
//   /report          report      Agent 8   hard-rules test report
import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Spinner } from './shared/ui';

const Site = lazy(() => import('./site/index'));
const Portal = lazy(() => import('./portal/index'));
const Trader = lazy(() => import('./trader/index'));
const Partner = lazy(() => import('./partner/index'));
const Backoffice = lazy(() => import('./backoffice/index'));
const Report = lazy(() => import('./report/index'));

export default function App() {
  return (
    <Suspense fallback={<div className="page-center"><Spinner /></div>}>
      <Routes>
        <Route path="/login/*" element={<Portal />} />
        <Route path="/signup/*" element={<Portal />} />
        <Route path="/onboarding/*" element={<Portal />} />
        <Route path="/portal/*" element={<Portal />} />
        <Route path="/trader/*" element={<Trader />} />
        <Route path="/partner/*" element={<Partner />} />
        <Route path="/backoffice/*" element={<Backoffice />} />
        <Route path="/report/*" element={<Report />} />
        <Route path="/*" element={<Site />} />
      </Routes>
    </Suspense>
  );
}
