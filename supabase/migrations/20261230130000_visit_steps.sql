-- Kroki serwisowe z cenami przy wizycie i kosztorys, który z nich powstał.
alter table bike_service.appointments add column steps jsonb;
alter table bike_service.appointments add column estimate_id text references bike_service.estimates (id);
create index on bike_service.appointments (estimate_id);
