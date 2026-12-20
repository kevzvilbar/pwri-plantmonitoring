import { useEffect, useState } from 'react';
import { Bell, Search } from 'lucide-react';
import { useTopBarState } from './useTopBarState';
import { AlertPanel } from './AlertPanel';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent,
} from '@/components/ui/dropdown-menu';
import { NavLink } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { getCurrentShift } from '@/lib/shifts';
import { SyncIndicator } from '@/components/SyncIndicator';
import { Logomark } from '@/components/icons/Logomark';
import { ThemeSelector } from '@/components/ThemeSelector';
import { OperatorChip } from '@/components/identity/OperatorChip';
import { OperatorSwitcher } from '@/components/OperatorSwitcher';

export function TopBar({ onOpenSearch }: { onOpenSearch?: () => void } = {}) {
  const {
    isMobile,
    sidebarCollapsed,
    selectedPlantId,
    setSelectedPlantId,
    visiblePlants,
    needsAssignment,
    panelOpen,
    setPanelOpen,
    totalBadge,
    hasCritical,
    isRinging,
    plantAlerts,
  } = useTopBarState();

  const [shiftInfo, setShiftInfo] = useState(() => getCurrentShift());
  useEffect(() => {
    const timer = window.setInterval(() => {
      setShiftInfo((prev) => {
        const next = getCurrentShift();
        return prev.code === next.code ? prev : next;
      });
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <header className="workspace-bar sticky top-0 z-40 bg-card text-foreground border-b">
      <div className="flex items-center justify-between gap-1.5 sm:gap-3 px-3 sm:px-6 xl:px-9 h-14">

        {/* ── Left: Brand Identity ── */}
        <div className="flex items-center min-w-0 shrink-0">
          {isMobile ? (
            <NavLink to="/" className="flex items-center gap-1.5 shrink-0 group py-1" aria-label="PWRI Monitoring & Alert">
              <Logomark size={26} className="rounded-lg shrink-0" />
              <div className="flex flex-col leading-none">
                <span className="text-xs font-bold tracking-tight text-topbar-foreground group-hover:text-primary transition-colors">
                  PWRI
                </span>
                <span className="hidden xs:inline-block text-2xs text-topbar-muted tracking-wide uppercase">
                  Monitoring
                </span>
              </div>
            </NavLink>
          ) : sidebarCollapsed ? (
            <NavLink
              to="/"
              className="flex flex-col leading-none shrink-0 group select-none hover:opacity-90 transition-opacity"
              aria-label="PWRI Monitoring & Alert"
            >
              <span className="text-xs font-bold tracking-tight text-topbar-foreground group-hover:text-primary transition-colors">
                PWRI
              </span>
              <span className="text-2xs text-topbar-muted tracking-wider uppercase">
                Plant monitoring
              </span>
            </NavLink>
          ) : null}
        </div>

        {/* ── Center-Left: Persistent Plant + Shift Context ── */}
        <div className="flex-1 flex items-center justify-center md:justify-start gap-2 min-w-0">
          <div className="w-full max-w-[160px] sm:max-w-[260px] min-w-0">
            {/* D5: a user with no plants gets a disabled picker that says so,
                not an "All plants" that silently means everything. */}
            <Select
              value={needsAssignment ? '' : (selectedPlantId ?? 'all')}
              onValueChange={(v) => setSelectedPlantId(v === 'all' ? null : v)}
              disabled={needsAssignment}
            >
              <SelectTrigger
                className={cn(
                  'w-full h-9 px-2.5 sm:px-3 rounded-lg',
                  'bg-card border-border text-foreground',
                  'hover:bg-muted focus:ring-ring focus:ring-1 transition-colors',
                  'text-xs font-medium placeholder:text-topbar-muted truncate',
                  '[&>span]:text-topbar-foreground [&>span]:truncate [&>svg]:text-topbar-muted [&>svg]:shrink-0',
                )}
              >
                <SelectValue placeholder={needsAssignment ? 'No plants' : 'Select plant'} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All plants</SelectItem>
                {visiblePlants.map((p) => (
                  <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div
            className="hidden md:inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg border border-border bg-muted/40 text-xs font-medium text-foreground tabular-nums shrink-0"
            aria-label={`Current shift: ${shiftInfo.name} (${shiftInfo.timeRange})`}
          >
            <span>{shiftInfo.name}</span>
            <span className="hidden lg:inline text-muted-foreground">({shiftInfo.timeRange})</span>
          </div>
        </div>

        {/* ── Right: Action Controls ── */}
        <div className="flex items-center justify-end gap-1 sm:gap-2 shrink-0">

          {/* Desktop Status & Customization Tools */}
          <div className="hidden sm:flex items-center gap-1">
            <SyncIndicator />
            <ThemeSelector />
          </div>

          {/* Mobile Active Sync Notice (only visible if actively syncing or error) */}
          <div className="sm:hidden">
            <SyncIndicator showOnlyActiveOnMobile />
          </div>

          {/* P5-10: opens the Ctrl+K palette. Rendered only when the shell
              wires the handler, so a TopBar used on its own (tests) has no
              dead button. */}
          {onOpenSearch && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Search pages, plants, and wells (Ctrl+K)"
              title="Search pages, plants, and wells (Ctrl+K)"
              onClick={onOpenSearch}
              className="relative h-9 w-9 lg:w-auto lg:px-2.5 lg:gap-2 lg:border lg:border-border lg:bg-muted/30 text-topbar-foreground hover:bg-muted focus-visible:ring-ring rounded-lg shrink-0"
            >
              <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden lg:inline text-xs font-medium text-muted-foreground">Search</span>
              <kbd className="hidden lg:inline rounded border border-border bg-card px-1.5 py-0.5 font-mono text-2xs text-muted-foreground">
                Ctrl K
              </kbd>
            </Button>
          )}

          {/* Desktop Notification Bell (hidden on mobile where MobileBottomNav provides the dedicated Alerts tab) */}
          {!isMobile && (
            <DropdownMenu open={panelOpen} onOpenChange={setPanelOpen}>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={totalBadge > 0 ? `Notifications (${totalBadge} unread)` : 'Notifications'}
                  className={cn(
                    'relative h-9 w-9 rounded-lg shrink-0',
                    'hover:bg-muted focus-visible:ring-ring',
                    hasCritical
                      ? 'text-danger-text'
                      : plantAlerts.length > 0
                        ? 'text-warn-text'
                        : 'text-topbar-foreground hover:text-topbar-foreground',
                  )}
                >
                  <Bell
                    className={cn(
                      'h-4 w-4 transition-colors',
                      isRinging && 'animate-bell-ring-once',
                    )}
                    aria-hidden="true"
                  />
                  {totalBadge > 0 && (
                    <span
                      className={cn(
                        'absolute -top-0.5 -right-0.5 min-w-[16px] h-[16px] px-1',
                        'flex items-center justify-center rounded-full',
                        'text-2xs font-mono-num font-bold text-primary-foreground leading-none',
                        'ring-2 ring-topbar pointer-events-none',
                        hasCritical ? 'bg-danger' : plantAlerts.length > 0 ? 'bg-warn text-warn-foreground' : 'bg-danger',
                      )}
                      aria-label={`${totalBadge} alerts`}
                    >
                      {totalBadge > 99 ? '99+' : totalBadge}
                    </span>
                  )}
                </Button>
              </DropdownMenuTrigger>

              <DropdownMenuContent align="end" className="w-[380px] sm:w-[440px] p-0 rounded-2xl shadow-xl border border-border/80 bg-popover/95 backdrop-blur-md overflow-hidden flex flex-col max-h-[82vh]">
                <AlertPanel />
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          <OperatorChip />
          <OperatorSwitcher />
        </div>
      </div>
    </header>
  );
}
