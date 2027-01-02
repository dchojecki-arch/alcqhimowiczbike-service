-- Zamówienia płatnego cyfrowego paszportu. Jeden rower ma najwyżej jedno zamówienie.
create table bike_service.passports (
  id text primary key, bicycle_id text not null unique references bike_service.bicycles (id), status text not null check (status in ('REQUESTED', 'PAID', 'CANCELLED')),
  price integer not null check (price >= 0), requested_at timestamptz, paid_at timestamptz,
  check (id = bicycle_id), check ((status = 'PAID') = (paid_at is not null))
);
alter table bike_service.passports enable row level security;
