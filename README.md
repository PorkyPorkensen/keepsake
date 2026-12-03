# Keepsake

A local-first prototype for a serverless bookmark manager, built with React and Vite.

## Run locally

From this directory, run:

```sh
npm install
npm run dev
```

Open the local address printed by Vite. Run `npm run build` to build the app and `npm run lint` to check the code.

## What works today

Create, edit, delete, search, and filter bookmarks. While signed out, the local preview uses examples and browser storage under `keepsake.bookmarks.v1`; clearing browser data removes them. When signed in, a separate cloud collection is saved through API Gateway and Lambda to DynamoDB. Local bookmarks are not automatically imported. Only HTTP and HTTPS links are accepted; addresses without a protocol automatically use HTTPS.

New bookmarks use one of six categories: Study, Inspiration, Entertainment, Financial, Gaming, or Other (the default). Previously saved custom categories are preserved and can be changed when editing.

## Privacy and account deletion

The public privacy policy is served at `/privacy.html` and linked from the app footer. It includes a contact link for requesting account and cloud-bookmark deletion. Requests are handled manually; there is no automated account deletion feature. Verify the requester's identity without asking for passwords or tokens, remove the user's DynamoDB bookmarks and Cognito account, and confirm the outcome. Browser-local preview data must be cleared separately by the user. Review the policy whenever data handling, retention, or service configuration changes.

## Cognito sign-in

The app uses Cognito managed login with the authorization-code flow and PKCE through `react-oidc-context` and `oidc-client-ts`. The local callback and logout URL are `http://localhost:5173/`; both must be allowed in the Cognito app client. The app client must be a public client without a secret, with authorization-code grant and the `openid` and `email` scopes enabled. These identifiers and URLs are public client configuration, not credentials. Never put a client secret or AWS credentials in frontend code.

Signing in and using the cloud collection uses AWS and may incur charges. The frontend sends the Cognito access token to API Gateway in an Authorization header; the authorizer validates it, and Lambda uses the validated subject to select the user's DynamoDB partition. The signed-out local preview is not account-private. Do not use the cloud collection for sensitive information until authentication and account isolation have been verified end to end.

The callback and logout URL use the current site's origin followed by `/`. Cognito must explicitly allow each site's exact callback and logout URL. API Gateway CORS must also allow its origin (without a trailing slash).

## Frontend hosting

Run `npm run build`, then upload the contents of `dist` (not the enclosing directory) to the private S3 frontend bucket. Never upload source code, the backend, or `node_modules`. CloudFront uses the regular S3 origin with OAC, redirects HTTP to HTTPS, and serves `index.html` as the default root object. Keep S3 Block Public Access enabled.

For the initial deployment, allow `https://d1k71bksml6byk.cloudfront.net/` in both Cognito callback and sign-out URL lists, and `https://d1k71bksml6byk.cloudfront.net` in API Gateway CORS origins. Preserve the localhost entries for development. Once the custom domain is configured and its certificate is issued, add the corresponding HTTPS URLs for `bookmarks.awscourse1.click`.

## Bookmark API (local code only)

The `backend` directory contains a Node.js Lambda handler for an API Gateway HTTP API. Run `npm install` and `npm test` in that directory to install its dependencies and run the offline tests. Local source changes must be packaged and uploaded to update the deployed function.

The handler requires `BOOKMARKS_TABLE` and routes `GET /bookmarks`, `POST /bookmarks`, `PUT /bookmarks/{bookmarkId}`, and `DELETE /bookmarks/{bookmarkId}`. Create and update requests include `url`, `title`, `description`, and `category`; URLs must include HTTP or HTTPS. List responses include `bookmarks` and `nextCursor`; supply the cursor on the next request until it is null.

**Security requirement:** Every route must use an API Gateway HTTP API JWT authorizer configured for the correct Cognito issuer and client audience. The handler requires `token_use: access` and trusts the `sub` claim in API Gateway's authorizer context; it does not verify tokens itself. Do not expose a function URL, unauthenticated route, or other invocation path that allows callers to forge that context. Limit Lambda invocation permissions and grant its execution role only the required operations on the bookmark table.

## Continuous integration

`buildspec.yml` defines the CodeBuild build using Node.js 24 on a compatible managed Linux EC2 build image. It installs both packages from their lockfiles, runs the frontend API-client and backend offline tests, rejects lint warnings, and builds the frontend. Failed commands abort the build. Only the contents of `dist` are exported as the pipeline artifact; backend tests run but backend code is not deployed.

This buildspec does not deploy to S3 or invalidate CloudFront. Those delivery steps and their scoped IAM permissions must be configured separately. Builds use AWS compute and can incur charges.

### Split deployment and caching

The primary artifact retains the full website for compatibility with the original single-output pipeline. For the split deployment, configure the CodePipeline build action with two output artifacts named exactly `AssetArtifact` and `PageArtifact`. They match the buildspec's secondary artifact identifiers:

- `AssetArtifact` contains only `assets/**/*`, preserving the `assets/` prefix. Vite generates content-hashed filenames in this directory. Do not put unversioned public files in `public/assets`, because those would also receive immutable caching.
- `PageArtifact` contains all other frontend files, including `index.html` and unversioned public files.

Deploy both to the root of `keepsake-frontend-v1` with extraction enabled and no destination prefix. Deploy `AssetArtifact` first with Cache control `public, max-age=31536000, immutable`, then deploy `PageArtifact` with `no-cache, max-age=0, must-revalidate`. Use separate sequential stages or action run orders; never parallel actions. Replace the original full-site deployment rather than retaining it, or it will overwrite the split cache headers. Keep previous hashed assets so older pages and in-flight deployments can still load them.

CloudFront's `assets/*` behavior uses the existing private S3 origin, `CachingOptimized`, HTTPS redirect, GET/HEAD, and compression. The default behavior uses `CachingDisabled`. Neither requires a custom response headers policy: S3 supplies the browser Cache-Control header. Retain the final invalidation of `/` and `/index.html` after both deployment actions succeed.
