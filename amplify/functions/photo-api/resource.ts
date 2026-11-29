import { defineFunction } from '@aws-amplify/backend';
import { ADMIN_GROUP, PHOTO_PREFIX } from '../../constants';

/**
 * Lambda behind the REST API (API Gateway). BUCKET_NAME is injected in
 * backend.ts once the storage bucket exists.
 */
export const photoApi = defineFunction({
  name: 'photo-api',
  entry: './handler.ts',
  runtime: 22,
  timeoutSeconds: 15,
  memoryMB: 256,
  environment: {
    ADMIN_GROUP_NAME: ADMIN_GROUP,
    PHOTO_PREFIX,
  },
  logging: {
    retention: '1 month',
  },
});
