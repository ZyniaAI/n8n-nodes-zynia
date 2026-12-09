# Contributing

## Setup

You need Node.js 22.22 or newer (CI uses Node 24) and npm.

```bash
npm ci
```

## Scripts

| Command             | What it does                                                                  |
| ------------------- | ----------------------------------------------------------------------------- |
| `npm test`          | Runs the unit tests (Vitest).                                                 |
| `npm run typecheck` | Type-checks the sources and the tests (`tsc --noEmit -p tsconfig.test.json`). |
| `npm run lint`      | Runs the n8n node linter. `npm run lint:fix` fixes what it can.               |
| `npm run build`     | Builds the package into `dist/`.                                              |
| `npm run scan`      | Runs `@n8n/scan-community-package` through `npx`.                             |
| `npm run dev`       | Starts n8n with the nodes loaded and rebuilds on change (`n8n-node dev`).     |
| `npm run format`    | Formats the repository with Prettier.                                         |

`npm run scan` is deliberately not a devDependency. The scanner pulls TypeScript 6, while this repository pins `tsc` at 5.9.2. Running it through `npx` keeps the two apart.

CI (`.github/workflows/ci.yml`) runs `lint`, `typecheck`, `test`, `build` and `scan` on every pull request. Run them before you push.

## The API contract

`contract/openapi.json` is a copy of the gateway's public OpenAPI document. Tests check the event catalog and other facts against it. To refresh it:

```bash
npm run contract -- https://gateway.zynia.io
```

Review the diff, then run `npm test`. If the event list changed, update `nodes/Zynia/lib/events.ts`.

## End-to-end test

Unit tests do not cover n8n itself. Before a release, run the package in a real n8n with a real Zynia account and a test WhatsApp number.

1. Build and pack: `npm run build && npm pack`.
2. Start n8n in Docker. Open a tunnel (for example `cloudflared`) to the container, and set `WEBHOOK_URL` to the public HTTPS address of the tunnel. Install the `.tgz` into `~/.n8n/nodes` of the container (a volume keeps it) with `npm install --legacy-peer-deps <file>.tgz`: without the flag, npm also installs the `n8n-workflow` peer, whose native dependencies do not build in the n8n image. Restart the container.
3. Create a **Zynia API** credential with a **Webhooks only** key and run its test.
4. **Test mode:** open a workflow with Zynia Trigger, select **Listen for test event** and send a WhatsApp message to the test number. The execution must show the message and `_zynia`.
5. **Test mode while active:** activate the workflow, then select **Listen for test event** again. A second subscription appears in **Developer › Webhooks**, with the `/webhook-test/` URL. Send a message: it reaches the test and also starts a production execution. When the test ends, only the test subscription is disabled; the production one stays active.
6. **Activation:** the subscription shows as **Created by the API**. Send a message: an execution starts. Deactivate: the subscription shows as disabled.
7. **Signature:** send a `POST` to the production webhook URL without `X-Zynia-Signature`. The answer must be `401` and no execution must start.
8. **Actions with the Webhooks only key:** a Zynia node must fail with "This API key only allows webhooks".
9. **Actions with Full access:** change the credential to a **Full access** key and run:
   - Send Text;
   - Send Template with positional variables, with named variables, and with an image header;
   - Phone Number › Get Many and Template › Get Many;
   - a template to a contact without consent, which must fail with `409 consent_required`.
10. Import the example workflows of the README into n8n and check that they open without errors. If a node changed, export them again and update the README.
11. Clean up: remove the container and the volume. In the portal, check that no active subscription created by the API remains.

## Release

Releases go through a pull request, because `main` is protected. Do not run `npm run release` on your machine: it commits, tags and pushes to `main`.

1. Create the branch `release/<version>`.
2. Set `version` in `package.json` and change the heading of the version in `CHANGELOG.md` to the version and the date.
3. Open the pull request and merge it after CI passes.
4. Update `main` (`git switch main && git pull`), tag its merge commit with the bare version (no `v`), for example `0.1.0`, and push the tag.

The tag starts `.github/workflows/publish.yml` (tags that match `*.*.*`). The job:

1. installs with `npm ci --ignore-scripts` and runs `npm test`;
2. checks that the tag equals `version` in `package.json`, and that the tagged commit is on `main`;
3. runs `npm run release`. In CI this runs lint and build, then `npm publish` with npm provenance.

**First publish:** the package does not exist on npm yet, so it cannot have a Trusted Publisher. Create an `NPM_TOKEN` granular access token, scoped to the `zyniatech` organization with read and write access to packages, and add it as a repository secret. The workflow uses it when it is set.

**After the first publish:** in the package settings on npm, add a Trusted Publisher with owner `ZyniaAI`, repository `n8n-nodes-zynia` and workflow `publish.yml`. Then delete the `NPM_TOKEN` secret and revoke the token on npm. Later releases publish through OIDC, with no stored token.
