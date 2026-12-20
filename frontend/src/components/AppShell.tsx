import { useRef, useEffect, useState, useCallback } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { TopBar } from './TopBar';
import { MobileBottomNav } from './mobile/MobileBottomNav';
import { AppSidebar } from './AppSidebar';
import { OfflineBanner } from './OfflineBanner';
import { IdleIdentityBanner } from './identity/IdleIdentityBanner';
import { SidebarProvider } from '@/components/ui/sidebar';
import { useScrollRestore } from '@/hooks/useScrollRestore';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { usePageViewTracking } from '@/hooks/usePageViewTracking';
import { useBackgroundSync } from '@/hooks/useBackgroundSync';
import { useTrainDataRealtime } from '@/hooks/useTrainDataRealtime';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { PullToRefreshIndicator } from './PullToRefresh';
import { ShiftHandoverModal } from './ShiftHandoverModal';
import { AlertsRuntime } from '@/features/notifications/AlertsRuntime';
import { CommandPalette } from '@/components/CommandPalette';
import { useCommandPaletteShortcut } from '@/hooks/useCommandPaletteShortcut';
import { useQueryClient } from '@tanstack/react-query';
import { usePlantStore } from '@/store/plantStore';
import { extractPlantIdFromPath, resolveProblemLink } from '@/features/notifications/lib/notificationNavigation';
import { ErrorBoundary } from './ErrorBoundary';

/**
 * BackgroundSyncMount
 *
 * Isolated component that owns the background-sync lifecycle.
 * Kept separate so that sync re-renders (status changes) do NOT
 * propagate to the AppShell tree — only SyncIndicator (in TopBar)
 * reads from syncStore and re-renders itself.
 */
function BackgroundSyncMount() {
  useBackgroundSync();
  return null;
}

/**
 * TrainRealtimeMount
 *
 * Isolated component that owns the Supabase Realtime subscriptions for
 * ro_train_readings / ro_pretreatment_readings / train_status_log inserts
 * (hooks/useTrainDataRealtime.ts). Same isolation rationale as
 * BackgroundSyncMount: it renders nothing, so channel bookkeeping never
 * re-renders the shell tree.
 */
function TrainRealtimeMount() {
  useTrainDataRealtime();
  return null;
}


/**
 * PageAnimationWrapper
 *
 * Applies the page-enter CSS animation on every route change WITHOUT
 * using React's `key` prop on <main>. Using key={pathname} on <main>
 * fully unmounts + remounts the page subtree, which:
 *   - destroys in-memory filter / search / form state
 *   - prevents useTabPersist and controlled inputs from surviving navigation
 *
 * Instead we imperatively re-trigger the animation class on pathname change
 * by removing and re-adding it in a rAF cycle. The DOM node stays mounted,
 * so React state in child components is fully preserved between navigations.
 */
function PageAnimationWrapper({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  const divRef = useRef<HTMLDivElement>(null);
  const prevPathRef = useRef<string>(pathname);

  useEffect(() => {
    // Skip animation on initial mount (prevPath === current path)
    if (prevPathRef.current === pathname) return;
    prevPathRef.current = pathname;

    const el = divRef.current;
    if (!el) return;

    // Remove the class, force a reflow, then re-add it so the animation
    // fires from the start even if the class was already present.
    el.classList.remove('page-enter');
    // eslint-disable-next-line @typescript-eslint/no-unused-expressions
    el.offsetHeight; // trigger reflow
    el.classList.add('page-enter');
  }, [pathname]);

  return (
    <div
      ref={divRef}
      // Bottom padding must clear BottomNav's own height *plus* its safe-area
      // inset (added alongside this) or the last bit of scrollable content on
      // notched phones ends up hidden behind the nav bar. md:pb-8 is untouched
      // since BottomNav is md:hidden on desktop.
      className="flex-1 min-w-0 max-w-[1540px] w-full mx-auto px-4 sm:px-6 xl:px-9 py-5 lg:py-7 pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-8"
    >
      {children}
    </div>
  );
}

export function AppShell() {
  useScrollRestore();
  useDocumentTitle();
  usePageViewTracking();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const openPalette = useCallback(() => setPaletteOpen(true), []);
  useCommandPaletteShortcut(openPalette);

  // Route Web Push notification clicks directly to the problem inside the SPA
  // when an app window is already open (sent by public/sw-push.js).
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const handleMessage = (event: MessageEvent<{ type?: string; path?: string }>) => {
      if (event.data?.type !== 'PWRI_NOTIFICATION_NAVIGATE') return;
      const safePath = resolveProblemLink({ linkPath: event.data.path });
      if (!safePath) return;
      const plantId = extractPlantIdFromPath(safePath);
      if (plantId) {
        usePlantStore.getState().setSelectedPlantId(plantId);
      }
      navigate(safePath);
    };
    navigator.serviceWorker.addEventListener('message', handleMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleMessage);
    };
  }, [navigate]);

  const pullState = usePullToRefresh({
    onRefresh: async () => {
      // Invalidate all active queries so live telemetry & readings refresh instantly
      await queryClient.invalidateQueries();
    },
  });

  return (
    <SidebarProvider>
      {/* Skip to main content link for screen readers and keyboard navigation */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:bg-primary focus:text-primary-foreground focus:rounded-md focus:shadow-md focus:outline-none focus:ring-2 focus:ring-ring"
      >
        Skip to main content
      </a>

      {/* Pull to refresh indicator for mobile gestures */}
      <PullToRefreshIndicator {...pullState} />

      {/* Mounts the sync interval; renders nothing itself */}
      <BackgroundSyncMount />

      {/* Realtime INSERT subscriptions for the train tables; renders nothing */}
      <TrainRealtimeMount />

      {/* P3-7: computes alarms on every route + syncs the alert_events audit
          trail into the store. Must be the ONLY mount of this. */}
      <AlertsRuntime />

      {/* P5-10 (stretch): Ctrl+K / Cmd+K palette — pages, plants, wells. */}
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />

      {/* Global Operator Shift Monitoring & Handover Verification */}
      <ShiftHandoverModal />

      <div className="plant-workspace min-h-screen flex w-full bg-background">
        {/* Sidebar — hidden below md */}
        <div className="hidden md:block">
          <AppSidebar />
        </div>

        <div className="flex-1 flex flex-col min-w-0">
          <TopBar onOpenSearch={openPalette} />
          <OfflineBanner />
          <IdleIdentityBanner />

          {/*
            PageAnimationWrapper re-triggers the page-enter animation on route
            changes without unmounting the subtree, preserving all in-memory
            state (filters, form inputs, tab selections) across navigations.
          */}
          <main id="main-content" tabIndex={-1} className="flex-1 flex flex-col min-w-0 outline-none">
            <PageAnimationWrapper>
              {/*
                Per-route ErrorBoundary: keeps the shell (sidebar, topbar,
                nav) alive when a single page crashes, so operators can still
                navigate to a working page. The global ErrorBoundary in
                App.tsx is a last-resort backstop for errors outside the shell
                (e.g. AuthProvider, PresenceProvider).
              */}
              <ErrorBoundary resetKey={pathname}>
                <Outlet />
              </ErrorBoundary>
            </PageAnimationWrapper>
          </main>

          <MobileBottomNav />
        </div>
      </div>
    </SidebarProvider>
  );
}
