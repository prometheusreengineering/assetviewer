# Contributing

Want help contributing? Join the [Discord](https://discord.gg/BFDWmPfmXg)!

Please use [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) in your pull request titles.

## Code Contributions

The viewer is Vue 3, Vite, PrimeVue and three.js, and runs entirely in the browser. Each cosmetic provider (Lunar
Client, Dawn Client, Essential, PolyPlus, Laby Client, Badlion Client) is a `CosmeticProvider` under `src/providers/`; the 3D side (Bedrock geometry and
animations, emotes, particles, the player) is under `src/three/`. [CLAUDE.md](CLAUDE.md) has the details, including
the formats each provider's files use.

### Building

Requires Node.js 20.19+ or 22.12+ (Vite 8).

```sh
npm install
npm run dev     # dev server
npm run build   # type check + production build in dist/
```

The build reads a `PRIMEUI_LICENSE` key from a `.env` file in the project root (never commit it).

### Testing

Tests use [Vitest](https://vitest.dev) in three projects:

- **unit** (`tests/unit`, Node): parsers, catalog, geometry and other pure logic, run against a small fixture CDN.
  `tests/unit/live` checks the real CDNs of Lunar Client, Dawn Client, PolyPlus and Laby Client (needs network,
  about a minute).
- **dom** (`tests/dom`, happy-dom): Vue components and the whole app on the fixture CDN, with WebGL faked.
- **browser** (`tests/browser`, Chromium through Playwright): real WebGL rendering, Cache Storage and live models.
  Run `npx playwright install chromium` once before the first run.

```sh
npm test                 # all projects
npm run test:unit        # or test:dom / test:browser for one project
npm run test:watch       # rerun on change
npm run test:coverage    # code coverage report in coverage/
```

`node scripts/coverage.mjs` checks catalog coverage: it sorts every file in the CDN indexes into an item, a dependency
of an item, or a resource, and prints `UNCLAIMED 0` (exit code 1 otherwise). Run it after changing
`src/providers/lunar/catalog.ts`.

CI (`.github/workflows/ci.yml`) runs the type check and every test with coverage on every push to a branch, on pull
requests from forks, daily (the live tests read CDNs that change on their own) and on manual runs. When the exact
same files already passed (a merge of an up-to-date branch), the tests are skipped. The commit shows the results as
the Tests and Coverage checks, with no comments; the Coverage check marks the lines your branch changed that no test
ran.

### Rules

- **Never commit or deploy anything of Essential's or Badlion Client's**: catalogs, asset files, file hashes or
  asset URLs. The viewer reads them only from the user's own disk. Test fixtures are made up.
- **Get CDN bytes through `src/cdn.ts`** (Cache Storage), never with a direct `<img src>` or `fetch(url)`.
- Anything new loaded from elsewhere must fit the site's CSP in `public/_headers`; check with `npx wrangler@4 dev`,
  since Vite's dev server doesn't apply it.

### Previews and releases

The site is a Cloudflare Worker with static assets, at
[assetviewer.prometheusreengineer.ing](https://assetviewer.prometheusreengineer.ing). The Worker only serves `dist/`
and proxies `/dawn/game/*` and `/dawn/assets_index.json` to Dawn Client's asset CDN and `/polyplus/cosmetics` to the PolyPlus catalog (they send no CORS
headers); `npm run dev` does the same through the
Vite dev server.

Every branch but `main` gets a preview at `<branch>-assetviewer.<subdomain>.workers.dev` once its tests pass (the link
is in the run summary, and in one comment on the branch's pull request). Previews never touch production, and pushes to `main` don't deploy.

When Lunar Client publishes new asset indexes, `.github/workflows/update-indexes.yml` (nightly) puts them into the
latest release, tests and deploys that, and commits them to `main`. By hand: `node scripts/update-indexes.mjs`.

To release, set the version in `package.json` and `package-lock.json` (`npm version --no-git-tag-version <version>`), write the notes in `.github/release-notes/v<version>.md` (in [the pattern every release follows](https://github.com/prometheusreengineering/.github/blob/main/RELEASE_NOTES.md)), commit both to `main`, then push a tag like
`v1.2.0`:

```sh
git tag v1.2.0
git push --atomic origin main v1.2.0
```

The release workflow (`.github/workflows/release.yml`) checks that the tag is on `main`, runs the type check and every
test, deploys with `wrangler deploy`, and creates the GitHub release with those notes (GitHub's generated ones if the
file is missing). It needs the repository secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and
`PRIMEUI_LICENSE`. A CDN outage that fails the live tests blocks the release until it passes: re-run the job.

### AI

The use of AI-generated code is allowed so long as
 - It is used alongside human-generated code (fully vibe-coded PRs are not allowed)
 - You are the one creating and discussing the PR. We do not want to talk to your agent.
 - You are able to explain the code your agent has written as if you wrote it.
