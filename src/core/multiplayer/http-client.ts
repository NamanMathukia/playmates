export async function requestJson<T>(path: string, data?: unknown): Promise<T> {
  const response = await fetch(path, {
    ...(data === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        }),
    cache: 'no-store',
    signal: AbortSignal.timeout(12000),
  });
  return (await response.json()) as T;
}
