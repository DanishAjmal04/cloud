import { Authenticator } from '@aws-amplify/ui-react';
import { Logo } from './Logo';

const FEATURES = [
  ['Google sign-in', 'Amazon Cognito user pool with Google federation'],
  ['Groups', 'Admins and Users, assigned by a Post Confirmation Lambda'],
  ['GraphQL + REST', 'AWS AppSync and API Gateway, both behind Cognito'],
  ['Photo storage', 'Amazon S3 with per-user folders'],
  ['Monitoring', 'CloudWatch dashboard, logs and alarms'],
] as const;

export function Landing() {
  return (
    <main className="landing">
      <section className="landing__intro">
        <div className="brand brand--large">
          <Logo size={48} />
          <span>Shutterbox</span>
        </div>
        <h1>Share your photos. No servers to manage.</h1>
        <p className="lede">
          Upload pictures, browse everyone&apos;s gallery and keep your own collection, all on a
          fully serverless AWS stack deployed with Amplify.
        </p>
        <ul className="feature-list">
          {FEATURES.map(([title, detail]) => (
            <li key={title}>
              <strong>{title}</strong>
              <span>{detail}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="landing__auth" aria-label="Sign in">
        <Authenticator socialProviders={['google']} signUpAttributes={['name']} />
      </section>
    </main>
  );
}
