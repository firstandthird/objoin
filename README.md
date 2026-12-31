# objoin

Asynchronously join records by key, fetching each distinct ID once per call.

## Installation

```sh
npm install objoin
```

Requires Node.js 26 LTS and has no runtime dependencies. CommonJS and ES modules are supported:

```javascript
const objoin = require('objoin');
// Or: import objoin from 'objoin';
```

## Usage

```javascript
const posts = [
  { authorId: 'id1', title: 'Post one' },
  { authorId: 'id2', title: 'Post two' },
  { authorId: 'id1', title: 'Post three' }
];
const users = {
  id1: { name: 'Bob Smith' },
  id2: { name: 'Jane Brown' }
};

const joined = await objoin(
  posts,
  { key: 'authorId', set: 'author' },
  async authorId => users[authorId],
  { concurrency: 3 }
);
// joined === posts; each post now has an author record.
// id1 is fetched once, even though two posts reference it.
```

### API

`objoin(collection, schema, method, options?)` returns a promise for an array.
It mutates the original records; a single input record is wrapped in an array.
Lookup failures reject the promise unless a truthy fallback is configured.
Records are updated only after all lookups succeed (or use their fallback).

- `collection`: a record or array of records.
- `schema.key`: the field containing an ID or an array of IDs.
- `schema.set`: the field to receive the joined value (can equal `key`).
- `schema.get`: optional field to extract from each lookup result.
- `schema.fallback`: optional truthy replacement value used when a lookup
  throws or rejects. It is a value, not a callback. Falsy fallbacks retain
  the previous behavior and do not suppress errors.
- `method(id)`: synchronous or asynchronous lookup. IDs are passed as strings;
  numeric IDs and their string equivalents share a lookup.
- `options.concurrency`: maximum active lookups; a positive safe integer or
  `Infinity` (the default). Lookup errors reject immediately and stop queued work;
  already-running lookups may finish. Other former p-map options, including
  `stopOnError` and `signal`, are no longer supported.

Array IDs produce arrays in the original order, including repeated IDs.

## Development

```sh
npm ci --include=dev
npm run lint
npm test
npm run test:coverage
npm run test:package
npm audit
```

`npm run test:watch` starts Vitest in watch mode. Source coverage is enforced at
100% for statements, branches, functions, and lines. Package smoke tests exercise
both built entry points, including deduplication and prototype-like IDs.

`npm run build` uses Vite library mode to generate ESM and CommonJS bundles in
`dist/`, with source maps. Native async workers handle lookups without runtime
dependencies. `npm pack` and `npm publish` build automatically; generated output
is not committed.

### Releases

Releases use token-free [npm trusted staged publishing](https://docs.npmjs.com/staged-publishing),
following [str2fn's release workflow](https://github.com/firstandthird/str2fn/pull/7).
A package maintainer must configure objoin's npm **Settings → Trusted publishing**
with GitHub owner `firstandthird`, repository `objoin`, workflow filename
`release.yaml`, and no environment. Allow staging; direct publishing and an npm
token are not required. This repository change does not configure that npm trust
relationship.

After merging, bump the package version and lockfile, then push a matching bare
semver tag (for example, `2.0.0`). The breaking Node support and package export
changes in this migration should ship in a new major version, not the already
published `1.2.1`. The workflow uses Node 26 LTS and npm 11.15.0, verifies
the tag commit and package version, runs lint, coverage, built-package tests and
the dependency audit, then stages the package. It normalizes repository metadata
for npm provenance without changing the package version.

A maintainer must review and approve the staged version with 2FA in npm's
**Staged Packages** tab before it is publicly available. The independent GitHub
release job does not wait for npm approval; a GitHub release is not evidence of
npm publication. Existing GitHub releases are preserved on retries.

Manual runs accept an existing bare semver tag containing this migration's build
and test scripts. They check out the tag without moving it. Do not rerun staging
blindly: staged and published versions reserve their version number.

### Compatibility notes

This tooling update drops the historical Node 8/9 support and replaces p-props
and p-map with native async workers supporting only concurrency and fail-fast
errors. The package root still supports `require('objoin')` and now
supports ESM import. Internal deep imports are not part of the export map.
The README's old callback example was obsolete; the API is promise-based.

## Modernization opportunities

These are intentionally outside this migration:

- Add TypeScript declarations for schema keys and joined record shapes.
- Define input validation and errors for missing IDs, malformed schemas, and
  null lookup results with `schema.get`.
- Decide whether to support falsy fallback values and symbol IDs in a future
  API revision; currently IDs follow the existing object-key/string behavior.
- Consider an opt-in immutable return mode; existing callers rely on mutation.
