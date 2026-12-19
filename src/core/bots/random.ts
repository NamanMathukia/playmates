export function randomIndex(length: number) {
  if (!Number.isSafeInteger(length) || length < 1 || length > 0x100000000)
    throw new RangeError('Invalid random selection size');
  const limit = 0x100000000 - (0x100000000 % length);
  const value = new Uint32Array(1);
  do globalThis.crypto.getRandomValues(value);
  while (value[0] >= limit);
  return value[0] % length;
}

export function shuffled<T>(items: readonly T[], index = randomIndex): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = index(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function seededIndex(seed: number) {
  return (length: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 0x100000000) * length);
  };
}
