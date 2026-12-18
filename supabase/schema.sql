begin;

create table if not exists public.customer_tables (
  table_id text primary key check (table_id ~ '^T(0[1-9]|[12][0-9]|3[01])$'),
  display_name text not null,
  category text check (category in ('Ultra', 'Royal', 'Mini Royal', 'Piste / Estrade', 'VIP', 'Rotonde', 'Carré')),
  capacity integer check (capacity between 1 and 30),
  unlimited_capacity boolean not null default false,
  price_min numeric(8, 2) check (price_min >= 0),
  price_max numeric(8, 2) check (price_max >= price_min),
  map_x numeric(5, 2) not null check (map_x between 0 and 100),
  map_y numeric(5, 2) not null check (map_y between 0 and 100),
  is_active boolean not null default false,
  constraint customer_tables_active_setup_check check (
    not is_active or (
      category is not null and
      price_min is not null and
      price_max is not null and
      ((unlimited_capacity and capacity is null) or
       (not unlimited_capacity and capacity is not null))
    )
  )
);

create table if not exists public.customer_reservations (
  id uuid primary key default gen_random_uuid(),
  service_date date not null,
  table_id text not null references public.customer_tables(table_id),
  guests integer not null check (guests > 0),
  full_name text not null check (char_length(full_name) between 2 and 70),
  instagram_handle text not null check (instagram_handle ~ '^[A-Za-z0-9._]{1,30}$'),
  email text not null check (char_length(email) between 3 and 254),
  phone text not null check (char_length(phone) between 3 and 30),
  message text check (message is null or char_length(message) <= 500),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'cancelled', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists customer_reservations_date_table_status_idx
  on public.customer_reservations (service_date, table_id, status);

alter table public.customer_tables enable row level security;
alter table public.customer_reservations enable row level security;

revoke all on public.customer_tables from anon, authenticated;
revoke all on public.customer_reservations from anon, authenticated;
grant select on public.customer_reservations to authenticated;
grant update (status) on public.customer_reservations to authenticated;
grant select on public.customer_tables to authenticated;

create table if not exists public.customer_reservation_staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.customer_reservation_staff enable row level security;
revoke all on public.customer_reservation_staff from anon, authenticated;

create or replace function public.is_customer_reservation_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.customer_reservation_staff as staff
    where staff.user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_customer_reservation_staff() from public, anon, authenticated;
grant execute on function public.is_customer_reservation_staff() to authenticated;

drop policy if exists "Reservation staff can view customer tables" on public.customer_tables;
create policy "Reservation staff can view customer tables"
  on public.customer_tables
  for select
  to authenticated
  using ((select public.is_customer_reservation_staff()));

drop policy if exists "Reservation staff can view customer reservations" on public.customer_reservations;
create policy "Reservation staff can view customer reservations"
  on public.customer_reservations
  for select
  to authenticated
  using ((select public.is_customer_reservation_staff()));

drop policy if exists "Reservation staff can update customer reservation status" on public.customer_reservations;
create policy "Reservation staff can update customer reservation status"
  on public.customer_reservations
  for update
  to authenticated
  using ((select public.is_customer_reservation_staff()))
  with check ((select public.is_customer_reservation_staff()));

insert into public.customer_tables (table_id, display_name, map_x, map_y)
select
  'T' || lpad(series.table_number::text, 2, '0'),
  'Table ' || lpad(series.table_number::text, 2, '0'),
  20 + mod(series.table_number - 1, 5) * 15,
  18 + floor((series.table_number - 1) / 5.0) * 12
from generate_series(1, 31) as series(table_number)
on conflict (table_id) do nothing;

update public.customer_tables as venue_table
set
  display_name = config.display_name,
  category = config.category,
  capacity = config.capacity,
  unlimited_capacity = config.unlimited_capacity,
  price_min = config.price_min,
  price_max = config.price_max,
  map_x = config.map_x,
  map_y = config.map_y,
  is_active = true
from (values
  ('T01', 'Ultra 1', 'Ultra', 15, false, 150, 150, 24.29, 52.37),
  ('T02', 'Ultra 2', 'Ultra', 15, false, 150, 150, 30.24, 48.47),
  ('T03', 'Ultra 3', 'Ultra', 15, false, 150, 150, 36.90, 52.37),
  ('T04', 'Ultra 4', 'Ultra', 15, false, 150, 150, 30.48, 56.44),
  ('T05', 'Royal 1', 'Royal', 15, false, 100, 110, 50.71, 76.61),
  ('T06', 'Royal 2', 'Royal', 15, false, 100, 110, 50.71, 80.51),
  ('T07', 'Royal 3', 'Royal', 15, false, 100, 110, 50.71, 84.41),
  ('T08', 'Mini Royal 1', 'Mini Royal', 10, false, 100, 110, 50.24, 47.63),
  ('T09', 'Piste 1', 'Piste / Estrade', 12, false, 100, 110, 69.76, 50.17),
  ('T10', 'Piste 2', 'Piste / Estrade', 12, false, 100, 110, 70.00, 54.75),
  ('T11', 'Piste 3', 'Piste / Estrade', 12, false, 100, 110, 70.00, 59.15),
  ('T12', 'Estrade 1', 'Piste / Estrade', 12, false, 100, 110, 77.14, 73.56),
  ('T13', 'Estrade 2', 'Piste / Estrade', 12, false, 100, 110, 72.86, 76.61),
  ('T14', 'Estrade 3', 'Piste / Estrade', 12, false, 100, 110, 68.57, 79.66),
  ('T15', 'VIP 1', 'VIP', 10, false, 70, 70, 7.38, 44.92),
  ('T16', 'VIP 2', 'VIP', 10, false, 70, 70, 7.38, 52.03),
  ('T17', 'VIP 3', 'VIP', 10, false, 70, 70, 7.38, 58.98),
  ('T18', 'VIP 4', 'VIP', 10, false, 70, 70, 7.38, 66.27),
  ('T19', 'Rotonde 1', 'Rotonde', 10, false, 60, 60, 13.81, 77.63),
  ('T20', 'Rotonde 2', 'Rotonde', 10, false, 60, 60, 87.62, 77.80),
  ('T21', 'Rotonde 3', 'Rotonde', 10, false, 60, 60, 17.38, 86.44),
  ('T22', 'Rotonde 4', 'Rotonde', 10, false, 60, 60, 84.29, 86.78),
  ('T23', 'Rotonde 5', 'Rotonde', 10, false, 60, 60, 29.76, 89.32),
  ('T24', 'Rotonde 6', 'Rotonde', 10, false, 60, 60, 72.62, 89.15),
  ('T25', 'Carré 1', 'Carré', null, true, 40, 40, 59.76, 22.03),
  ('T26', 'Carré 2', 'Carré', null, true, 40, 40, 67.38, 21.86),
  ('T27', 'Carré 3', 'Carré', null, true, 40, 40, 54.76, 26.78),
  ('T28', 'Carré 4', 'Carré', null, true, 40, 40, 54.76, 33.22),
  ('T29', 'Carré 5', 'Carré', null, true, 40, 40, 42.38, 97.63),
  ('T30', 'Carré 6', 'Carré', null, true, 40, 40, 50.71, 97.63),
  ('T31', 'Carré 7', 'Carré', null, true, 40, 40, 59.05, 97.63)
) as config(
  table_id, display_name, category, capacity, unlimited_capacity,
  price_min, price_max, map_x, map_y
)
where venue_table.table_id = config.table_id;

drop function if exists public.get_customer_table_availability(date);

create or replace function public.get_customer_table_availability(p_service_date date)
returns table (
  table_id text,
  display_name text,
  category text,
  capacity integer,
  unlimited_capacity boolean,
  price_min numeric,
  price_max numeric,
  map_x numeric,
  map_y numeric,
  occupied_seats integer,
  remaining_seats integer,
  instagram_handles text[]
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_service_date is null
     or p_service_date < current_date
     or extract(isodow from p_service_date) not in (5, 6) then
    raise exception 'INVALID_SERVICE_DATE';
  end if;

  return query
  select
    venue_table.table_id,
    venue_table.display_name,
    venue_table.category,
    venue_table.capacity,
    venue_table.unlimited_capacity,
    venue_table.price_min,
    venue_table.price_max,
    venue_table.map_x,
    venue_table.map_y,
    coalesce(sum(reservation.guests), 0)::integer as occupied_seats,
    case
      when venue_table.unlimited_capacity then null
      else greatest(venue_table.capacity - coalesce(sum(reservation.guests), 0), 0)::integer
    end as remaining_seats,
    coalesce(
      array_agg(reservation.instagram_handle order by reservation.created_at)
        filter (where reservation.id is not null),
      array[]::text[]
    ) as instagram_handles
  from public.customer_tables as venue_table
  left join public.customer_reservations as reservation
    on reservation.table_id = venue_table.table_id
    and reservation.service_date = p_service_date
    and reservation.status in ('pending', 'confirmed')
  where venue_table.is_active
  group by venue_table.table_id
  order by venue_table.table_id;
end;
$$;

create or replace function public.create_customer_reservation(
  p_service_date date,
  p_table_id text,
  p_guests integer,
  p_full_name text,
  p_instagram_handle text,
  p_email text,
  p_phone text,
  p_message text default null
)
returns table (reservation_id uuid, reservation_status text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  table_capacity integer;
  has_unlimited_capacity boolean;
  occupied_seats integer;
  created_reservation_id uuid;
begin
  if p_service_date is null
     or p_service_date < current_date
     or extract(isodow from p_service_date) not in (5, 6) then
    raise exception 'INVALID_SERVICE_DATE';
  end if;
  if p_guests is null or p_guests < 1 then
    raise exception 'INVALID_GUEST_COUNT';
  end if;
  if p_full_name is null or char_length(btrim(p_full_name)) not between 2 and 70 then
    raise exception 'INVALID_NAME';
  end if;
  if p_instagram_handle is null or btrim(p_instagram_handle) !~ '^@?[A-Za-z0-9._]{1,30}$' then
    raise exception 'INVALID_INSTAGRAM_HANDLE';
  end if;
  if p_email is null or char_length(btrim(p_email)) not between 3 and 254 then
    raise exception 'INVALID_EMAIL';
  end if;
  if p_phone is null or char_length(btrim(p_phone)) not between 3 and 30 then
    raise exception 'INVALID_PHONE';
  end if;
  if p_message is not null and char_length(p_message) > 500 then
    raise exception 'INVALID_MESSAGE';
  end if;

  select venue_table.capacity, venue_table.unlimited_capacity
    into table_capacity, has_unlimited_capacity
  from public.customer_tables as venue_table
  where venue_table.table_id = p_table_id
    and venue_table.is_active
  for update;

  if not found then
    raise exception 'TABLE_NOT_AVAILABLE';
  end if;
  if not has_unlimited_capacity and p_guests > table_capacity then
    raise exception 'TABLE_FULL';
  end if;

  select coalesce(sum(reservation.guests), 0)::integer
    into occupied_seats
  from public.customer_reservations as reservation
  where reservation.table_id = p_table_id
    and reservation.service_date = p_service_date
    and reservation.status in ('pending', 'confirmed');

  if not has_unlimited_capacity and occupied_seats + p_guests > table_capacity then
    raise exception 'TABLE_FULL';
  end if;

  insert into public.customer_reservations (
    service_date,
    table_id,
    guests,
    full_name,
    instagram_handle,
    email,
    phone,
    message
  )
  values (
    p_service_date,
    p_table_id,
    p_guests,
    btrim(p_full_name),
    regexp_replace(btrim(p_instagram_handle), '^@', ''),
    btrim(p_email),
    btrim(p_phone),
    nullif(btrim(p_message), '')
  )
  returning id into created_reservation_id;

  return query select created_reservation_id, 'pending'::text;
end;
$$;

revoke all on function public.get_customer_table_availability(date) from public, anon, authenticated;
revoke all on function public.create_customer_reservation(date, text, integer, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.get_customer_table_availability(date) to anon, authenticated;
grant execute on function public.create_customer_reservation(date, text, integer, text, text, text, text, text) to anon, authenticated;

commit;

notify pgrst, 'reload schema';
