import React, { useMemo, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Menu,
  Palette,
  RefreshCw,
  LayoutDashboard,
  Droplet,
  Bell,
  ClipboardCheck,
  ChevronRight,
  Download,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { NavItemBadge } from '@/components/NavItemBadge';
import { ROTrainIcon } from '@/components/icons/water-icons';
import { useNavGroups } from '@/hooks/useNavGroups';
import { useAuth } from '@/hooks/useAuth';
import { ThemeSelector } from '@/components/ThemeSelector';
import { SyncIndicator } from '@/components/SyncIndicator';
import { usePwaUpdate } from '@/lib/pwaUpdate';
import { useThemeStore } from '@/store/themeStore';
import { getThemeById } from '@/lib/themes';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';

interface MobileNavItemConfig {
  id: string;
  label: string;
  route: string;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
  badge?: 'alerts' | 'approvals' | 'review';
}

/**
 * Flat, role-tailored 5-slot mobile navigation bar (4 primary tabs + More sheet).
 * Replaces the protruding center FAB so sticky form Save buttons stay fully
 * accessible above the bottom bar on phones.
 */
export function MobileBottomNav() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [moreOpen, setMoreOpen] = useState(false);
  const { profile, roles, isAdmin, isManager } = useAuth();
  const groups = useNavGroups();
  const {
    appVersion,
    buildDate,
    updateAvailable,
    isChecking,
    newVersion,
    checkForUpdate,
    applyUpdate,
  } = usePwaUpdate();
  const colorTheme = useThemeStore((s) => s.colorTheme);
  const darkMode = useThemeStore((s) => s.darkMode);
  const themeMode = useThemeStore((s) => s.themeMode);
  const sunlightMode = useThemeStore((s) => s.sunlightMode);
  const activeThemeMeta = getThemeById(colorTheme);
  const activeThemeLabel = sunlightMode
    ? 'Sunlight'
    : `${activeThemeMeta.name} · ${themeMode === 'system' ? 'Auto' : darkMode ? 'Dark' : 'Light'}`;

  const isOperatorOnly = !isAdmin && !isManager && roles.includes('Operator');

  const tabs: MobileNavItemConfig[] = useMemo(() => {
    if (isOperatorOnly) {
      return [
        { id: 'ro-trains', label: 'Hourly', route: '/ro-trains', icon: ROTrainIcon },
        { id: 'operations', label: 'Daily', route: '/operations', icon: Droplet },
        { id: 'dashboard', label: 'Pulse', route: '/', icon: LayoutDashboard, end: true },
        { id: 'alerts', label: 'Alerts', route: '/alerts', icon: Bell, badge: 'alerts' },
      ];
    }
    return [
      { id: 'dashboard', label: 'Pulse', route: '/', icon: LayoutDashboard, end: true },
      { id: 'ro-trains', label: 'Logbook', route: '/ro-trains', icon: ROTrainIcon },
      { id: 'data-corrections', label: 'Review', route: '/data-corrections', icon: ClipboardCheck, badge: 'review' },
      { id: 'alerts', label: 'Alerts', route: '/alerts', icon: Bell, badge: 'alerts' },
    ];
  }, [isOperatorOnly]);

  const allNavItems = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const hasMoreBadge = useMemo(() => {
    if (updateAvailable) return true;
    return allNavItems.some((i) => {
      const isVisibleTab = tabs.some((t) => t.id === i.id);
      return !isVisibleTab && i.badge != null;
    });
  }, [allNavItems, tabs, updateAvailable]);

  const handleVersionAction = async () => {
    if (updateAvailable) {
      toast.info('Applying update and reloading...');
      const applied = await applyUpdate();
      if (!applied) {
        window.location.reload();
      }
      return;
    }
    const result = await checkForUpdate();
    if (result === 'available') {
      const target = newVersion ? ` (${newVersion})` : '';
      toast.success(`New app version ready${target}! Tap "Update Now" to install.`, {
        action: {
          label: 'Update now',
          onClick: () => { void applyUpdate(); },
        },
      });
    } else if (result === 'up-to-date') {
      toast.success(`You are on the latest version (v${appVersion}).`);
    } else if (result === 'unsupported') {
      toast.info(`Running v${appVersion} (${buildDate}). Reloading latest assets...`);
      window.location.reload();
    } else {
      toast.error('Could not check for updates. Check your connection.');
    }
  };

  const renderTabButton = (tab: MobileNavItemConfig) => {
    const active = tab.end
      ? pathname === tab.route
      : pathname === tab.route || (tab.route !== '/' && pathname.startsWith(`${tab.route}/`));
    const Icon = tab.icon;

    return (
      <button
        key={tab.id}
        type="button"
        onClick={() => navigate(tab.route)}
        aria-label={tab.label}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'flex flex-col items-center justify-center gap-1 py-1.5 px-1 min-h-[48px] h-full border-t-2 transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-ring',
          active
            ? 'border-primary text-primary font-semibold'
            : 'border-transparent text-muted-foreground hover:text-foreground font-medium',
        )}
      >
        <span className="relative flex items-center justify-center">
          <Icon className="h-5 w-5" aria-hidden="true" />
          {tab.badge && (
            <NavItemBadge
              kind={tab.badge}
              className="absolute -top-1.5 -right-2.5 ring-2 ring-card"
            />
          )}
        </span>
        <span className="text-xs leading-none truncate max-w-[64px]">
          {tab.label}
        </span>
      </button>
    );
  };

  const userInitials = useMemo(() => {
    if (!profile) return 'U';
    const first = profile.first_name?.[0] ?? '';
    const last = profile.last_name?.[0] ?? '';
    return (first + last).toUpperCase() || 'U';
  }, [profile]);

  return (
    <nav
      aria-label="Mobile Navigation"
      className={cn(
        'md:hidden fixed bottom-0 left-0 right-0 z-40 bg-card border-t border-border',
        'pb-[env(safe-area-inset-bottom)]',
      )}
    >
      <div className="grid grid-cols-5 items-center max-w-md mx-auto h-16">
        {tabs.map(renderTabButton)}

        <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
          <SheetTrigger asChild>
            <button
              type="button"
              className="flex flex-col items-center justify-center gap-1 py-1.5 px-1 min-h-[48px] h-full border-t-2 border-transparent text-muted-foreground hover:text-foreground font-medium focus:outline-none focus-visible:ring-1 focus-visible:ring-ring transition-colors"
              aria-label="More Options Menu"
            >
              <span className="relative flex items-center justify-center">
                <Menu className="h-5 w-5" aria-hidden="true" />
                {hasMoreBadge && (
                  <span className="absolute -top-1 -right-1 h-2 w-2 rounded-full bg-warn ring-2 ring-card" />
                )}
              </span>
              <span className="text-xs leading-none">More</span>
            </button>
          </SheetTrigger>

          <SheetContent side="right" className="w-[85vw] max-w-sm flex flex-col p-0">
            <SheetTitle className="sr-only">Navigation Menu</SheetTitle>
            <SheetDescription className="sr-only">
              Mobile navigation links, device sync, and application settings
            </SheetDescription>

            {/* Sheet Header: User Profile Summary */}
            <div className="p-4 bg-muted/30 border-b border-border">
              <div className="flex items-center gap-3">
                <Avatar className="h-11 w-11 border border-border">
                  <AvatarFallback className="bg-primary/10 text-primary font-bold text-sm">
                    {userInitials}
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-foreground truncate">
                    {[profile?.first_name, profile?.last_name].filter(Boolean).join(' ') || profile?.username || 'User Profile'}
                  </div>
                  <div className="text-xs text-muted-foreground truncate">
                    {roles.join(', ') || profile?.designation || 'Staff'}
                  </div>
                </div>
              </div>
            </div>

            {/* Scrollable 4-Pillar Navigation Groups */}
            <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
              {groups.map((group) => (
                <div key={group.label} className="space-y-1">
                  <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground px-2.5 py-1">
                    {group.label}
                  </div>
                  <div className="space-y-0.5">
                    {group.items.map((item) => (
                      <NavLink
                        key={item.id}
                        to={item.route}
                        end={item.end}
                        onClick={() => setMoreOpen(false)}
                        className={({ isActive }) =>
                          cn(
                            'flex items-center gap-3 px-3 min-h-10 py-2 rounded-lg text-xs font-medium transition-colors',
                            isActive
                              ? 'bg-primary/10 text-primary font-semibold'
                              : 'text-foreground hover:bg-muted active:bg-muted/80',
                          )
                        }
                      >
                        <item.icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        <span className="flex-1 truncate">{item.label}</span>
                        {item.badge && <NavItemBadge kind={item.badge} className="ml-auto" />}
                        <ChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0 ml-1" aria-hidden="true" />
                      </NavLink>
                    ))}
                  </div>
                </div>
              ))}

              {/* Preferences & Offline Sync Controls */}
              <div className="pt-2 border-t border-border space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground px-2.5">
                  Device &amp; Preferences
                </div>
                <div className="space-y-1.5 px-1">
                  <ThemeSelector
                    align="end"
                    trigger={
                      <button
                        type="button"
                        className="flex items-center justify-between w-full px-3 min-h-10 py-2 rounded-lg text-xs bg-muted/40 hover:bg-muted text-foreground transition-colors cursor-pointer text-left"
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Palette className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
                          <span className="truncate">Theme &amp; Appearance</span>
                        </span>
                        <span className="flex items-center gap-1.5 text-2xs text-muted-foreground font-medium px-2 py-0.5 rounded-full bg-card border border-border shrink-0">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ background: activeThemeMeta.swatches[1] }}
                          />
                          <span>{activeThemeLabel}</span>
                        </span>
                      </button>
                    }
                  />
                  <SyncIndicator
                    trigger={
                      <button
                        type="button"
                        className="flex items-center justify-between w-full px-3 min-h-10 py-2 rounded-lg text-xs bg-muted/40 hover:bg-muted text-foreground transition-colors cursor-pointer text-left"
                      >
                        <span className="flex items-center gap-2.5">
                          <RefreshCw className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
                          <span>Offline Sync Queue</span>
                        </span>
                        <span className="text-2xs text-muted-foreground font-medium px-2 py-0.5 rounded-full bg-card border border-border">
                          Details
                        </span>
                      </button>
                    }
                  />
                  <button
                    type="button"
                    onClick={() => void handleVersionAction()}
                    disabled={isChecking}
                    aria-label={updateAvailable ? `Update app from v${appVersion}` : `App version v${appVersion}, check for updates`}
                    className={cn(
                      'flex items-center justify-between w-full px-3 min-h-10 py-2 rounded-lg text-xs transition-colors cursor-pointer text-left',
                      updateAvailable
                        ? 'bg-primary/15 hover:bg-primary/20 text-primary border border-primary/30'
                        : 'bg-muted/40 hover:bg-muted text-foreground',
                    )}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      {updateAvailable ? (
                        <Sparkles className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
                      ) : (
                        <Download className={cn('h-4 w-4 text-muted-foreground shrink-0', isChecking && 'animate-bounce')} aria-hidden="true" />
                      )}
                      <span className="flex flex-col min-w-0">
                        <span className="font-medium truncate">
                          {updateAvailable ? 'New Version Available' : `App Version v${appVersion}`}
                        </span>
                        <span className="text-2xs text-muted-foreground truncate">
                          {updateAvailable ? `Current: v${appVersion} · Tap to install` : `Build ${buildDate}`}
                        </span>
                      </span>
                    </span>
                    <span
                      className={cn(
                        'text-2xs font-semibold px-2.5 py-1 rounded-full shrink-0 transition-colors',
                        updateAvailable
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-card text-muted-foreground border border-border',
                      )}
                    >
                      {isChecking ? 'Checking…' : updateAvailable ? 'Update Now' : 'Check Update'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </nav>
  );
}
