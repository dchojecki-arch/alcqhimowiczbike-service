import { useState } from 'react';
import { toServiceError } from '../data/query';
import type { BicycleComponent } from '../domain/entities';
import { COMPONENT_REGISTRY, GROUPS, isAssembly, requireRegistryEntry, type ComponentGroup } from '../domain/registry';
import { useExplorerStore } from '../state/explorerStore';
import { useExplorerData } from './context';
import { localToday } from './format';
import { Icon } from './Icon';
import { Field, Modal } from './primitives';

/** Dane techniczne części: poprawa istniejących albo dodanie części, której rower jeszcze nie ma. */
export function ComponentForm({ componentId, component: c, onClose }: { componentId: string; component: BicycleComponent | null; onClose: () => void }) {
  const { repository, overview, refresh, notify } = useExplorerData();
  const store = useExplorerStore();
  const reg = requireRegistryEntry(componentId);
  const [f, setF] = useState({ manufacturer: c?.manufacturer ?? '', model: c?.model ?? '', catalogNumber: c?.catalogNumber ?? '', serialNumber: c?.serialNumber ?? '', installationDate: c?.installationDate ?? '', km: c ? String(c.mileageAtInstallation ?? '') : String(overview.bicycle.mileage) });
  const [specs, setSpecs] = useState<Record<string, string>>(() => ({ ...Object.fromEntries(reg.specFields.map((k) => [k, ''])), ...c?.specifications }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const orNull = (s: string) => s.trim() || null;
    setBusy(true);
    try {
      await repository.saveComponent({
        bicycleId: overview.bicycle.id, componentId, manufacturer: orNull(f.manufacturer), model: orNull(f.model), catalogNumber: orNull(f.catalogNumber), serialNumber: orNull(f.serialNumber),
        installationDate: f.installationDate || null, mileageAtInstallation: !f.km.trim() ? null : /^\d+$/.test(f.km.trim()) ? Number(f.km) : -1,
        specifications: Object.fromEntries(Object.entries(specs).filter(([, v]) => v.trim())),
      });
      notify(c ? 'Dane części zapisane.' : `Dodano część: ${reg.displayName}.`);
      onClose();
      refresh();
      if (!c) store.getState().select(componentId, { tab: 'specs' });
    } catch (x) { const s = toServiceError(x); setErrors({ ...s.fields, form: s.message }); setBusy(false); }
  }
  const field = (k: Exclude<keyof typeof f, 'installationDate' | 'km'>, label: string) => <Field label={label} error={errors[k]}>{(p) => <input {...p} value={f[k]} onChange={(e) => setF((x) => ({ ...x, [k]: e.target.value }))} />}</Field>;
  return (
    <form className="form" noValidate aria-label={`Dane części: ${reg.displayName}`} onSubmit={(e) => void submit(e)}>
      <div className="grid-2">
        {field('manufacturer', 'Producent')}{field('model', 'Model')}{field('catalogNumber', 'Numer katalogowy')}{field('serialNumber', 'Numer seryjny')}
        <Field label="Data montażu" error={errors.installationDate}>{(p) => <input {...p} type="date" max={localToday()} value={f.installationDate} onChange={(e) => setF((x) => ({ ...x, installationDate: e.target.value }))} />}</Field>
        <Field label="Przebieg przy montażu (km)" error={errors.mileageAtInstallation && 'Podaj pełne kilometry'}>{(p) => <input {...p} inputMode="numeric" value={f.km} onChange={(e) => setF((x) => ({ ...x, km: e.target.value }))} />}</Field>
        {Object.keys(specs).map((k) => <Field key={k} label={k}>{(p) => <input {...p} value={specs[k]} onChange={(e) => setSpecs((s) => ({ ...s, [k]: e.target.value }))} />}</Field>)}
      </div>
      <p className="hint">Ta zmiana poprawia opis części. Wymianę części zapisz jako wpis serwisowy, żeby trafiła do historii.</p>
      {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
      <div className="row wrap"><button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Zapisywanie' : c ? 'Zapisz dane' : 'Dodaj część'}</button><button type="button" className="button" onClick={onClose}>Anuluj</button></div>
    </form>
  );
}

export function AddPart({ onClose }: { onClose: () => void }) {
  const { components } = useExplorerData();
  const missing = COMPONENT_REGISTRY.filter((r) => !components.has(r.componentId) && !isAssembly(r.componentId));
  const [id, setId] = useState('');
  return (
    <Modal label="Dodaj część" className="dialog" onClose={onClose}>
      <header className="panel-head"><div className="panel-title"><h2>Dodaj część</h2></div><button type="button" className="icon-button" aria-label="Zamknij dodawanie części" onClick={onClose}><Icon name="close" /></button></header>
      <div className="panel-scroll stack">
        <Field label="Część, której rower jeszcze nie ma">{(p) => <select {...p} value={id} onChange={(e) => setId(e.target.value)}><option value="">Wybierz część</option>{(Object.keys(GROUPS) as ComponentGroup[]).map((g) => { const list = missing.filter((r) => r.groups[0] === g); return list.length > 0 && <optgroup key={g} label={GROUPS[g]}>{list.map((r) => <option key={r.componentId} value={r.componentId}>{r.displayName}</option>)}</optgroup>; })}</select>}</Field>
        {id && <ComponentForm key={id} componentId={id} component={null} onClose={onClose} />}
      </div>
    </Modal>
  );
}
