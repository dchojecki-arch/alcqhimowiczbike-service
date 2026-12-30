/**
 * Składa projekt Base44 z kodu tego repozytorium: `npx tsx base44/build.ts <katalog projektu Base44>`.
 * Szablon Base44 przyjmuje tylko JavaScript, więc typy znikają, a komentarze i nazwy plików zostają.
 */
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import ts from 'typescript';
import { entitySchemas } from './entities';

const root = resolve(import.meta.dirname, '..'), out = resolve(process.argv[2] ?? join(root, 'dist-base44'));
const FOLDERS = ['app', 'assets', 'backend', 'data', 'domain', 'engine', 'state', 'ui'];
/** Punkt startowy Vite zastępuje trasa Base44, a kolumny opisuje już schemat encji. */
const SKIP = new Set(['src/app/main.tsx']);
/** Pliki spoza `src`, które działają na serwerze Base44. */
const SERVER: Record<string, string> = {
  'server/handler.ts': 'src/backend/base44/handler', 'base44/server.ts': 'src/backend/base44/server', 'base44/store.ts': 'src/backend/base44/store',
  'base44/entities.ts': 'src/backend/base44/entities', 'base44/client.ts': 'src/app/base44Backend',
};

const list = async (dir: string): Promise<string[]> => (await readdir(join(root, dir), { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).map((f) => relative(root, join(f.parentPath, f.name)));
const isCode = (f: string) => /\.tsx?$/.test(f);
const files = (await Promise.all(FOLDERS.map((d) => list(`src/${d}`)))).flat().filter((f) => !SKIP.has(f) && !/\.(test|d)\.ts$/.test(f));
const target = new Map<string, string>([...files.map((f) => [f, f.replace(/\.tsx?$/, '')] as const), ...Object.entries(SERVER)]);

/** Zamienia ścieżki względne na alias `@/`, bo tak importuje szablon Base44. */
function aliased(code: string, from: string) {
  const { importedFiles } = ts.preProcessFile(code, true, true);
  for (const { fileName, pos, end } of importedFiles.toReversed()) {
    if (!fileName.startsWith('.')) continue;
    const [path, query = ''] = fileName.split(/(?=\?)/) as [string, string?];
    const source = relative(root, resolve(root, dirname(from), path));
    const found = [source, `${source}.ts`, `${source}.tsx`].map((s) => target.get(s)).find(Boolean);
    if (!found) throw new Error(`${from}: nie znaleziono ${fileName}`);
    // `pos` wskazuje cudzysłów otwierający albo pierwszy znak ścieżki, zależnie od wersji TypeScriptu.
    const at = code.indexOf(fileName, pos);
    if (at < 0 || at > end) throw new Error(`${from}: nieznane położenie ${fileName}`);
    code = `${code.slice(0, at)}@/${found.replace(/^src\//, '')}${query}${code.slice(at + fileName.length)}`;
  }
  return code;
}
async function put(path: string, body: string | Uint8Array) { const f = join(out, path); await mkdir(dirname(f), { recursive: true }); await writeFile(f, body); }

for (const d of FOLDERS) await rm(join(out, 'src', d), { recursive: true, force: true });
for (const [file, to] of target) {
  const body = await readFile(join(root, file));
  if (!isCode(file)) { await put(to, body); continue; }
  const { outputText, diagnostics } = ts.transpileModule(body.toString(), { fileName: file, reportDiagnostics: true, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.Preserve, isolatedModules: true } });
  if (diagnostics?.length) throw new Error(`${file}: ${ts.flattenDiagnosticMessageText(diagnostics[0]!.messageText, ' ')}`);
  await put(`${to}.${file.endsWith('x') ? 'jsx' : 'js'}`, aliased(outputText, file));
}
await cp(join(root, 'public'), join(out, 'public'), { recursive: true });
await cp(join(root, 'base44/app'), out, { recursive: true });
for (const s of entitySchemas()) await put(`base44/entities/${s.name}.jsonc`, `${JSON.stringify(s, null, 2)}\n`);

// Czcionka trafia do projektu jako pliki, bo szablon próbuje spakować każdą zależność jako JavaScript.
const font = join(root, 'node_modules/@fontsource-variable/instrument-sans'), css = await readFile(join(font, 'standard.css'), 'utf8');
await put('src/assets/fonts/standard.css', css);
for (const [, f] of css.matchAll(/\.\/(files\/[\w-]+\.woff2)/g)) await put(`src/assets/fonts/${f}`, await readFile(join(font, f!)));

/** Zmiany w plikach szablonu. Nieznana wersja szablonu przerywa składanie zamiast zepsuć projekt. */
async function patch(path: string, changes: [from: string, to: string][]) {
  let s = await readFile(join(out, path), 'utf8').catch(() => null);
  if (s === null) return;
  for (const [from, to] of changes) { if (s.includes(to)) continue; if (!s.includes(from)) throw new Error(`${path}: szablon nie zawiera „${from}”`); s = s.replaceAll(from, to); }
  await put(path, s);
}
await patch('src/routes/__root.jsx', [
  ['<html lang="en">', '<html lang="pl">'],
  ['head: () => ({', 'head: ({ matches }) => ({'],
  ['{ title: "Base44 App" }', '{ title: "Alchimowicz BIKE" }'],
  ['A full-stack Base44 app built with TanStack Start.', 'Aplikacja serwisu rowerowego Alchimowicz BIKE.'],
  ['links: [\n      { rel: "stylesheet", href: appCss },\n    ],', '// The app itself has its own stylesheet (src/ui/styles.css); Tailwind\'s reset would change its look.\n    links: matches.some((m) => m.routeId === "/") ? [] : [{ rel: "stylesheet", href: appCss }],'],
]);
/** Strony logowania właściciela pochodzą z szablonu. Zmieniamy tylko napisy i odnośnik dla klientów, którzy trafią tu przez pomyłkę. */
const FIELD: [string, string][] = [['placeholder="you@example.com"', 'placeholder="adres@przyklad.pl"']];
await patch('src/components/auth/parts.jsx', [
  ['"Unable to sign in with Google"', '"Nie udało się zalogować przez Google"'], ['Continue with Google', 'Kontynuuj z Google'], ['text-muted-foreground">or</span>', 'text-muted-foreground">lub</span>'],
]);
await patch('src/components/auth/LoginPage.jsx', [
  ...FIELD,
  ['title="Welcome back" subtitle="Log in to your account"', 'title="Wejście właściciela" subtitle="Zaloguj się kontem Base44, na którym działa ta aplikacja"'],
  ['title="Welcome" subtitle="Sign in or create your account"', 'title="Wejście właściciela" subtitle="Zaloguj się kontem Base44, które prowadzi tę aplikację"'],
  ['"Invalid email or password"', '"Nieprawidłowy e-mail lub hasło"'],
  ['"Something went wrong. Try again."', '"Coś poszło nie tak. Spróbuj ponownie."'],
  ['"Too many attempts. Wait a minute and try again."', '"Za dużo prób. Odczekaj minutę i spróbuj ponownie."'],
  ['htmlFor="login-email">Email<', 'htmlFor="login-email">E-mail<'], ['htmlFor="login-password">Password<', 'htmlFor="login-password">Hasło<'],
  ['Forgot password?', 'Nie pamiętasz hasła?'], ['busyLabel="Logging in..."', 'busyLabel="Loguję..."'], ['>\n          Log in\n', '>\n          Zaloguj się\n'],
  ['Don\'t have an account?', 'Jesteś klientem serwisu?'], ['<AuthLink to="/register" returnTo={returnTo}>', '<AuthLink to="/">'], ['Create one', 'Zaloguj się numerem klienta'],
]);
await patch('src/components/auth/ForgotPasswordPage.jsx', [
  ...FIELD,
  ['title="Reset password" subtitle="We\'ll send you a link to reset it"', 'title="Nowe hasło właściciela" subtitle="Wyślemy odnośnik do ustawienia hasła"'],
  ['If an account exists with that email, you\'ll receive a password reset link shortly.', 'Jeśli konto z tym adresem istnieje, za chwilę dostaniesz wiadomość z odnośnikiem.'],
  ['>Email address<', '>Adres e-mail<'], ['busyLabel="Sending..."', 'busyLabel="Wysyłam..."'], ['Send reset link', 'Wyślij odnośnik'], ['Back to log in', 'Wróć do logowania'],
]);
await patch('src/components/auth/ResetPasswordPage.jsx', [
  ['title="Invalid reset link"', 'title="Nieprawidłowy odnośnik"'], ['subtitle="This password reset link is missing or invalid"', 'subtitle="Odnośnik jest niepełny albo stracił ważność"'],
  ['Request a new link', 'Poproś o nowy odnośnik'], ['The link you used appears to be incomplete. Please request a new password reset email.', 'Poproś o nową wiadomość i otwórz odnośnik jeszcze raz.'],
  ['title="Password updated" subtitle="You can sign in with your new password"', 'title="Hasło zmienione" subtitle="Możesz zalogować się nowym hasłem"'], ['Continue to sign in', 'Przejdź do logowania'],
  ['title="New password" subtitle="Enter your new password below"', 'title="Nowe hasło" subtitle="Wpisz nowe hasło dwa razy"'], ['>New password<', '>Nowe hasło<'], ['>Confirm password<', '>Powtórz hasło<'],
  ['"Passwords do not match"', '"Hasła nie są takie same"'], ['"Failed to reset password"', '"Nie udało się zmienić hasła"'], ['busyLabel="Resetting..."', 'busyLabel="Zapisuję..."'], ['>\n          Reset password\n', '>\n          Zapisz hasło\n'],
]);
console.log(`Zapisano ${target.size} plików w ${out}`);
