-- Ordinary doubles partner requests; existing users, competitions and results are preserved.
CREATE TABLE private.tournament_partners_v01016 (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tournament_id uuid NOT NULL,
 requester uuid NOT NULL,
 recipient uuid NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','rejected','cancelled')),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(requester<>recipient),
 FOREIGN KEY(tournament_id,requester) REFERENCES public.participants(tournament_id,user_id) ON DELETE CASCADE,
 FOREIGN KEY(tournament_id,recipient) REFERENCES public.participants(tournament_id,user_id) ON DELETE CASCADE
);
CREATE INDEX tournament_partners_requester_v01016 ON private.tournament_partners_v01016(tournament_id,requester);
CREATE INDEX tournament_partners_recipient_v01016 ON private.tournament_partners_v01016(tournament_id,recipient);
ALTER TABLE private.tournament_partners_v01016 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.tournament_partners_v01016 FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.tournament_partner_v01016(tid uuid,action text,target uuid DEFAULT NULL,request_id uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t public.tournaments; r private.tournament_partners_v01016; u uuid:=auth.uid(); receiver uuid; msg text; new_status text; actor_name text;
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=u AND deleted_at IS NULL AND (banned_until IS NULL OR banned_until<now())) THEN RAISE EXCEPTION '다시 로그인해 주세요.' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock(916,1);
 SELECT * INTO t FROM public.tournaments WHERE id=tid FOR UPDATE;
 IF t.id IS NULL OR t.status<>'open' OR t.archived_at IS NOT NULL OR t.format<>'doubles' OR EXISTS(SELECT 1 FROM public.sports_categories_v09121 WHERE tournament_id=tid) THEN RAISE EXCEPTION '접수 중인 일반 복식대회에서만 파트너를 변경할 수 있습니다.';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.participants WHERE tournament_id=tid AND user_id=u) THEN RAISE EXCEPTION '먼저 대회에 참가하세요.' USING ERRCODE='42501';END IF;
 SELECT coalesce(display_name,'선수') INTO actor_name FROM public.profiles WHERE id=u;
 IF action='request' THEN
  IF target IS NULL OR target=u OR NOT EXISTS(SELECT 1 FROM public.participants p JOIN auth.users a ON a.id=p.user_id WHERE p.tournament_id=tid AND p.user_id=target AND a.deleted_at IS NULL AND (a.banned_until IS NULL OR a.banned_until<now())) THEN RAISE EXCEPTION '같은 대회에 참가한 다른 선수를 선택하세요.';END IF;
  IF EXISTS(SELECT 1 FROM private.tournament_partners_v01016 WHERE tournament_id=tid AND requester=u AND recipient=target AND status='pending') THEN RETURN;END IF;
  IF EXISTS(SELECT 1 FROM private.tournament_partners_v01016 WHERE tournament_id=tid AND status IN ('pending','accepted') AND (requester IN (u,target) OR recipient IN (u,target))) THEN RAISE EXCEPTION '이미 파트너가 있거나 대기 중인 요청이 있습니다. 새로고침해 주세요.';END IF;
  INSERT INTO private.tournament_partners_v01016(tournament_id,requester,recipient) VALUES(tid,u,target) RETURNING * INTO r;
  receiver:=target;msg:=coalesce(actor_name,'선수')||'님이 복식 파트너를 요청했습니다.';
 ELSE
  SELECT * INTO r FROM private.tournament_partners_v01016 WHERE id=request_id AND tournament_id=tid FOR UPDATE;
  IF r.id IS NULL OR u NOT IN (r.requester,r.recipient) THEN RAISE EXCEPTION '이 요청을 변경할 수 없습니다.' USING ERRCODE='42501';END IF;
  IF action IN ('accept','reject') THEN
   IF r.recipient<>u OR r.status<>'pending' THEN RAISE EXCEPTION '처리할 수 없는 요청입니다. 새로고침해 주세요.';END IF;
   new_status:=CASE WHEN action='accept' THEN 'accepted' ELSE 'rejected' END;
   receiver:=r.requester;msg:=coalesce(actor_name,'선수')||CASE WHEN action='accept' THEN '님이 파트너 요청을 수락했습니다.' ELSE '님이 파트너 요청을 거절했습니다.' END;
  ELSIF action='cancel' THEN
   IF r.status NOT IN ('pending','accepted') OR (r.status='pending' AND r.requester<>u) THEN RAISE EXCEPTION '취소할 수 없는 요청입니다.';END IF;
   new_status:='cancelled';receiver:=CASE WHEN u=r.requester THEN r.recipient ELSE r.requester END;
   msg:=CASE WHEN r.status='accepted' THEN '복식 조 편성이 취소되었습니다.' ELSE '복식 파트너 요청이 취소되었습니다.' END;
  ELSE RAISE EXCEPTION '지원하지 않는 작업입니다.';END IF;
  UPDATE private.tournament_partners_v01016 SET status=new_status,updated_at=now() WHERE id=r.id RETURNING * INTO r;
 END IF;
 INSERT INTO public.push_events_v09101(user_id,event_key,body)
 VALUES(receiver,'partner:'||tid::text||':'||r.id::text||':'||r.status,t.name||' · '||msg) ON CONFLICT DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.tournament_partner_v01016(uuid,text,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tournament_partner_v01016(uuid,text,uuid,uuid) TO authenticated;

-- Departures dissolve requests/teams through the participant foreign keys.
CREATE FUNCTION private.partner_departure_v01016() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r record; other_player uuid;
BEGIN
 FOR r IN SELECT * FROM private.tournament_partners_v01016 WHERE tournament_id=OLD.tournament_id AND status IN ('pending','accepted') AND OLD.user_id IN (requester,recipient) LOOP
  other_player:=CASE WHEN r.requester=OLD.user_id THEN r.recipient ELSE r.requester END;
  INSERT INTO public.push_events_v09101(user_id,event_key,body)
  SELECT other_player,'partner:'||OLD.tournament_id::text||':'||r.id::text||':left',t.name||' · 파트너가 참가를 취소하여 요청 또는 조 편성이 해제되었습니다.' FROM public.tournaments t
  WHERE t.id=OLD.tournament_id AND t.status='open' AND EXISTS(SELECT 1 FROM public.participants WHERE tournament_id=t.id AND user_id=other_player)
  ON CONFLICT DO NOTHING;
 END LOOP;
 RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION private.partner_departure_v01016() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER partner_departure_v01016 BEFORE DELETE ON public.participants FOR EACH ROW EXECUTE FUNCTION private.partner_departure_v01016();

CREATE FUNCTION public.tournament_partner_notes_v01016()
RETURNS TABLE(event_key text,body text,tournament_id uuid) LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT p.event_key,p.body,t.id FROM public.push_events_v09101 p
 JOIN public.tournaments t ON split_part(p.event_key,':',2)=t.id::text
 WHERE p.user_id=auth.uid() AND p.event_key LIKE 'partner:%'
 AND EXISTS(SELECT 1 FROM public.participants WHERE tournament_id=t.id AND user_id=auth.uid())
 ORDER BY p.created_at DESC,p.id DESC LIMIT 200
$$;
REVOKE ALL ON FUNCTION public.tournament_partner_notes_v01016() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tournament_partner_notes_v01016() TO authenticated;

CREATE OR REPLACE FUNCTION public.competition_start_v06(tid uuid, player_order uuid[] DEFAULT NULL::uuid[], seed_players uuid[] DEFAULT '{}'::uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE t public.tournaments; ids uuid[]; ordered uuid[]; entry_ids uuid[]:=array[]::uuid[]; seeded uuid[]:=array[]::uuid[];
 entries jsonb:='[]'; e jsonb; eid uuid; team_name text; i int; j int; g int:=0; gc int; q int; sid uuid; n int;
BEGIN
 PERFORM pg_advisory_xact_lock(916,1);
 SELECT * INTO t FROM public.tournaments WHERE id=tid FOR UPDATE;
 IF auth.uid() IS NULL OR t.owner_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION '운영자만 시작할 수 있습니다.'; END IF;
 IF t.archived_at IS NOT NULL THEN RAISE EXCEPTION '보관된 대회는 시작할 수 없습니다.';END IF;
 IF t.status<>'open' OR EXISTS(SELECT 1 FROM public.matches WHERE tournament_id=tid) THEN RAISE EXCEPTION '이미 시작한 대회입니다.';END IF;
 SELECT array_agg(user_id ORDER BY random()) INTO ids FROM public.participants WHERE tournament_id=tid;
 n:=coalesce(cardinality(ids),0);
 IF n<2 THEN RAISE EXCEPTION '최소 2명이 필요합니다.';END IF;
 IF player_order IS NOT NULL THEN
   IF cardinality(player_order)<>n OR NOT(player_order @> ids AND ids @> player_order) THEN RAISE EXCEPTION '참가자 명단이 바뀌었습니다. 새로고침해 주세요.';END IF;
   ids:=player_order;
 END IF;
 IF t.format='doubles' AND (n<4 OR n%2<>0) THEN RAISE EXCEPTION '복식은 4명 이상의 짝수 인원이 필요합니다.';END IF;
 IF t.format='doubles' THEN
  IF EXISTS(SELECT 1 FROM private.tournament_partners_v01016 WHERE tournament_id=tid AND status='pending') THEN RAISE EXCEPTION '대기 중인 파트너 요청을 먼저 수락, 거절 또는 취소하세요.';END IF;
  IF player_order IS NOT NULL AND EXISTS(SELECT 1 FROM private.tournament_partners_v01016 r WHERE r.tournament_id=tid AND r.status='accepted' AND (array_position(player_order,r.requester)-1)/2<>(array_position(player_order,r.recipient)-1)/2) THEN RAISE EXCEPTION '수락한 파트너는 같은 팀으로 배치하세요.';END IF;
 END IF;
 IF t.format='doubles' AND t.settings->>'pairs'='fixed' AND player_order IS NULL THEN RAISE EXCEPTION '복식조를 먼저 구성해 주세요.';END IF;
 IF t.format='doubles' AND player_order IS NULL THEN
   SELECT coalesce(array_agg(p.user_id ORDER BY p.joined_at,p.user_id),'{}'::uuid[]) INTO ordered FROM public.participants p
   WHERE p.tournament_id=tid AND NOT EXISTS(SELECT 1 FROM private.tournament_partners_v01016 r WHERE r.tournament_id=tid AND r.status='accepted' AND p.user_id IN (r.requester,r.recipient));
   ids:=private.ntrp_doubles_order_v0102(ordered);
   FOR e IN SELECT jsonb_build_array(requester,recipient) FROM private.tournament_partners_v01016 WHERE tournament_id=tid AND status='accepted' ORDER BY created_at,id LOOP
    ids:=ids||ARRAY[(e->>0)::uuid,(e->>1)::uuid];
   END LOOP;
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
END $function$
;
CREATE OR REPLACE FUNCTION public.competition_view(tid uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE t public.tournaments;
BEGIN
 SELECT * INTO t FROM public.tournaments WHERE id=tid;
 IF auth.uid() IS NULL OR t.id IS NULL OR NOT(t.owner_id=auth.uid() OR EXISTS(SELECT 1 FROM public.participants WHERE tournament_id=tid AND user_id=auth.uid())) THEN RAISE EXCEPTION '참가자와 운영자만 볼 수 있습니다.';END IF;
 RETURN jsonb_build_object('me',auth.uid(),'owner',t.owner_id=auth.uid(),'status',t.status,'format',t.format,'formula',t.formula,
 'externalConflicts',private.tc_external_ids_v0916(t.id),'archived',t.archived_at IS NOT NULL,'withdrawn',coalesce(t.settings->'withdrawn','[]'),'winner',t.settings->'competition'->'winner','bracketSize',t.settings->'competition'->'bracketSize','rounds',t.settings->'competition'->'rounds',
 'partnerRequests',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.id,'requester',r.requester,'recipient',r.recipient,'status',r.status) ORDER BY r.created_at,r.id),'[]') FROM private.tournament_partners_v01016 r WHERE r.tournament_id=tid AND r.status IN ('pending','accepted')),
 'entries',private.tc_entries(tid),'standings',private.tc_table(tid),
 'players',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.user_id,'name',coalesce(pr.display_name,'선수')) ORDER BY p.joined_at,p.user_id),'[]') FROM public.participants p LEFT JOIN public.profiles pr ON pr.id=p.user_id WHERE p.tournament_id=tid),
 'matches',(SELECT coalesce(jsonb_agg(m.details||jsonb_build_object('id',m.id,'round',m.round_number,'scheduled',m.scheduled_at,'score',r.score,'by',r.submitted_by) ORDER BY coalesce(m.details->>'stage','league'),m.round_number,coalesce((m.details->>'slot')::int,0),m.id),'[]') FROM public.matches m LEFT JOIN public.results r ON r.match_id=m.id WHERE m.tournament_id=tid));
END $function$
;
