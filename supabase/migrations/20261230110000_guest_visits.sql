-- Szybki zapis do kalendarza: wizyta osoby bez konta i bez roweru w bazie.
alter table bike_service.appointments alter column bicycle_id drop not null;
alter table bike_service.appointments add column guest jsonb;
-- Wizyta ma albo rower, albo dane osoby. Aplikacja zapisuje brak osoby jako NULL lub jsonb 'null'.
alter table bike_service.appointments add constraint appointments_person_check check ((bicycle_id is null) = (coalesce(jsonb_typeof(guest), 'null') = 'object'));
