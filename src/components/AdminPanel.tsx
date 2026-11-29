import { useCallback, useEffect, useState } from 'react';
import { customOutputs } from '../amplify';
import type { Photo } from '../lib/data';
import { errorMessage, formatBytes } from '../lib/format';
import { restApi, RestError, type StatsResponse } from '../lib/rest';

export function AdminPanel({ photos }: { photos: Photo[] }) {
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [simulation, setSimulation] = useState<{ kind: 'info' | 'error'; text: string } | null>(
    null,
  );
  const [simulating, setSimulating] = useState(false);
  const dashboardUrl = customOutputs.monitoring?.dashboardUrl;

  const refresh = useCallback(() => {
    setLoading(true);
    setError(null);
    restApi
      .adminStats()
      .then(setStats)
      .catch((err: unknown) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    let active = true;
    restApi
      .adminStats()
      .then((value) => active && setStats(value))
      .catch((err: unknown) => active && setError(errorMessage(err)))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  async function simulateError() {
    setSimulating(true);
    setSimulation(null);
    try {
      await restApi.simulateError();
      setSimulation({ kind: 'error', text: 'Unexpected: the request succeeded.' });
    } catch (err) {
      const status = err instanceof RestError ? err.status : undefined;
      setSimulation({
        kind: 'info',
        text: `The photo-api Lambda threw on purpose${status ? ` (API Gateway returned HTTP ${status})` : ''}. Within about 5 minutes the “photo-api-errors” and “rest-api-5xx” CloudWatch alarms switch to ALARM and notify the SNS topic.`,
      });
    } finally {
      setSimulating(false);
    }
  }

  const tiles = stats
    ? [
        { label: 'Objects in S3', value: stats.objectCount.toLocaleString() },
        { label: 'Records in GraphQL', value: photos.length.toLocaleString() },
        { label: 'Storage used', value: formatBytes(stats.totalBytes) },
        { label: 'Uploaders', value: stats.uploaderCount.toLocaleString() },
      ]
    : [];

  return (
    <div className="panels">
      <section className="card panel">
        <header className="panel__header">
          <div>
            <h2>Gallery stats</h2>
            <p className="muted">
              <code>GET /admin/stats</code>: the Lambda checks the <code>cognito:groups</code> claim
              for <strong>Admins</strong>, then lists the S3 bucket.
            </p>
          </div>
          <button
            type="button"
            className="btn btn--ghost btn--small"
            onClick={refresh}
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

        {stats && (
          <>
            <div className="tiles">
              {tiles.map((tile) => (
                <div key={tile.label} className="tile">
                  <span className="tile__value">{tile.value}</span>
                  <span className="tile__label">{tile.label}</span>
                </div>
              ))}
            </div>
            <p className="muted small">
              Last upload:{' '}
              {stats.lastUploadAt ? new Date(stats.lastUploadAt).toLocaleString() : 'none yet'}
              {stats.truncated ? ' · scan truncated at 20,000 objects' : ''}
            </p>
          </>
        )}
      </section>

      <section className="card panel">
        <h2>Monitoring</h2>
        <p className="muted">
          CloudWatch collects Lambda logs and metrics for both functions, API Gateway, AppSync,
          Cognito and S3. Alarms fire on Lambda errors and 5XX responses.
        </p>
        <div className="row">
          {dashboardUrl && (
            <a className="btn btn--ghost" href={dashboardUrl} target="_blank" rel="noreferrer">
              Open CloudWatch dashboard ↗
            </a>
          )}
          <button
            type="button"
            className="btn btn--danger"
            onClick={simulateError}
            disabled={simulating}
          >
            {simulating ? 'Calling…' : 'Simulate Lambda error'}
          </button>
        </div>
        {simulation && (
          <p className={`alert alert--${simulation.kind}`} role="status">
            {simulation.text}
          </p>
        )}
      </section>
    </div>
  );
}
