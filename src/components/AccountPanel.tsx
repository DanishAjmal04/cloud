import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../lib/format';
import { type MeResponse, restApi } from '../lib/rest';
import { useSession } from '../session/context';

export function AccountPanel() {
  const session = useSession();
  const [me, setMe] = useState<MeResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    return restApi
      .me()
      .then(setMe)
      .catch((err: unknown) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    let active = true;
    restApi
      .me()
      .then((value) => active && setMe(value))
      .catch((err: unknown) => active && setError(errorMessage(err)))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="panels">
      <section className="card panel">
        <header className="panel__header">
          <div>
            <h2>Your account</h2>
            <p className="muted">
              Returned by <code>GET /me</code>: API Gateway → Lambda, behind a Cognito User Pool
              authorizer.
            </p>
          </div>
          <button
            type="button"
            className="btn btn--ghost btn--small"
            onClick={load}
            disabled={loading}
          >
            {loading ? 'Loading…' : 'Refresh'}
          </button>
        </header>

        {error && (
          <p className="alert alert--error" role="alert">
            {error}
          </p>
        )}

        {me && (
          <dl className="facts">
            <dt>Name</dt>
            <dd>{me.name ?? '—'}</dd>
            <dt>Email</dt>
            <dd>{me.email ?? '—'}</dd>
            <dt>Cognito username</dt>
            <dd>
              <code>{me.username}</code>
            </dd>
            <dt>Signed in with</dt>
            <dd>{me.identityProvider}</dd>
            <dt>Groups</dt>
            <dd>
              {me.groups.length ? (
                me.groups.map((group) => (
                  <span key={group} className={`badge badge--${group.toLowerCase()}`}>
                    {group}
                  </span>
                ))
              ) : (
                <span className="muted">None yet. Sign out and back in to refresh your token.</span>
              )}
            </dd>
            <dt>Token issued</dt>
            <dd>{me.tokenIssuedAt ? new Date(me.tokenIssuedAt).toLocaleString() : '—'}</dd>
          </dl>
        )}
      </section>

      <section className="card panel">
        <h2>Storage folder</h2>
        <p className="muted">
          Your uploads go to S3 under your Cognito Identity Pool id. Only you (and Admins) can write
          or delete there; every signed-in user can view.
        </p>
        <p>
          <code className="break">photos/{session.identityId ?? '<identity-id>'}/</code>
        </p>
      </section>
    </div>
  );
}
