-- Run in SQL Editor. All fixtures and push events are rolled back: no real notifications are sent.
BEGIN;
DO $$
DECLARE us uuid[];tid uuid;single_id uuid;other_id uuid;rid uuid;v jsonb;failed boolean;case_row record;ids uuid[];mode text;event_count int;
BEGIN
 SELECT array_agg(id) INTO us FROM (SELECT a.id FROM auth.users a JOIN public.ntrp_v09128 n ON n.user_id=a.id WHERE a.deleted_at IS NULL AND (a.banned_until IS NULL OR a.banned_until<now()) ORDER BY a.id LIMIT 4) q;
 IF cardinality(us)<>4 THEN RAISE EXCEPTION 'Four active users with NTRP required';END IF;
 IF has_function_privilege('anon','public.tournament_partner_v01016(uuid,text,uuid,uuid)','execute') OR has_function_privilege('anon','public.tournament_partner_notes_v01016()','execute') OR has_table_privilege('authenticated','private.tournament_partners_v01016','select') OR has_table_privilege('authenticated','private.tournament_partners_v01016','update') THEN RAISE EXCEPTION 'ACL regression';END IF;
 PERFORM set_config('request.jwt.claim.sub',us[1]::text,true);
 INSERT INTO public.tournaments(owner_id,name,start_date,end_date,venue,address,format,capacity,formula,visibility,settings) VALUES(us[1],'ROLLBACK partner test',current_date,current_date,'test','','doubles',4,'knockout','private','{"pairs":"random","courtMode":"manual"}') RETURNING id INTO tid;
 INSERT INTO public.participants(tournament_id,user_id) SELECT tid,x FROM unnest(us[1:3]) x;
 INSERT INTO public.tournaments(owner_id,name,start_date,end_date,venue,address,format,capacity,formula,visibility) VALUES(us[1],'ROLLBACK singles',current_date,current_date,'test','','singles',4,'league','public') RETURNING id INTO single_id;
 INSERT INTO public.participants(tournament_id,user_id) SELECT single_id,x FROM unnest(us) x;
 FOR case_row IN SELECT * FROM (VALUES
 ('',tid,'request',us[2],NULL::uuid,'다시 로그인'),
 (us[4]::text,tid,'request',us[1],NULL::uuid,'먼저 대회'),
 (us[1]::text,tid,'request',us[1],NULL::uuid,'다른 선수'),
 (us[1]::text,tid,'request',us[4],NULL::uuid,'다른 선수'),
 (us[1]::text,single_id,'request',us[2],NULL::uuid,'일반 복식')) cases(actor,tourney,action,target,request_id,message)
 LOOP
  PERFORM set_config('request.jwt.claim.sub',case_row.actor,true);failed:=false;
  BEGIN PERFORM public.tournament_partner_v01016(case_row.tourney,case_row.action,case_row.target,case_row.request_id);EXCEPTION WHEN OTHERS THEN IF position(case_row.message IN SQLERRM)=0 THEN RAISE;END IF;failed:=true;END;
  IF NOT failed THEN RAISE EXCEPTION 'Invalid action allowed: %',case_row.message;END IF;
 END LOOP;
 PERFORM set_config('request.jwt.claim.sub',us[1]::text,true);
 PERFORM public.tournament_partner_v01016(tid,'request',us[2]);
 PERFORM public.tournament_partner_v01016(tid,'request',us[2]);
 SELECT id INTO rid FROM private.tournament_partners_v01016 WHERE tournament_id=tid;
 IF (SELECT count(*) FROM private.tournament_partners_v01016 WHERE tournament_id=tid)<>1 OR (SELECT count(*) FROM public.push_events_v09101 WHERE event_key='partner:'||tid||':'||rid||':pending' AND user_id=us[2])<>1 THEN RAISE EXCEPTION 'Duplicate requests or missing recipient push';END IF;
 FOR case_row IN SELECT * FROM (VALUES
 (us[3],'request',us[2],NULL::uuid,'이미 파트너'),
 (us[1],'accept',NULL::uuid,rid,'처리할 수 없는'),
 (us[3],'accept',NULL::uuid,rid,'변경할 수 없습니다'),
 (us[2],'cancel',NULL::uuid,rid,'취소할 수 없는')) cases(actor,action,target,request_id,message)
 LOOP
  PERFORM set_config('request.jwt.claim.sub',case_row.actor::text,true);failed:=false;
  BEGIN PERFORM public.tournament_partner_v01016(tid,case_row.action,case_row.target,case_row.request_id);EXCEPTION WHEN OTHERS THEN IF position(case_row.message IN SQLERRM)=0 THEN RAISE;END IF;failed:=true;END;
  IF NOT failed THEN RAISE EXCEPTION 'Unauthorized request change';END IF;
 END LOOP;
 PERFORM set_config('request.jwt.claim.sub',us[2]::text,true);
 v:=public.competition_view(tid);
 IF jsonb_array_length(v->'partnerRequests')<>1 OR NOT EXISTS(SELECT 1 FROM public.tournament_partner_notes_v01016() WHERE tournament_id=tid) THEN RAISE EXCEPTION 'Recipient cannot see request/notification';END IF;
 PERFORM public.tournament_partner_v01016(tid,'reject',NULL,rid);
 IF (SELECT status FROM private.tournament_partners_v01016 WHERE id=rid)<>'rejected' THEN RAISE EXCEPTION 'Reject failed';END IF;
 PERFORM set_config('request.jwt.claim.sub',us[1]::text,true);
 PERFORM public.tournament_partner_v01016(tid,'request',us[2]);
 SELECT id INTO rid FROM private.tournament_partners_v01016 WHERE tournament_id=tid AND status='pending';
 PERFORM public.tournament_partner_v01016(tid,'cancel',NULL,rid);
 PERFORM public.tournament_partner_v01016(tid,'request',us[2]);
 SELECT id INTO rid FROM private.tournament_partners_v01016 WHERE tournament_id=tid AND status='pending';
 PERFORM set_config('request.jwt.claim.sub',us[2]::text,true);
 PERFORM public.tournament_partner_v01016(tid,'accept',NULL,rid);
 IF NOT EXISTS(SELECT 1 FROM public.push_events_v09101 WHERE event_key='partner:'||tid||':'||rid||':accepted' AND user_id=us[1]) THEN RAISE EXCEPTION 'Acceptance notification missing';END IF;
 INSERT INTO public.participants(tournament_id,user_id) VALUES(tid,us[4]);
 PERFORM set_config('request.jwt.claim.sub',us[3]::text,true);
 PERFORM public.tournament_partner_v01016(tid,'request',us[4]);
 PERFORM set_config('request.jwt.claim.sub',us[1]::text,true);failed:=false;
 BEGIN PERFORM public.start_calendar_v09113(tid,NULL,'{}');EXCEPTION WHEN OTHERS THEN IF position('대기 중인 파트너' IN SQLERRM)=0 THEN RAISE;END IF;failed:=true;END;
 IF NOT failed THEN RAISE EXCEPTION 'Started with pending request';END IF;
 PERFORM set_config('request.jwt.claim.sub',us[4]::text,true);
 PERFORM public.tournament_partner_v01016(tid,'reject',NULL,(SELECT id FROM private.tournament_partners_v01016 WHERE tournament_id=tid AND status='pending'));
 PERFORM set_config('request.jwt.claim.sub',us[1]::text,true);failed:=false;
 BEGIN PERFORM public.start_calendar_v09113(tid,ARRAY[us[1],us[3],us[2],us[4]],'{}');EXCEPTION WHEN OTHERS THEN IF position('같은 팀' IN SQLERRM)=0 THEN RAISE;END IF;failed:=true;END;
 IF NOT failed THEN RAISE EXCEPTION 'Manual setup split accepted pair';END IF;
 PERFORM public.start_calendar_v09113(tid,NULL,ARRAY[us[1]]);
 v:=public.competition_view(tid);
 IF v->>'status'<>'started' OR jsonb_array_length(v->'entries')<>2 OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v->'entries') e WHERE e->'players' @> to_jsonb(ARRAY[us[1],us[2]]) AND (e->>'seed')::int=1) THEN RAISE EXCEPTION 'Automatic pairing/seed failed to preserve accepted team';END IF;
 failed:=false;BEGIN PERFORM public.tournament_partner_v01016(tid,'cancel',NULL,rid);EXCEPTION WHEN OTHERS THEN IF position('접수 중인' IN SQLERRM)=0 THEN RAISE;END IF;failed:=true;END;
 IF NOT failed THEN RAISE EXCEPTION 'Pair changed after tournament start';END IF;
 -- A second fixture covers cancellation, participant departure, unrelated request IDs and manual starts.
 INSERT INTO public.tournaments(owner_id,name,start_date,end_date,venue,address,format,capacity,formula,visibility,settings) VALUES(us[1],'ROLLBACK partner lifecycle',current_date,current_date,'test','','doubles',4,'league','public','{"pairs":"fixed","courtMode":"manual"}') RETURNING id INTO other_id;
 INSERT INTO public.participants(tournament_id,user_id) SELECT other_id,x FROM unnest(us) x;
 failed:=false;BEGIN PERFORM public.tournament_partner_v01016(other_id,'accept',NULL,rid);EXCEPTION WHEN insufficient_privilege THEN failed:=true;END;
 IF NOT failed THEN RAISE EXCEPTION 'Cross-tournament request accepted';END IF;
 PERFORM public.tournament_partner_v01016(other_id,'request',us[2]);
 SELECT id INTO rid FROM private.tournament_partners_v01016 WHERE tournament_id=other_id;
 PERFORM set_config('request.jwt.claim.sub',us[2]::text,true);
 PERFORM public.tournament_partner_v01016(other_id,'accept',NULL,rid);
 PERFORM public.tournament_partner_v01016(other_id,'cancel',NULL,rid);
 IF (SELECT status FROM private.tournament_partners_v01016 WHERE id=rid)<>'cancelled' THEN RAISE EXCEPTION 'Accepted pair cannot dissolve';END IF;
 PERFORM public.tournament_partner_v01016(other_id,'request',us[1]);
 PERFORM public.leave_tournament(other_id);
 IF EXISTS(SELECT 1 FROM private.tournament_partners_v01016 WHERE tournament_id=other_id) THEN RAISE EXCEPTION 'Leaving did not clean up pair requests';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.push_events_v09101 WHERE event_key LIKE 'partner:'||other_id||':%:left' AND user_id=us[1]) THEN RAISE EXCEPTION 'Departure notification missing';END IF;
 IF EXISTS(SELECT 1 FROM public.tournament_partner_notes_v01016() WHERE tournament_id=other_id) THEN RAISE EXCEPTION 'Former member can read partner notes';END IF;
 IF public.join_tournament(other_id,'')<>'ok' THEN RAISE EXCEPTION 'Cannot rejoin';END IF;
 PERFORM public.tournament_partner_v01016(other_id,'request',us[1]);
 SELECT id INTO rid FROM private.tournament_partners_v01016 WHERE tournament_id=other_id AND status='pending';
 PERFORM set_config('request.jwt.claim.sub',us[1]::text,true);
 PERFORM public.tournament_partner_v01016(other_id,'accept',NULL,rid);
 PERFORM public.start_calendar_v09113(other_id,us,'{}');
 IF (SELECT count(*) FROM public.matches WHERE tournament_id=other_id)<>1 THEN RAISE EXCEPTION 'Manual league start failed';END IF;
 -- Singles remain unaffected.
 PERFORM public.start_calendar_v09113(single_id,NULL,'{}');
 IF (SELECT count(*) FROM public.matches WHERE tournament_id=single_id)<>6 THEN RAISE EXCEPTION 'Singles regression';END IF;
 SET CONSTRAINTS ALL IMMEDIATE;
END $$;
ROLLBACK;
SELECT 'PASS: partner permissions, request deduplication, accept/reject/cancel, recipient notifications, membership cleanup, pending start guard, preserved pairs and seeds, manual league and singles regression. All fixtures rolled back.' AS result;
