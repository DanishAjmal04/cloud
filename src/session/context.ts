import { createContext, useContext } from 'react';
import { ADMIN_GROUP } from '../../amplify/constants';

export interface SessionInfo {
  /** Cognito `sub` */
  userId: string;
  username: string;
  displayName: string;
  email?: string;
  picture?: string;
  groups: string[];
  isAdmin: boolean;
  /** Cognito Identity Pool id; the S3 folder name for this user's uploads. */
  identityId?: string;
  provider: 'Google' | 'Email';
}

export const SessionContext = createContext<SessionInfo | null>(null);

export function useSession(): SessionInfo {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession must be used inside <SessionProvider>');
  return session;
}

export function isAdmin(groups: string[]): boolean {
  return groups.includes(ADMIN_GROUP);
}

/** Owner values written by AppSync look like "<sub>::<username>". */
export function ownsPhoto(owner: string | null | undefined, session: SessionInfo): boolean {
  if (!owner) return false;
  const [sub, username] = owner.split('::');
  return sub === session.userId || owner === session.username || username === session.username;
}
