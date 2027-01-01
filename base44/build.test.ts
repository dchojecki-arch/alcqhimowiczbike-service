import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import ts from 'typescript';
import { afterAll, expect, test } from 'vitest';

const out = mkdtempSync(join(tmpdir(), 'base44-'));
afterAll(() => rmSync(out, { recursive: true, force: true }));
const hasJsx = (path: string) => {
  let found = false;
  const visit = (n: ts.Node) => { if (ts.isJsxOpeningLikeElement(n)) found = true; else ts.forEachChild(n, visit); };
  visit(ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.ES2022, true, ts.ScriptKind.JSX));
  return found;
};

test('sceny 3D trafiają do Base44 bez JSX, bo znaczniki edytora przerywają rysowanie', () => {
  const root = resolve(import.meta.dirname, '..');
  execFileSync('npx', ['tsx', join(root, 'base44/build.ts'), out], { cwd: root });
  const files = (dir: string) => readdirSync(join(out, 'src', dir), { recursive: true }).map(String).filter((f) => f.endsWith('.jsx')).map((f) => join(out, 'src', dir, f));
  expect(files('engine').length).toBeGreaterThan(5);
  expect(files('engine').filter(hasJsx)).toEqual([]);
  // Poza silnikiem nikt nie używa biblioteki 3D bezpośrednio, a zwykłe ekrany zostają edytowalne.
  expect(['app', 'ui'].flatMap(files).filter((f) => readFileSync(f, 'utf8').includes('@react-three'))).toEqual([]);
  expect(files('ui').some(hasJsx)).toBe(true);
}, 60_000);
