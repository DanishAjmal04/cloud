import {
  AdminAddUserToGroupCommand,
  CognitoIdentityProviderClient,
} from '@aws-sdk/client-cognito-identity-provider';
import type { Context, PostConfirmationTriggerEvent } from 'aws-lambda';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handler } from './handler';

function event(triggerSource: string, identities?: string): PostConfirmationTriggerEvent {
  return {
    version: '1',
    region: 'us-east-1',
    userPoolId: 'us-east-1_pool',
    userName: 'google_123',
    triggerSource,
    callerContext: { awsSdkVersion: '3', clientId: 'client' },
    request: {
      userAttributes: { sub: 'abc', email: 'a@example.com', ...(identities ? { identities } : {}) },
    },
    response: {},
  } as PostConfirmationTriggerEvent;
}

const run = (e: PostConfirmationTriggerEvent) => handler(e, {} as Context, () => undefined);

beforeEach(() => {
  process.env.DEFAULT_GROUP_NAME = 'Users';
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('post-confirmation trigger', () => {
  it('adds a newly confirmed user to the default group', async () => {
    const send = vi
      .spyOn(CognitoIdentityProviderClient.prototype, 'send')
      .mockResolvedValue({} as never);
    const e = event('PostConfirmation_ConfirmSignUp', '[{"providerName":"Google"}]');

    await expect(run(e)).resolves.toBe(e);

    expect(send).toHaveBeenCalledTimes(1);
    const command = send.mock.calls[0][0] as AdminAddUserToGroupCommand;
    expect(command).toBeInstanceOf(AdminAddUserToGroupCommand);
    expect(command.input).toEqual({
      GroupName: 'Users',
      Username: 'google_123',
      UserPoolId: 'us-east-1_pool',
    });
  });

  it('ignores forgotten-password confirmations', async () => {
    const send = vi.spyOn(CognitoIdentityProviderClient.prototype, 'send');
    await run(event('PostConfirmation_ConfirmForgotPassword'));
    expect(send).not.toHaveBeenCalled();
  });

  it('rethrows when Cognito rejects the call', async () => {
    vi.spyOn(CognitoIdentityProviderClient.prototype, 'send').mockRejectedValue(
      new Error('AccessDenied') as never,
    );
    await expect(run(event('PostConfirmation_ConfirmSignUp'))).rejects.toThrow('AccessDenied');
  });
});
