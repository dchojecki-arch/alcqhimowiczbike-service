-- Klient loguje się numerem klienta, a nie numerem roweru.
alter table bike_service.customers add column number text;
do $$
declare c record; candidate text;
begin
  for c in select id from bike_service.customers where number is null loop
    loop
      candidate := 'KL-' || (100000 + floor(random() * 900000))::int;
      exit when not exists (select 1 from bike_service.customers where number = candidate);
    end loop;
    update bike_service.customers set number = candidate where id = c.id;
  end loop;
end $$;
alter table bike_service.customers alter column number set not null, add unique (number), add check (number ~ '^KL-[1-9][0-9]{5}$');

-- Skróty liczone w łańcuchu po 100 tys. iteracji mają własny przedrostek.
alter table bike_service.credentials drop constraint credentials_password_hash_check;
alter table bike_service.credentials add constraint credentials_password_hash_check check (password_hash like 'pbkdf2c$%') not valid;
