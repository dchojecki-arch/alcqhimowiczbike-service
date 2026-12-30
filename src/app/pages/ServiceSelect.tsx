import { catalogue, findChoice, type ShopSettings } from '../../domain/shop';
import { formatPrice } from '../../ui/format';
import { Field } from '../../ui/primitives';

/** Lista wszystkich usług z cenami: pakiety, a pod nimi cały cennik. */
export function ServiceSelect({ settings, label, value, onChange, error, hint }: { settings: ShopSettings | null; label: string; value: string; onChange: (name: string) => void; error?: string; hint?: string }) {
  const c = settings ? catalogue(settings) : { packages: [], prices: [] };
  const options = (list: typeof c.prices) => list.map((s) => <option key={s.name} value={s.name}>{s.name}, {formatPrice(s)}</option>);
  return (
    <Field label={label} error={error} hint={hint}>{(p) => <select {...p} value={value} onChange={(e) => onChange(e.target.value)}><option value="">Wybierz usługę</option>
      {value && settings && !findChoice(settings, value) && <option value={value}>{value}</option>}
      <optgroup label="Pakiety i usługi">{options(c.packages)}</optgroup>
      {c.prices.length > 0 && <optgroup label="Cennik">{options(c.prices)}</optgroup>}
    </select>}</Field>
  );
}
