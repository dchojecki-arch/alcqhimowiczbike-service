-- Urlopy pracowników, dni wolne, blokady i święta otwarte wyjątkowo.
create table bike_service.day_marks (
  id text primary key, kind text not null check (kind in ('LEAVE', 'DAY_OFF', 'BLOCKED', 'OPEN')), employee text,
  from_day date not null, to_day date not null, note text not null,
  created_by_id text not null references bike_service.users (id), created_at timestamptz not null, removed_at timestamptz,
  check (to_day >= from_day), check ((kind = 'LEAVE') = (employee is not null))
);
create index on bike_service.day_marks (created_by_id);
alter table bike_service.day_marks enable row level security;
