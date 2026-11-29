import { generateClient } from 'aws-amplify/data';
import type { Schema } from '../../amplify/data/resource';

export type Photo = Schema['Photo']['type'];

let client: ReturnType<typeof generateClient<Schema>> | undefined;

/** Typed AppSync (GraphQL) client; requests are signed with the user's Cognito token. */
export function dataClient() {
  client ??= generateClient<Schema>({ authMode: 'userPool' });
  return client;
}

export function sortNewestFirst(photos: Photo[]): Photo[] {
  return [...photos].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
}
