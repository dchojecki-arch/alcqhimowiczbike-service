-- Obsługa klienta: numer roweru i logowanie, kosztorysy, gwarancje, karta lojalnościowa, powiadomienia, ustawienia.
-- Numer jest obowiązkowy. Wcześniejsza migracja nie była jeszcze wdrożona, więc tabela jest pusta.
alter table bike_service.bicycles add column number text not null unique check (number ~ '^BK-[A-Z0-9]{4}-[A-Z0-9]{4}$');
alter table bike_service.customers add column phone text check (phone ~ '^\+[0-9]{9,15}$'), add column email text;

create table bike_service.credentials (
  id text primary key references bike_service.users (id),
  -- Login serwisanta. Klient loguje się numerem roweru, więc ma tu null.
  login text unique check (login = lower(login)), password_hash text not null check (password_hash like 'pbkdf2$%'), changed_at timestamptz not null
);
create table bike_service.sessions (
  -- Skrót tokenu. Sam token zna tylko przeglądarka użytkownika.
  id text primary key, user_id text not null references bike_service.users (id), expires_at timestamptz not null
);
create table bike_service.login_attempts (id text primary key, failures integer not null check (failures >= 0), last_at timestamptz not null);

create table bike_service.settings (id text primary key check (id = 'shop'), data jsonb not null);

create table bike_service.estimates (
  id text primary key, bicycle_id text not null references bike_service.bicycles (id), number text not null unique,
  status text not null check (status in ('DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'COMPLETED')),
  diagnosis text not null, items jsonb not null check (jsonb_typeof(items) = 'array'), valid_until date, revision integer not null check (revision >= 0),
  service_order_id text unique references bike_service.orders (id),
  technician_id text not null references bike_service.users (id), technician_name text not null,
  created_at timestamptz not null, sent_at timestamptz, decided_at timestamptz, decision_note text, completed_at timestamptz,
  check (status in ('DRAFT', 'SENT') or decided_at is not null),
  check (status not in ('ACCEPTED', 'COMPLETED') or service_order_id is not null)
);

create table bike_service.warranties (
  id text primary key, bicycle_id text not null references bike_service.bicycles (id), title text not null, provider text,
  starts_at date not null, ends_at date not null, terms text, created_at timestamptz not null, check (ends_at > starts_at)
);
create table bike_service.inspections (
  id text primary key, warranty_id text not null references bike_service.warranties (id), bicycle_id text not null references bike_service.bicycles (id),
  name text not null, due_date date not null, due_mileage integer check (due_mileage >= 0),
  done_at date, done_mileage integer check (done_mileage >= 0), note text, technician_name text, check ((done_at is null) = (done_mileage is null))
);

create table bike_service.loyalty_events (
  id text primary key, customer_id text not null references bike_service.customers (id), points integer not null check (points <> 0), note text not null,
  -- Jedna usługa daje najwyżej jedną pieczątkę.
  source_id text unique, created_at timestamptz not null
);
create table bike_service.notifications (
  id text primary key, customer_id text references bike_service.customers (id), bicycle_id text references bike_service.bicycles (id),
  view text not null check (view in ('bike', 'estimates', 'passport', 'loyalty')), title text not null, body text not null, created_at timestamptz not null, read_at timestamptz
);
-- Kolejka SMS i e-mail. Wiersz powstaje w tej samej transakcji co powiadomienie, więc żadna wiadomość nie ginie.
create table bike_service.deliveries (
  id text primary key, notification_id text not null references bike_service.notifications (id), customer_id text not null references bike_service.customers (id),
  channel text not null check (channel in ('SMS', 'EMAIL')), recipient text not null, status text not null check (status in ('PENDING', 'SENDING', 'SENT', 'FAILED')),
  attempts integer not null check (attempts >= 0), error text, created_at timestamptz not null, updated_at timestamptz not null, unique (notification_id, channel)
);

create index on bike_service.deliveries (status) where status in ('PENDING', 'SENDING');
create index on bike_service.deliveries (customer_id);
create index on bike_service.sessions (user_id);
create index on bike_service.estimates (bicycle_id);
create index on bike_service.estimates (technician_id);
create index on bike_service.warranties (bicycle_id);
create index on bike_service.inspections (bicycle_id);
create index on bike_service.inspections (warranty_id);
create index on bike_service.loyalty_events (customer_id);
create index on bike_service.notifications (customer_id, created_at desc);
create index on bike_service.notifications (bicycle_id);

create trigger loyalty_append_only before update or delete on bike_service.loyalty_events for each row execute function bike_service.reject_change();
create trigger loyalty_no_truncate before truncate on bike_service.loyalty_events for each statement execute function bike_service.reject_change();

-- Treść wysłanego kosztorysu można zmienić dopiero po wycofaniu do szkicu, a zaakceptowanego nigdy.
create function bike_service.protect_estimate() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then raise exception 'Kosztorysu nie można usunąć' using errcode = 'restrict_violation'; end if;
  if old.status in ('ACCEPTED', 'COMPLETED') and new.status not in ('ACCEPTED', 'COMPLETED') then
    raise exception 'Zaakceptowany kosztorys nie wraca do wcześniejszego stanu' using errcode = 'restrict_violation';
  end if;
  if old.status <> 'DRAFT' and (new.items, new.diagnosis, new.valid_until) is distinct from (old.items, old.diagnosis, old.valid_until) then
    raise exception 'Wysłanego kosztorysu nie można zmienić' using errcode = 'restrict_violation';
  end if;
  return new;
end $$;
create trigger estimate_protected before update or delete on bike_service.estimates for each row execute function bike_service.protect_estimate();

alter table bike_service.credentials enable row level security;
alter table bike_service.sessions enable row level security;
alter table bike_service.login_attempts enable row level security;
alter table bike_service.settings enable row level security;
alter table bike_service.estimates enable row level security;
alter table bike_service.warranties enable row level security;
alter table bike_service.inspections enable row level security;
alter table bike_service.loyalty_events enable row level security;
alter table bike_service.notifications enable row level security;
alter table bike_service.deliveries enable row level security;
