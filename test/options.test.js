import { setImmediate } from 'node:timers/promises';
import { describe, expect, it, vi } from 'vitest';
import objoin from '../index.js';

const schema = { key: 'id', set: 'joined' };
const records = () => ['a', 'b', 'c'].map(id => ({ id }));

describe('lookup options', () => {
  it.each([0, -1, 1.5, NaN, -Infinity, '2', null, Number.MAX_SAFE_INTEGER + 1])(
    'rejects invalid concurrency %s before calling the lookup',
    async concurrency => {
      const lookup = vi.fn();
      await expect(objoin([], schema, lookup, { concurrency })).rejects.toBeInstanceOf(TypeError);
      expect(lookup).not.toHaveBeenCalled();
    }
  );

  it.each([undefined, Infinity, 10])('allows all lookups to overlap with concurrency=%s', async concurrency => {
    const gate = Promise.withResolvers();
    const started = Promise.withResolvers();
    const lookup = vi.fn(async id => {
      if (lookup.mock.calls.length === 3) {
        started.resolve();
      }
      await gate.promise;
      return id;
    });
    const result = objoin(records(), schema, lookup, { concurrency });
    await started.promise;
    expect(lookup).toHaveBeenCalledTimes(3);
    gate.resolve();
    expect((await result).map(record => record.joined)).toEqual(['a', 'b', 'c']);
  });

  it('preserves result order when lookups finish out of order', async () => {
    const gates = Object.fromEntries(['a', 'b', 'c'].map(id => [id, Promise.withResolvers()]));
    const started = Promise.withResolvers();
    const lookup = vi.fn(id => {
      if (lookup.mock.calls.length === 3) {
        started.resolve();
      }
      return gates[id].promise;
    });
    const result = objoin(records(), schema, lookup);
    await started.promise;
    gates.c.resolve('C');
    gates.b.resolve('B');
    gates.a.resolve('A');
    expect((await result).map(record => record.joined)).toEqual(['A', 'B', 'C']);
  });

  it('stops scheduling after the first error with concurrency one', async () => {
    const posts = records();
    const error = new Error('failed');
    const lookup = vi.fn(() => { throw error; });
    await expect(objoin(posts, schema, lookup, { concurrency: 1 })).rejects.toBe(error);
    expect(lookup.mock.calls).toEqual([['a']]);
    expect(posts).toEqual(records());
  });

  it.each([false, true])('stops queued work even after an active lookup settles (reject=%s)', async lateReject => {
    const started = Promise.withResolvers();
    const failure = Promise.withResolvers();
    const pending = Promise.withResolvers();
    const lookup = vi.fn(id => {
      if (id === 'b') {
        started.resolve();
      }
      return id === 'a' ? failure.promise : pending.promise;
    });
    const posts = records();
    const error = new Error('first failure');
    const result = objoin(posts, schema, lookup, { concurrency: 2 });
    const rejection = expect(result).rejects.toBe(error);
    await started.promise;
    failure.reject(error);
    await rejection;
    if (lateReject) {
      pending.reject(new Error('late failure'));
    } else {
      pending.resolve('B');
    }
    // Drain already-running work without sleeps, including any attempted queue refill.
    await setImmediate();
    expect(lookup.mock.calls).toEqual([['a'], ['b']]);
    expect(posts).toEqual(records());
  });

  it('continues queued lookups after synchronous and asynchronous failures use fallback', async () => {
    const posts = ['a', 'b', 'c', 'd'].map(id => ({ id }));
    const lookup = vi.fn(id => {
      if (id === 'a') {
        throw new Error('sync failure');
      }
      if (id === 'c') {
        return Promise.reject(new Error('async failure'));
      }
      return id;
    });
    const result = await objoin(posts, { ...schema, fallback: 'unknown' }, lookup, { concurrency: 1 });
    expect(result.map(record => record.joined)).toEqual(['unknown', 'b', 'unknown', 'd']);
    expect(lookup.mock.calls).toEqual([['a'], ['b'], ['c'], ['d']]);
  });

  it('supports a promise-valued fallback', async () => {
    const fallback = Promise.resolve('unknown');
    const result = await objoin(records(), { ...schema, fallback }, () => {
      throw new Error('failed');
    });
    expect(result.map(record => record.joined)).toEqual(['unknown', 'unknown', 'unknown']);
  });

  it('propagates a rejected fallback without invoking the lookup', async () => {
    const error = new Error('fallback failed');
    const lookup = vi.fn();
    await expect(objoin({ id: 'a' }, { ...schema, fallback: Promise.reject(error) }, lookup))
      .rejects.toBe(error);
    expect(lookup).not.toHaveBeenCalled();
  });

  it('does not treat a promise resolving to null as a usable fallback', async () => {
    const error = new Error('lookup failed');
    await expect(objoin({ id: 'a' }, { ...schema, fallback: Promise.resolve(null) }, () => {
      throw error;
    })).rejects.toBe(error);
  });

  it.each([false, 0, '', null])('retains error behavior for falsy fallback %s', async fallback => {
    const error = new Error('lookup failed');
    await expect(objoin({ id: 'a' }, { ...schema, fallback }, () => {
      throw error;
    })).rejects.toBe(error);
  });
});
