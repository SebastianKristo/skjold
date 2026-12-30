import { useEffect, useState } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { admin } from '../api/admin';
import { api } from '../api/endpoints';
import { useAuth } from '../auth/AuthContext';
import { ApiError } from '../api/client';
import { ErrorState, PageLoader } from '../components/Feedback';
import { whenReady } from '../utils/whenReady';

/** Sjekk bare ved inngang på Hjem. En motor som starter er ikke et tomt bibliotek. */
export function SetupEntry() {
  const { user } = useAuth();
  const [decision, setDecision] = useState<'home' | 'setup'>();
  const [failure, setFailure] = useState<unknown>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!user?.isAdmin) return;
    let cancelled = false;
    async function check() {
      const status = await admin.setup();
      if (status.step !== 'sjekk') return status.step !== 'fullfort';
      return (await api.libraries()).length === 0;
    }
    whenReady(check, () => !cancelled).then(
      (needed) => {
        if (!cancelled) setDecision(needed ? 'setup' : 'home');
      },
      (error) => {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 404) setDecision('home');
        else setFailure(error);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [user?.id, user?.isAdmin, attempt]);
  if (!user?.isAdmin || decision === 'home') return <Outlet />;
  if (failure)
    return (
      <ErrorState
        error={failure}
        onRetry={() => {
          setFailure(undefined);
          setAttempt((n) => n + 1);
        }}
      />
    );
  return decision === 'setup' ? <Navigate to="/oppsett" replace /> : <PageLoader />;
}
