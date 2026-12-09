import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { PortalProvider } from './context/PortalContext';
import { AppShell } from './components/AppShell';
import { AuthModal } from './components/AuthModal';
import { LandingPage } from './pages/LandingPage';

// Code-split portal pages for optimal consumer-laptop performance
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const AssistantPage = lazy(() => import('./pages/AssistantPage').then((m) => ({ default: m.AssistantPage })));
const CollegeExplorerPage = lazy(() =>
  import('./pages/CollegeExplorerPage').then((m) => ({ default: m.CollegeExplorerPage }))
);
const EligibilityCheckerPage = lazy(() =>
  import('./pages/EligibilityCheckerPage').then((m) => ({ default: m.EligibilityCheckerPage }))
);
const ComparisonPage = lazy(() => import('./pages/ComparisonPage').then((m) => ({ default: m.ComparisonPage })));
const CourseAdvisorPage = lazy(() =>
  import('./pages/CourseAdvisorPage').then((m) => ({ default: m.CourseAdvisorPage }))
);
const ScholarshipsPage = lazy(() => import('./pages/ScholarshipsPage').then((m) => ({ default: m.ScholarshipsPage })));
const DocumentCenterPage = lazy(() =>
  import('./pages/DocumentCenterPage').then((m) => ({ default: m.DocumentCenterPage }))
);
const KnowledgeCenterPage = lazy(() =>
  import('./pages/KnowledgeCenterPage').then((m) => ({ default: m.KnowledgeCenterPage }))
);
const AdminDashboardPage = lazy(() =>
  import('./pages/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const SavedCollegesPage = lazy(() =>
  import('./pages/SavedAndHelpPages').then((m) => ({ default: m.SavedCollegesPage }))
);
const HelpPage = lazy(() => import('./pages/SavedAndHelpPages').then((m) => ({ default: m.HelpPage })));

function PageLoader() {
  return (
    <div className="mx-auto max-w-5xl py-10 text-sm text-[#071830] dark:text-[#E9D4B5]">
      Loading workspace...
    </div>
  );
}

function PortalRoute({ element }: { element: React.ReactNode }) {
  return (
    <AppShell>
      <Suspense fallback={<PageLoader />}>{element}</Suspense>
    </AppShell>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <PortalProvider>
        <AuthModal />
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/dashboard" element={<PortalRoute element={<DashboardPage />} />} />
          <Route path="/assistant" element={<PortalRoute element={<AssistantPage />} />} />
          <Route path="/colleges" element={<PortalRoute element={<CollegeExplorerPage />} />} />
          <Route path="/eligibility" element={<PortalRoute element={<EligibilityCheckerPage />} />} />
          <Route path="/compare" element={<PortalRoute element={<ComparisonPage />} />} />
          <Route path="/courses" element={<PortalRoute element={<CourseAdvisorPage />} />} />
          <Route path="/scholarships" element={<PortalRoute element={<ScholarshipsPage />} />} />
          <Route path="/documents" element={<PortalRoute element={<DocumentCenterPage />} />} />
          <Route path="/saved" element={<PortalRoute element={<SavedCollegesPage />} />} />
          <Route path="/knowledge" element={<PortalRoute element={<KnowledgeCenterPage />} />} />
          <Route path="/help" element={<PortalRoute element={<HelpPage />} />} />
          <Route path="/settings" element={<PortalRoute element={<SettingsPage />} />} />
          <Route path="/admin" element={<PortalRoute element={<AdminDashboardPage />} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </PortalProvider>
    </BrowserRouter>
  );
}
