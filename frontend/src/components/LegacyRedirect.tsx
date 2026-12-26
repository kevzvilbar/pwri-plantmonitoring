import { Navigate, useLocation } from 'react-router-dom';

export function LegacyRedirect({ to }: { to: string }) {
  const { search, hash, state } = useLocation();
  const [pathname, defaults] = to.split('?');
  const params = new URLSearchParams(search);
  // The old path defines the destination tab, even if a stale tab is in the URL.
  new URLSearchParams(defaults).forEach((value, name) => params.set(name, value));
  return <Navigate replace state={state} to={{ pathname, search: params.toString(), hash }} />;
}
