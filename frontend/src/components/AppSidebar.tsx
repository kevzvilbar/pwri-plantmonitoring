import { NavLink, useLocation } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Logomark } from '@/components/icons/Logomark';
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar,
} from '@/components/ui/sidebar';
import { NavItemBadge } from '@/components/NavItemBadge';
import { useNavGroups } from '@/hooks/useNavGroups';
import { isNavItemActive } from '@/navConfig';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export function AppSidebar() {
  const { state, toggleSidebar } = useSidebar();
  const collapsed = state === 'collapsed';
  const { pathname } = useLocation();

  // Groups, order, labels and visibility all come from navConfig.ts via
  // useNavGroups(); BottomNav renders the same groups.
  const visibleGroups = useNavGroups('auto');

  return (
    <Sidebar collapsible="icon">
      {/* ── Brand header: seamlessly aligned with TopBar h-12 in both collapsed & expanded states ── */}
      <div
        className={cn(
          'h-14 border-b border-sidebar-border/40 shrink-0 flex items-center transition-[padding,width] duration-200 ease-spring-out',
          collapsed ? 'justify-center px-0' : 'px-3.5 gap-2.5',
        )}
      >
        {collapsed ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <NavLink
                to="/"
                className="flex items-center justify-center w-full h-full focus:outline-none focus-visible:ring-1 focus-visible:ring-sidebar-ring rounded-md transition-transform duration-150 hover:scale-105 active:scale-95"
                aria-label="PWRI Monitoring & Alert - Dashboard"
              >
                <Logomark size={26} className="shrink-0" />
              </NavLink>
            </TooltipTrigger>
            <TooltipContent side="right" className="text-xs font-semibold">
              PWRI Monitoring & Alert
            </TooltipContent>
          </Tooltip>
        ) : (
          <NavLink
            to="/"
            className="flex items-center gap-2.5 focus:outline-none focus-visible:ring-1 focus-visible:ring-sidebar-ring rounded-md group"
            aria-label="PWRI Monitoring & Alert - Dashboard"
          >
            <Logomark size={32} className="shrink-0 group-hover:scale-105 transition-transform duration-150" />
            <div className="flex flex-col leading-none">
              <span className="text-lg font-semibold text-sidebar-foreground tracking-tight group-hover:text-sidebar-primary transition-colors">
                PWRI
              </span>
              <span className="mt-0.5 text-xs text-sidebar-foreground/70">
                Plant monitoring
              </span>
            </div>
          </NavLink>
        )}
      </div>

      <SidebarContent className="py-2 gap-0 overflow-x-hidden">
        {visibleGroups.map((g, groupIdx) => (
          <SidebarGroup
            key={g.label}
            className="px-2 py-0"
          >
            {/* Collapsed: subtle dot-divider between groups */}
            {collapsed && groupIdx > 0 && (
              <div className="my-1.5 mx-auto w-4 h-px bg-sidebar-border/40 rounded-full" />
            )}

            {/* Group label — visible only when expanded */}
            {!collapsed && (
              <SidebarGroupLabel
                className={cn(
                  'h-7 px-3 mb-1',
                  'text-xs font-semibold tracking-wider uppercase select-none',
                  'text-sidebar-foreground/75',
                  groupIdx > 0 && 'mt-4',
                )}
              >
                {g.label}
              </SidebarGroupLabel>
            )}

            <SidebarGroupContent>
              <SidebarMenu className="gap-px">
                {g.items.map((item) => {
                  const isActive = isNavItemActive(item, pathname);

                  return (
                    <SidebarMenuItem key={item.id}>
                      {collapsed ? (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <SidebarMenuButton
                              asChild
                              size="sm"
                              className={cn(
                                'h-9 w-9 p-0 flex items-center justify-center rounded-md mx-auto',
                                'hover:bg-sidebar-accent/80 transition-colors',
                                isActive && [
                                  'bg-sidebar-accent',
                                  'shadow-[inset_2px_0_0_0_hsl(var(--sidebar-primary))]',
                                ],
                              )}
                            >
                              <NavLink to={item.route} end={item.end} className="relative">
                                <item.icon
                                  aria-hidden="true"
                                  className={cn(
                                    'h-4 w-4 shrink-0 transition-colors duration-150',
                                    isActive
                                      ? 'text-sidebar-primary'
                                      : 'text-sidebar-foreground/70',
                                  )}
                                />
                                {item.badge && (
                                  <NavItemBadge kind={item.badge} variant="dot" className="absolute top-1 right-1" />
                                )}
                              </NavLink>
                            </SidebarMenuButton>
                          </TooltipTrigger>
                          <TooltipContent side="right" className="text-xs font-medium">
                            {item.label}
                          </TooltipContent>
                        </Tooltip>
                      ) : (
                        <SidebarMenuButton
                          asChild
                          size="sm"
                          className="h-auto p-0 hover:bg-transparent active:bg-transparent focus-visible:ring-0"
                        >
                          <NavLink
                            to={item.route}
                            end={item.end}
                            className={cn(
                              'flex items-center gap-2.5 w-full px-3 min-h-9 py-2 rounded-md',
                              'text-sm leading-tight transition-colors group',
                              isActive
                                ? [
                                    'bg-sidebar-accent text-sidebar-foreground font-semibold',
                                    'shadow-[inset_2.5px_0_0_0_hsl(var(--sidebar-primary))]',
                                  ]
                                : 'text-sidebar-foreground/85 hover:text-sidebar-foreground hover:bg-sidebar-accent/60',
                            )}
                          >
                            <item.icon
                              aria-hidden="true"
                              className={cn(
                                'h-4 w-4 shrink-0 transition-colors',
                                isActive
                                  ? 'text-sidebar-primary'
                                  : 'text-sidebar-foreground/70 group-hover:text-sidebar-foreground',
                              )}
                            />
                            <span className="truncate">{item.label}</span>
                            {item.badge && <NavItemBadge kind={item.badge} className="ml-auto" />}
                          </NavLink>
                        </SidebarMenuButton>
                      )}
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      {/* Collapse toggle */}
      <SidebarFooter className="p-2 border-t border-sidebar-border/30">
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              onClick={toggleSidebar}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className={cn(
                'flex items-center rounded-md transition-colors',
                'text-sidebar-foreground/75 hover:text-sidebar-foreground hover:bg-sidebar-accent/60',
                collapsed
                  ? 'w-9 h-9 mx-auto justify-center'
                  : 'w-full h-9 gap-2 px-2.5 justify-start',
              )}
            >
              {collapsed ? (
                <ChevronRight className="h-3.5 w-3.5" />
              ) : (
                <>
                  <ChevronLeft className="h-3.5 w-3.5 shrink-0" />
                  <span className="text-xs font-medium">Collapse</span>
                </>
              )}
            </button>
          </TooltipTrigger>
          {collapsed && (
            <TooltipContent side="right" className="text-xs">
              Expand sidebar
            </TooltipContent>
          )}
        </Tooltip>
      </SidebarFooter>
    </Sidebar>
  );
}
