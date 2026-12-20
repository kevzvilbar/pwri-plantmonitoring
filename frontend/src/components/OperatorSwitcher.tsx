import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen,
  ChevronDown,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserCog,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { usePlantStore } from '@/store/plantStore';
import { usePwaUpdate } from '@/lib/pwaUpdate';
import {
  formatOperatorName,
  getOperatorInitials,
  isSharedPhoneEligible,
} from '@/features/identity/operatorIdentity';
import { useIdentityGuardStore } from '@/features/identity/identityGuardStore';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';

export function OperatorSwitcher() {
  const { user, profile, activeOperator, signOut } = useAuth();
  const activeOperatorId = usePlantStore((s) => s.activeOperatorId);
  const openSwitchSheet = useIdentityGuardStore((s) => s.openSwitchSheet);
  const navigate = useNavigate();
  const {
    appVersion,
    buildDate,
    updateAvailable,
    isChecking,
    newVersion,
    checkForUpdate,
    applyUpdate,
  } = usePwaUpdate();

  const [open, setOpen] = useState(false);

  const switchAllowed = isSharedPhoneEligible(profile, activeOperatorId);
  const isOverride = activeOperatorId !== null && activeOperatorId !== user?.id;
  const avatarBg = isOverride ? 'bg-warn text-warn-foreground' : 'bg-accent text-accent-foreground';

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Account menu for ${formatOperatorName(activeOperator ?? profile)}`}
          className="flex min-h-9 items-center gap-1 hover:bg-muted rounded-full pl-1 pr-1.5 py-0.5 transition-colors cursor-pointer"
        >
          <div className="relative">
            <Avatar className="h-7 w-7">
              <AvatarFallback className={`${avatarBg} text-xs font-semibold`}>
                {getOperatorInitials(activeOperator ?? profile)}
              </AvatarFallback>
            </Avatar>
            {isOverride && (
              <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-warn border-2 border-topbar flex items-center justify-center">
                <UserCheck className="h-1.5 w-1.5 text-warn-foreground" aria-hidden="true" />
              </span>
            )}
          </div>
          <ChevronDown className="h-3 w-3 text-topbar-muted" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-60">
        {/* Header */}
        <div className="px-3 py-2">
          <div className="flex items-center gap-1.5">
            {isOverride ? (
              <UserCheck className="h-3.5 w-3.5 text-warn-text shrink-0" aria-hidden="true" />
            ) : (
              <UserCog className="h-3.5 w-3.5 text-muted-foreground shrink-0" aria-hidden="true" />
            )}
            <span className="font-semibold text-xs truncate">
              {formatOperatorName(activeOperator ?? profile)}
            </span>
          </div>
          <p className="text-xs text-muted-foreground pl-5 leading-tight">
            {activeOperator?.designation ?? profile?.designation ?? 'Operator'}
          </p>
          {isOverride && (
            <p className="text-xs text-muted-foreground pl-5 leading-tight truncate">
              Login: {user?.email}
            </p>
          )}
        </div>

        {/* Unified WhoIsLogging launcher for shared-phone roles */}
        {switchAllowed && (
          <>
            <DropdownMenuSeparator className="my-0" />
            <DropdownMenuItem
              onSelect={() => {
                setOpen(false);
                openSwitchSheet();
              }}
              className="gap-2 text-xs py-2 cursor-pointer font-medium text-primary"
            >
              <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Switch operator / Pair-duty…</span>
            </DropdownMenuItem>
          </>
        )}

        <DropdownMenuSeparator className="my-0" />

        {/* Account & Reference Links */}
        <DropdownMenuItem onClick={() => navigate('/profile')} className="gap-2 text-xs py-1.5 cursor-pointer">
          <UserCog className="h-3.5 w-3.5" aria-hidden="true" /> My profile
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => navigate('/help')} className="gap-2 text-xs py-1.5 cursor-pointer">
          <BookOpen className="h-3.5 w-3.5" aria-hidden="true" /> Help &amp; Manual
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => navigate('/privacy')} className="gap-2 text-xs py-1.5 cursor-pointer">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Privacy Notice (RA 10173)
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => navigate('/terms')} className="gap-2 text-xs py-1.5 cursor-pointer">
          <BookOpen className="h-3.5 w-3.5" aria-hidden="true" /> Terms of Use
        </DropdownMenuItem>

        <DropdownMenuSeparator className="my-0" />
        <DropdownMenuItem
          onSelect={async (e) => {
            e.preventDefault();
            if (updateAvailable) {
              toast.info('Applying update and reloading...');
              const applied = await applyUpdate();
              if (!applied) window.location.reload();
              return;
            }
            const res = await checkForUpdate();
            if (res === 'available') {
              const target = newVersion ? ` (${newVersion})` : '';
              toast.success(`New app version ready${target}! Click "Update Now" to install.`, {
                action: {
                  label: 'Update now',
                  onClick: () => {
                    void applyUpdate();
                  },
                },
              });
            } else if (res === 'up-to-date') {
              toast.success(`App is up to date (v${appVersion}).`);
            } else if (res === 'unsupported') {
              toast.info(`v${appVersion} (${buildDate}) — reloading latest assets...`);
              window.location.reload();
            } else {
              toast.error('Could not check for updates.');
            }
          }}
          className={`gap-2 text-xs py-1.5 cursor-pointer justify-between ${updateAvailable ? 'bg-primary/10 text-primary font-semibold' : ''}`}
        >
          <span className="flex items-center gap-2 min-w-0">
            {updateAvailable ? (
              <Sparkles className="h-3.5 w-3.5 text-primary shrink-0 animate-pulse" aria-hidden="true" />
            ) : (
              <RefreshCw
                className={`h-3.5 w-3.5 text-muted-foreground shrink-0 ${isChecking ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            )}
            <span className="truncate">v{appVersion}</span>
          </span>
          <span
            className={`text-xs px-1.5 py-0.5 rounded font-semibold shrink-0 ${updateAvailable ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}
          >
            {isChecking ? 'Checking…' : updateAvailable ? 'Update Now' : 'Check update'}
          </span>
        </DropdownMenuItem>
        <DropdownMenuSeparator className="my-0" />
        <DropdownMenuItem onClick={signOut} className="text-danger-text gap-2 text-xs py-1.5 cursor-pointer">
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
