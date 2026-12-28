-- Bike Service OS: rowery, części, historia serwisowa.
-- Schemat bike_service nie jest wystawiany przez Data API Supabase. Czyta i pisze do niego tylko backend.
create schema if not exists bike_service;
revoke all on schema bike_service from public;

create table bike_service.customers (id text primary key, name text not null);

create table bike_service.users (
  id text primary key, name text not null,
  role text not null check (role in ('client', 'technician')),
  customer_id text references bike_service.customers (id),
  check (role = 'technician' or customer_id is not null)
);

create table bike_service.bicycles (
  id text primary key, customer_id text not null references bike_service.customers (id),
  brand text not null, model text not null,
  type text not null check (type in ('mountain-bike', 'road-bike', 'gravel-bike', 'city-bike', 'ebike')),
  serial_number text, frame_number text, year integer,
  mileage integer not null default 0 check (mileage >= 0), model3d_id text
);

create table bike_service.components (
  id text primary key, bicycle_id text not null references bike_service.bicycles (id), component_registry_id text not null,
  manufacturer text, model text, catalog_number text, serial_number text, installation_date date,
  mileage_at_installation integer check (mileage_at_installation >= 0),
  status text not null default 'UNKNOWN' check (status in ('GOOD', 'ATTENTION', 'WORN', 'REPAIR', 'REPLACED', 'UNKNOWN')),
  specifications jsonb not null default '{}',
  unique (bicycle_id, component_registry_id)
);

create table bike_service.orders (
  id text primary key, bicycle_id text not null references bike_service.bicycles (id),
  number text not null unique, title text not null, opened_at date not null, status text not null check (status in ('OPEN', 'CLOSED'))
);

create table bike_service.history (
  id text primary key, bicycle_id text not null, component_id text not null, service_order_id text references bike_service.orders (id),
  service_date date not null,
  service_type text not null check (service_type in ('INSPECTION', 'REPLACEMENT', 'REPAIR', 'ADJUSTMENT', 'CLEANING', 'STATUS_CHANGE')),
  description text not null, mileage integer not null check (mileage >= 0),
  status_before text not null, status_after text not null check (status_after in ('GOOD', 'ATTENTION', 'WORN', 'REPAIR', 'REPLACED', 'UNKNOWN')),
  cost integer check (cost >= 0), replaced_parts jsonb not null default '[]',
  technician_id text not null references bike_service.users (id), technician_name text not null, document_url text,
  approved_at timestamptz not null, created_at timestamptz not null,
  revision integer not null check (revision > 0),
  -- Unikalność gwarantuje, że wpis ma najwyżej jedną następną wersję.
  supersedes_id text unique references bike_service.history (id), correction_reason text,
  check ((revision = 1) = (supersedes_id is null)),
  check (revision = 1 or correction_reason is not null),
  foreign key (bicycle_id, component_id) references bike_service.components (bicycle_id, component_registry_id)
);

create table bike_service.photos (
  id text primary key, bicycle_id text not null, component_id text not null,
  service_order_id text references bike_service.orders (id), history_entry_id text references bike_service.history (id),
  image_url text not null, thumbnail_url text not null,
  category text not null check (category in ('BEFORE', 'DURING', 'AFTER', 'DAMAGE', 'REPLACED_PART')),
  description text not null, created_at timestamptz not null, author_id text not null references bike_service.users (id), author_name text not null,
  foreign key (bicycle_id, component_id) references bike_service.components (bicycle_id, component_registry_id)
);

create table bike_service.recommendations (
  id text primary key, bicycle_id text not null, component_id text not null, recommendation text not null,
  due_date date, due_mileage integer, priority text not null check (priority in ('LOW', 'MEDIUM', 'HIGH')), status text not null check (status in ('OPEN', 'DONE')),
  source_entry_id text references bike_service.history (id), created_at timestamptz not null,
  foreign key (bicycle_id, component_id) references bike_service.components (bicycle_id, component_registry_id)
);

create table bike_service.issues (
  id text primary key, bicycle_id text not null, component_id text not null, kind text not null check (kind in ('WEAR', 'DAMAGE', 'NOISE', 'OTHER')),
  description text not null, status text not null check (status in ('OPEN', 'RESOLVED')),
  reported_by_id text not null references bike_service.users (id), reported_by_name text not null, created_at timestamptz not null,
  resolved_by_entry_id text references bike_service.history (id),
  foreign key (bicycle_id, component_id) references bike_service.components (bicycle_id, component_registry_id)
);

create table bike_service.audit (
  id text primary key, at timestamptz not null, actor_id text not null references bike_service.users (id),
  action text not null, entity text not null, entity_id text not null, detail text not null
);

-- Indeksy pod zapytania backendu i pod klucze obce.
create index on bike_service.users (customer_id);
create index on bike_service.bicycles (customer_id);
create index on bike_service.orders (bicycle_id);
create index on bike_service.history (bicycle_id, component_id, service_date desc);
create index on bike_service.history (service_order_id);
create index on bike_service.history (technician_id);
create index on bike_service.photos (bicycle_id, component_id);
create index on bike_service.photos (service_order_id);
create index on bike_service.photos (history_entry_id);
create index on bike_service.photos (author_id);
create index on bike_service.recommendations (bicycle_id, component_id) where status = 'OPEN';
create index on bike_service.recommendations (source_entry_id);
create index on bike_service.issues (bicycle_id, component_id);
create index on bike_service.issues (reported_by_id);
create index on bike_service.issues (resolved_by_entry_id);
create index on bike_service.audit (entity, entity_id);
create index on bike_service.audit (actor_id);

-- Historia i dziennik zmian przyjmują tylko nowe wiersze, także gdy ktoś pisze z pominięciem aplikacji.
create function bike_service.reject_change() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Tabela % przyjmuje tylko nowe wiersze', tg_table_name using errcode = 'restrict_violation';
end $$;
create trigger history_append_only before update or delete on bike_service.history for each row execute function bike_service.reject_change();
create trigger history_no_truncate before truncate on bike_service.history for each statement execute function bike_service.reject_change();
create trigger audit_append_only before update or delete on bike_service.audit for each row execute function bike_service.reject_change();
create trigger audit_no_truncate before truncate on bike_service.audit for each statement execute function bike_service.reject_change();

-- Druga linia obrony: RLS bez polityk odrzuca każdą rolę poza właścicielem tabel, w tym anon i authenticated.
alter table bike_service.customers enable row level security;
alter table bike_service.users enable row level security;
alter table bike_service.bicycles enable row level security;
alter table bike_service.components enable row level security;
alter table bike_service.orders enable row level security;
alter table bike_service.history enable row level security;
alter table bike_service.photos enable row level security;
alter table bike_service.recommendations enable row level security;
alter table bike_service.issues enable row level security;
alter table bike_service.audit enable row level security;
