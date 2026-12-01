import { ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';
import type {
  APIGatewayProxyEvent,
  APIGatewayProxyHandler,
  APIGatewayProxyResult,
} from 'aws-lambda';

const s3 = new S3Client({});

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
};

type Claims = Record<string, unknown>;

export interface GalleryStats {
  objectCount: number;
  totalBytes: number;
  uploaderCount: number;
  lastUploadAt: string | null;
  truncated: boolean;
}

function json(statusCode: number, body: unknown): APIGatewayProxyResult {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
    body: JSON.stringify(body),
  };
}

/**
 * API Gateway's Cognito authorizer flattens claims to strings, so
 * `cognito:groups` can arrive as "Admins,Users", "[Admins Users]" or an array.
 */
export function parseGroups(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String).filter(Boolean);
  if (typeof raw !== 'string') return [];
  return raw
    .replace(/^\[|\]$/g, '')
    .split(/[,\s]+/)
    .map((g) => g.trim())
    .filter(Boolean);
}

/**
 * Time claims (iat, exp, auth_time) arrive from API Gateway's Cognito authorizer
 * as date strings like "Tue Dec 01 07:50:00 UTC 2026", but as epoch seconds when
 * a token is decoded elsewhere. Accept both; return null instead of throwing.
 */
export function claimTime(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const seconds = Number(raw);
  const date = Number.isFinite(seconds) ? new Date(seconds * 1000) : new Date(String(raw));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function getClaims(event: APIGatewayProxyEvent): Claims | undefined {
  const claims = event.requestContext?.authorizer?.claims as Claims | undefined;
  return claims && typeof claims === 'object' ? claims : undefined;
}

export async function collectStats(bucket: string, prefix: string): Promise<GalleryStats> {
  let objectCount = 0;
  let totalBytes = 0;
  let lastModified: Date | undefined;
  const uploaders = new Set<string>();
  let token: string | undefined;
  let pages = 0;
  const maxPages = 20; // cap the scan at ~20k objects to keep latency bounded

  do {
    const page = await s3.send(
      new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }),
    );
    for (const obj of page.Contents ?? []) {
      if (!obj.Key || obj.Key.endsWith('/')) continue;
      objectCount += 1;
      totalBytes += obj.Size ?? 0;
      const owner = obj.Key.slice(prefix.length).split('/')[0];
      if (owner) uploaders.add(owner);
      if (obj.LastModified && (!lastModified || obj.LastModified > lastModified)) {
        lastModified = obj.LastModified;
      }
    }
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
    pages += 1;
  } while (token && pages < maxPages);

  return {
    objectCount,
    totalBytes,
    uploaderCount: uploaders.size,
    lastUploadAt: lastModified ? lastModified.toISOString() : null,
    truncated: Boolean(token),
  };
}

export const handler: APIGatewayProxyHandler = async (event) => {
  const route = `${event.httpMethod} ${event.resource}`;
  const started = Date.now();
  const claims = getClaims(event);
  const groups = parseGroups(claims?.['cognito:groups']);
  const adminGroup = process.env.ADMIN_GROUP_NAME ?? 'Admins';
  const isAdmin = groups.includes(adminGroup);

  const logResult = (statusCode: number) =>
    console.log(
      JSON.stringify({
        event: 'request',
        route,
        statusCode,
        user: claims?.['cognito:username'] ?? null,
        isAdmin,
        durationMs: Date.now() - started,
      }),
    );

  let response: APIGatewayProxyResult;

  switch (route) {
    case 'GET /health':
      response = json(200, { status: 'ok', time: new Date().toISOString() });
      break;

    case 'GET /me': {
      if (!claims) {
        response = json(401, { message: 'Unauthorized' });
        break;
      }
      response = json(200, {
        username: claims['cognito:username'] ?? null,
        email: claims.email ?? null,
        name: claims.name ?? null,
        groups,
        isAdmin,
        identityProvider: claims.identities ? 'Google' : 'Cognito',
        tokenIssuedAt: claimTime(claims.iat),
        servedAt: new Date().toISOString(),
      });
      break;
    }

    case 'GET /admin/stats': {
      if (!isAdmin) {
        response = json(403, { message: `Only members of ${adminGroup} can view stats` });
        break;
      }
      const bucket = process.env.BUCKET_NAME;
      if (!bucket) {
        response = json(500, { message: 'BUCKET_NAME is not configured' });
        break;
      }
      const stats = await collectStats(bucket, process.env.PHOTO_PREFIX ?? 'photos/');
      response = json(200, stats);
      break;
    }

    case 'POST /admin/simulate-error': {
      if (!isAdmin) {
        response = json(403, { message: `Only members of ${adminGroup} can simulate errors` });
        break;
      }
      // Intentionally unhandled: produces a Lambda Errors metric data point so the
      // CloudWatch alarm can be demonstrated. API Gateway returns 502 to the caller.
      console.error(JSON.stringify({ event: 'simulated-error', route }));
      throw new Error('Simulated failure requested by an admin (monitoring demo)');
    }

    default:
      response = json(404, { message: `No route for ${route}` });
  }

  logResult(response.statusCode);
  return response;
};
