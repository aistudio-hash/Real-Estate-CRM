import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Skeleton } from '@/components/ui/feedback';

// Route-level code splitting: Home ships in the main chunk; heavier routes load on demand.
const LeadsPage = lazy(() => import('@/pages/Leads').then((m) => ({ default: m.LeadsPage })));
const DesignSystemPage = lazy(() => import('@/pages/DesignSystem').then((m) => ({ default: m.DesignSystemPage })));
import { AppShell } from '@/components/shell/AppShell';
import { HomePage } from '@/pages/Home';
import { PlaceholderPage } from '@/pages/Placeholder';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<HomePage />} />
          <Route path="leads" element={<Suspense fallback={<Skeleton className="h-96" />}><LeadsPage /></Suspense>} />
          <Route path="design-system" element={<Suspense fallback={<Skeleton className="h-96" />}><DesignSystemPage /></Suspense>} />
          <Route path="pipeline" element={<PlaceholderPage title="Live funnel workspace" sprint="Sprint 4" />} />
          <Route path="inbox" element={<PlaceholderPage title="Unified inbox" sprint="Sprint 5" />} />
          <Route path="ai-calling" element={<PlaceholderPage title="AI calling" sprint="Sprint 5" />} />
          <Route path="projects" element={<PlaceholderPage title="Projects" sprint="Sprint 3" />} />
          <Route path="site-visits" element={<PlaceholderPage title="Site visits" sprint="Sprint 6" />} />
          <Route path="reports" element={<PlaceholderPage title="Reports" sprint="Sprint 7" />} />
          <Route path="*" element={<PlaceholderPage title="This page" sprint="a later sprint" />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
