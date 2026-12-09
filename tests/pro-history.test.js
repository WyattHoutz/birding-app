'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const Pro=require(path.join(process.env.BIRDCHASER_WWW || path.join(__dirname,'..','www'),'pro-history.js'));

function row(id,date='2026-12-07',extra={}) {
  return {subId:'S'+id,locId:'L1',isoObsDate:date+' 08:00',userDisplayName:'Sample Observer',...extra};
}
function harness(overrides={}) {
  const cache=new Map(), calls=[];
  return {cache,calls,options:{now:new Date(2026,11,8,12).getTime(),region:'US-WA',days:2,
    current:()=>true,pace:async()=>{},get:async key=>cache.get(key),
    put:async(key,value)=>{cache.set(key,structuredClone(value));return true;},
    fetchDay:async(region,date)=>{calls.push([region,date]);return [row(date.endsWith('07')?1:2,date)];},
    children:async()=>[],progress:async()=>{},...overrides}};
}
test('F1645 cached dated history resumes without refetch and rejects failed or mismatched dates',async()=>{
  let projections=0;
  const h=harness({progress:async()=>{projections++;}});
  await Pro.scan(h.options);
  assert.equal(h.calls.length,2);
  assert.equal(projections,2,'new dates publish progress');
  projections=0;
  const second=await Pro.scan(h.options);
  assert.equal(h.calls.length,2);
  assert.equal(second.days.length,2);
  assert.equal(projections,0,'unchanged cached dates must not each reproject the whole history');
  await assert.rejects(Pro.scan({...h.options,region:'US-OR',fetchDay:async()=>null}),/Unreadable/);
  await assert.rejects(Pro.scan({...h.options,region:'US-OR',fetchDay:async()=>[row(1,'2026-11-01')]}),/date\/identity/);
  assert.equal(h.cache.has('US-OR:2026-12-07'),false);
});
test('F1645 capped parent recovers every child, deduplicates and never certifies a capped child',async()=>{
  const h=harness({days:1,children:async()=>[{code:'US-WA-001'},{code:'US-WA-003'}],
    fetchDay:async(region,date)=> region==='US-WA'
      ? Array.from({length:2000},(_,i)=>row(i,date))
      : [row(region.endsWith('001')?0:2001,date)]});
  const result=await Pro.scan(h.options);
  assert.equal(result.days[0].resolved,true);
  assert.equal(result.days[0].rows.length,2001);
  assert.equal(h.cache.size,3,'both child checkpoints and resolved parent are durable');
  const partial=harness({days:1,children:async()=>[{code:'US-WA-001'}],
    fetchDay:async(region,date)=>Array.from({length:2000},(_,i)=>row(i,date))});
  assert.equal((await Pro.scan(partial.options)).days[0].resolved,false);
});
test('F1645 failed readback and superseded ownership cannot advance covered dates',async()=>{
  const h=harness({put:async()=>false});
  await assert.rejects(Pro.scan(h.options),/could not be saved/);
  let live=true;
  const cancelled=harness({current:()=>live,fetchDay:async(_,date)=>{live=false;return [row(1,date)];}});
  await assert.rejects(Pro.scan(cancelled.options),/superseded/);
  assert.equal(cancelled.cache.size,0);
});
test('F1661 interrupted capped history resumes retained parent and completed children without repeating acquisition',async()=>{
  let live=true,interrupt=true;
  const calls=[];
  const h=harness({days:1,current:()=>live,
    children:async()=>[{code:'US-WA-001'},{code:'US-WA-003'}],
    fetchDay:async(region,date)=>{
      calls.push(region);
      if(region==='US-WA')return Array.from({length:2000},(_,i)=>row(i,date));
      if(region==='US-WA-003' && interrupt)live=false;
      return [row(region==='US-WA-001'?2001:2002,date)];
    }});
  await assert.rejects(Pro.scan(h.options),/superseded/);
  assert.ok(h.cache.has('US-WA:2026-12-07'),'capped parent is durable before child cancellation');
  assert.equal(h.cache.get('US-WA:2026-12-07').resolved,false);
  assert.ok(h.cache.has('US-WA-001:2026-12-07'));
  assert.equal(h.cache.has('US-WA-003:2026-12-07'),false);
  live=true;interrupt=false;
  const result=await Pro.scan(h.options);
  assert.deepEqual(calls,['US-WA','US-WA-001','US-WA-003','US-WA-003']);
  assert.equal(result.days[0].resolved,true);
  assert.equal(result.days[0].rows.length,2002);
  assert.equal(result.calls,1,'coverage advances only after the remaining child readback');
});
test('F1653 shared destinations use full precision sum-of-roots, not selected personal winners or a ten-row cutoff',()=>{
  const places={},birders=Array.from({length:3},(_,i)=>({id:'person'+i,n:'Person '+i,r:i+1,p:[]}));
  for(let i=0;i<15;i++){
    places['L'+i]=['Public patch '+i,0,47,-122];
    birders[0].p.push(['L'+i,9,0,2]);
    birders[1].p.push(['L'+i,4,0,1]);
  }
  places.Lsolo=['Solo patch',0,47,-122];
  birders[0].p.push(['Lsolo',900,0,20]);
  const result=Pro.destinations(birders,places);
  assert.equal(result.length,15);
  assert.ok(result.every(group=>group.score===5&&group.lists===13&&group.members.length===2));
  assert.equal(result.some(group=>group.locId==='Lsolo'),false);
  birders[2].p.push(['L1',1,0,1]);
  assert.equal(Pro.destinations(birders,places)[0].locId,'L1');
});
test('F1651 reconciliation requires discovered exact ID, date, public scope and attributable name',()=>{
  const discovery=[{...row(1),obsDt:'2026-12-07 08:00'}];
  const context={places:new Set(['L1']),dates:new Set(['2026-12-07']),names:new Set(['sample observer'])};
  assert.equal(Pro.reconcile(discovery,[row(1)],context).length,1);
  for(const detail of [row(2),row(1,'2026-12-06'),row(1,undefined,{locId:'L2'}),
    row(1,undefined,{locationPrivate:true}),row(1,undefined,{userDisplayName:'Other Observer'})]){
    assert.equal(Pro.reconcile(discovery,[detail],context).length,0);
  }
});
