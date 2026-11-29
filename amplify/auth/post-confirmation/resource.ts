import { defineFunction } from '@aws-amplify/backend';
import { DEFAULT_GROUP } from '../../constants';

/**
 * Cognito Post Confirmation trigger: adds every newly confirmed user
 * (email sign-up or first Google sign-in) to the default group.
 *
 * `resourceGroupName: 'auth'` keeps the function in the auth stack, which
 * avoids a circular dependency between the auth and function stacks.
 */
export const postConfirmation = defineFunction({
  name: 'post-confirmation',
  entry: './handler.ts',
  runtime: 22,
  timeoutSeconds: 10,
  resourceGroupName: 'auth',
  environment: {
    DEFAULT_GROUP_NAME: DEFAULT_GROUP,
  },
  logging: {
    retention: '1 month',
  },
});
