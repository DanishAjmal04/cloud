import { S3Client } from '@aws-sdk/client-s3';
import type { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { claimTime, handler, parseGroups } from './handler';

function event(
  method: string,
  resource: string,
  claims?: Record<string, unknown>,
): APIGatewayProxyEvent {
  return {
    httpMethod: method,
    resource,
    path: resource,
    requestContext: { authorizer: claims ? { claims } : undefined },
  } as unknown as APIGatewayProxyEvent;
}

async function call(e: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const result = await handler(e, {} as Context, () => undefined);
  if (!result) throw new Error('handler returned nothing');
  return result;
}

const user = {
  'cognito:username': 'google_123',
  email: 'a@example.com',
  'cognito:groups': 'Users',
};
const admin = { ...user, 'cognito:groups': '[Admins Users]' };

beforeEach(() => {
  process.env.ADMIN_GROUP_NAME = 'Admins';
  process.env.BUCKET_NAME = 'test-bucket';
  process.env.PHOTO_PREFIX = 'photos/';
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('parseGroups', () => {
  it.each([
    ['Admins,Users', ['Admins', 'Users']],
    ['[Admins Users]', ['Admins', 'Users']],
    ['[Users]', ['Users']],
    [['Admins'], ['Admins']],
    ['', []],
    [undefined, []],
  ])('parses %j', (raw, expected) => {
    expect(parseGroups(raw)).toEqual(expected);
  });
});

describe('claimTime', () => {
  it.each([
    ['Tue Dec 01 07:50:00 UTC 2026', '2026-12-01T07:50:00.000Z'],
    ['1796111639', '2026-12-01T07:53:59.000Z'],
    [1796111639, '2026-12-01T07:53:59.000Z'],
    ['not a date', null],
    ['', null],
    [undefined, null],
  ])('parses %j', (raw, expected) => {
    expect(claimTime(raw)).toBe(expected);
  });
});

describe('photo-api handler', () => {
  it('returns /me when API Gateway passes iat as a date string', async () => {
    // Shape of claims produced by API Gateway's Cognito authorizer in production.
    const res = await call(
      event('GET', '/me', {
        ...user,
        iat: 'Tue Dec 01 07:50:00 UTC 2026',
        exp: 'Tue Dec 01 08:50:00 UTC 2026',
      }),
    );
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).tokenIssuedAt).toBe('2026-12-01T07:50:00.000Z');
  });

  it('serves the public health check', async () => {
    const res = await call(event('GET', '/health'));
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).status).toBe('ok');
    expect(res.headers?.['Access-Control-Allow-Origin']).toBe('*');
  });

  it('returns the caller profile from Cognito claims', async () => {
    const res = await call(
      event('GET', '/me', { ...user, identities: '[{"providerName":"Google"}]' }),
    );
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toMatchObject({
      username: 'google_123',
      groups: ['Users'],
      isAdmin: false,
      identityProvider: 'Google',
    });
  });

  it('rejects /me without claims', async () => {
    const res = await call(event('GET', '/me'));
    expect(res.statusCode).toBe(401);
  });

  it('forbids stats for non-admins', async () => {
    const res = await call(event('GET', '/admin/stats', user));
    expect(res.statusCode).toBe(403);
  });

  it('aggregates S3 objects for admins', async () => {
    const send = vi.spyOn(S3Client.prototype, 'send').mockResolvedValue({
      Contents: [
        { Key: 'photos/id-1/a.jpg', Size: 100, LastModified: new Date('2026-01-01T00:00:00Z') },
        { Key: 'photos/id-1/b.jpg', Size: 50, LastModified: new Date('2026-02-01T00:00:00Z') },
        { Key: 'photos/id-2/c.jpg', Size: 25, LastModified: new Date('2026-01-15T00:00:00Z') },
      ],
      IsTruncated: false,
    } as never);

    const res = await call(event('GET', '/admin/stats', admin));
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toEqual({
      objectCount: 3,
      totalBytes: 175,
      uploaderCount: 2,
      lastUploadAt: '2026-02-01T00:00:00.000Z',
      truncated: false,
    });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('throws on purpose for the admin error simulation', async () => {
    await expect(call(event('POST', '/admin/simulate-error', admin))).rejects.toThrow(
      /Simulated failure/,
    );
  });

  it('does not let non-admins trigger the simulation', async () => {
    const res = await call(event('POST', '/admin/simulate-error', user));
    expect(res.statusCode).toBe(403);
  });

  it('returns 404 for unknown routes', async () => {
    const res = await call(event('DELETE', '/nope', user));
    expect(res.statusCode).toBe(404);
  });
});
