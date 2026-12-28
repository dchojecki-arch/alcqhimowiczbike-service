-- Kalendarz wizyt i karta serwisowa.
create table bike_service.appointments (
  id text primary key, bicycle_id text not null references bike_service.bicycles (id), service text not null, note text not null,
  -- Dzień i godzina w czasie serwisu, bez strefy.
  day date not null, hour text not null check (hour ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  status text not null check (status in ('REQUESTED', 'CONFIRMED', 'ARRIVED', 'CANCELLED')), reason text,
  created_by_id text not null references bike_service.users (id), created_at timestamptz not null
);
create index on bike_service.appointments (day);
create index on bike_service.appointments (bicycle_id);
create index on bike_service.appointments (created_by_id);

create table bike_service.service_cards (
  id text primary key, bicycle_id text not null references bike_service.bicycles (id), number text not null unique,
  appointment_id text unique references bike_service.appointments (id), service_order_id text not null unique references bike_service.orders (id),
  status text not null check (status in ('RECEIVED', 'IN_PROGRESS', 'WAITING', 'READY', 'RELEASED')),
  received_on date not null, promised_on date, mileage integer not null check (mileage >= 0),
  request text not null, accessories text not null, note text not null, tasks jsonb not null check (jsonb_typeof(tasks) = 'array'),
  technician_id text not null references bike_service.users (id), technician_name text not null,
  created_at timestamptz not null, ready_at timestamptz, released_at timestamptz,
  check ((status = 'RELEASED') = (released_at is not null))
);
-- Rower może mieć naraz tylko jedną otwartą kartę.
create unique index service_cards_one_active on bike_service.service_cards (bicycle_id) where status <> 'RELEASED';
create index on bike_service.service_cards (bicycle_id);
create index on bike_service.service_cards (technician_id);

alter table bike_service.appointments enable row level security;
alter table bike_service.service_cards enable row level security;

alter table bike_service.notifications drop constraint notifications_view_check;
alter table bike_service.notifications add constraint notifications_view_check check (view in ('bike', 'estimates', 'passport', 'loyalty', 'calendar'));
