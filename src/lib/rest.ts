import { get, post } from 'aws-amplify/api';
import { fetchAuthSession } from 'aws-amplify/auth';
import { REST_API_NAME } from '../../amplify/constants';

export interface MeResponse {
  username: string | null;
  email: string | null;
  name: string | null;
  groups: string[];
  isAdmin: boolean;
  identityProvider: 'Google' | 'Cognito';
  tokenIssuedAt: string | null;
  servedAt: string;
}

export interface StatsResponse {
  objectCount: number;
  totalBytes: number;
  uploaderCount: number;
  lastUploadAt: string | null;
  truncated: boolean;
}

export class RestError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'RestError';
  }
}

/** The Cognito authorizer validates the ID token sent in the Authorization header. */
async function authHeaders(): Promise<Record<string, string>> {
  const { tokens } = await fetchAuthSession();
  const idToken = tokens?.idToken?.toString();
  if (!idToken) throw new RestError('You are not signed in', 401);
  return { Authorization: idToken };
}

function toRestError(error: unknown): RestError {
  const response = (error as { response?: { statusCode?: number; body?: string } }).response;
  if (response?.statusCode) {
    let message = `Request failed with HTTP ${response.statusCode}`;
    try {
      const parsed = JSON.parse(response.body ?? '') as { message?: string };
      if (parsed.message) message = parsed.message;
    } catch {
      // body was not JSON; keep the generic message
    }
    return new RestError(message, response.statusCode);
  }
  return new RestError(error instanceof Error ? error.message : String(error));
}

async function request<T>(method: 'GET' | 'POST', path: string): Promise<T> {
  try {
    const operation = (method === 'GET' ? get : post)({
      apiName: REST_API_NAME,
      path,
      options: { headers: await authHeaders() },
    });
    const { body } = await operation.response;
    return (await body.json()) as unknown as T;
  } catch (error) {
    throw error instanceof RestError ? error : toRestError(error);
  }
}

export const restApi = {
  me: () => request<MeResponse>('GET', 'me'),
  adminStats: () => request<StatsResponse>('GET', 'admin/stats'),
  simulateError: () => request<unknown>('POST', 'admin/simulate-error'),
};
