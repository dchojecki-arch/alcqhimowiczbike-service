-- Rower górski full i trekkingowy.
alter table bike_service.bicycles drop constraint bicycles_type_check;
alter table bike_service.bicycles add constraint bicycles_type_check
  check (type in ('road-bike', 'gravel-bike', 'mountain-bike', 'full-suspension-bike', 'trekking-bike', 'city-bike', 'ebike'));
