import { ModuleAccess } from './components/ModuleAccess';
import { LegacyRedirect } from './components/LegacyRedirect';
import { lazy, Suspense, useEffect, useRef } from "react";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { queryClient } from "@/lib/queryClient";
import {
  queryPersister,
  CACHE_MAX_AGE,
  CACHE_BUSTER,
  shouldDehydrateQuery,
  shouldDehydrateMutation,
} from "@/lib/queryPersister";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/hooks/AuthProvider";
import { PresenceProvider } from "@/hooks/PresenceProvider";
import { AppLoading } from '@/components/AppLoading';
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { AppShell } from "@/components/AppShell";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { useThemeStore } from "@/store/themeStore";
import { getThemeById } from "@/lib/themes";

const Auth = lazy(() => import("./pages/Auth"));
const Onboarding = lazy(() => import("./pages/Onboarding"));
const PendingApproval = lazy(() => import("./pages/PendingApproval"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Activities = lazy(() => import("./features/shift/pages/ActivitiesPage"));
const MyShift = lazy(() => import("./pages/MyShift"));
const Plants = lazy(() => import("./pages/Plants"));
const Hydraulics = lazy(() => import("./pages/Hydraulics"));
const Operations = lazy(() => import("./pages/Operations"));
const ROTrains = lazy(() => import("./pages/ROTrains"));
const Costs = lazy(() => import("./pages/Costs"));
const Maintenance = lazy(() => import("./pages/Maintenance"));
const Incidents = lazy(() => import("./pages/Incidents"));
const Employees = lazy(() => import("./pages/Employees"));
const Import = lazy(() => import("./pages/Import"));
const Compliance = lazy(() => import("./features/compliance/pages/CompliancePage"));
const Exports = lazy(() => import("./pages/Exports"));
const Admin = lazy(() => import("./pages/Admin"));
const Profile = lazy(() => import("./pages/Profile"));
const Help = lazy(() => import("./pages/Help"));
const MyCorrections = lazy(() => import("./pages/MyCorrections"));
const Privacy = lazy(() => import("./pages/Privacy"));
const Terms = lazy(() => import("./pages/Terms"));
const NotFound = lazy(() => import("./pages/NotFound"));
const PlantTopology = lazy(() => import("./pages/PlantTopology"));
const DataAnalysis  = lazy(() => import("./pages/DataAnalysis"));
const DataCorrections = lazy(() => import("./pages/DataCorrections"));
const ManagerScorecard = lazy(() => import("./pages/ManagerScorecard"));
const Chemicals = lazy(() => import("./pages/Chemicals"));
const Alerts = lazy(() => import("./pages/Alerts"));

const RouteFallback = () => (
  <AppLoading className="h-[60vh] w-full text-sm text-muted-foreground" />
);

/** Applies data-theme, .dark, color-scheme, and <meta name="theme-color"> to <html>. */
function ThemeEffect() {
  const colorTheme = useThemeStore((s) => s.colorTheme);
  const darkMode = useThemeStore((s) => s.darkMode);
  const themeMode = useThemeStore((s) => s.themeMode);
  const syncSystemDarkMode = useThemeStore((s) => s.syncSystemDarkMode);
  const isFirstMount = useRef(true);

  useEffect(() => {
    if (themeMode !== 'system' || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mql = window.matchMedia('(prefers-color-scheme: dark)');
    syncSystemDarkMode(mql.matches);
    const handler = (e: MediaQueryListEvent) => syncSystemDarkMode(e.matches);
    mql.addEventListener('change', handler);
    return () => mql.removeEventListener('change', handler);
  }, [themeMode, syncSystemDarkMode]);

  useEffect(() => {
    const applyTheme = () => {
      const root = document.documentElement;
      if (colorTheme && colorTheme !== 'default') {
        root.setAttribute('data-theme', colorTheme);
      } else {
        root.removeAttribute('data-theme');
      }
      root.classList.toggle('dark', darkMode);
      root.style.colorScheme = darkMode ? 'dark' : 'light';

      const themeMeta = getThemeById(colorTheme);
      const metaColor = darkMode
        ? (themeMeta.themeColorDark ?? themeMeta.swatches[0])
        : (themeMeta.themeColorLight ?? themeMeta.swatches[0]);
      const metaEl = document.querySelector('meta[name="theme-color"]');
      if (metaEl && metaColor) {
        metaEl.setAttribute('content', metaColor);
      }
    };

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const doc = document as Document & { startViewTransition?: (cb: () => void) => void };
    if (!isFirstMount.current && !prefersReducedMotion && typeof doc.startViewTransition === 'function') {
      doc.startViewTransition(() => {
        applyTheme();
      });
    } else {
      applyTheme();
    }
    isFirstMount.current = false;
  }, [colorTheme, darkMode]);

  return null;
}

const persistOptions = {
  persister: queryPersister,
  maxAge: CACHE_MAX_AGE,
  buster: CACHE_BUSTER,
  dehydrateOptions: {
    shouldDehydrateQuery,
    shouldDehydrateMutation,
  },
};

const App = () => (
  <PersistQueryClientProvider
    client={queryClient}
    persistOptions={persistOptions}
    onSuccess={() => {
      void queryClient.resumePausedMutations();
    }}
  >
    <ThemeEffect />
    <TooltipProvider>
      <Sonner position="top-center" />
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <AuthProvider>
          <PresenceProvider>
            <ErrorBoundary>
              <Suspense fallback={<RouteFallback />}>
              <Routes>
                <Route path="/auth" element={<Auth />} />
                <Route path="/privacy" element={<Privacy />} />
                <Route path="/terms" element={<Terms />} />
                <Route path="/onboarding" element={<Onboarding />} />
                <Route
                  path="/pending-approval"
                  element={
                    <ProtectedRoute>
                      <PendingApproval />
                    </ProtectedRoute>
                  }
                />
                <Route element={<ProtectedRoute><AppShell /></ProtectedRoute>}>
                  <Route path="/" element={<Dashboard />} />
                  <Route path="/activities" element={<Activities />} />
                  <Route path="/history" element={<Activities history />} />
                  <Route path="/shift" element={<MyShift />} />
                  <Route path="/plants" element={<ModuleAccess plantScoped><Plants /></ModuleAccess>} />
                  <Route path="/plants/:id" element={<ModuleAccess plantScoped><Plants /></ModuleAccess>} />
                  {/* P5-3: a well's detail page is a child route of its plant */}
                  <Route path="/plants/:id/wells/:wellId" element={<ModuleAccess plantScoped><Plants /></ModuleAccess>} />
                  <Route path="/hydraulics" element={<ModuleAccess plantScoped><Hydraulics /></ModuleAccess>} />
                  <Route path="/operations" element={<Operations />} />
                  <Route path="/ro-trains" element={<ROTrains />} />
                  {/* ── NEW ── */}
                  <Route path="/topology" element={<ModuleAccess plantScoped><PlantTopology /></ModuleAccess>} />
                  <Route path="/data-analysis" element={<ModuleAccess plantScoped><DataAnalysis /></ModuleAccess>} />
                  <Route path="/costs" element={<ModuleAccess plantScoped><Costs /></ModuleAccess>} />
                  <Route path="/maintenance" element={<ModuleAccess plantScoped><Maintenance /></ModuleAccess>} />
                  <Route path="/incidents" element={<Incidents />} />
                  <Route path="/employees" element={<ModuleAccess><Employees /></ModuleAccess>} />
                  <Route path="/data-corrections" element={<DataCorrections />} />
                  <Route path="/manager-scorecard" element={<ModuleAccess plantScoped><ManagerScorecard /></ModuleAccess>} />
                  <Route path="/scorecard" element={<LegacyRedirect to="/manager-scorecard" />} />
                  <Route path="/import" element={<ModuleAccess plantScoped><Import /></ModuleAccess>} />
                  <Route path="/exports" element={<Exports />} />
                  <Route path="/compliance" element={<ModuleAccess plantScoped><Compliance /></ModuleAccess>} />
                  <Route path="/alerts" element={<Alerts />} />
                  <Route path="/admin" element={<ModuleAccess><Admin /></ModuleAccess>} />
                  <Route path="/profile" element={<Profile />} />
                  <Route path="/help" element={<Help />} />
                  <Route path="/my-corrections" element={<MyCorrections />} />
                  {/* Phase 1 UI/UX overhaul pillar aliases (non-breaking) */}
                  <Route path="/pulse" element={<LegacyRedirect to="/?view=pulse" />} />
                  <Route path="/logbook" element={<LegacyRedirect to="/ro-trains" />} />
                  <Route path="/logbook/hourly" element={<LegacyRedirect to="/ro-trains?tab=pretreat-ro" />} />
                  <Route path="/logbook/daily" element={<LegacyRedirect to="/operations" />} />
                  <Route path="/logbook/activities" element={<LegacyRedirect to="/ro-trains?tab=activities" />} />
                  <Route path="/logbook/shift" element={<LegacyRedirect to="/ro-trains?tab=shift" />} />
                  <Route path="/review" element={<LegacyRedirect to="/data-corrections" />} />
                  <Route path="/review/analysis" element={<LegacyRedirect to="/data-analysis" />} />
                  <Route path="/review/scorecard" element={<LegacyRedirect to="/manager-scorecard" />} />
                  <Route path="/review/costs" element={<LegacyRedirect to="/costs" />} />
                  <Route path="/review/exports" element={<LegacyRedirect to="/exports" />} />
                  <Route path="/assets" element={<LegacyRedirect to="/plants" />} />
                  <Route path="/assets/hydraulics" element={<LegacyRedirect to="/hydraulics" />} />
                  <Route path="/assets/topology" element={<LegacyRedirect to="/topology" />} />
                  {/* Legacy redirect shim — Chemical Dosing moved to RO Trains */}
                  <Route path="/chemicals" element={<Chemicals />} />
                </Route>
                <Route path="*" element={<NotFound />} />
              </Routes>
              </Suspense>
            </ErrorBoundary>
          </PresenceProvider>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </PersistQueryClientProvider>
);

export default App;
