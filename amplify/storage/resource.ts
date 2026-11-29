import { defineStorage } from '@aws-amplify/backend';
import { ADMIN_GROUP, DEFAULT_GROUP } from '../constants';

/**
 * S3 bucket for photos. Objects live under photos/{identityId}/...
 *
 * Note on groups: Amplify creates an IAM role per Cognito group and the
 * identity pool hands group members that role instead of the regular
 * "authenticated" role. Because the post-confirmation trigger puts everyone in
 * the Users group, the per-user write permission for group members is added in
 * backend.ts (see `grantOwnFolderAccess`). The authenticated/entity rules below
 * still cover any signed-in user who is not in a group.
 */
export const storage = defineStorage({
  name: 'shutterboxPhotos',
  isDefault: true,
  access: (allow) => ({
    'photos/{entity_id}/*': [
      allow.authenticated.to(['read']),
      allow.entity('identity').to(['read', 'write', 'delete']),
      allow.groups([DEFAULT_GROUP]).to(['read']),
      allow.groups([ADMIN_GROUP]).to(['read', 'write', 'delete']),
    ],
  }),
});
