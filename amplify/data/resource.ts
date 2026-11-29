import { type ClientSchema, a, defineData } from '@aws-amplify/backend';
import { ADMIN_GROUP } from '../constants';

/**
 * GraphQL API (AWS AppSync + DynamoDB). Every operation requires a Cognito
 * User Pool token (defaultAuthorizationMode: 'userPool'):
 *   - any signed-in user can read photos (and subscribe to changes)
 *   - the owner can create, update and delete their own photos
 *   - members of the Admins group can delete any photo (moderation)
 */
const schema = a.schema({
  Photo: a
    .model({
      title: a.string().required(),
      caption: a.string(),
      /** S3 object key, e.g. photos/{identityId}/1700000000000-beach.jpg */
      path: a.string().required(),
      uploaderName: a.string(),
      contentType: a.string(),
      sizeBytes: a.integer(),
      // Field-level rule stops an owner from reassigning ownership via update.
      owner: a
        .string()
        .authorization((allow) => [
          allow.owner().to(['read', 'delete']),
          allow.authenticated().to(['read']),
          allow.group(ADMIN_GROUP).to(['read', 'delete']),
        ]),
    })
    .authorization((allow) => [
      allow.owner(),
      allow.authenticated().to(['read']),
      allow.group(ADMIN_GROUP).to(['read', 'delete']),
    ]),
});

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: {
    defaultAuthorizationMode: 'userPool',
  },
});
