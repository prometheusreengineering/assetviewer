<!-- Title: Conventional Commits, e.g. `fix: draw Dawn Client's bat wings the right way round`. -->

## What and why

<!-- What this changes, and the problem it solves. Link the issue: "Fixes #123". -->

## How it was tested

<!-- `npm test` runs the unit, dom and browser tests. Say what you checked in the viewer itself, in which browser and
on which provider and cosmetics. A branch of this repository gets a preview on workers.dev once CI passes. -->

## Checklist

- [ ] `npx vue-tsc -b` and `npm test` pass.
- [ ] New code has tests (the Coverage check marks the lines no test reached).
- [ ] After changing `src/providers/lunar/catalog.ts`, `node scripts/coverage.mjs` prints `UNCLAIMED 0`.
- [ ] Nothing of Essential Mod's or Badlion Client's is committed: no catalog, asset files, hashes or asset URLs; fixtures are made up.
- [ ] I followed the [AI policy](https://github.com/prometheusreengineering/assetviewer/blob/main/CONTRIBUTING.md#ai): I wrote or understand every line, and I'm the one discussing
      this PR.
