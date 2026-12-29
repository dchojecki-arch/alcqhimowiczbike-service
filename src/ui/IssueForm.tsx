import { useState } from 'react';
import { ISSUE_KIND_LABELS, type ComponentIssue } from '../domain/entities';
import { toServiceError } from '../data/query';
import { useExplorerData } from './context';
import { Field } from './primitives';

export function IssueForm({ componentId, onClose }: { componentId: string; onClose: () => void }) {
  const { repository, overview, refresh, notify } = useExplorerData();
  const [kind, setKind] = useState<ComponentIssue['kind']>('WEAR');
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await repository.reportIssue({ bicycleId: overview.bicycle.id, componentId, kind, description });
      notify('Zgłoszenie wysłane do serwisu.');
      onClose();
      refresh();
    } catch (x) { const s = toServiceError(x); setErrors({ ...s.fields, form: s.message }); setBusy(false); }
  }
  return (
    <form className="form" noValidate onSubmit={(e) => void submit(e)}>
      <Field label="Czego dotyczy problem">{(p) => <select {...p} value={kind} onChange={(e) => setKind(e.target.value as ComponentIssue['kind'])}>{Object.entries(ISSUE_KIND_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}</Field>
      <Field label="Opis" error={errors.description} hint="Napisz, kiedy problem się pojawia i od kiedy.">{(p) => <textarea {...p} rows={4} value={description} onChange={(e) => setDescription(e.target.value)} />}</Field>
      <p className="hint">Zgłoszenie nie zmienia statusu części. Ustali go serwisant po sprawdzeniu.</p>
      {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
      <div className="row"><button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Wysyłanie' : 'Zgłoś problem'}</button><button type="button" className="button" onClick={onClose}>Anuluj</button></div>
    </form>
  );
}
