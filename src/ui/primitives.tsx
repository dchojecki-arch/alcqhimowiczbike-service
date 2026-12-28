import { useEffect, useId, useRef, type ReactNode } from 'react';
import type { ServiceError } from '../backend/errors';
import type { QueryResult } from '../data/query';
import { STATUS_STYLES, type ComponentStatus } from '../domain/status';
import { Icon } from './Icon';

export function StatusBadge({ status, compact = false }: { status: ComponentStatus; compact?: boolean }) {
  const s = STATUS_STYLES[status];
  return (
    <span className="status" data-status={status} data-compact={compact || undefined} style={{ '--status': s.color } as React.CSSProperties} title={compact ? s.label : undefined}>
      <span className="status-mark"><Icon name={s.glyph} size={12} /></span>
      <span className={compact ? 'sr-only' : undefined}>{s.label}</span>
    </span>
  );
}

export function ErrorNote({ error, onRetry }: { error: ServiceError; onRetry?: () => void }) {
  return (
    <div className="note note-error" role="alert">
      <p>{error.message}</p>
      {onRetry && <button type="button" className="button" onClick={onRetry}>Spróbuj ponownie</button>}
    </div>
  );
}
export const EmptyNote = ({ title, children }: { title: string; children?: ReactNode }) => <div className="note"><p className="note-title">{title}</p>{children && <p>{children}</p>}</div>;
export const Skeleton = ({ lines = 4 }: { lines?: number }) => <div className="skeleton" role="status"><span className="sr-only">Wczytywanie</span>{Array.from({ length: lines }, (_, i) => <span key={i} style={{ width: `${92 - ((i * 23) % 45)}%` }} />)}</div>;

/** Wspólna obsługa ładowania, błędu, ponowienia i danych. Błąd odświeżenia nie zasłania starych danych. */
export function QueryView<T>({ query, children, lines }: { query: QueryResult<T>; children: (data: T) => ReactNode; lines?: number }) {
  if (query.data === null) return query.state === 'error' ? <ErrorNote error={query.error} onRetry={query.retry} /> : <Skeleton lines={lines} />;
  return <>{query.state === 'error' && <ErrorNote error={query.error} onRetry={query.retry} />}{children(query.data)}</>;
}

export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: (props: { id: string; 'aria-invalid'?: true; 'aria-describedby'?: string }) => ReactNode }) {
  const id = useId();
  const described = [hint && `${id}-h`, error && `${id}-e`].filter(Boolean).join(' ') || undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children({ id, ...(error ? { 'aria-invalid': true as const } : {}), 'aria-describedby': described })}
      {hint && <p id={`${id}-h`} className="hint">{hint}</p>}
      {error && <p id={`${id}-e`} className="field-error">{error}</p>}
    </div>
  );
}

/** Okno modalne na elemencie <dialog>: pułapka fokusu, Escape i powrót fokusu zapewnia przeglądarka. */
export function Modal({ label, className = '', onClose, children }: { label: string; className?: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    const opener = document.activeElement as HTMLElement | null;
    if (!d.open) d.showModal();
    return () => { d.close(); opener?.focus?.(); };
  }, []);
  return (
    <dialog ref={ref} className={`modal ${className}`} aria-label={label} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      {children}
    </dialog>
  );
}
