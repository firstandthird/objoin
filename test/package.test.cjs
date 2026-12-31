const assert = require('node:assert/strict');
const { test } = require('node:test');

for (const format of ['CommonJS', 'ESM']) {
  test(`${format} package entry exports a callable join function`, async () => {
    const objoin = format === 'CommonJS' ? require('objoin') : (await import('objoin')).default;
    assert.equal(typeof objoin, 'function');
    const posts = [{ id: '__proto__' }, { id: 'constructor' }, { id: '__proto__' }];
    let calls = 0;
    const result = await objoin(posts, { key: 'id', set: 'record' }, id => {
      calls++;
      return { id };
    }, { concurrency: 1 });
    assert.equal(result, posts);
    assert.equal(calls, 2);
    assert.deepEqual(result.map(post => post.record), [
      { id: '__proto__' }, { id: 'constructor' }, { id: '__proto__' }
    ]);
  });

  test(`${format} package preserves fallback and fail-fast lookup errors`, async () => {
    const objoin = format === 'CommonJS' ? require('objoin') : (await import('objoin')).default;
    const schema = { key: 'id', set: 'record' };
    const error = new Error('lookup failed');
    const lookup = () => { throw error; };
    assert.deepEqual(await objoin([{ id: 'missing' }], { ...schema, fallback: 'unknown' }, lookup),
      [{ id: 'missing', record: 'unknown' }]);
    const posts = [{ id: 'a' }, { id: 'b' }];
    const calls = [];
    await assert.rejects(objoin(posts, schema, id => {
      calls.push(id);
      throw error;
    }, { concurrency: 1 }), reason => reason === error);
    assert.deepEqual(calls, ['a']);
    assert.deepEqual(posts, [{ id: 'a' }, { id: 'b' }]);
  });
}
