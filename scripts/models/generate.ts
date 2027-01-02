/** Generuje modele demonstracyjne: public/models/bicycles/<typ>/{model.glb,manifest.json,schematic.json}. */
import { SPECS } from './specs';
import { writeModel } from './write';

const only = process.argv[2];
for (const spec of SPECS.filter((s) => !only || s.id === only)) {
  await writeModel(spec, { dir: `public/models/bicycles/${spec.id}`, label: `${spec.label} (model demonstracyjny)`, demo: true, copyright: 'Model demonstracyjny. Nie przedstawia konkretnej marki.', thumbnail: 'thumbnail.webp' });
}
