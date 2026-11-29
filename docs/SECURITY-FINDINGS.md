# Pipeline findings

What the CI checks in `.github/workflows/ci.yml` reported for this project, and
what was done about each finding. Last reviewed: 2026-11-29.

| Check               | Tool                                                   | Result                                                                                                                                                    |
| ------------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Linting             | ESLint (typescript-eslint, react-hooks, react-refresh) | 0 errors, 0 warnings (`--max-warnings 0`)                                                                                                                 |
| Formatting          | Prettier                                               | All files formatted                                                                                                                                       |
| Type safety         | `tsc` for frontend, config and backend                 | 0 errors                                                                                                                                                  |
| Unit tests          | Vitest (Lambda handlers)                               | 17 / 17 passing                                                                                                                                           |
| Secret scanning     | Gitleaks (`.gitleaks.toml`)                            | Runs in CI on the full history. No secrets are stored in the repo: Google OAuth credentials are Amplify secrets and `amplify_outputs.json` is git-ignored |
| Static analysis     | CodeQL (`security-extended`)                           | Runs in CI; results appear under **Security > Code scanning**                                                                                             |
| Dependency scanning | Snyk + `npm audit`                                     | See below                                                                                                                                                 |

## Dependency vulnerabilities

### Production dependencies: 0 vulnerabilities

`npm audit --omit=dev` reports nothing. These are the packages that ship to the
browser (`aws-amplify`, `@aws-amplify/ui-react`, `react`, `react-dom`). CI fails
on any high or critical finding here.

### Fixed

| Package      | Severity | Advisory                                                      | Fix                                     |
| ------------ | -------- | ------------------------------------------------------------- | --------------------------------------- |
| `handlebars` | critical | GHSA-8r5x-fm3f-whwj, GHSA-p8wg-vrv2-v86f, GHSA-xw65-4hp5-5hc7 | `overrides` → `^4.7.10` (patch release) |
| `lodash`     | high     | GHSA-r5fr-rjxr-66jc, GHSA-f23m-r3pf-42rh                      | `overrides` → `^4.18.1`                 |
| `immutable`  | high     | GHSA-wf6x-7x77-mvgw, GHSA-xvcm-6775-5m9r, GHSA-v56q-mh7h-f735 | `overrides` → `^3.8.4` (same major)     |

This removed every critical finding. All three were pulled in by the Amplify
code generators, not by the app.

### Accepted (dev and build tooling only)

These come from inside the Amplify Gen 2 CLI and CDK toolchain
(`@aws-amplify/backend`, `@aws-amplify/backend-cli`). They only run on a
developer machine or in the Amplify build container. None of them is bundled
into the website or the Lambda functions. Fixing them means a major-version bump
that Amplify pins exactly, which would break `ampx`, so they stay until AWS
updates the toolchain. Dependabot (`.github/dependabot.yml`) opens a PR when
that happens.

| Package                | Severity | Advisory            | Why it can't be fixed here                                                               |
| ---------------------- | -------- | ------------------- | ---------------------------------------------------------------------------------------- |
| `@graphql-tools/utils` | high     | GHSA-7mx3-vvmw-hjmv | v6–v9 required by Amplify GraphQL codegen; the fix is in v12+                            |
| `zod`                  | high     | GHSA-mrhx-c7xc-m3w5 | Amplify pins `zod@3.25.17` exactly; the fix is in v4                                     |
| `glob`                 | moderate | GHSA-3g3m-2fjr-6pw4 | Pinned by the Amplify deployer; the fix is in a later major                              |
| `minimatch`            | moderate | GHSA-g3hv-75wg-m249 | `@aws-amplify/backend-deployer` pins `minimatch@10.2.3`                                  |
| `@opentelemetry/core`  | moderate | GHSA-8988-4f7v-96qf | Bundled inside `@aws-amplify/data-construct` (telemetry) at `2.0.0`; can't be overridden |

npm counts every Amplify package that depends on these five as vulnerable too,
so `npm audit` shows about 47 entries. All of them trace back to the five root
causes above. The CI step that audits all dependencies is report-only for this
reason. Snyk tests production dependencies by default and fails on high or
critical findings.

## Other hardening in the code

- GraphQL: the `owner` field has field-level auth, so an owner can't reassign
  ownership of a photo with an update.
- S3: users can only write or delete in `photos/<their identity id>/`. Only
  Admins can delete other people's files.
- REST: `/admin/*` checks the `cognito:groups` claim in the Lambda. The `/me`
  and `/admin/*` methods all need a valid Cognito token, which the API Gateway
  authorizer checks first.
- API Gateway throttling: 25 req/s steady, 50 burst.
- Uploads only accept image MIME types up to 10 MB (checked in the client).
- Lambda logs are kept for 1 month instead of forever.
