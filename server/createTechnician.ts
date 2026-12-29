/** Zakłada konto serwisanta albo ustawia mu nowe hasło: DATABASE_URL=... npm run konto -- login "Imię i nazwisko" */
import { hashPassword, newPassword } from '../src/backend/passwords';
import { revokeSessions } from '../src/backend/auth';
import { postgresClient } from './clients';
import { PostgresStore } from './postgresStore';

const [login, name] = process.argv.slice(2);
if (!process.env.DATABASE_URL || !login || !name || !/^[a-z][a-z0-9._-]{2,40}$/.test(login)) {
  console.error('Użycie: DATABASE_URL=... npm run konto -- login "Imię i nazwisko" (login: małe litery, cyfry, kropka)');
  process.exit(1);
}
const { default: postgres } = await import('postgres');
const sql = postgres(process.env.DATABASE_URL, { prepare: false, max: 1 });
const password = newPassword();
const passwordHash = await hashPassword(password);
await new PostgresStore(postgresClient(sql)).transaction(async (tx) => {
  const changedAt = new Date().toISOString();
  const [old] = await tx.find('credentials', { login });
  if (old) { await tx.update('credentials', old.id, { passwordHash, changedAt }); await revokeSessions(tx, old.id, changedAt); return; }
  const id = crypto.randomUUID();
  await tx.insert('users', { id, name, role: 'technician', customerId: null });
  await tx.insert('credentials', { id, login, passwordHash, changedAt });
});
console.log(`Login: ${login}\nHasło: ${password}\nZapisz hasło teraz. Nie da się go odczytać ponownie.`);
await sql.end();
