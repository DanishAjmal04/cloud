import { fetchAuthSession, fetchUserAttributes, getCurrentUser } from 'aws-amplify/auth';
import { type ReactNode, useEffect, useState } from 'react';
import { Splash } from '../components/Splash';
import { errorMessage } from '../lib/format';
import { isAdmin, SessionContext, type SessionInfo } from './context';

async function loadSession(): Promise<SessionInfo> {
  const [user, auth, attributes] = await Promise.all([
    getCurrentUser(),
    fetchAuthSession(),
    fetchUserAttributes().catch(() => ({}) as Record<string, string | undefined>),
  ]);
  const claims = auth.tokens?.idToken?.payload ?? {};
  const groups = Array.isArray(claims['cognito:groups'])
    ? claims['cognito:groups'].map(String)
    : [];
  const email = attributes.email ?? (claims.email as string | undefined);
  const name = attributes.name ?? (claims.name as string | undefined);

  return {
    userId: user.userId,
    username: user.username,
    displayName: name || email || user.username,
    email,
    picture: attributes.picture ?? (claims.picture as string | undefined),
    groups,
    isAdmin: isAdmin(groups),
    identityId: auth.identityId,
    provider: claims.identities ? 'Google' : 'Email',
  };
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    loadSession()
      .then((value) => active && setSession(value))
      .catch((err: unknown) => active && setError(errorMessage(err)));
    return () => {
      active = false;
    };
  }, []);

  if (error) return <Splash message={`Could not load your session: ${error}`} />;
  if (!session) return <Splash message="Loading your session…" />;
  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}
