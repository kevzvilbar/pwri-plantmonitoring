import { Palette, Check, Moon, Sun, SunMedium, Monitor, ChevronDown } from 'lucide-react';
import { useThemeStore } from '@/store/themeStore';
import { COLOR_THEMES } from '@/lib/themes';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { cn } from '@/lib/utils';

export interface ThemeSelectorProps {
  trigger?: React.ReactNode;
  align?: 'start' | 'center' | 'end';
  className?: string;
}

export function ThemeSelector({
  trigger,
  align = 'end',
  className,
}: ThemeSelectorProps = {}) {
  const colorTheme = useThemeStore((s) => s.colorTheme);
  const setColorTheme = useThemeStore((s) => s.setColorTheme);
  const darkMode = useThemeStore((s) => s.darkMode);
  const themeMode = useThemeStore((s) => s.themeMode);
  const setThemeMode = useThemeStore((s) => s.setThemeMode);
  const sunlightMode = useThemeStore((s) => s.sunlightMode);
  const toggleSunlightMode = useThemeStore((s) => s.toggleSunlightMode);

  const currentThemeObj = COLOR_THEMES.find((t) => t.id === colorTheme) || COLOR_THEMES[0];
  const activeMode = themeMode ?? (darkMode ? 'dark' : 'light');

  const isLightPrecision = !sunlightMode && colorTheme === 'default' && activeMode === 'light';
  const isDarkControl = !sunlightMode && colorTheme === 'default' && activeMode === 'dark';
  const isOutdoorSunlight = sunlightMode;

  const applyLightPrecision = () => {
    setColorTheme('default');
    setThemeMode('light');
  };

  const applyDarkControl = () => {
    setColorTheme('default');
    setThemeMode('dark');
  };

  const applyOutdoorSunlight = () => {
    if (!sunlightMode) {
      toggleSunlightMode();
    }
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        {trigger ? (
          trigger
        ) : (
          <Button
            variant="ghost"
            size="icon"
            className={cn(
              'h-9 w-9 text-topbar-foreground/80 hover:text-topbar-foreground hover:bg-muted rounded-lg relative shrink-0',
              className,
            )}
            aria-label="Choose color theme"
            title="Theme & Appearance"
          >
            <Palette className="h-4 w-4" aria-hidden="true" />
            <span
              className="absolute bottom-1.5 right-1.5 w-2 h-2 rounded-full border border-topbar"
              style={{ background: currentThemeObj.swatches[1] }}
            />
          </Button>
        )}
      </PopoverTrigger>

      <PopoverContent
        align={align}
        sideOffset={8}
        className="w-[348px] max-w-[94vw] p-3.5 rounded-lg bg-card border border-border shadow-md space-y-3"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Palette className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-foreground leading-tight">Field Lighting</p>
              <p className="text-xs text-muted-foreground leading-tight">Calibrated presets</p>
            </div>
          </div>
          <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-muted text-muted-foreground border border-border shrink-0">
            {sunlightMode ? 'Outdoor' : currentThemeObj.name}
          </span>
        </div>

        {/* 3 Calibrated Field Presets */}
        <div
          className="grid grid-cols-1 gap-1.5"
          role="group"
          aria-label="Calibrated lighting presets"
        >
          <button
            type="button"
            aria-pressed={isLightPrecision}
            onClick={applyLightPrecision}
            className={cn(
              'flex min-h-10 w-full items-center justify-between rounded-md border px-3 py-2 text-left text-xs transition-colors cursor-pointer',
              isLightPrecision
                ? 'border-primary bg-primary/10 text-foreground font-semibold'
                : 'border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            <span className="flex items-center gap-2">
              <Sun className="h-4 w-4 text-warn-text shrink-0" aria-hidden="true" />
              <span>
                <span className="block font-semibold text-foreground leading-tight">Light Precision</span>
                <span className="block text-xs font-normal text-muted-foreground leading-tight">
                  Office &amp; daytime control room
                </span>
              </span>
            </span>
            {isLightPrecision && <Check className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />}
          </button>

          <button
            type="button"
            aria-pressed={isDarkControl}
            onClick={applyDarkControl}
            className={cn(
              'flex min-h-10 w-full items-center justify-between rounded-md border px-3 py-2 text-left text-xs transition-colors cursor-pointer',
              isDarkControl
                ? 'border-primary bg-primary/10 text-foreground font-semibold'
                : 'border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            <span className="flex items-center gap-2">
              <Moon className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
              <span>
                <span className="block font-semibold text-foreground leading-tight">Dark Control</span>
                <span className="block text-xs font-normal text-muted-foreground leading-tight">
                  Low-glare night shift monitoring
                </span>
              </span>
            </span>
            {isDarkControl && <Check className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />}
          </button>

          <button
            type="button"
            aria-pressed={isOutdoorSunlight}
            onClick={applyOutdoorSunlight}
            className={cn(
              'flex min-h-10 w-full items-center justify-between rounded-md border px-3 py-2 text-left text-xs transition-colors cursor-pointer',
              isOutdoorSunlight
                ? 'border-warn bg-warn-soft/30 text-foreground font-semibold'
                : 'border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            <span className="flex items-center gap-2">
              <SunMedium className="h-4 w-4 text-warn-text shrink-0" aria-hidden="true" />
              <span>
                <span className="block font-semibold text-foreground leading-tight">Outdoor Sunlight</span>
                <span className="block text-xs font-normal text-muted-foreground leading-tight">
                  Ultra-high contrast for bright sun
                </span>
              </span>
            </span>
            {isOutdoorSunlight && <Check className="h-4 w-4 text-warn-text shrink-0" aria-hidden="true" />}
          </button>
        </div>

        {/* Follow System OS toggle */}
        <button
          type="button"
          aria-pressed={activeMode === 'system' && !sunlightMode}
          onClick={() => setThemeMode('system')}
          className={cn(
            'flex min-h-10 w-full items-center justify-between rounded-md border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
            activeMode === 'system' && !sunlightMode
              ? 'border-primary bg-primary/10 text-foreground'
              : 'border-border bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground',
          )}
        >
          <span className="flex items-center gap-2">
            <Monitor className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Follow system appearance</span>
          </span>
          <span className="text-xs font-semibold">
            {activeMode === 'system' && !sunlightMode ? 'On' : 'Off'}
          </span>
        </button>

        {/* Collapsible full palette drawer (keeps all 12 themes available) */}
        <details className="group border-t border-border pt-2">
          <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between rounded-md px-1 text-xs font-medium text-muted-foreground hover:text-foreground">
            <span>More color palettes ({COLOR_THEMES.length})</span>
            <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>

          <div className="mt-2 grid grid-cols-2 gap-1.5 max-h-[36vh] overflow-y-auto pr-1">
            {COLOR_THEMES.map((theme) => {
              const active = colorTheme === theme.id;
              const [sidebarSwatch, primarySwatch, accentSwatch, bgSwatch] = theme.swatches;

              return (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => setColorTheme(theme.id)}
                  title={theme.description}
                  aria-pressed={active}
                  className={cn(
                    'flex min-h-10 flex-col justify-between rounded-md border p-2 text-left transition-colors cursor-pointer',
                    active
                      ? 'border-primary bg-primary/10 text-foreground'
                      : 'border-border bg-background hover:bg-muted',
                  )}
                >
                  <div className="flex h-2.5 w-full rounded-sm overflow-hidden mb-1.5 border border-border">
                    <span className="flex-1" style={{ background: sidebarSwatch }} />
                    <span className="flex-1" style={{ background: primarySwatch }} />
                    <span className="flex-1" style={{ background: accentSwatch }} />
                    <span className="flex-1" style={{ background: bgSwatch }} />
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-medium text-foreground truncate">
                      {theme.name}
                    </span>
                    {active && <Check className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />}
                  </div>
                </button>
              );
            })}
          </div>
        </details>
      </PopoverContent>
    </Popover>
  );
}
