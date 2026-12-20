import { useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { getPostLoginPath } from './getPostLoginPath';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Logomark } from '@/components/icons/Logomark';
import { AppLoading } from '@/components/AppLoading';
import { SignInForm } from './components/LoginForm';
import { SignUpForm } from './components/SignUpForm';
import { ResetPasswordForm } from './components/PasswordResetForm';

export default function Auth() {
  const { user, loading, isRecovery } = useAuth();
  const [activeTab, setActiveTab] = useState<'signin' | 'signup'>('signin');
  const [pendingNotice, setPendingNotice] = useState<{ email: string; count: number } | null>(null);
  const location = useLocation();

  // Read the "from" location that ProtectedRoute saved when redirecting to /auth.
  // After successful authentication, redirect back there instead of always '/'.
  // This preserves deep links from emails, alert deep-links, etc. P2-5: keep
  // search + hash, and reject open redirects via getPostLoginPath.
  const from = (location.state as { from?: { pathname?: string; search?: string; hash?: string } })?.from;
  const redirectTo = getPostLoginPath(from, '/');

  if (loading) return <AppLoading className="min-h-screen" />;
  // Use redirectTo after login instead of hardcoded '/'
  if (user && !isRecovery) return <Navigate to={redirectTo} replace />;
  return (
    <div className="access-page">
      <aside className="access-brand">
        <div className="flex items-center gap-3">
          <Logomark size={44} glow={false} alt="" />
          <span className="text-2xl font-semibold tracking-tight">PWRI</span>
        </div>
        <h1>Water plant <br />monitoring</h1>
        <svg viewBox="0 0 660 480" preserveAspectRatio="none" className="access-water" fill="none" aria-hidden="true">
          {Array.from({ length: 55 }, (_, i) => (
            <path key={i} stroke="currentColor" strokeWidth={i % 9 === 0 ? 1.45 : 0.8}
              opacity={0.88 - i * 0.011}
              d={['M-10', 112 + 4*i, 'C170', 315 + 4*i, 224, 280 - 4*i, 355, 152 + 2*i,
                'S564', 28 + 8*i, 680, 92 + 6*i].join(' ')} />
          ))}
        </svg>
        <div className="access-caption">Plant operations <span /> Water quality <span /> Production</div>
      </aside>
      <main className="access-content">
        <div className="w-full max-w-[410px]">
          {!isRecovery && (
            <h2 className="mb-7 text-3xl font-semibold tracking-tight">
              {activeTab === 'signin' ? 'Sign in to PWRI' : 'Create an account'}
            </h2>
          )}
          <div>
            {isRecovery ? (
              <ResetPasswordForm />
            ) : (
              <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'signin' | 'signup')}>
                <TabsList className="access-tabs grid grid-cols-2 w-full mb-6">
                  <TabsTrigger value="signin" className="h-full">Sign in</TabsTrigger>
                  <TabsTrigger value="signup" className="h-full">Sign up</TabsTrigger>
                </TabsList>
                <TabsContent value="signin">
                  <SignInForm
                    initialEmail={pendingNotice?.email}
                    notice={pendingNotice}
                    onClearNotice={() => setPendingNotice(null)}
                  />
                </TabsContent>
                <TabsContent value="signup">
                  <SignUpForm
                    onSuccess={(registeredEmail, count) => {
                      setPendingNotice({ email: registeredEmail, count });
                      setActiveTab('signin');
                    }}
                  />
                </TabsContent>
              </Tabs>
            )}
          </div>
          <div className="mt-9 flex items-center justify-center gap-4 text-xs text-muted-foreground">
            <a href="./terms" className="hover:text-foreground underline underline-offset-2 transition-colors">
              Terms of Use
            </a>
            <span>&bull;</span>
            <a href="./privacy" className="hover:text-foreground underline underline-offset-2 transition-colors">
              Privacy Notice
            </a>
          </div>
        </div>
      </main>
    </div>
  );
}
