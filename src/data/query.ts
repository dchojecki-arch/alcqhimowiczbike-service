import { useCallback, useEffect, useRef, useState } from 'react';
import { ServiceError } from '../backend/errors';

export type Query<T> = { state: 'loading'; data: T | null; error: null } | { state: 'error'; data: T | null; error: ServiceError } | { state: 'ready'; data: T; error: null };
export type QueryResult<T> = Query<T> & { retry(): void };

export const toServiceError = (e: unknown) => (e instanceof ServiceError ? e : new ServiceError('UNAVAILABLE', 'Coś poszło nie tak. Spróbuj ponownie.'));

/**
 * Pobiera dane dla klucza. Zmiana `version` odświeża je w tle bez migania,
 * a zmiana `key` czyści poprzedni wynik. Odpowiedzi spóźnione są ignorowane.
 */
export function useQuery<T>(key: string | null, load: () => Promise<T>, version = 0): QueryResult<T> {
  const [result, setResult] = useState<{ key: string | null; query: Query<T> }>({ key: null, query: { state: 'loading', data: null, error: null } });
  const [attempt, setAttempt] = useState(0);
  const loader = useRef(load);
  loader.current = load;
  useEffect(() => {
    if (key === null) return;
    let live = true;
    setResult((r) => ({ key, query: r.key === key && r.query.data !== null ? r.query : { state: 'loading', data: null, error: null } }));
    loader.current().then(
      (data) => { if (live) setResult({ key, query: { state: 'ready', data, error: null } }); },
      (e: unknown) => { if (live) setResult((r) => ({ key, query: { state: 'error', data: r.key === key ? r.query.data : null, error: toServiceError(e) } })); },
    );
    return () => { live = false; };
  }, [key, version, attempt]);
  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  const query: Query<T> = result.key === key ? result.query : { state: 'loading', data: null, error: null };
  return { ...query, retry };
}
