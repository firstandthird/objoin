# objoin

Asynchronously join records by key, fetching each distinct ID once per call.

## Installation

```sh
npm install objoin
```

Requires Node.js 22.18+ on the 22.x line, 24.x, or 26+. CommonJS and ES modules are supported:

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
- `options`: forwarded to
  [p-map](https://github.com/sindresorhus/p-map/tree/v6.0.0#api),
  including `concurrency` (default `Infinity`) and `stopOnError`.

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
`dist/`, with source maps. The promise helpers are bundled so CommonJS consumers
do not need to synchronously load an ESM-only dependency. `npm pack` and
`npm publish` build automatically; generated output is not committed.

### Compatibility notes

This tooling update drops the historical Node 8/9 support and updates p-props
from 1.x to 6.x. The package root still supports `require('objoin')` and now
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
