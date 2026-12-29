-- Android devices use the existing push_events_v09101 event stream.
-- Tokens and delivery leases are private; only narrowly scoped RPCs expose operations.
create table private.native_push_devices_v01015 (
 id uuid primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 token text not null unique check(length(token) between 20 and 4096),
 registered_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index on private.native_push_devices_v01015(user_id);
create table private.native_push_deliveries_v01015 (
 event_id bigint not null references public.push_events_v09101(id) on delete cascade,
 device_id uuid not null references private.native_push_devices_v01015(id) on delete cascade,
 status text not null default 'pending' check(status in ('pending','processing','sent','failed')),
 attempts integer not null default 0,
 next_attempt_at timestamptz not null default now(),
 locked_until timestamptz,
 claim_id uuid,
 claim_token text,
 last_error text,
 created_at timestamptz not null default now(),
 primary key(event_id,device_id)
);
create index on private.native_push_deliveries_v01015(status,next_attempt_at);
alter table private.native_push_devices_v01015 enable row level security;
alter table private.native_push_deliveries_v01015 enable row level security;
revoke all on private.native_push_devices_v01015,private.native_push_deliveries_v01015 from public,anon,authenticated;

create function public.push_native_register_v01015(p_device_id uuid,p_token text)
returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or not exists(select 1 from auth.users where id=u and deleted_at is null and (banned_until is null or banned_until<now())) then raise exception 'Login required' using errcode='42501';end if;
 if p_device_id is null or p_token is null or length(p_token) not between 20 and 4096 or p_token ~ '[[:space:][:cntrl:]]' then raise exception 'Invalid device token';end if;
 if (select count(*) from private.native_push_devices_v01015 where user_id=u and id<>p_device_id and token<>p_token)>=20 then raise exception 'Too many registered devices';end if;
 -- Possession of this installation UUID and FCM token permits re-binding on a shared device.
 delete from private.native_push_devices_v01015 where token=p_token and id<>p_device_id;
 insert into private.native_push_devices_v01015 as d(id,user_id,token) values(p_device_id,u,p_token)
 on conflict(id) do update set user_id=excluded.user_id,token=excluded.token,
 registered_at=case when d.user_id<>excluded.user_id or d.token<>excluded.token then now() else d.registered_at end,updated_at=now();
end $$;

create function public.push_native_unregister_v01015(p_device_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Login required' using errcode='42501';end if;
 delete from private.native_push_devices_v01015 where id=p_device_id and user_id=auth.uid();
end $$;

create function public.push_native_test_v01015()
returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or not exists(select 1 from auth.users where id=u and deleted_at is null and (banned_until is null or banned_until<now())) then raise exception 'Login required' using errcode='42501';end if;
 if not exists(select 1 from private.native_push_devices_v01015 where user_id=u) then raise exception 'Enable Android notifications first';end if;
 insert into public.push_events_v09101(user_id,event_key,body)
 values(u,'android-test:'||u::text||':'||date_trunc('minute',now())::text,'Android 테스트 알림입니다.') on conflict do nothing;
end $$;

create function public.push_native_claim_v01015(p_limit integer default 25)
returns table(event_id bigint,device_id uuid,claim_id uuid,token text,recipient_id uuid)
language plpgsql security definer set search_path='' as $$
declare lim integer:=least(50,greatest(1,coalesce(p_limit,25)));
begin
 delete from private.native_push_deliveries_v01015 where created_at<now()-interval '7 days';
 insert into private.native_push_deliveries_v01015(event_id,device_id)
 select e.id,d.id from public.push_events_v09101 e
 join private.native_push_devices_v01015 d on d.user_id=e.user_id
 join auth.users u on u.id=e.user_id
 where u.deleted_at is null and (u.banned_until is null or u.banned_until<now())
 and e.created_at>=d.registered_at and e.created_at>now()-interval '1 day'
 and not exists(select 1 from private.native_push_deliveries_v01015 l where l.event_id=e.id and l.device_id=d.id)
 order by e.id limit lim on conflict do nothing;
 return query
 with candidates as (
  select l.event_id,l.device_id from private.native_push_deliveries_v01015 l
  join public.push_events_v09101 e on e.id=l.event_id
  join private.native_push_devices_v01015 d on d.id=l.device_id and d.user_id=e.user_id
  join auth.users u on u.id=e.user_id
  where u.deleted_at is null and (u.banned_until is null or u.banned_until<now())
   and e.created_at>=d.registered_at and e.created_at>now()-interval '1 day' and l.attempts<5
   and ((l.status='pending' and l.next_attempt_at<=now()) or (l.status='processing' and l.locked_until<now()))
  order by l.event_id limit lim for update of l skip locked
 ), claimed as (
  update private.native_push_deliveries_v01015 l set status='processing',attempts=l.attempts+1,
   claim_id=gen_random_uuid(),locked_until=now()+interval '5 minutes',claim_token=d.token
  from candidates c,private.native_push_devices_v01015 d where l.event_id=c.event_id and l.device_id=c.device_id and d.id=l.device_id
  returning l.event_id,l.device_id,l.claim_id,l.claim_token,d.user_id
 ) select c.event_id,c.device_id,c.claim_id,c.claim_token,c.user_id from claimed c;
end $$;

create function public.push_native_finish_v01015(p_event_id bigint,p_device_id uuid,p_claim_id uuid,p_outcome text,p_error text default null)
returns void language plpgsql security definer set search_path='' as $$
declare l private.native_push_deliveries_v01015;
begin
 if p_outcome not in ('sent','retry','drop','unregistered') or p_outcome is null then raise exception 'Invalid outcome';end if;
 select * into l from private.native_push_deliveries_v01015 where event_id=p_event_id and device_id=p_device_id and claim_id=p_claim_id and status='processing' for update;
 if not found then return;end if;
 if p_outcome='unregistered' then
  delete from private.native_push_devices_v01015 where id=p_device_id and token=l.claim_token;
 end if;
 update private.native_push_deliveries_v01015 set
 status=case when p_outcome='sent' then 'sent' when p_outcome='retry' and attempts<5 then 'pending' else 'failed' end,
 next_attempt_at=now()+make_interval(secs=>least(3600,30*power(2,attempts)::integer)),
 locked_until=null,claim_token=null,last_error=left(p_error,80)
 where event_id=p_event_id and device_id=p_device_id and claim_id=p_claim_id;
end $$;

revoke all on function public.push_native_register_v01015(uuid,text),public.push_native_unregister_v01015(uuid),public.push_native_test_v01015(),public.push_native_claim_v01015(integer),public.push_native_finish_v01015(bigint,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.push_native_register_v01015(uuid,text),public.push_native_unregister_v01015(uuid),public.push_native_test_v01015() to authenticated;
grant execute on function public.push_native_claim_v01015(integer),public.push_native_finish_v01015(bigint,uuid,uuid,text,text) to service_role;
