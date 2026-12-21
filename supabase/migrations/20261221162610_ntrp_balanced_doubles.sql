-- NTRP-balanced doubles; existing pairs and all existing competitions remain untouched.
BEGIN;
-- Internal ordering helper: pair opposite NTRP ranks; randomize equal levels.
-- For an odd pool the middle-ranked player remains last, without a partner.
CREATE OR REPLACE FUNCTION private.ntrp_doubles_order_v0102(player_ids uuid[])
RETURNS uuid[] LANGUAGE plpgsql SET search_path='' AS $function$
DECLARE ranked uuid[]; paired uuid[]:='{}'; n int:=coalesce(cardinality(player_ids),0); i int;
BEGIN
 IF n=0 THEN RETURN paired;END IF;
 IF n<>(SELECT count(DISTINCT id) FROM unnest(player_ids) AS p(id)) THEN
  RAISE EXCEPTION '참가자 명단을 확인하세요. / Elenco giocatori non valido.';
 END IF;
 IF EXISTS(SELECT 1 FROM unnest(player_ids) AS p(id)
   LEFT JOIN public.ntrp_v09128 ntrp ON ntrp.user_id=p.id WHERE ntrp.level IS NULL) THEN
  RAISE EXCEPTION '미진단 선수는 NTRP 자가진단을 먼저 완료하세요. / Prima completa l’NTRP di tutti i giocatori da abbinare.';
 END IF;
 SELECT array_agg(p.id ORDER BY ntrp.level DESC,random()) INTO ranked
 FROM unnest(player_ids) AS p(id) JOIN public.ntrp_v09128 ntrp ON ntrp.user_id=p.id;
 FOR i IN 1..n/2 LOOP paired:=paired||ARRAY[ranked[i],ranked[n+1-i]];END LOOP;
 IF n%2=1 THEN paired:=array_append(paired,ranked[n/2+1]);END IF;
 RETURN paired;
END $function$;
REVOKE ALL ON FUNCTION private.ntrp_doubles_order_v0102(uuid[]) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.sports_entry_v09122(cid uuid, action text, target uuid DEFAULT NULL::uuid, second uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ declare c public.sports_categories_v09121; e public.sports_events_v09121; u uuid:=auth.uid(); a uuid; b uuid; pair_ids uuid[]; pair_index int; BEGIN PERFORM pg_advisory_xact_lock(916,1); perform 1 from public.sports_events_v09121 where id=(select event_id from public.sports_categories_v09121 where id=cid) for update; if exists(select 1 from public.sports_categories_v09121 sc join public.sports_events_v09121 se on se.id=sc.event_id where sc.id=cid and se.status<>'open') then raise exception '참가가 마감되었습니다.';end if; select * into c from public.sports_categories_v09121 where id=cid for update; select * into e from public.sports_events_v09121 where id=c.event_id; if u is null or e.id is null or not private.sports_accessible_v0914(e.id) then raise exception '접근 권한이 없습니다.'; end if; if action='reject' then
 if target is null or not exists(select 1 from public.sports_entries_v09122 where category_id=cid and user_id=target and partner=u and not accepted) then raise exception '이미 처리된 요청입니다. 새로고침하세요.';end if;
 update public.sports_entries_v09122 set partner=null,accepted=false where category_id=cid and user_id=target and partner=u and not accepted;return;end if; if action='join' then if exists(select 1 from public.sports_entries_v09122 where category_id=cid and user_id=u) then return; end if; if (select count(*) from public.sports_entries_v09122 where category_id=cid)>=c.capacity then raise exception '정원이 초과되었습니다.'; end if; insert into public.sports_entries_v09122(category_id,user_id,name) values(cid,u,coalesce((select display_name from public.profiles where id=u),'선수')); return; end if; if action='leave' then update public.sports_entries_v09122 set partner=null,accepted=false where category_id=cid and partner=u; delete from public.sports_entries_v09122 where category_id=cid and user_id=u; return; end if; if c.format<>'doubles' then raise exception '복식만 가능합니다.'; end if; if action='random' then if e.owner_id<>u then raise exception '운영자만 가능합니다.'; end if; SELECT array_agg(se.user_id) INTO pair_ids FROM public.sports_entries_v09122 se
WHERE se.category_id=cid AND se.partner IS NULL
AND NOT EXISTS(SELECT 1 FROM public.sports_entries_v09122 pending WHERE pending.category_id=cid AND pending.partner=se.user_id);
IF coalesce(cardinality(pair_ids),0)<2 THEN RETURN;END IF;
pair_ids:=private.ntrp_doubles_order_v0102(pair_ids);
FOR pair_index IN 1..cardinality(pair_ids)/2 LOOP
 a:=pair_ids[pair_index*2-1];b:=pair_ids[pair_index*2];
 UPDATE public.sports_entries_v09122 SET partner=CASE WHEN user_id=a THEN b ELSE a END,accepted=true WHERE category_id=cid AND user_id IN(a,b);
END LOOP; return; end if; if action='assign' then if e.owner_id<>u then raise exception '운영자만 가능합니다.'; end if; a:=target;b:=second; else a:=u;b:=target; end if; if action='cancel' then update public.sports_entries_v09122 set partner=null,accepted=false where category_id=cid and (user_id=u or partner=u); return; end if; if a is null or b is null or a=b or (select count(*) from public.sports_entries_v09122 where category_id=cid and user_id in(a,b))<>2 then raise exception '참가 선수를 확인하세요.'; end if; if action='accept' then if not exists(select 1 from public.sports_entries_v09122 where category_id=cid and user_id=b and partner=a and accepted=false) then raise exception '요청이 없습니다.'; end if; if exists(select 1 from public.sports_entries_v09122 where category_id=cid and user_id=a and partner is not null) then raise exception '이미 파트너가 있습니다.'; end if; update public.sports_entries_v09122 set partner=case when user_id=a then b else a end,accepted=true where category_id=cid and user_id in(a,b); return; end if; if action not in ('assign','request') then raise exception '잘못된 요청'; end if; if exists(select 1 from public.sports_entries_v09122 where category_id=cid and user_id in(a,b) and partner is not null) then raise exception '이미 파트너가 있습니다.'; end if; update public.sports_entries_v09122 set partner=b,accepted=(action='assign') where category_id=cid and user_id=a; if action='assign' then update public.sports_entries_v09122 set partner=a,accepted=true where category_id=cid and user_id=b; end if; end $function$;

CREATE OR REPLACE FUNCTION public.competition_start_v06(tid uuid, player_order uuid[] DEFAULT NULL::uuid[], seed_players uuid[] DEFAULT '{}'::uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE t public.tournaments; ids uuid[]; ordered uuid[]; entry_ids uuid[]:=array[]::uuid[]; seeded uuid[]:=array[]::uuid[];
 entries jsonb:='[]'; e jsonb; eid uuid; team_name text; i int; j int; g int:=0; gc int; q int; sid uuid; n int;
BEGIN
 SELECT * INTO t FROM public.tournaments WHERE id=tid FOR UPDATE;
 IF auth.uid() IS NULL OR t.owner_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION '운영자만 시작할 수 있습니다.'; END IF;
 IF t.status<>'open' OR EXISTS(SELECT 1 FROM public.matches WHERE tournament_id=tid) THEN RAISE EXCEPTION '이미 시작한 대회입니다.';END IF;
 SELECT array_agg(user_id ORDER BY random()) INTO ids FROM public.participants WHERE tournament_id=tid;
 n:=coalesce(cardinality(ids),0);
 IF n<2 THEN RAISE EXCEPTION '최소 2명이 필요합니다.';END IF;
 IF player_order IS NOT NULL THEN
   IF cardinality(player_order)<>n OR NOT(player_order @> ids AND ids @> player_order) THEN RAISE EXCEPTION '참가자 명단이 바뀌었습니다. 새로고침해 주세요.';END IF;
   ids:=player_order;
 END IF;
 IF t.format='doubles' AND (n<4 OR n%2<>0) THEN RAISE EXCEPTION '복식은 4명 이상의 짝수 인원이 필요합니다.';END IF;
 IF t.format='doubles' AND t.settings->>'pairs'='fixed' AND player_order IS NULL THEN RAISE EXCEPTION '복식조를 먼저 구성해 주세요.';END IF;
 IF t.format='doubles' AND player_order IS NULL THEN
   ids:=private.ntrp_doubles_order_v0102(ids);
 END IF;
 IF seed_players IS NULL THEN seed_players:=array[]::uuid[];END IF;
 IF NOT(ids @> seed_players) OR cardinality(seed_players)<>(SELECT count(DISTINCT x) FROM unnest(seed_players)x) THEN RAISE EXCEPTION '시드를 확인해 주세요.';END IF;
 i:=1;
 WHILE i<=n LOOP
   IF t.format='singles' THEN
     eid:=ids[i];SELECT coalesce(display_name,'선수') INTO team_name FROM public.profiles WHERE id=eid;
     e:=jsonb_build_object('id',eid,'name',coalesce(team_name,'선수'),'players',jsonb_build_array(eid));i:=i+1;
   ELSE
     SELECT string_agg(coalesce(pr.display_name,'선수'),' / ' ORDER BY x.ord) INTO team_name FROM unnest(ARRAY[ids[i],ids[i+1]]) WITH ORDINALITY x(id,ord) LEFT JOIN public.profiles pr ON pr.id=x.id;
     INSERT INTO public.teams(tournament_id,name) VALUES(tid,team_name) RETURNING id INTO eid;
     INSERT INTO public.team_members(team_id,user_id) VALUES(eid,ids[i]),(eid,ids[i+1]);
     e:=jsonb_build_object('id',eid,'name',team_name,'players',jsonb_build_array(ids[i],ids[i+1]));i:=i+2;
   END IF;
   entries:=entries||jsonb_build_array(e);entry_ids:=array_append(entry_ids,eid);
 END LOOP;
 -- Pair balance must not predetermine bracket positions.
 IF t.format='doubles' AND player_order IS NULL THEN
   SELECT array_agg(x.id ORDER BY random()) INTO entry_ids FROM unnest(entry_ids) AS x(id);
 END IF;
 FOREACH sid IN ARRAY seed_players LOOP
   SELECT (x->>'id')::uuid INTO eid FROM jsonb_array_elements(entries)x WHERE x->'players' ? sid::text;
   IF eid=ANY(seeded) THEN RAISE EXCEPTION '같은 복식조는 한 번만 시드로 지정하세요.';END IF;
   seeded:=array_append(seeded,eid);
 END LOOP;
 ordered:=seeded;
 FOREACH eid IN ARRAY entry_ids LOOP IF NOT(eid=ANY(seeded)) THEN ordered:=array_append(ordered,eid);END IF;END LOOP;
 entry_ids:=ordered;n:=cardinality(entry_ids);ordered:=array[]::uuid[];
 IF t.formula='groups' THEN
   gc:=(t.settings->>'groups')::int;q:=(t.settings->>'qualify')::int;
   IF gc IS NULL OR q IS NULL OR gc<2 OR n/gc<2 OR q<1 OR q>=n/gc THEN RAISE EXCEPTION '현재 참가 인원에 맞게 조 수와 진출 인원을 수정해 주세요.';END IF;
 END IF;
 e:='[]';
 FOR i IN 1..n LOOP
   IF t.formula='groups' THEN g:=CASE WHEN ((i-1)/gc)%2=0 THEN (i-1)%gc+1 ELSE gc-(i-1)%gc END;END IF;
   e:=e||(SELECT jsonb_build_array(x||jsonb_build_object('group',g,'seed',CASE WHEN i<=cardinality(seeded) THEN i ELSE NULL END,'draw',i)) FROM jsonb_array_elements(entries)x WHERE x->>'id'=entry_ids[i]::text);
 END LOOP;
 entries:=e;
 UPDATE public.tournaments SET settings=settings||jsonb_build_object('competition',jsonb_build_object('entries',entries,'version',6)),status='started' WHERE id=tid;
 IF t.formula='knockout' THEN PERFORM private.tc_bracket(tid,entry_ids);
 ELSE
   FOR cycle IN 1..CASE WHEN t.formula='league' THEN greatest(1,least(100,coalesce((t.settings->>'leagueRounds')::int,1))) ELSE 1 END LOOP FOR i IN 1..n-1 LOOP FOR j IN i+1..n LOOP
     IF t.formula='league' OR entries->(i-1)->>'group'=entries->(j-1)->>'group' THEN
       INSERT INTO public.matches(tournament_id,round_number,details) VALUES(tid,cycle,jsonb_build_object('a',entry_ids[i],'b',entry_ids[j],
       'stage',CASE WHEN t.formula='league' THEN 'league' ELSE 'group' END,'group',(entries->(i-1)->>'group')::int));
     END IF;
   END LOOP;END LOOP;END LOOP;
 END IF;
END $function$;
NOTIFY pgrst, 'reload schema';
COMMIT;
