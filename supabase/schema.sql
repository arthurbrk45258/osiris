begin;

create table if not exists public.customer_tables (
  table_id text primary key check (table_id ~ '^T(0[1-9]|[12][0-9]|30)$'),
  display_name text not null,
  category text check (category in ('Ultra', 'Royal', 'Mini Royal', 'Piste / Estrade', 'VIP', 'Rotonde', 'Carré')),
  capacity integer check (capacity between 1 and 30),
  price_min numeric(8, 2) check (price_min >= 0),
  price_max numeric(8, 2) check (price_max >= price_min),
  map_x numeric(5, 2) not null check (map_x between 0 and 100),
  map_y numeric(5, 2) not null check (map_y between 0 and 100),
  is_active boolean not null default false,
  constraint customer_tables_active_setup_check check (
    not is_active or (
      category is not null and
      capacity is not null and
      price_min is not null and
      price_max is not null
    )
  )
);

create table if not exists public.customer_reservations (
  id uuid primary key default gen_random_uuid(),
  service_date date not null,
  table_id text not null references public.customer_tables(table_id),
  guests integer not null check (guests between 1 and 30),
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
from generate_series(1, 30) as series(table_number)
on conflict (table_id) do nothing;

create or replace function public.get_customer_table_availability(p_service_date date)
returns table (
  table_id text,
  display_name text,
  category text,
  capacity integer,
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
    venue_table.price_min,
    venue_table.price_max,
    venue_table.map_x,
    venue_table.map_y,
    coalesce(sum(reservation.guests), 0)::integer as occupied_seats,
    greatest(venue_table.capacity - coalesce(sum(reservation.guests), 0), 0)::integer as remaining_seats,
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
  occupied_seats integer;
  created_reservation_id uuid;
begin
  if p_service_date is null
     or p_service_date < current_date
     or extract(isodow from p_service_date) not in (5, 6) then
    raise exception 'INVALID_SERVICE_DATE';
  end if;
  if p_guests is null or p_guests < 1 or p_guests > 30 then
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

  select venue_table.capacity
    into table_capacity
  from public.customer_tables as venue_table
  where venue_table.table_id = p_table_id
    and venue_table.is_active
  for update;

  if not found then
    raise exception 'TABLE_NOT_AVAILABLE';
  end if;
  if p_guests > table_capacity then
    raise exception 'TABLE_FULL';
  end if;

  select coalesce(sum(reservation.guests), 0)::integer
    into occupied_seats
  from public.customer_reservations as reservation
  where reservation.table_id = p_table_id
    and reservation.service_date = p_service_date
    and reservation.status in ('pending', 'confirmed');

  if occupied_seats + p_guests > table_capacity then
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
