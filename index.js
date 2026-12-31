export default async function objoin(collection, schema, method, { concurrency = Infinity } = {}) {
  const key = schema.key;
  const property = schema.set;
  const get = schema.get;

  // make sure collection is an array:
  if (!Array.isArray(collection)) {
    collection = [collection];
  }

  // get unique list of keys in the collection:
  // organize the unique items by key:
  const promiseObj = collection.reduce((accumulator, item) => {
    const entry = item[key];
    if (Array.isArray(entry)) {
      entry.forEach((curKey) => {
        if (!Object.hasOwn(accumulator, curKey)) {
          if (schema.fallback) {
            accumulator[curKey] = schema.fallback;
          } else {
            accumulator[curKey] = null;
          }
        }
      });
    } else {
      if (!Object.hasOwn(accumulator, entry)) {
        if (schema.fallback) {
          accumulator[entry] = schema.fallback;
        } else {
          accumulator[entry] = null;
        }
      }
    }
    return accumulator;
  }, Object.create(null));

  // get unique list of items needed by the collection:
  if (!((Number.isSafeInteger(concurrency) || concurrency === Infinity) && concurrency >= 1)) {
    throw new TypeError('concurrency must be a positive safe integer or Infinity');
  }
  const keys = Object.keys(promiseObj);
  const uniqueItemDict = Object.create(null);
  let nextIndex = 0;
  let stopped = false;
  const worker = async () => {
    while (!stopped && nextIndex < keys.length) {
      const id = keys[nextIndex++];
      const fallback = await promiseObj[id];
      if (stopped) {
        return;
      }
      try {
        uniqueItemDict[id] = await method(id);
      } catch (error) {
        if (fallback === null) {
          stopped = true;
          throw error;
        }
        uniqueItemDict[id] = fallback;
      }
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(concurrency, keys.length) }, worker));
  } finally {
    // Already-running lookups may finish; do not start more after rejection.
    stopped = true;
  }

  // now set the requested property field using the fetched items:
  collection.forEach((item) => {
    const curKey = item[key];
    if (Array.isArray(curKey)) {
      const allValues = [];
      curKey.forEach((individualKey) => {
        allValues.push(get ? uniqueItemDict[individualKey][get] : uniqueItemDict[individualKey]);
      });
      item[property] = allValues;
    } else {
      item[property] = get ? uniqueItemDict[curKey][get] : uniqueItemDict[curKey];
    }
  });
  return collection;
}
