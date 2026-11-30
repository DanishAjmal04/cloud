# Shutterbox: serverless photo sharing on AWS Amplify

Shutterbox is a small photo-sharing web app. Users sign in with Google (or with
email), upload pictures, browse everyone's gallery, and manage their own photos.
Admins can moderate content and see usage stats. The whole backend is
serverless and defined as code with **AWS Amplify Gen 2**.

**Live app:** https://main.d2k9vvvgq6ywa8.amplifyapp.com (AWS region `ap-southeast-2`, Sydney)

## How each requirement is met

| #   | Requirement                        | Implementation                                                                                                                                                                                                                                                                      |
| --- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Google sign-in through Cognito     | [`amplify/auth/resource.ts`](amplify/auth/resource.ts): Cognito user pool with Google as an external identity provider (OAuth code flow, hosted domain). The frontend uses the Amplify `Authenticator` with a **Sign in with Google** button.                                       |
| 2   | Cognito groups + Post Confirmation | Groups `Admins` and `Users`. [`amplify/auth/post-confirmation/handler.ts`](amplify/auth/post-confirmation/handler.ts) runs on every new confirmed user (email sign-up or first Google sign-in) and calls `AdminAddUserToGroup` → `Users`.                                           |
| 3a  | REST API (API Gateway + Lambda)    | [`amplify/custom/rest-api.ts`](amplify/custom/rest-api.ts) + [`amplify/functions/photo-api/handler.ts`](amplify/functions/photo-api/handler.ts). `GET /me` and `/admin/*` sit behind a **Cognito User Pool authorizer**. `/admin/*` also requires the `Admins` group.               |
| 3b  | GraphQL API (AppSync)              | [`amplify/data/resource.ts`](amplify/data/resource.ts): `Photo` model. Every operation needs a Cognito User Pool token: owners create/update/delete, signed-in users read, and `Admins` can delete anything.                                                                        |
| 4   | S3 storage for pictures            | [`amplify/storage/resource.ts`](amplify/storage/resource.ts): files go to `photos/{identityId}/…`. Signed-in users upload and view. Only the owner or an Admin can delete.                                                                                                          |
| 5   | CI/CD via Amplify                  | [`amplify.yml`](amplify.yml): Amplify Hosting builds and deploys the backend and frontend on every push to `main`.                                                                                                                                                                  |
| 6   | Pipeline checks                    | [`.github/workflows/ci.yml`](.github/workflows/ci.yml): ESLint, Prettier, Gitleaks, CodeQL, Snyk (+ npm audit), plus typecheck, unit tests and build. Findings are in [`docs/SECURITY-FINDINGS.md`](docs/SECURITY-FINDINGS.md).                                                     |
| 7   | CloudWatch monitoring              | [`amplify/custom/monitoring.ts`](amplify/custom/monitoring.ts): a dashboard (Lambda, API Gateway, AppSync, Cognito, S3 and log queries), 4 alarms → SNS topic (optional email), and Lambda logs kept for 1 month. There's a built-in **Simulate Lambda error** button for the demo. |
| 8   | Deployed through Amplify           | See [Deploy to AWS Amplify](#3-deploy-to-aws-amplify-cicd).                                                                                                                                                                                                                         |

## Architecture

```mermaid
flowchart LR
  user([Browser<br/>React + Vite]) -->|Sign in| cognito[Cognito User Pool<br/>+ Google IdP]
  cognito -->|Post Confirmation| pc[Lambda<br/>post-confirmation]
  pc -->|AdminAddUserToGroup| cognito
  user -->|GraphQL + ID token| appsync[AppSync API]
  appsync --> ddb[(DynamoDB<br/>Photo table)]
  user -->|REST + ID token| apigw[API Gateway<br/>Cognito authorizer]
  apigw --> api[Lambda<br/>photo-api]
  api -->|ListObjects| s3[(S3 bucket<br/>photos/…)]
  user -->|Identity Pool creds| s3
  pc & api & apigw & appsync -.metrics/logs.-> cw[CloudWatch<br/>dashboard + alarms]
  cw -.-> sns[SNS topic<br/>email]
  gh[GitHub main] -->|push| amplify[Amplify Hosting<br/>build + deploy]
  gh -->|push / PR| ci[GitHub Actions<br/>lint · format · gitleaks · CodeQL · Snyk]
```

**Upload flow:** the browser uploads the file straight to S3 with temporary
Identity Pool credentials (`uploadData`). It then saves the metadata through
AppSync (`Photo.create`). The gallery uses `observeQuery`, so new photos show up
for everyone in real time over GraphQL subscriptions.

**REST endpoints** (stage `v1`):

| Method | Path                    | Auth               | Purpose                                                 |
| ------ | ----------------------- | ------------------ | ------------------------------------------------------- |
| GET    | `/health`               | none               | Liveness check                                          |
| GET    | `/me`                   | Cognito            | Caller's profile and groups, read from the token claims |
| GET    | `/admin/stats`          | Cognito + `Admins` | Object count, bytes and uploaders from S3               |
| POST   | `/admin/simulate-error` | Cognito + `Admins` | Throws on purpose to trigger the CloudWatch alarm       |

## Project structure

```
amplify/                     Backend (Amplify Gen 2, TypeScript, CDK)
  backend.ts                 Wires every resource together and adds custom outputs
  auth/                      Cognito + Google, groups, post-confirmation trigger
  data/                      AppSync GraphQL schema
  storage/                   S3 bucket + access rules
  functions/photo-api/       REST API Lambda (+ unit tests)
  custom/rest-api.ts         API Gateway construct
  custom/monitoring.ts       CloudWatch dashboard, alarms, SNS
src/                         React frontend
.github/workflows/ci.yml     Pipeline checks
amplify.yml                  Amplify Hosting build spec
docs/SECURITY-FINDINGS.md    What the scanners reported and what was done
```

## 1. Prerequisites

- Node.js 22+ and npm
- An AWS account, plus AWS credentials on your machine for the local sandbox
  ([Amplify setup guide](https://docs.amplify.aws/react/start/account-setup/))
- A Google Cloud project (to create the OAuth client)
- A GitHub repository for this code

```powershell
npm ci
```

## 2. Create the Google OAuth client

1. Open [Google Cloud Console](https://console.cloud.google.com/) → **APIs & Services → OAuth consent screen**.
   Configure an **External** app and add yourself (and your testers) as test users.
2. Go to **Credentials → Create credentials → OAuth client ID → Web application**.
   You can leave the redirect URIs empty for now. Copy the **Client ID** and **Client secret**.
3. After the first deploy (step 3 or 4), take the Cognito domain from
   `amplify_outputs.json` → `auth.oauth.domain` (it looks like
   `xxxxxxxx.auth.us-east-1.amazoncognito.com`). Then add it to the Google OAuth client:
   - **Authorized JavaScript origins:** `https://<cognito-domain>`
   - **Authorized redirect URIs:** `https://<cognito-domain>/oauth2/idpresponse`

   The sandbox and the `main` branch each get their own Cognito domain, so add both.

## 3. Deploy to AWS Amplify (CI/CD)

1. Push this repository to GitHub (`main` branch).
2. In the [Amplify console](https://console.aws.amazon.com/amplify/), choose **Create new app → GitHub**,
   authorize, and pick the repository and the `main` branch. Amplify detects the
   Gen 2 backend and uses [`amplify.yml`](amplify.yml).
3. Before the first build finishes, open **Hosting → Secrets → Manage secrets** and add:
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
4. _(Optional)_ **Hosting → Environment variables**:
   - `ALARM_EMAIL`: an address that gets CloudWatch alarm emails. Confirm the SNS subscription email.
   - `APP_URL`: only needed if you add a custom domain. The `https://main.<appId>.amplifyapp.com`
     URL is registered as an OAuth callback automatically.
5. Save and deploy. If the first build ran before the secrets existed, choose **Redeploy this version**.
6. Download `amplify_outputs.json` (**Deployed backend resources** tab) to find the Cognito domain.
   Then finish step 2.3.

From now on, **every push to `main` rebuilds and redeploys the backend and frontend**.

## 4. Run locally (optional, cloud sandbox)

```powershell
npx ampx sandbox secret set GOOGLE_CLIENT_ID
```

```powershell
npx ampx sandbox secret set GOOGLE_CLIENT_SECRET
```

```powershell
npx ampx sandbox
```

The sandbox deploys a personal copy of the backend and writes
`amplify_outputs.json`. In a second terminal:

```powershell
npm run dev
```

Open http://localhost:5173. Port 5173 is required because it's the
registered OAuth callback.

## 5. Make yourself an Admin

New users land in **Users** automatically. To promote someone, go to the
**Cognito console → User pools → (amplify-…) → Groups → Admins → Add user to group**,
or run:

```powershell
aws cognito-idp admin-add-user-to-group --user-pool-id <pool-id> --username <cognito-username> --group-name Admins
```

The Cognito username is shown on the app's **Account** page (Google users look like
`google_1234…`). **Sign out and back in** so the new group shows up in your token.
The **Admin** tab will then appear.

## 6. CI pipeline (GitHub Actions)

`.github/workflows/ci.yml` runs on every push and pull request. It has four jobs:

| Job               | What it runs                                                                              |
| ----------------- | ----------------------------------------------------------------------------------------- |
| `quality`         | ESLint, Prettier `--check`, `tsc` (frontend + backend), Vitest, `vite build`              |
| `secret-scan`     | Gitleaks over the full git history                                                        |
| `codeql`          | CodeQL `security-extended` for JavaScript/TypeScript                                      |
| `dependency-scan` | `npm audit` (fails on high in production dependencies) + Snyk `--severity-threshold=high` |

Setup in **GitHub → Settings → Secrets and variables → Actions**:

- `SNYK_TOKEN`: from [snyk.io](https://snyk.io) → Account settings → Auth token. **Required.** Without it, the Snyk step is skipped with a warning.
- `GITLEAKS_LICENSE`: only if the repo belongs to a GitHub organization (it's free for personal accounts).
- CodeQL is free for **public** repositories. Private repos need GitHub Advanced Security.

Run the same checks locally:

```powershell
npm run lint; npm run format:check; npm run typecheck; npm test; npm run build
```

## 7. Monitoring demo (CloudWatch)

1. Sign in and use the app: upload a few photos, open the **Account** page (calls `GET /me`),
   and open **Admin** (calls `GET /admin/stats`).
2. **Admin → Open CloudWatch dashboard** (or CloudWatch → Dashboards →
   `shutterbox-<appId>-main`). You'll see Lambda invocations, errors and duration,
   REST and GraphQL requests, latency and errors, Cognito sign-ins, S3 size, and log tables
   showing each REST request and each new user added to the `Users` group.
3. **Lambda logs:** CloudWatch → Log groups → the `photo-api` and `post-confirmation`
   log groups. Each request is logged as structured JSON (`"event":"request"`).
4. **Alarm:** click **Admin → Simulate Lambda error**. The Lambda throws on purpose, so
   API Gateway returns 502. Within about 5 minutes the `photo-api-errors` and `rest-api-5xx`
   alarms go to **In alarm** (CloudWatch → Alarms). If `ALARM_EMAIL` is set, you get an
   email. The alarms return to **OK** on their own after 5 quiet minutes.

To show the REST API is protected:

```powershell
curl https://<api-id>.execute-api.<region>.amazonaws.com/v1/health
```

```powershell
curl -i https://<api-id>.execute-api.<region>.amazonaws.com/v1/me
```

The first call returns `200`. The second returns `401 Unauthorized` because there's no Cognito token. The endpoint is in
`amplify_outputs.json` → `custom.API.shutterboxRestApi.endpoint`.

## Design notes

- **Group IAM roles and S3:** Amplify gives each Cognito group its own IAM role, and
  the Identity Pool hands group members that role instead of the normal
  "authenticated" role. Since everyone joins `Users`, `backend.ts` gives the
  `Users` role write and delete access to `photos/${cognito-identity.amazonaws.com:sub}/*`.
  Without that, the usual "owner folder" rule would silently not apply.
- **No circular stacks:** the post-confirmation function uses
  `resourceGroupName: 'auth'`, so it lives in the auth stack. The REST API and
  monitoring get their own stacks.
- **Branch-aware OAuth URLs:** `AWS_APP_ID`/`AWS_BRANCH` (set by Amplify during builds)
  add the deployed URL to the Cognito callback and logout lists automatically.
- **512 MB Lambda cap:** new AWS accounts on the free plan reject Lambdas over
  512 MB. Amplify's data construct ships a 1536 MB helper Lambda, so a CDK aspect
  in `backend.ts` clamps every function to 512 MB.

## Troubleshooting

| Problem                                                         | Fix                                                                                                                     |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Google shows `redirect_uri_mismatch`                            | Add `https://<cognito-domain>/oauth2/idpresponse` to the Google OAuth client (step 2.3).                                |
| Build fails with a missing secret                               | Add `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` under Hosting → Secrets, then redeploy.                                 |
| Groups show "No group yet" right after the first Google sign-in | Sign out and back in. The token was issued before the trigger finished.                                                 |
| Admin tab missing after being added to Admins                   | Sign out and back in to get a fresh token.                                                                              |
| `Access Denied` on upload                                       | Check you are in the `Users` or `Admins` group. Group members use the group's IAM role.                                 |
| Deploy fails with `'MemorySize' ... less than or equal to 512`  | Already handled by the `CapLambdaMemory` aspect in `amplify/backend.ts`.                                                |
| "Region unavailable" in the AWS console                         | Free-plan accounts are locked to one region. Switch the console to that region (this project runs in `ap-southeast-2`). |

## Clean up

Delete the app in the Amplify console (this removes the branch backend), and run
`npx ampx sandbox delete` for any local sandbox.
