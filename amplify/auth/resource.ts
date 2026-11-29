import { defineAuth, secret } from '@aws-amplify/backend';
import { USER_GROUPS } from '../constants';
import { postConfirmation } from './post-confirmation/resource';

/**
 * OAuth redirect URLs. Localhost is always allowed for `npm run dev`.
 * During an Amplify Hosting build, AWS_APP_ID and AWS_BRANCH are set, so the
 * branch URL (https://<branch>.<appId>.amplifyapp.com/) is added automatically.
 * Set APP_URL in Amplify environment variables to add a custom domain.
 */
function redirectUrls(): string[] {
  const urls = ['http://localhost:5173/'];
  const { AWS_APP_ID, AWS_BRANCH, APP_URL } = process.env;
  if (AWS_APP_ID && AWS_BRANCH) {
    const branchSubdomain = AWS_BRANCH.replace(/[^a-zA-Z0-9-]/g, '-');
    urls.push(`https://${branchSubdomain}.${AWS_APP_ID}.amplifyapp.com/`);
  }
  if (APP_URL) {
    urls.push(APP_URL.endsWith('/') ? APP_URL : `${APP_URL}/`);
  }
  return urls;
}

export const auth = defineAuth({
  loginWith: {
    email: true,
    externalProviders: {
      google: {
        // Set with `npx ampx sandbox secret set GOOGLE_CLIENT_ID` locally,
        // and under Amplify console > Hosting > Secrets for branch deploys.
        clientId: secret('GOOGLE_CLIENT_ID'),
        clientSecret: secret('GOOGLE_CLIENT_SECRET'),
        scopes: ['openid', 'email', 'profile'],
        attributeMapping: {
          email: 'email',
          fullname: 'name',
          profilePicture: 'picture',
        },
      },
      callbackUrls: redirectUrls(),
      logoutUrls: redirectUrls(),
    },
  },
  userAttributes: {
    fullname: { required: false, mutable: true },
    profilePicture: { required: false, mutable: true },
  },
  groups: [...USER_GROUPS],
  triggers: {
    postConfirmation,
  },
  access: (allow) => [allow.resource(postConfirmation).to(['addUserToGroup'])],
});
