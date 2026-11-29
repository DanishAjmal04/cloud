import {
  AdminAddUserToGroupCommand,
  CognitoIdentityProviderClient,
} from '@aws-sdk/client-cognito-identity-provider';
import type { PostConfirmationTriggerHandler } from 'aws-lambda';

const client = new CognitoIdentityProviderClient({});

export const handler: PostConfirmationTriggerHandler = async (event) => {
  // The same trigger also fires after a forgotten-password reset; only act on sign-up.
  // First-time Google (federated) sign-ins arrive as PostConfirmation_ConfirmSignUp too.
  if (event.triggerSource !== 'PostConfirmation_ConfirmSignUp') {
    return event;
  }

  const groupName = process.env.DEFAULT_GROUP_NAME ?? 'Users';
  const log = {
    userName: event.userName,
    userPoolId: event.userPoolId,
    groupName,
    // Federated users carry an `identities` attribute (e.g. Google).
    federated: Boolean(event.request.userAttributes.identities),
  };

  try {
    await client.send(
      new AdminAddUserToGroupCommand({
        GroupName: groupName,
        Username: event.userName,
        UserPoolId: event.userPoolId,
      }),
    );
    console.log(JSON.stringify({ event: 'user-added-to-group', ...log }));
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'add-user-to-group-failed',
        ...log,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    // Fail loudly: the sign-up surfaces an error and the CloudWatch alarm fires.
    throw error;
  }

  return event;
};
