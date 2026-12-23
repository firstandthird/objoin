import { describe, expect, it, vi } from 'vitest';
import objoin from '../index.js';

const schema = { key: 'authorId', set: 'author' };
const users = { id1: { name: 'Bob' }, id2: { name: 'Jane' } };

describe('objoin', () => {
  it('joins in place, preserving order and fetching each distinct ID once', async () => {
    const posts = [{ authorId: 'id1' }, { authorId: 'id2' }, { authorId: 'id1' }];
    const lookup = vi.fn(async id => users[id]);
    expect(await objoin(posts, schema, lookup)).toBe(posts);
    expect(posts).toEqual([
      { authorId: 'id1', author: users.id1 },
      { authorId: 'id2', author: users.id2 },
      { authorId: 'id1', author: users.id1 }
    ]);
    expect(lookup.mock.calls).toEqual([['id1'], ['id2']]);
  });

  it('wraps a single record in an array and supports synchronous lookups', async () => {
    const post = { authorId: 'id1' };
    expect(await objoin(post, schema, id => users[id])).toEqual([
      { authorId: 'id1', author: users.id1 }
    ]);
  });

  it('extracts a property for scalar IDs', async () => {
    expect(await objoin({ authorId: 'id2' }, { ...schema, get: 'name' }, id => users[id]))
      .toEqual([{ authorId: 'id2', author: 'Jane' }]);
  });

  it.each([true, false])('joins array IDs, with get=%s, preserving duplicates and order', async get => {
    const lookup = vi.fn(id => users[id]);
    const posts = [{ authorId: ['id2', 'id1', 'id2'] }, { authorId: ['id1'] }];
    const result = await objoin(posts, { ...schema, ...(get ? { get: 'name' } : {}) }, lookup);
    expect(result.map(post => post.author)).toEqual(get ?
      [['Jane', 'Bob', 'Jane'], ['Bob']] :
      [[users.id2, users.id1, users.id2], [users.id1]]);
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  it('can overwrite the original key after all lookups finish', async () => {
    const post = { authors: ['id1', 'id2'] };
    expect(await objoin(post, { key: 'authors', set: 'authors', get: 'name' }, id => users[id]))
      .toEqual([{ authors: ['Bob', 'Jane'] }]);
  });

  it.each([{ posts: [] }, { posts: [{ authorId: [] }] }])('handles empty collections or ID arrays: $posts', async ({ posts }) => {
    const lookup = vi.fn();
    const result = await objoin(posts, schema, lookup);
    expect(result).toBe(posts);
    expect(lookup).not.toHaveBeenCalled();
    if (posts.length) {
      expect(posts[0].author).toEqual([]);
    }
  });

  it.each([false, true])('uses fallback on lookup failure (array IDs=%s)', async array => {
    const fallback = { name: 'Unknown' };
    const post = { authorId: array ? ['id1', 'missing'] : 'missing' };
    const result = await objoin(post, { ...schema, fallback, get: 'name' }, id => {
      if (id === 'missing') {
        throw new Error('Not found');
      }
      return users[id];
    });
    expect(result[0].author).toEqual(array ? ['Bob', 'Unknown'] : 'Unknown');
  });

  it('uses fallback for rejected asynchronous lookups', async () => {
    expect(await objoin({ authorId: 'missing' }, { ...schema, fallback: 'Unknown' }, async () => {
      throw new Error('Not found');
    })).toEqual([{ authorId: 'missing', author: 'Unknown' }]);
  });

  it.each([false, true])('propagates errors without fallback (async=%s)', async asynchronous => {
    const error = new Error('Lookup failed');
    const lookup = asynchronous ? async () => { throw error; } : () => { throw error; };
    await expect(objoin([{ authorId: ['id1', 'id2'] }], schema, lookup)).rejects.toBe(error);
  });

  it('leaves records unchanged when a lookup fails', async () => {
    const posts = [{ authorId: 'id1' }, { authorId: 'missing' }];
    await expect(objoin(posts, schema, id => {
      if (id === 'missing') {
        throw new Error('Not found');
      }
      return users[id];
    })).rejects.toThrow('Not found');
    expect(posts).toEqual([{ authorId: 'id1' }, { authorId: 'missing' }]);
  });

  it.each([false, true])('fetches prototype-like IDs safely (array IDs=%s)', async array => {
    const ids = ['__proto__', 'constructor', 'toString', 'hasOwnProperty'];
    const posts = array ? [{ authorId: ids }] : ids.map(authorId => ({ authorId }));
    const lookup = vi.fn(id => ({ name: id }));
    const result = await objoin(posts, schema, lookup);
    expect(result.map(post => post.author)).toEqual(array ?
      [ids.map(name => ({ name }))] : ids.map(name => ({ name })));
    expect(lookup).toHaveBeenCalledTimes(ids.length);
    expect(Object.getPrototypeOf({})).toBe(Object.prototype);
  });

  it('retains string coercion and deduplication of numeric IDs', async () => {
    const lookup = vi.fn(id => id);
    const posts = [{ authorId: [1, '1', 2] }];
    expect((await objoin(posts, schema, lookup))[0].author).toEqual(['1', '1', '2']);
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  it.each([1, 3])('limits active lookups to concurrency=%s without timers', async concurrency => {
    let active = 0;
    let maximum = 0;
    const posts = Array.from({ length: 8 }, (_, index) => ({ authorId: String(index) }));
    let started = 0;
    let release;
    let gate = new Promise(resolve => { release = resolve; });
    const result = await objoin(posts, schema, async id => {
      const currentGate = gate;
      started++;
      active++;
      maximum = Math.max(maximum, active);
      // Release each batch only when its concurrency slots are occupied.
      if (active === concurrency || started === posts.length) {
        release();
        gate = new Promise(resolve => { release = resolve; });
      }
      await currentGate;
      active--;
      return id;
    }, { concurrency });
    expect(maximum).toBe(concurrency);
    expect(active).toBe(0);
    expect(result.map(post => post.author)).toEqual(posts.map(post => post.authorId));
  });

  it('rejects invalid concurrency options', async () => {
    await expect(objoin({ authorId: 'id1' }, schema, id => id, { concurrency: 0 }))
      .rejects.toThrow();
  });
});
