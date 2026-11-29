/**
 * Names shared across the backend. Group order matters: Amplify gives each
 * group an IAM role and uses the array index as the Cognito group precedence
 * (lower wins), so a user in both groups assumes the Admins role.
 */
export const ADMIN_GROUP = 'Admins';
export const DEFAULT_GROUP = 'Users';
export const USER_GROUPS = [ADMIN_GROUP, DEFAULT_GROUP] as const;

/** S3 key prefix for uploaded photos: photos/{identityId}/{file}. */
export const PHOTO_PREFIX = 'photos/';

/** Name the frontend uses to look up the REST API in amplify_outputs.json. */
export const REST_API_NAME = 'shutterboxRestApi';
