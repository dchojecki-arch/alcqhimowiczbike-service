-- Zamówienia płatnego modelu „Twój rower w 3D”. Jeden rower ma najwyżej jedno zamówienie, a plik modelu ma tylko opłacone.
create table bike_service.models (
  id text primary key, bicycle_id text not null unique references bike_service.bicycles (id), status text not null check (status in ('REQUESTED', 'PAID', 'CANCELLED')),
  price integer not null check (price >= 0), requested_at timestamptz, paid_at timestamptz, model_url text,
  check (id = bicycle_id), check ((status = 'PAID') = (paid_at is not null)), check (model_url is null or status = 'PAID')
);
alter table bike_service.models enable row level security;
