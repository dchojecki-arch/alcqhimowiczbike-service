-- Wejścia klientów do aplikacji. Bez informacji o tym, co klient oglądał.
create table bike_service.visits (
  id text primary key, user_id text not null references bike_service.users (id), at timestamptz not null
);
create index on bike_service.visits (user_id);
alter table bike_service.visits enable row level security;
