/** Hasła i numery. Web Crypto działa tak samo na serwerze i w przeglądarce. */
const ITERATIONS = 600_000;
/** Cloudflare Workers (Base44) odrzuca więcej iteracji w jednym wywołaniu, więc liczymy je w łańcuchu: wynik jest solą następnego ogniwa. */
const PER_CALL = 100_000;
const enc = new TextEncoder();
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b as ArrayBuffer)].map((x) => x.toString(16).padStart(2, '0')).join('');
const unhex = (s: string) => Uint8Array.from(s.match(/../g) ?? [], (h) => parseInt(h, 16));

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  let out = salt;
  for (let left = iterations; left > 0; left -= PER_CALL)
    out = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: out, iterations: Math.min(left, PER_CALL) }, key, 256));
  return hex(out);
}
export async function hashPassword(password: string, iterations = ITERATIONS): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2c$${iterations}$${hex(salt)}$${await derive(password, salt, iterations)}`;
}
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [, iterations, salt, expected] = stored.split('$') as [string, string, string, string];
  const actual = await derive(password, unhex(salt), Number(iterations));
  let diff = actual.length ^ expected.length;
  for (let i = 0; i < actual.length; i++) diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}
/** Dla nieznanego loginu liczymy taki sam skrót, żeby czas odpowiedzi nie zdradzał, czy konto istnieje. */
export const UNKNOWN_ACCOUNT_HASH = `pbkdf2c$${ITERATIONS}$${'00'.repeat(16)}$${'00'.repeat(32)}`;

export const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
export const newToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));

/** Bez znaków, które łatwo pomylić (0/O, 1/I/L). */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
function pick(length: number): string {
  let out = '';
  while (out.length < length) for (const b of crypto.getRandomValues(new Uint8Array(length * 2))) if (b < 248 && out.length < length) out += ALPHABET[b % 31];
  return out;
}
export const newBikeNumber = () => `BK-${pick(4)}-${pick(4)}`;
/** Numer klienta jest losowy, żeby z własnego numeru nie dało się odgadnąć cudzego. */
export const newCustomerNumber = () => `KL-${100_000 + (crypto.getRandomValues(new Uint32Array(1))[0]! % 900_000)}`;
export const newPassword = () => `${pick(4)}-${pick(4)}-${pick(4)}`.toLowerCase();
/** „kl 482 913” i „482913” oznaczają ten sam numer klienta. */
export function normalizeCustomerNumber(input: string): string | null {
  const digits = /^(?:KL)?(\d{6})$/.exec(input.toUpperCase().replace(/[\s.-]/g, ''))?.[1];
  return digits ? `KL-${digits}` : null;
}
/** „bk 7k4m 2p9x” i „7K4M2P9X” oznaczają ten sam numer. */
export function normalizeBikeNumber(input: string): string | null {
  const s = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const code = s.length === 10 && s.startsWith('BK') ? s.slice(2) : s.length === 8 ? s : null;
  return code && `BK-${code.slice(0, 4)}-${code.slice(4)}`;
}
