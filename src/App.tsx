import { useAuthenticator } from '@aws-amplify/ui-react';
import { useMemo, useState } from 'react';
import { AccountPanel } from './components/AccountPanel';
import { AdminPanel } from './components/AdminPanel';
import { Header, type View } from './components/Header';
import { Landing } from './components/Landing';
import { PhotoGrid } from './components/PhotoGrid';
import { Splash } from './components/Splash';
import { UploadPanel } from './components/UploadPanel';
import { usePhotos } from './hooks/usePhotos';
import { ownsPhoto, useSession } from './session/context';
import { SessionProvider } from './session/SessionProvider';

export default function App() {
  const { authStatus } = useAuthenticator((context) => [context.authStatus]);

  if (authStatus === 'configuring') return <Splash />;
  if (authStatus !== 'authenticated') return <Landing />;
  return (
    <SessionProvider>
      <Shell />
    </SessionProvider>
  );
}

function Shell() {
  const { signOut } = useAuthenticator((context) => [context.user]);
  const session = useSession();
  const [view, setView] = useState<View>('gallery');
  const { photos, loading, error } = usePhotos();
  const mine = useMemo(() => photos.filter((p) => ownsPhoto(p.owner, session)), [photos, session]);
  const activeView = view === 'admin' && !session.isAdmin ? 'gallery' : view;

  return (
    <>
      <Header view={activeView} onNavigate={setView} onSignOut={signOut} />
      <main className="page">
        {error && (
          <p className="alert alert--error" role="alert">
            Could not load photos from the GraphQL API: {error}
          </p>
        )}

        {activeView === 'gallery' && (
          <>
            <UploadPanel />
            <div className="section-title">
              <h2>Everyone&apos;s photos</h2>
              <span className="muted">{photos.length} total</span>
            </div>
            <PhotoGrid
              photos={photos}
              loading={loading}
              emptyTitle="No photos yet"
              emptyHint="Be the first: upload a picture above."
            />
          </>
        )}

        {activeView === 'mine' && (
          <>
            <UploadPanel />
            <div className="section-title">
              <h2>My photos</h2>
              <span className="muted">{mine.length} uploaded</span>
            </div>
            <PhotoGrid
              photos={mine}
              loading={loading}
              emptyTitle="You haven't uploaded anything yet"
              emptyHint="Pick an image above to start your collection."
            />
          </>
        )}

        {activeView === 'account' && <AccountPanel />}
        {activeView === 'admin' && <AdminPanel photos={photos} />}
      </main>
      <footer className="footer">
        Shutterbox · AWS Amplify Gen 2 · Cognito · AppSync · API Gateway · Lambda · S3 · CloudWatch
      </footer>
    </>
  );
}
