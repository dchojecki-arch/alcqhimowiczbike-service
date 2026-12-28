import { DeliveryError, plainText, type Sender, type Senders } from './deliveries';

type Fetch = typeof fetch;
const TIMEOUT = 15_000;
async function post(fetchImpl: Fetch, url: string, headers: Record<string, string>, body: string | URLSearchParams): Promise<{ status: number; json: unknown }> {
  try {
    const r = await fetchImpl(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(TIMEOUT), redirect: 'error' });
    return { status: r.status, json: await r.json().catch(() => null) };
  } catch (e) {
    // Po przekroczeniu czasu nie wiadomo, czy dostawca przyjął wiadomość, więc jej nie powtarzamy.
    const timeout = (e as Error)?.name === 'TimeoutError';
    throw new DeliveryError(timeout ? 'Dostawca nie odpowiedział na czas' : 'Brak połączenia z dostawcą', !timeout);
  }
}
const busy = (status: number) => status === 429 || status >= 500;

/** SMSAPI.pl. Nazwa nadawcy musi być wcześniej zatwierdzona w panelu dostawcy. */
export function smsApi({ token, from, appUrl, url = 'https://api.smsapi.pl', fetchImpl = fetch }: { token: string; from: string; appUrl: string; url?: string; fetchImpl?: Fetch }): Sender {
  return {
    async send({ recipient, title, body }) {
      const link = ` ${appUrl}`;
      const text = plainText(`${title}. ${body}`);
      // Najwyżej dwie części SMS, czyli 306 znaków. Pełna treść jest w aplikacji.
      const message = (text.length > 306 - link.length ? `${text.slice(0, 303 - link.length)}...` : text) + link;
      const { status, json } = await post(fetchImpl, `${url}/sms.do`, { authorization: `Bearer ${token}` }, new URLSearchParams({ to: recipient.replace('+', ''), from, message, format: 'json', max_parts: '2' }));
      const r = json as { error?: unknown; list?: { status?: string }[] } | null;
      if (status !== 200 || !r || r.error || !r.list?.length) throw new DeliveryError(`SMSAPI odrzuciło wiadomość (kod ${r?.error ?? status})`, busy(status));
    },
  };
}

/** Brevo, wiadomości transakcyjne. Adres nadawcy musi być potwierdzony w panelu dostawcy. */
export function brevo({ apiKey, from, appUrl, name, fetchImpl = fetch }: { apiKey: string; from: string; appUrl: string; name: string; fetchImpl?: Fetch }): Sender {
  return {
    async send({ recipient, title, body }) {
      const { status } = await post(fetchImpl, 'https://api.brevo.com/v3/smtp/email', { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
        JSON.stringify({ sender: { name, email: from }, to: [{ email: recipient }], subject: title, textContent: `${body}\n\nSzczegóły w aplikacji: ${appUrl}\n\n${name}` }));
      if (status < 200 || status > 299) throw new DeliveryError(`Brevo odrzuciło wiadomość (kod ${status})`, busy(status));
    },
  };
}

/** Kanał działa tylko z kompletem ustawień. Bez nich aplikacja pokazuje, że jest niepodłączony. */
export function sendersFromEnv(env: Record<string, string | undefined>, name: string): Senders {
  const appUrl = env.APP_URL;
  const need = (label: string, ...keys: string[]) => {
    if (!keys.slice(0, -1).some((k) => env[k])) return false;
    const missing = keys.filter((k) => !env[k]);
    if (missing.length) throw new Error(`${label}: brakuje ustawień ${missing.join(', ')}`);
    return true;
  };
  return {
    ...(need('SMS', 'SMSAPI_TOKEN', 'SMSAPI_SENDER', 'APP_URL') ? { SMS: smsApi({ token: env.SMSAPI_TOKEN!, from: env.SMSAPI_SENDER!, appUrl: appUrl!, url: env.SMSAPI_URL }) } : {}),
    ...(need('E-mail', 'BREVO_API_KEY', 'EMAIL_SENDER', 'APP_URL') ? { EMAIL: brevo({ apiKey: env.BREVO_API_KEY!, from: env.EMAIL_SENDER!, appUrl: appUrl!, name }) } : {}),
  };
}
