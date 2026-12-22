import {JSDOM} from 'jsdom';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const scripts=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]).filter(x=>x.trim());
for(const script of scripts)new vm.Script(script);
const dom=new JSDOM(html,{url:'https://test.example',runScripts:'outside-only'}),w=dom.window,d=w.document,$=id=>d.getElementById(id);
w.scrollTo=()=>{};w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
const t=(id,extra={})=>({id,name:id,owner_id:'someone',joined:false,status:'open',visibility:'public',start_date:'2030-01-02',end_date:'2030-01-03',venue:'Roma',address:'Via Roma',format:'singles',formula:'knockout',capacity:8,members:[],settings:{},...extra});
let ordinary=[t('normal-public'),t('normal-private-owner',{visibility:'private',owner_id:'me'}),t('normal-joined',{joined:true,status:'started'}),t('normal-completed',{joined:true,status:'completed'}),t('normal-archived',{owner_id:'me',archived_at:'2030-01-01'}),t('category-hidden',{joined:true,settings:{sportsEvent:'sports-joined'}})];
let events=[t('sports-public'),t('sports-owner',{owner_id:'me'}),t('sports-joined',{status:'scheduled'}),t('sports-private-joined',{visibility:'private'}),t('sports-private-unlocked',{visibility:'private'}),t('sports-completed',{status:'completed'}),t('sports-archived',{owner_id:'me',archived_at:'2030-01-01'}),t('sports-past-stranger',{status:'completed'}),t('sports-started',{status:'started'})];
const mine=['sports-joined','sports-private-joined','sports-completed'];
const categories=[{id:'cat1',event_id:'sports-joined',name:'Morning Singles',format:'singles',formula:'league'},{id:'cat2',event_id:'sports-joined',name:'Mixed Doubles',format:'doubles',formula:'knockout'},{id:'cat3',event_id:'sports-public',name:'Junior Doubles',format:'doubles',formula:'league'}];
let failed=false,identity='me',pending=[];const routes=[];
Object.assign(w,{
 verifyIdentity:async()=>({id:identity}),
 rpc:async name=>{if(failed)throw Error('offline');return structuredClone(name==='visible_tournaments'?ordinary:mine);},
 eventTable:'events',categoryTable:'categories',
 db:{from(table){return {select(){return this;},order:async()=>structuredClone(events),in:async()=>structuredClone(categories)};}},
 eventQuery:async query=>query,
 busy:(button,fn)=>{const p=Promise.resolve().then(fn);pending.push(p);return p;},
 eventDetail:async id=>routes.push(['sports',id]),publicPreview:t=>routes.push(['preview',t.id]),
 inviteJoin:()=>routes.push(['invite','standard']),sportsInviteJoin:()=>routes.push(['invite','sports']),
 statusNames:{open:'모집 중',started:'진행 중',completed:'종료'},sportStates:{open:'참가 모집',scheduled:'일정 확정',started:'진행 중',completed:'종료'},
 activeCompetition:null
});
const loader=html.slice(html.indexOf('async function loadTournaments(user){'),html.indexOf('async function loadNext(){'));
const listing=html.slice(html.indexOf('let activeListScope=false;'),html.indexOf('function publicPreview(t){'));
w.eval(scripts.slice(0,2).join('\n')+'\n'+loader+'\n'+listing+'\nwindow.readLists=()=>({tournaments,sportsEvents});window.normalRoute=t=>{};showCreatedTournament=t=>window.normalRoute(t);');
w.normalRoute=t=>routes.push(['standard',t.id]);
const ids=(scope,query='',filters={})=>Array.from(w.competitionListItems(scope,query,filters),x=>x.id).sort();
const equal=(actual,expected)=>assert.deepEqual(actual,[...expected].sort());
const check=(name,fn)=>{fn();console.log('PASS '+name);};
await w.loadTournaments({id:'me'});
check('home counts each parent once and includes archived history',()=>{assert.equal($('tournamentCount').textContent,'5');assert.equal($('historyCount').textContent,'4');assert(!$('sportsEventButton'));});
check('search combines public active events and tournaments',()=>equal(ids(false),['normal-public','normal-joined','sports-public','sports-owner','sports-joined','sports-started']));
check('my list includes owned and joined private events, excludes unlocked-only',()=>equal(ids(true),['normal-private-owner','normal-joined','sports-owner','sports-joined','sports-private-joined']));
check('history includes completed and archived of both types',()=>equal(ids('history'),['normal-completed','normal-archived','sports-completed','sports-archived']));
check('category tournaments stay available to next-match logic without duplicate list cards',()=>{assert(w.readLists().tournaments.some(t=>t.id==='category-hidden'));assert(!ids(true).includes('category-hidden'));});
check('search matches names, venues, category names and normalized case',()=>{equal(ids(false,'ＲＯＭＡ junior'),['sports-public']);equal(ids(true,'mixed'),['sports-joined']);});
check('combined format and formula filters match the same category',()=>{equal(ids(false,'',{format:'복식',formula:'league'}),['sports-public']);equal(ids(true,'',{format:'단식',formula:'knockout',kind:'sports'}),[]);});
check('type and preparation filters cover both schemas',()=>{equal(ids(false,'',{kind:'standard'}),['normal-public','normal-joined']);equal(ids(true,'',{state:'ready'}),['sports-joined']);equal(ids('history','',{state:'completed',kind:'sports'}),['sports-completed','sports-archived']);});
w.openList(true);await new Promise(r=>setTimeout(r,0));
check('rendered cards have correct type labels and no undefined metadata',()=>{assert.equal(d.querySelectorAll('#tournamentList article').length,5);assert(!$('tournamentList').textContent.includes('undefined'));});
let sportRow=[...d.querySelectorAll('#tournamentList article')].find(x=>x.querySelector('h3').textContent==='sports-joined');sportRow.querySelector('button').click();await Promise.all(pending);pending=[];
let normalRow=[...d.querySelectorAll('#tournamentList article')].find(x=>x.querySelector('h3').textContent==='normal-joined');normalRow.querySelector('button').click();await Promise.all(pending);pending=[];
check('clicks route to the correct details',()=>{assert(routes.some(x=>x[0]==='sports'&&x[1]==='sports-joined'));assert(routes.some(x=>x[0]==='standard'&&x[1]==='normal-joined'));});
$('kindFilter').value='sports';$('kindFilter').dispatchEvent(new w.Event('input'));assert.equal(d.querySelectorAll('#tournamentList article').length,3);
w.openList(false);await new Promise(r=>setTimeout(r,0));$('invitedJoin').click();$('inviteSports').click();w.openInviteChoice();$('inviteStandard').click();
check('private invitation routes remain available for both types',()=>{assert(routes.some(x=>x.join(':')==='invite:sports'));assert(routes.some(x=>x.join(':')==='invite:standard'));});
w.openList(true);await new Promise(r=>setTimeout(r,0));
check('filters precede search and refresh sits beside the results heading',()=>{assert($('kindFilter').compareDocumentPosition($('searchSubmit'))&w.Node.DOCUMENT_POSITION_FOLLOWING);assert($('refreshList').closest('.list-toolbar'));assert.equal($('refreshList').getAttribute('aria-label'),'대회 목록 새로고침');});
$('searchInput').value='sports';$('kindFilter').value='sports';$('kindFilter').dispatchEvent(new w.Event('input'));
const originalLoad=w.loadTournaments;let resolveLoad,loadCalls=0;
w.loadTournaments=()=>{loadCalls++;return new Promise(resolve=>{resolveLoad=resolve;});};
const manual=$('refreshList').onclick({currentTarget:$('refreshList')});await new Promise(r=>setTimeout(r,0));
check('manual refresh exposes loading state and prevents repeat clicks',()=>{assert($('refreshList').disabled);assert($('searchSubmit').disabled);assert.equal($('refreshList').getAttribute('aria-busy'),'true');assert.equal($('refreshLabel').textContent,'업데이트 중');$('refreshList').click();assert.equal(loadCalls,1);});
resolveLoad();await manual;
check('refresh preserves query and filters, restores controls and shows real update time',()=>{assert.equal($('searchInput').value,'sports');assert.equal($('kindFilter').value,'sports');assert(!$('refreshList').disabled);assert(!$('refreshTime').hidden);assert(Number.isFinite(Date.parse($('refreshTime').dateTime)));});
w.loadTournaments=async()=>{throw Error('offline');};const priorRows=$('tournamentList').innerHTML;
await assert.rejects($('refreshList').onclick({currentTarget:$('refreshList')}),/offline/);
check('failed refresh retains results and offers retry',()=>{assert.equal($('tournamentList').innerHTML,priorRows);assert.equal($('refreshStatus').textContent,'업데이트 실패 · 다시 시도하세요.');assert(!$('refreshList').disabled);assert($('refreshTime').hidden);});
w.loadTournaments=originalLoad;
failed=true;await assert.rejects(w.loadTournaments({id:'me'}),/offline/);failed=false;
check('failed refresh preserves both previous collections',()=>assert.equal(w.readLists().sportsEvents.length,9));
identity='other';await assert.rejects(w.loadTournaments({id:'me'}),/로그인/);identity='me';
check('account change rejects stale list response',()=>assert.equal(w.readLists().sportsEvents.length,9));
events=events.map(e=>e.id==='sports-owner'?{...e,status:'completed'}:e);await w.loadTournaments({id:'me'});
check('completion moves event and updates counts',()=>{assert(!ids(true).includes('sports-owner'));assert(ids('history').includes('sports-owner'));assert.equal($('tournamentCount').textContent,'4');assert.equal($('historyCount').textContent,'5');});
events=[];ordinary=[];await w.loadTournaments({id:'me'});w.openList(false);await new Promise(r=>setTimeout(r,0));
check('empty state and zero counts',()=>{assert.equal($('tournamentCount').textContent,'0');assert.equal($('historyCount').textContent,'0');assert($('tournamentList').textContent.includes('조건에 맞는 대회'));});
dom.window.close();
