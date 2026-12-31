// Lifecycle integration uses the real task service and existing run state writer;
// launch hooks model acknowledgements rather than treating terminal silence as safe.
import { test, expect } from 'bun:test';
import { mkdtempSync,mkdirSync,writeFileSync,readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { taskAction,taskEvent,dispatchReady,taskList,taskView,reconcile,autoRecover,QUIET_MS } from './task-service.ts';
import { readTask,mutateTask,addEvent,boardMark,boardRuns } from './tasks.ts';
import { listResults } from './task-results.ts';
import { setRunState,finishRun } from './state.ts';
function fixture(runner='full') {
 const root=mkdtempSync(join(tmpdir(),'kz-task-life-')),state=join(root,'.kaizen');mkdirSync(state);
 writeFileSync(join(state,'config.yml'),`mode: auto\nrunner: ${runner}\napprovals:\n  review: false\n`);
 let count=0,alive=true;const hooks={launch:()=>({ok:true,pty:`fixture-${++count}`}),alive:()=>alive,stop:()=>{alive=false;return true;}};
 const action=(body:any)=>taskAction(state,body,hooks).task;
 const created=action({op:'create',goal:'Make a community workshop registration website',operationId:'create'});
 const event=(e:any,op=crypto.randomUUID())=>taskEvent(state,created.id,readTask(state,created.id)!.activeRun!,e,op);
 const now=()=>readTask(state,created.id)!;
 const send=(op:string,more:any={})=>action({op,id:created.id,revision:now().revision,operationId:crypto.randomUUID(),...more});
 const ack=()=>event({type:'ack',launchId:now().launch!.id});
 return {root,state,hooks,created,event,now,send,ack,count:()=>count};
}
for(const runner of ['full','lite'])test(`task production gate survives auto/${runner}, questions do not start production, proposal is versioned`,()=>{
 const f=fixture(runner),run=f.now().activeRun!;f.ack();
 expect(setRunState(f.state,run,['stage=build'])).toContain('plan approved');
 expect(finishRun(f.state,run)).toContain('not been approved');
 f.event({type:'question',text:'What date and location should the event use?'});
 const count=f.count();f.send('message',{text:'What is the status?',intent:'question',baseResultId:null});expect(f.count()).toBe(count);
 f.send('message',{text:'November 21, city hall',intent:'change',baseResultId:null});expect(f.count()).toBe(count+1);
 f.ack();f.event({type:'receipt',inputIds:f.now().launch!.inputIds});f.event({type:'proposal',text:'Build an event page and registration form. Check keyboard input; registration storage remains a dependency.'});
 const proposal=f.now().pendingDecision!.id;
 expect(()=>f.send('confirm',{decisionId:'stale'})).toThrow('changed');
 f.send('confirm',{decisionId:proposal});f.ack();
 expect(setRunState(f.state,run,['stage=build'])).toBeNull();
 expect(setRunState(f.state,run,['task_policy=null'])).toContain('frozen');
 expect(readFileSync(join(f.state,'config.yml'),'utf8')).toContain('mode: auto');
 expect(()=>f.send('confirm',{decisionId:proposal})).toThrow('changed');
});
test('ordered changes require an acknowledged safe boundary and never dispatch from quiet or duplicate sends',()=>{
 const f=fixture();f.ack();f.event({type:'proposal',text:'Create the workshop page'});f.send('confirm',{decisionId:f.now().pendingDecision!.id});f.ack();
 f.event({type:'receipt',inputIds:f.now().launch!.inputIds});f.event({type:'work',text:'Building the page'});
 const before=f.count();const body={op:'message',id:f.created.id,revision:f.now().revision,operationId:'remove-phone',text:'Remove phone number',intent:'change',baseResultId:null};
 taskAction(f.state,body,f.hooks);taskAction(f.state,body,f.hooks);
 f.send('message',{text:'Add a map',intent:'change',baseResultId:null});
 expect(f.count()).toBe(before);expect(f.now().inputs.filter(i=>i.state==='queued')).toHaveLength(2);
 dispatchReady(f.state,f.created.id,f.hooks);expect(f.count()).toBe(before);
 f.event({type:'boundary',text:'All file writes stopped; ready for next pass'});dispatchReady(f.state,f.created.id,f.hooks);
 expect(f.count()).toBe(before+1);expect(f.now().launch!.inputIds).toHaveLength(2);
 dispatchReady(f.state,f.created.id,f.hooks);expect(f.count()).toBe(before+1);
});
test('Stop confirms process termination, preserves queued ids and explicit resume reconciles ambiguous work',()=>{
 const f=fixture();f.ack();f.send('message',{text:'Add a map',intent:'change',baseResultId:null});const ids=f.now().inputs.map(i=>i.id);
 f.send('stop');expect(f.now().status).toBe('stopping');
 const stopped=reconcile(f.state,f.now(),f.hooks);expect(stopped.status).toBe('interrupted');expect(stopped.queuePaused).toBe(true);
 f.send('resume');expect(f.now().inputs.map(i=>i.id)).toEqual(ids);expect(f.now().status).toBe('working');
});
test('completed output acceptance and later feedback retain task identity and immutable finished run',()=>{
 const f=fixture();f.ack();f.event({type:'proposal',text:'Build the event site'});f.send('confirm',{decisionId:f.now().pendingDecision!.id});f.ack();f.event({type:'receipt',inputIds:f.now().launch!.inputIds});
 const run=f.now().activeRun!;setRunState(f.state,run,['stage=build']);setRunState(f.state,run,['stage=review']);expect(finishRun(f.state,run)).toBeNull();
 writeFileSync(join(f.root,'event.md'),'# Registration\nA rendered form; no backend verified.');
 const publication={type:'result',title:'Event website',summary:'First result',artifacts:[{path:'event.md'}],limitations:['Registration backend unverified'],settleMs:0};
 f.event(publication,'publication');
 // A crash after manifest publication but before the task pointer write replays
 // to the same result id, preserving one saved version.
 let before=f.now();mutateTask(f.state,before.id,{revision:before.revision,opId:'crash-fixture'},t=>{t.operations=t.operations.filter(op=>op!=='publication');t.currentResult=null;t.status='working';});
 f.event(publication,'publication');expect(listResults(f.state,f.created.id)).toHaveLength(1);
 const result=f.now().currentResult!;expect(taskView(f.state,f.now()).activeRun).toBeNull();f.send('accept',{resultId:result});expect(f.now().status).toBe('accepted');
 const finished=readFileSync(join(f.state,'runs',run,'state.json'),'utf8');f.send('message',{text:'Make the button green',intent:'change',baseResultId:result});
 expect(f.now().runIds).toHaveLength(2);expect(f.now().activeRun).not.toBe(run);expect(f.now().id).toBe(f.created.id);expect(readFileSync(join(f.state,'runs',run,'state.json'),'utf8')).toBe(finished);
 expect(()=>f.send('message',{text:'Remove phone',intent:'change',baseResultId:'wrong'})).toThrow('result changed');
});
test('failed launch retains goal, and stale concurrent mutation does not apply feedback',()=>{
 const f=fixture();const stale=f.now().revision;f.ack();expect(()=>taskAction(f.state,{op:'message',id:f.created.id,revision:stale,operationId:'other-tab',text:'Remove phone',intent:'change',baseResultId:null},f.hooks)).toThrow('another window');
 const task=taskAction(f.state,{op:'create',goal:'Write an invitation',operationId:'failed-launch'}, {...f.hooks,launch:()=>({ok:false,why:'Configured agent unavailable'})}).task;
 expect(task.status).toBe('failed');expect(task.goal).toBe('Write an invitation');expect(task.error).toContain('unavailable');
});

test.skipIf(process.platform==='win32')('HTTP task routes enforce origin, exact proposal, registered states and immutable artifact ids',async()=>{
 const {chmodSync,realpathSync}=await import('node:fs');
 const scratch=realpathSync(mkdtempSync(join(tmpdir(),'kz-task-http-'))),project=join(scratch,'Project'),state=join(project,'.kaizen'),bin=join(scratch,'bin');
 for(const d of [state,bin,join(scratch,'.kaizen'),join(scratch,'.claude')])mkdirSync(d,{recursive:true});
 writeFileSync(join(scratch,'.kaizen','projects'),project+'\n');writeFileSync(join(state,'config.yml'),'agent:\n  default: claude\n  launch: card\napprovals:\n  review: false\n');
 writeFileSync(join(bin,'claude'),'#!/bin/sh\ncat > /dev/null\n');chmodSync(join(bin,'claude'),0o755);
 const socket=Bun.listen({hostname:'127.0.0.1',port:0,socket:{data(){}}}),port=socket.port;socket.stop();
 const child=Bun.spawn([process.execPath,join(import.meta.dir,'install.ts'),'web','--foreground','--no-open','--port',String(port)],{cwd:project,env:{...process.env,HOME:scratch,USERPROFILE:scratch,KAIZEN_HOME:join(scratch,'install'),PATH:bin+':'+process.env.PATH},stdout:'ignore',stderr:'ignore'});
 const base=`http://127.0.0.1:${port}`;
 const post=(body:any,origin=base)=>fetch(base+'/task',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({dir:state,...body})});
 try{
  let ready=false;for(let i=0;i<100;i++){try{if((await fetch(base)).ok){ready=true;break}}catch{}await Bun.sleep(50);}expect(ready).toBe(true);
  expect((await post({op:'create',goal:'Attack',operationId:'attack'},'http://evil.example')).status).toBe(403);
  expect((await post({dir:'/tmp/not-registered/.kaizen',op:'create',goal:'Unknown',operationId:'unknown'})).status).toBe(404);
  const response=await post({op:'create',goal:'Build the workshop page',operationId:'http-create'});expect(response.status).toBe(200);const created:any=await response.json(),id=created.task.id;
  let t=readTask(state,id)!;taskEvent(state,id,t.activeRun!,{type:'ack',launchId:t.launch!.id},'http-ack');
  taskEvent(state,id,t.activeRun!,{type:'proposal',text:'Build the page; backend remains unverified'},'http-proposal');t=readTask(state,id)!;
  expect((await post({op:'confirm',id,revision:t.revision,operationId:'wrong-confirm',decisionId:'wrong'})).status).toBe(409);
  // Approve plan in the run panel is the task's plan approval.
  const decide=await fetch(base+'/decide',{method:'POST',headers:{origin:base,'content-type':'application/json'},body:JSON.stringify({dir:state,id:t.activeRun,awaiting:'approvals.plan'})});expect(decide.status).toBe(200);
  expect(readTask(state,id)!.pendingDecision).toBeNull();expect(readTask(state,id)!.initialConfirmed).toBe(true);
  t=readTask(state,id)!;taskEvent(state,id,t.activeRun!,{type:'ack',launchId:t.launch!.id},'http-ack-build');taskEvent(state,id,t.activeRun!,{type:'receipt',inputIds:t.launch!.inputIds},'http-receipt');
  setRunState(state,t.activeRun!,['stage=build']);setRunState(state,t.activeRun!,['stage=review']);expect(finishRun(state,t.activeRun!)).toBeNull();
  writeFileSync(join(project,'result.md'),'# Saved workshop result');writeFileSync(join(project,'unsafe.html'),'<script>fetch("/task",{method:"POST"})</script>');
  taskEvent(state,id,t.activeRun!,{type:'result',title:'Workshop',summary:'Ready',artifacts:[{path:'result.md'},{path:'unsafe.html'}],settleMs:0},'http-result');
  const doc:any=await(await fetch(base+`/task?dir=${encodeURIComponent(state)}&id=${id}`)).json();expect(doc.results).toHaveLength(1);const artifact=doc.results[0].artifacts[0];
  const saved=await fetch(base+artifact.url,{headers:{range:'bytes=0-6'}});expect(saved.status).toBe(206);expect(await saved.text()).toBe('# Saved');
  const html=await fetch(base+doc.results[0].artifacts[1].url);expect(html.headers.get('content-disposition')).toStartWith('attachment;');expect(html.headers.get('content-type')).toBe('application/octet-stream');
  expect((await fetch(base+artifact.url.replace(artifact.id,'../../etc/passwd'))).status).toBe(404);
  expect((await fetch(base+`/task?id=${id}&dir=${encodeURIComponent('/tmp/nope')}`)).status).toBe(404);
  const current=readTask(state,id)!;expect((await post({op:'accept',id,revision:current.revision,operationId:'http-accept',resultId:current.currentResult})).status).toBe(200);
 }finally{child.kill();await child.exited;}
},20000);
test('a started task is archived or abandoned, never deleted',()=>{
 const f=fixture('lite'),run=f.now().activeRun!;
 expect(()=>f.send('delete')).toThrow();
 f.send('abandon',{why:'test'});
 expect(f.now().archived).toBe(true);
 expect(readFileSync(join(f.state,'runs',run,'state.json'),'utf8')).toContain('abandoned');
});
test('delete removes a draft task that has no run',()=>{
 const root=mkdtempSync(join(tmpdir(),'kz-task-del-')),state=join(root,'.kaizen');mkdirSync(state);
 const hooks={launch:()=>({ok:true,pty:'x'}),alive:()=>false,stop:()=>true};
 const t=taskAction(state,{op:'create',goal:'Throw away',operationId:'c'},hooks).task;
 const d=mutateTask(state,t.id,{revision:t.revision,opId:'clear'},x=>{x.runIds=[];x.activeRun=null;});
 taskAction(state,{op:'delete',id:t.id,revision:d.revision,operationId:'d'},hooks);
 expect(readTask(state,t.id)).toBeNull();
});

// Task flow fixes: every status has a way out, and no refused action leaves a task half-changed.
import { utimesSync,existsSync } from 'node:fs';
import { allowedActions } from './task-service.ts';
function flow(){
 const root=mkdtempSync(join(tmpdir(),'kz-task-flow-')),state=join(root,'.kaizen');mkdirSync(state);
 const live=new Set<string>(),seen:{find?:string;stops:string[]}={stops:[]};let n=0,m=0;
 const hooks:any={launch:()=>{const k=`pty-${++n}`;live.add(k);return{ok:true,pty:k};},alive:(k:string)=>live.has(k),stop:(k:string)=>{seen.stops.push(k);live.delete(k);return true;},find:()=>seen.find};
 const op=()=>`op-${++m}`;
 const act=(t:any,o:string,more:any={})=>taskAction(state,{op:o,id:t.id,revision:t.revision,operationId:op(),...more},hooks).task;
 const ev=(t:any,e:any)=>taskEvent(state,t.id,readTask(state,t.id)!.activeRun!,e,op());
 const get=(t:any)=>readTask(state,t.id)!;
 const started=()=>{let t=act({id:'x',revision:0} as any,'create',{goal:'make a thing'});return ev(t,{type:'ack',launchId:t.launch!.id});};
 const confirmed=()=>{let t=started();t=ev(t,{type:'proposal',text:'plan'});act(t,'confirm',{decisionId:t.pendingDecision!.id});t=get(t);return ev(t,{type:'ack',launchId:t.launch!.id});};
 const art=()=>{const f=join(root,`out-${++m}.md`);writeFileSync(f,'x');const old=new Date(Date.now()-60_000);utimesSync(f,old,old);return [{path:f}];};
 const receipt=(t:any)=>ev(t,{type:'receipt',inputIds:t.inputs.map((i:any)=>i.id),outcome:'applied'});
 const result=(t:any)=>ev(t,{type:'result',title:'r',summary:'s',artifacts:art()});
 const stage=(t:any,s:string)=>{const f=join(state,'runs',t.activeRun,'state.json');writeFileSync(f,JSON.stringify({...JSON.parse(readFileSync(f,'utf8')),stage:s}));};
 const edit=(t:any,fn:(x:any)=>void)=>mutateTask(state,t.id,{revision:get(t).revision,opId:op()},fn);
 return {state,hooks,live,seen,act,ev,get,confirmed,receipt,result,stage,edit,art};
}
test('a refused result does not pause the task; the next good result is acceptable',()=>{
 const f=flow();let t=f.confirmed();
 expect(()=>f.result(t)).toThrow('Acknowledge');
 t=f.get(t);expect(t.status).not.toBe('failed');expect(t.queuePaused).toBe(false);
 t=f.receipt(t);t=f.result(t);f.stage(t,'done');t=f.get(t);
 expect(allowedActions(f.state,t,f.hooks).accept).toBe(true);
 expect(f.act(t,'accept',{resultId:t.currentResult}).status).toBe('accepted');
});
test('reconcile heals a ready task that is still paused with an error',()=>{
 const f=flow();let t=f.confirmed();t=f.receipt(t);t=f.result(t);f.stage(t,'done');
 f.edit(t,x=>{x.queuePaused=true;x.error='old refusal';});
 const healed=reconcile(f.state,f.get(t),f.hooks);
 expect(healed.queuePaused).toBe(false);expect(healed.error).toBeUndefined();expect(healed.status).toBe('ready');
 expect(f.act(healed,'accept',{resultId:healed.currentResult}).status).toBe('accepted');
});
test('a real copy failure still pauses and fails the task, and Retry clears it',()=>{
 const f=flow();let t=f.confirmed();t=f.receipt(t);
 // A file where the results folder goes: the disk write fails the same way on Linux, macOS and
 // Windows (chmod 000 does not stop a copy on Windows, nor macOS's clonefile).
 const blocker=join(f.state,'tasks',t.id,'results');writeFileSync(blocker,'not a folder');
 try{expect(()=>f.ev(t,{type:'result',title:'r',summary:'s',artifacts:f.art()})).toThrow();}finally{require('node:fs').rmSync(blocker,{force:true});}
 t=f.get(t);expect(t.status).toBe('failed');expect(t.queuePaused).toBe(true);expect(t.events.some(e=>e.type==='preservation-failed')).toBe(true);
 expect(allowedActions(f.state,t,f.hooks).resume).toBe(false);expect(allowedActions(f.state,t,f.hooks).stop).toBe(true);
 t=f.act(t,'stop');t=f.act(reconcile(f.state,f.get(t),f.hooks),'resume');expect(t.queuePaused).toBe(false);expect(t.error).toBeUndefined();
});
test('Stop with no board terminal ends in interrupted at once, and Resume starts a new launch',()=>{
 const f=flow();let t=f.confirmed();f.edit(t,x=>{delete x.launch.pty;});t=f.get(t);
 t=f.act(t,'stop');expect(t.status).toBe('interrupted');expect(t.events.some(e=>e.type==='stop-unverified')).toBe(true);
 t=f.act(t,'resume');expect(t.status).toBe('working');expect(t.launch?.pty).toBeTruthy();
});
test('a Stopping task with no terminal heals on the next read and Resume or Abandon work from Stopping',()=>{
 const f=flow();let t=f.confirmed();f.edit(t,x=>{delete x.launch.pty;x.status='stopping';x.queuePaused=true;});
 expect(reconcile(f.state,f.get(t),f.hooks).status).toBe('interrupted');
 const g=flow();let u=g.confirmed();g.edit(u,x=>{x.status='stopping';x.queuePaused=true;});u=g.get(u);g.live.clear();
 // pty known but dead: confirmed by reconcile inside the action, then resume is allowed
 expect(g.act(reconcile(g.state,g.get(u),g.hooks),'resume').status).toBe('working');
 const h=flow();let w=h.confirmed();h.edit(w,x=>{x.status='stopping';x.queuePaused=true;});
 expect(allowedActions(h.state,h.get(w),h.hooks).abandon).toBe(true);
 expect(h.act(h.get(w),'abandon').archived).toBe(true);
});
test('Stop on an adopted run with no launch uses the find hook, otherwise says it may still run',()=>{
 const f=flow();let t=f.confirmed();f.edit(t,x=>{x.launch=null;});f.seen.find='found-1';f.live.add('found-1');
 t=f.act(f.get(t),'stop');expect(f.seen.stops).toContain('found-1');expect(t.status).toBe('stopping');
 expect(reconcile(f.state,f.get(t),f.hooks).status).toBe('interrupted');
});
test('a stopping task whose terminal will not die has the kill sent again by reconcile',()=>{
 const f=flow();let t=f.confirmed();const key=t.launch!.pty!;
 f.edit(t,x=>{x.status='stopping';x.queuePaused=true;});f.hooks.stop=(k:string)=>{f.seen.stops.push(k);return false;};
 expect(reconcile(f.state,f.get(t),f.hooks).status).toBe('stopping');expect(f.seen.stops).toEqual([key]);
 f.live.delete(key);expect(reconcile(f.state,f.get(t),f.hooks).status).toBe('interrupted');
});
test('Abandon from a stale page changes nothing; after a refresh it works',()=>{
 const f=flow();let t=f.confirmed();const stale={...t};t=f.ev(t,{type:'work',text:'building'});
 expect(()=>f.act(stale,'abandon')).toThrow('changed');
 expect(JSON.parse(readFileSync(join(f.state,'runs',t.activeRun!,'state.json'),'utf8')).stage).not.toBe('abandoned');expect(f.live.has(t.launch!.pty!)).toBe(true);
 const done=f.act(f.get(t),'abandon');expect(done.archived).toBe(true);expect(f.live.has(t.launch!.pty!)).toBe(false);
});
test('Abandon on a done run, an abandoned run and a missing run folder counts as success',()=>{
 for(const how of ['done','abandoned','missing']){
  const f=flow();const t=f.confirmed();
  if(how==='missing')require('node:fs').rmSync(join(f.state,'runs',t.activeRun!,'state.json'));else f.stage(t,how);
  const before=how==='missing'?null:readFileSync(join(f.state,'runs',t.activeRun!,'state.json'),'utf8');
  const body={op:'abandon',id:t.id,revision:f.get(t).revision,operationId:'same-op'};
  const r=taskAction(f.state,body,f.hooks).task;expect(r.archived).toBe(true);
  expect(taskAction(f.state,body,f.hooks).task.revision).toBe(r.revision);
  if(before)expect(readFileSync(join(f.state,'runs',t.activeRun!,'state.json'),'utf8')).toBe(before);
 }
});
test('Looks good is not offered while the run is in review, and is once the run is done',()=>{
 const f=flow();let t=f.confirmed();t=f.receipt(t);t=f.result(t);f.stage(t,'review');t=f.get(t);
 const a=allowedActions(f.state,t,f.hooks);expect(a.accept).toBe(false);expect(a.acceptWhy).toContain('reviewing');
 expect(()=>f.act(t,'accept',{resultId:t.currentResult})).toThrow('reviewing');
 f.stage(t,'done');expect(allowedActions(f.state,f.get(t),f.hooks).accept).toBe(true);
 f.stage(t,'abandoned');expect(allowedActions(f.state,f.get(t),f.hooks).accept).toBe(true);
});
test('Delete only before any run; a finished run offers Archive only',()=>{
 const f=flow();let t=f.confirmed();f.stage(t,'done');t=f.get(t);
 const a=allowedActions(f.state,t,f.hooks);expect(a.delete).toBe(false);expect(a.abandon).toBe(false);expect(a.archive).toBe(true);
 expect(()=>f.act(t,'delete')).toThrow('Archive or abandon');
 const n=flow();let d=n.confirmed();n.edit(d,x=>{x.activeRun=null;x.runIds=[];x.launch=null;});expect(allowedActions(n.state,n.get(d),n.hooks).delete).toBe(true);
});
test('Stop twice, after the end, or on a ready task with a finished run changes nothing',()=>{
 const f=flow();let t=f.confirmed();t=f.act(t,'stop');expect(t.status).toBe('stopping');
 const again=f.act(t,'stop');expect(again.revision).toBe(f.get(t).revision);
 const g=flow();let u=g.confirmed();g.live.clear();u=g.act(g.get(u),'stop');expect(u.status).toBe('interrupted');const rev=u.revision;expect(g.act(u,'stop').revision).toBe(rev);
 const h=flow();let w=h.confirmed();w=h.receipt(w);w=h.result(w);h.stage(w,'done');w=h.get(w);expect(h.act(w,'stop').status).toBe('ready');
});
test('a page holding the revision read before reconcile is not stale for Abandon; an older one is, and other ops stay strict',()=>{
 const f=flow();let t=f.confirmed();const page=f.get(t);f.live.clear();
 expect(f.act(page,'abandon').archived).toBe(true);
 const g=flow();let u=g.confirmed();const old={...u};u=g.ev(u,{type:'work',text:'x'});g.live.clear();
 expect(()=>g.act(old,'abandon')).toThrow('changed');
 const h=flow();let w=h.confirmed();const seen=h.get(w);h.live.clear();
 expect(()=>h.act(seen,'resume')).toThrow('changed');
 expect(()=>h.act(seen,'message',{text:'hi',intent:'change',baseResultId:null})).toThrow('changed');
});
test('a ready task whose run is in review and whose agent is dead can Resume to finish the review, then be accepted',()=>{
 const f=flow();let t=f.confirmed();t=f.receipt(t);t=f.result(t);f.stage(t,'review');const key=f.get(t).launch!.pty!;
 expect(allowedActions(f.state,f.get(t),f.hooks).resume).toBe(false);
 f.live.delete(key);let v=f.get(t);const a=allowedActions(f.state,v,f.hooks);
 expect(a.resume).toBe(true);expect(a.accept).toBe(false);
 v=f.act(v,'resume');expect(v.status).toBe('working');expect(v.launch?.pty).not.toBe(key);expect(f.live.has(v.launch!.pty!)).toBe(true);
 // the relaunched agent finishes the review and publishes again; the stored result is kept meanwhile
 expect(v.currentResult).toBe(f.get(t).currentResult);
});
test('a stopping task with a live terminal and a finished run can be abandoned, and reconcile keeps re-sending the kill',()=>{
 const f=flow();let t=f.confirmed();f.stage(t,'done');const key=f.get(t).launch!.pty!;
 f.edit(t,x=>{x.status='stopping';x.queuePaused=true;});f.hooks.stop=(k:string)=>{f.seen.stops.push(k);return false;};
 const v=f.get(t),a=allowedActions(f.state,v,f.hooks);expect(a.abandon).toBe(true);
 reconcile(f.state,v,f.hooks);reconcile(f.state,f.get(t),f.hooks);expect(f.seen.stops).toEqual([key,key]);
 expect(f.act(f.get(t),'abandon').archived).toBe(true);
});
test('the 1-second task pump runs reconcile for stopping tasks',async()=>{
 const src=await Bun.file(new URL('./web.ts',import.meta.url)).text();
 expect(src).toMatch(/const taskPump[\s\S]{0,400}task\.status === "stopping"[\s\S]{0,200}taskService\.reconcile\(dir, task, taskHooks\)/);
});
test('a result that lands while the task is stopping is saved and the stop stands',()=>{
 const f=flow();let t=f.confirmed();t=f.receipt(t);t=f.act(t,'stop');
 t=f.result(t);expect(t.currentResult).toBeTruthy();expect(t.status).toBe('stopping');expect(t.queuePaused).toBe(true);
});
test('a working task whose terminal is still alive is not interrupted by a board restart',()=>{
 const f=flow();const t=f.confirmed();expect(reconcile(f.state,f.get(t),f.hooks).status).toBe('working');
});
test('every status offers a way out and no offered action throws',()=>{
 const statuses=['draft','waiting','working','ready','accepted','stopping','interrupted','failed'];
 for(const status of statuses)for(const run of ['none','live','finished'])for(const paused of [false,true])for(const alive of [true,false]){
  if(run==='none'&&status!=='draft')continue; // a started task always has a run
  const f=flow();let t=f.confirmed();t=f.receipt(t);t=f.result(t);const key=f.get(t).launch!.pty!;
  f.edit(t,x=>{x.status=status;x.queuePaused=paused;if(status==='working')x.safe=false;if(status==='waiting')x.pendingDecision={id:'d',kind:'question',text:'q',run:x.activeRun,iteration:0,result:x.currentResult};if(status==='accepted')x.acceptedResult=x.currentResult;});
  if(run==='none')f.edit(t,x=>{x.activeRun=null;x.runIds=[];x.launch=null;});else f.stage(t,run==='live'?'review':'done');
  if(!alive)f.live.delete(key);
  const v=reconcile(f.state,f.get(t),f.hooks),a=allowedActions(f.state,v,f.hooks);
  // Archive and Delete are not ways out. Draft, waiting and accepted leave by a message (or Start); the rest need a button.
  const button=[a.accept,a.stop,a.resume,a.abandon,a.start].some(Boolean);
  if(!['draft','waiting','accepted'].includes(v.status))expect(button,`${status}/${run}/paused=${paused}/alive=${alive} -> ${v.status}`).toBe(true);
  for(const o of ['stop','resume','accept'] as const)if(a[o]){ try{ f.act(v,o,{resultId:v.currentResult}); }catch(e){ expect(String((e as Error).message)).not.toMatch(/recovery|not allowed/); } }
 }
});
test('ready, resume, agent dies after the run is done without a new result: back to ready with Looks good',()=>{
 const f=flow();let t=f.confirmed();t=f.receipt(t);t=f.result(t);f.stage(t,'review');f.live.clear();
 t=f.act(f.get(t),'resume');expect(t.status).toBe('working');
 f.stage(t,'done');f.live.clear();
 const v=reconcile(f.state,f.get(t),f.hooks);
 expect(v.status).toBe('ready');expect(v.runIds.length).toBe(1);expect(allowedActions(f.state,v,f.hooks).accept).toBe(true);
 expect(f.act(v,'accept',{resultId:v.currentResult}).status).toBe('accepted');
 // an interrupted task in the same position heals too, but one with an unapplied input does not
 const g=flow();let u=g.confirmed();u=g.receipt(u);u=g.result(u);g.stage(u,'done');g.edit(u,x=>{x.status='interrupted';x.queuePaused=true;});g.live.clear();
 expect(reconcile(g.state,g.get(u),g.hooks).status).toBe('ready');
 const h=flow();let w=h.confirmed();w=h.receipt(w);w=h.result(w);h.stage(w,'done');h.edit(w,x=>{x.status='interrupted';x.queuePaused=true;x.inputs.push({id:'q',text:'more',intent:'change',at:1,state:'queued',baseResult:null,baseRun:null});});h.live.clear();
 expect(reconcile(h.state,h.get(w),h.hooks).status).toBe('interrupted');
});
test('the finished-run heal waits while the agent is still alive, then runs once it ends',()=>{
 const f=flow();let t=f.confirmed();t=f.receipt(t);t=f.result(t);f.stage(t,'done');
 f.edit(t,x=>{x.status='working';});const key=f.get(t).launch!.pty!;
 expect(f.hooks.alive(key)).toBe(true);
 const alive=reconcile(f.state,f.get(t),f.hooks);
 expect(alive.status).toBe('working');expect(alive.launch?.pty).toBe(key); // still tracked
 f.live.delete(key);
 expect(reconcile(f.state,f.get(t),f.hooks).status).toBe('ready');
});
test('Stop on a dead agent is a success even when the pump confirmed the stop first',()=>{
 const f=flow();let t=f.confirmed();const key=t.launch!.pty!;
 // the agent dies and the pump confirms the stop right after the action requested it, before the action's own confirm write
 const real=f.hooks.alive;let fired=0;
 f.hooks.alive=(k:string)=>{if(!fired&&f.get(t).status==='stopping'){fired++;f.live.delete(key);reconcile(f.state,f.get(t),f.hooks);}return real(k);};
 const r=f.act(t,'stop');expect(fired).toBe(1);expect(r.status).toBe('interrupted');
 expect(f.act(f.get(t),'stop').status).toBe('interrupted');
});
// Every decision can be given on the task page, in the run panel, or typed to the agent.
test('plan approval and answers typed in the agent terminal settle the task without a second ask',()=>{
 const f=fixture(),run=f.now().activeRun!;f.ack();
 f.event({type:'question',text:'Which date?'});expect(f.now().pendingDecision?.kind).toBe('question');
 f.event({type:'answered',text:'November 21'});expect(f.now().pendingDecision).toBeNull();
 expect(f.now().events.at(-1)!.text).toContain('November 21');
 expect(()=>f.event({type:'answered',text:'again'})).toThrow('Nothing is waiting');
 f.event({type:'proposal',text:'Build the page'});
 f.event({type:'approved'});
 expect(f.now().pendingDecision).toBeNull();expect(f.now().initialConfirmed).toBe(true);
 expect(f.now().inputs.some(i=>i.state==='queued')).toBe(false);
 expect(setRunState(f.state,run,['stage=build'])).toBeNull();
});
test('the run approval accepts the task, and Looks good approves a run waiting on its review',()=>{
 const f=fixture(),run=f.now().activeRun!;f.ack();
 f.event({type:'proposal',text:'Build the page'});f.send('confirm',{decisionId:f.now().pendingDecision!.id});f.ack();
 f.event({type:'receipt',inputIds:f.now().launch!.inputIds});
 writeFileSync(join(f.root,'out.md'),'# Out');f.event({type:'result',title:'Page',summary:'Ready',artifacts:[{path:'out.md'}],settleMs:0});
 setRunState(f.state,run,['stage=review','awaiting=approvals.review']);
 // Looks good on the task page sends the run its Approve.
 const approved:string[]=[];const hooks={...f.hooks,approve:(_s:string,r:string,a:string)=>{approved.push(r+':'+a);return null;}};
 const t=taskAction(f.state,{op:'accept',id:f.created.id,revision:f.now().revision,resultId:f.now().currentResult,operationId:'lg'},hooks).task;
 expect(approved).toEqual([run+':approvals.review']);expect(t.status).toBe('accepted');
 // The other way: a run accepted elsewhere (run panel or kaizen done --user-approved) accepts the task.
 const g=fixture(),run2=g.now().activeRun!;g.ack();
 g.event({type:'proposal',text:'Build'});g.send('confirm',{decisionId:g.now().pendingDecision!.id});g.ack();
 g.event({type:'receipt',inputIds:g.now().launch!.inputIds});
 writeFileSync(join(g.root,'out.md'),'# Out');g.event({type:'result',title:'Page',summary:'Ready',artifacts:[{path:'out.md'}],settleMs:0});
 writeFileSync(join(g.state,'runs',run2,'02-approval.md'),`\naccepted: ${new Date(Date.now()+1000).toISOString()} by user via chat\n`);
 expect(reconcile(g.state,g.now(),g.hooks).status).toBe('accepted');
});
test('an agent that ended mid-work is started again by itself, three times, then left for the user',()=>{
 const f=fixture();f.ack();f.event({type:'proposal',text:'Build the site'});f.send('confirm',{decisionId:f.now().pendingDecision!.id});f.ack();
 let alive=false;const hooks={...f.hooks,alive:()=>alive};
 for(let n=1;n<=3;n++){
  const down=reconcile(f.state,f.now(),hooks);expect(down.status).toBe('interrupted');
  const before=f.count(),up=autoRecover(f.state,down,hooks);
  expect(f.count()).toBe(before+1);expect(up.recoveries).toBe(n);expect(up.status).toBe('working');
  f.ack();
 }
 const down=reconcile(f.state,f.now(),hooks);expect(autoRecover(f.state,down,hooks).status).toBe('interrupted');
});
test('a message to a working agent that has been silent for minutes ends it and starts it again with the message',()=>{
 const f=fixture();f.ack();f.event({type:'proposal',text:'Build the site'});f.send('confirm',{decisionId:f.now().pendingDecision!.id});f.ack();
 let alive=true,idle=10_000;const killed:string[]=[];
 const hooks={...f.hooks,alive:()=>alive,idle:()=>idle,stop:(k:string)=>{killed.push(k);return true;}};
 const send=()=>taskAction(f.state,{op:'message',id:f.created.id,revision:f.now().revision,operationId:crypto.randomUUID(),text:'Add a map',intent:'change',baseResultId:null},hooks).task;
 expect(send().status).toBe('working');expect(killed).toEqual([]);
 idle=6*60_000;const t=send();expect(killed).toHaveLength(1);expect(t.status).toBe('interrupted');
 alive=false;const before=f.count(),up=autoRecover(f.state,reconcile(f.state,f.now(),hooks),hooks);
 expect(f.count()).toBe(before+1);expect(up.inputs.some(i=>i.text==='Add a map'&&i.state==='dispatched')).toBe(true);
});

test('adopting a run waiting on Explore shows its brief as a question, not an interrupted task',()=>{
 const root=mkdtempSync(join(tmpdir(),'kz-adopt-explore-')),state=join(root,'.kaizen'),id='2026-x-explore';mkdirSync(join(state,'runs',id),{recursive:true});
 writeFileSync(join(state,'config.yml'),'mode: auto\n');
 writeFileSync(join(state,'runs',id,'00-request.md'),'Look at my app');writeFileSync(join(state,'runs',id,'00-explore.md'),'# Brief\nfindings');
 writeFileSync(join(state,'runs',id,'state.json'),JSON.stringify({id,stage:'explore',awaiting:'explore',iteration:0,track:'code',updated:new Date().toISOString()}));
 const hooks={launch:()=>({ok:true,pty:'p'}),alive:()=>false,stop:()=>true};
 const t=taskAction(state,{op:'adopt',legacy:{kind:'run',id},operationId:'a1'},hooks).task;
 expect(t.status).toBe('waiting');expect(t.pendingDecision?.kind).toBe('question');expect(t.pendingDecision?.details).toContain('findings');
});
// A run left at review with nothing awaited: Looks good stays hidden while the agent prints, and comes back once it is
// quiet two minutes or gone, as the run's review approval (2026-11-16-ux-walkthrough).
test('a run left at review with nothing awaited gets Looks good back once its agent is quiet or gone',()=>{
 const f=fixture(),run=f.now().activeRun!;f.ack();
 f.event({type:'proposal',text:'Build the page'});f.send('confirm',{decisionId:f.now().pendingDecision!.id});f.ack();
 f.event({type:'receipt',inputIds:f.now().launch!.inputIds});
 writeFileSync(join(f.root,'out.md'),'# Out');f.event({type:'result',title:'Page',summary:'Ready',artifacts:[{path:'out.md'}],settleMs:0});
 setRunState(f.state,run,['stage=review','awaiting=null']);
 let idle=5_000,alive=true;const approved:string[]=[];
 const hooks:any={...f.hooks,alive:()=>alive,idle:()=>idle,approve:(_s:string,r:string,a:string)=>{approved.push(r+':'+a);return null;}};
 // (a) the agent is still printing: the review is running
 let a=allowedActions(f.state,f.now(),hooks);
 expect(a.accept).toBe(false);expect(a.acceptWhy).toBe('The workflow is still reviewing this result. Looks good appears once the agent has been quiet for two minutes.');
 expect(()=>taskAction(f.state,{op:'accept',id:f.created.id,revision:f.now().revision,resultId:f.now().currentResult,operationId:'early'},hooks)).toThrow('still reviewing');
 // (b) quiet for two minutes: Looks good is back and sends the run its review approval
 idle=QUIET_MS;a=allowedActions(f.state,f.now(),hooks);
 expect(a.accept).toBe(true);expect(a.acceptWhy).toBeUndefined();
 // without a way to reach the agent it stays hidden
 expect(allowedActions(f.state,f.now(),{...hooks,approve:undefined}).accept).toBe(false);
 // (c) the agent is gone: Looks good too, however short the quiet
 idle=0;alive=false;expect(allowedActions(f.state,f.now(),hooks).accept).toBe(true);
 const t=taskAction(f.state,{op:'accept',id:f.created.id,revision:f.now().revision,resultId:f.now().currentResult,operationId:'lg'},hooks).task;
 expect(approved).toEqual([run+':approvals.review']);expect(t.status).toBe('accepted');
});
// Allow / Deny on the task page type the agent's first option or Esc into its terminal, and only while it is really asking.
test('the page answers an agent waiting on a permission prompt, and refuses when it is not waiting',()=>{
 const f=flow();let t=f.confirmed();const key=f.get(t).launch!.pty!;
 const typed:[string,boolean][]=[];f.hooks.answer=(k:string,yes:boolean)=>typed.push([k,yes]);
 f.hooks.asking=()=>false;
 expect(()=>f.act(t,'prompt',{answer:'yes'})).toThrow('not waiting');expect(typed).toEqual([]);
 f.hooks.asking=()=>true;
 f.act(f.get(t),'prompt',{answer:'yes'});f.act(f.get(t),'prompt',{answer:'no'});
 expect(typed).toEqual([[key,true],[key,false]]);
 // anything but yes is a Deny
 f.act(f.get(t),'prompt',{answer:'maybe'});expect(typed.at(-1)).toEqual([key,false]);
});
test('a task names its agents: one per tool across its runs, and a message carries its run\'s agent',()=>{
 const f=flow();let t=f.confirmed();
 const sf=join(f.state,'runs',t.activeRun!,'state.json');
 writeFileSync(sf,JSON.stringify({...JSON.parse(readFileSync(sf,'utf8')),agent:'codex'}));
 t=f.ev(t,{type:'reply',text:'hello'});
 expect(f.get(t).events.at(-1)).toMatchObject({role:'assistant',type:'reply',agent:'codex'});
 expect(f.get(t).events.find(e=>e.role==='user')?.agent).toBeUndefined();
 expect(taskView(f.state,f.get(t),f.hooks).agents).toEqual([{agent:'codex',name:'Codex',state:'working',current:true}]);
 // An earlier run by another tool comes first and is done; a stopped live agent says so.
 mkdirSync(join(f.state,'runs','older'),{recursive:true});writeFileSync(join(f.state,'runs','older','state.json'),JSON.stringify({id:'older',agent:'claude',stage:'done'}));
 f.edit(t,x=>{x.runIds.unshift('older');});f.live.clear();
 expect(taskView(f.state,f.get(t),f.hooks).agents).toEqual([
  {agent:'claude',name:'Claude',state:'done',current:false},{agent:'codex',name:'Codex',state:'stopped',current:true}]);
 // No run, no agents.
 f.edit(t,x=>{x.runIds=[];x.activeRun=null;});
 expect(taskView(f.state,f.get(t),f.hooks).agents).toEqual([]);
});
// What the Tasks page lists from before Tasks existed, and what opening, starting and closing those rows may touch.
// The retiring rule reads every known project's requests: stamps of now and odd words keep this machine's own out.
const NOW=Date.now(),at=(n:number)=>NOW+n;
function old(){
 const root=mkdtempSync(join(tmpdir(),'kz-old-')),state=join(root,'.kaizen');mkdirSync(state,{recursive:true});
 const run=(id:string,s:any,request=`# Request\n\n${id} words`)=>{mkdirSync(join(state,'runs',id),{recursive:true});writeFileSync(join(state,'runs',id,'00-request.md'),request);writeFileSync(join(state,'runs',id,'state.json'),JSON.stringify({id,iteration:0,track:'code',awaiting:null,...s}));};
 const inbox=(...l:string[])=>writeFileSync(join(state,'inbox.md'),l.join('\n')+'\n'),read=()=>readFileSync(join(state,'inbox.md'),'utf8');
 const launched:string[]=[];
 const hooks:any={launch:(_s:string,r:string)=>{launched.push(r);return {ok:true,pty:'p'};},alive:()=>false,stop:()=>true};
 const act=(op:string,body:any={})=>taskAction(state,{op,operationId:crypto.randomUUID(),...body},hooks).task;
 const list=()=>taskList([state],hooks) as any[],row=(title:string)=>list().find(t=>t.title.startsWith(title));
 return {state,run,inbox,read,hooks,act,list,row,launched};
}
test('old runs are listed as the Board has them: archived hidden, abandoned is over, titles are the request',()=>{
 const f=old();
 f.run('2026-01-01-done',{stage:'done'});f.run('2026-01-02-gone',{stage:'done'});
 f.run('2026-01-03-quit',{stage:'abandoned',awaiting:'approvals.plan'});
 f.run('2026-01-04-plan',{stage:'plan',awaiting:'approvals.plan'});
 f.run('2026-01-05-note',{stage:'build'},'# Request\n\n(Over one long session.)\n\nMake the page faster');
 writeFileSync(join(f.state,'archive.md'),'# Archive\n\n- 2026-01-02-gone\n');
 const by=Object.fromEntries(f.list().map(t=>[t.runIds[0],t]));
 expect(Object.keys(by)).not.toContain('2026-01-02-gone');
 expect(by['2026-01-01-done'].attention).toMatchObject({category:'completed',reason:'Done'});
 expect(by['2026-01-03-quit'].attention).toMatchObject({category:'completed',reason:'Abandoned',abandoned:true});
 expect(by['2026-01-04-plan'].runs).toEqual(['2026-01-04-plan']);
 expect(by['2026-01-04-plan'].attention.category).toBe('needs-you');
 expect(by['2026-01-05-note'].title).toBe('Make the page faster');expect(by['2026-01-05-note'].attention.reason).toBe('Building');
});
test('a finished old run stays finished when it becomes a task, and one an older version reopened heals',()=>{
 const f=old();f.run('2026-01-01-done',{stage:'done'});f.run('2026-01-03-quit',{stage:'abandoned'});
 let t=f.act('adopt',{legacy:{kind:'run',id:'2026-01-01-done'}});
 expect(t.status).toBe('accepted');expect(taskView(f.state,t,f.hooks).attention.category).toBe('completed');
 mutateTask(f.state,t.id,{revision:t.revision,opId:'old-bug'},x=>{x.status='interrupted';x.error='This earlier run has no typed result.';});
 expect(f.list().find(x=>x.id===t.id).attention.category).toBe('completed');expect(readTask(f.state,t.id)!.status).toBe('accepted');
 t=f.act('adopt',{legacy:{kind:'run',id:'2026-01-03-quit'}});
 expect(taskView(f.state,t,f.hooks).attention).toMatchObject({category:'completed',abandoned:true});
});
test('an inbox line keeps its identity when lines above it go, and is not started rather than needs you',()=>{
 const f=old();f.inbox(`- open: zqfirst <!-- added:${at(1)} -->`,`- open: zqsecond <!-- added:${at(2)} -->`);
 expect(f.row('zqsecond').attention.category).toBe('not-started');
 const id=f.row('zqsecond').id,t=f.act('adopt',{legacy:f.row('zqsecond').legacy});
 f.inbox(`- open: zqsecond <!-- added:${at(2)} -->`,`- open: zqthird <!-- added:${at(3)} -->`);
 expect(f.list().map(x=>x.title).sort()).toEqual(['zqsecond','zqthird']);expect(f.row('zqsecond').id).toBe(t.id);expect(f.row('zqthird').id).not.toBe(id);
 // closed or started on the Board: the untouched copy goes too
 f.inbox(`- done: zqsecond <!-- added:${at(2)} -->`);expect(f.list()).toEqual([]);
 f.inbox(`- open: zqsecond <!-- added:${at(2)} -->`);f.run('2026-01-09-zqsecond',{stage:'build'},'/kaizen zqsecond');
 expect(f.list().map(x=>x.runIds)).toEqual([['2026-01-09-zqsecond']]);
});
test('two lines with the zqsame words and stamp are two tasks, and each is closed on its own',()=>{
 const f=old();f.inbox(`- open: zqsame <!-- added:${at(5)} -->`,`- open: zqsame <!-- added:${at(5)} -->`,`- open: zqsame <!-- added:${at(6)} -->`);
 expect(f.list()).toHaveLength(3);
 const later=f.list().find(t=>t.legacy.added===at(6)),t=f.act('adopt',{legacy:later.legacy});
 expect(f.list()).toHaveLength(3);
 f.act('delete',{id:t.id,revision:t.revision});
 expect(f.read()).not.toContain(`added:${at(6)}`);expect(f.read().match(new RegExp('added:'+at(5),'g'))).toHaveLength(2);expect(f.list()).toHaveLength(2);
 const one=f.act('adopt',{legacy:f.list()[0].legacy});f.act('archive',{id:one.id,revision:one.revision});
 expect(f.list()).toHaveLength(1);expect(f.read().match(/- open: zqsame/g)).toHaveLength(1);
});
test('closing a task typed in Tasks leaves an inbox line with the zqsame words alone',()=>{
 const f=old();f.inbox(`- open: zqsame words <!-- added:${at(5)} -->`);
 const t=f.act('create',{goal:'zqsame words'}),d=mutateTask(f.state,t.id,{revision:t.revision,opId:'clear'},x=>{x.runIds=[];x.activeRun=null;});
 f.act('delete',{id:t.id,revision:d.revision});expect(f.read()).toContain('- open: zqsame words');
});
test('starting an inbox task gives its run the notes, the latest ones, also for a task an older version saved without them',()=>{
 const f=old();f.inbox(`- open: Zqbuild it <!-- added:${at(7)} -->`,'  the old note');
 let t=f.act('adopt',{legacy:f.row('Zqbuild it').legacy});
 t=mutateTask(f.state,t.id,{revision:t.revision,opId:'as-before'},x=>{x.goal='Zqbuild it';x.legacyKey=`inbox:${at(7)}:0`;delete x.inbox;});
 f.inbox(`- open: Zqbuild it <!-- added:${at(7)} -->`,'  See the plan','  Blocked on nothing');
 t=f.act('start',{id:t.id,revision:t.revision});
 expect(f.launched).toHaveLength(1);
 const request=readFileSync(join(f.state,'runs',t.activeRun!,'00-request.md'),'utf8');
 expect(request).toStartWith('Zqbuild it\n\nSee the plan\nBlocked on nothing');
 expect(f.list()).toHaveLength(1);
});
test('mark done closes the line without a run, and opens again',()=>{
 const f=old();f.inbox(`- open: Zqdid it by hand <!-- added:${at(8)} -->`,'  a note');
 let t=f.act('adopt',{legacy:f.row('Zqdid it').legacy});expect(allowedActions(f.state,t,f.hooks)).toMatchObject({done:true,reopen:false});
 t=f.act('done',{id:t.id,revision:t.revision});
 expect(f.read()).toContain('- done: Zqdid it by hand');expect(f.row('Zqdid it').attention).toMatchObject({category:'completed',reason:'Marked done'});
 t=f.act('reopen',{id:t.id,revision:t.revision});
 expect(f.read()).toContain(`- open: Zqdid it by hand <!-- added:${at(8)} -->\n  a note`);expect(f.row('Zqdid it').attention.category).toBe('not-started');
 const run=f.act('start',{id:t.id,revision:t.revision});expect(allowedActions(f.state,run,f.hooks)).toMatchObject({done:false,reopen:false});
});
test('a task saved for later starts nothing, can be reworded until it starts, and starts as picked',()=>{
 const f=fixture();const picks:any[]=[];const hooks={...f.hooks,launch:(s:string,run:string,text:string,task:any,pick?:any)=>{picks.push(pick);return f.hooks.launch(s,run,text,task);}};
 let t=taskAction(f.state,{op:'create',goal:'Tidy the header',start:false,operationId:'later'},hooks).task;expect(t.asks).toBeUndefined();
 expect([t.status,t.runIds.length,picks.length]).toEqual(['draft',0,0]);
 t=taskAction(f.state,{op:'edit',id:t.id,revision:t.revision,goal:'Tidy the footer\nand its links',operationId:'words'},hooks).task;
 expect([t.title,t.goal]).toEqual(['Tidy the footer','Tidy the footer\nand its links']);
 t=taskAction(f.state,{op:'start',id:t.id,revision:t.revision,pick:{kind:'lite',yolo:false,asks:true},operationId:'go'},hooks).task;
 expect(picks).toEqual([{kind:'lite',yolo:false,asks:true}]);
 expect(readTask(f.state,t.id)!.asks).toBe(true);
 expect(()=>taskAction(f.state,{op:'edit',id:t.id,revision:t.revision,goal:'Other',operationId:'late'},hooks)).toThrow('already started');
});
// A message added before planning, planned from, and never receipted by the agent.
const planned=()=>{const f=fixture();f.ack();f.send('message',{text:'Also cover item 8',baseResultId:null});f.event({type:'boundary'});dispatchReady(f.state,f.created.id,f.hooks);f.ack();return f;};
test('a plan published without a receipt settles the message it was planned from, and the approval starts one launch',()=>{
 const f=planned();expect(f.now().inputs.map(i=>i.state)).toEqual(['dispatched']);
 f.send('message',{text:'Sent while it plans',baseResultId:null});
 f.event({type:'proposal',text:'Build all 8'});
 // The message the agent has not seen stays queued.
 expect(f.now().inputs.map(i=>i.state)).toEqual(['applied','queued']);
 const before=f.count();f.send('confirm',{decisionId:f.now().pendingDecision!.id});
 expect(f.count()).toBe(before+1);
 expect(f.now().inputs.map(i=>i.state)).toEqual(['applied','dispatched','dispatched']);expect(f.now().status).toBe('working');
 // A late receipt for the settled message is fine.
 f.ack();f.event({type:'receipt',inputIds:f.now().inputs.map(i=>i.id),outcome:'applied'});
 expect(f.now().inputs.every(i=>i.state==='applied')).toBe(true);
});
test('a task already stuck with its approval behind an old message starts on the next pass, and so does an answer to a question',()=>{
 const f=planned();f.event({type:'proposal',text:'Build all 8'});
 // As an older version left it: approved and queued, the old message still dispatched.
 mutateTask(f.state,f.created.id,{revision:f.now().revision,opId:'old-shape'},t=>{t.pendingDecision=null;t.safe=true;t.status='draft';t.inputs[0]!.state='dispatched';t.inputs.push({...t.inputs[0]!,id:'x:continue',intent:'answer',text:'The current plan is approved.',state:'queued',at:Date.now()-600_000});});
 const before=f.count();const up=dispatchReady(f.state,f.created.id,f.hooks);
 expect(f.count()).toBe(before+1);expect(up.launch!.inputIds).toEqual([up.inputs[0]!.id,'x:continue']);
 const g=planned();g.event({type:'question',text:'Which date?'});const n=g.count();
 g.send('message',{text:'November 21',baseResultId:null});expect(g.count()).toBe(n+1);expect(g.now().launch!.inputIds).toHaveLength(2);
});
test('a retry with nothing to send leaves the task file as it is',()=>{
 const f=planned();f.event({type:'receipt',inputIds:f.now().launch!.inputIds});f.event({type:'boundary'});
 const file=join(f.state,'tasks',f.created.id,'task.json'),was=readFileSync(file,'utf8');
 for(let i=0;i<50;i++)dispatchReady(f.state,f.created.id,f.hooks);
 expect(readFileSync(file,'utf8')).toBe(was);
});
test('an approval that cannot be sent says so under Needs you, and Resume sends it',()=>{
 const f=fixture();f.ack();f.event({type:'proposal',text:'Build it'});
 mutateTask(f.state,f.created.id,{revision:f.now().revision,opId:'blocked'},t=>{t.pendingDecision=null;t.safe=true;t.status='draft';t.launch!.phase='started';t.inputs.push({id:'x:continue',intent:'answer',text:'The current plan is approved.',state:'queued',at:Date.now(),baseResult:null,baseRun:t.activeRun});});
 const gone={...f.hooks,alive:()=>false};
 mutateTask(f.state,f.created.id,{revision:f.now().revision,opId:'pty'},t=>{t.launch!.phase='interrupted';});
 // Fresh: it may still go out.
 expect(reconcile(f.state,f.now(),gone).status).toBe('draft');
 mutateTask(f.state,f.created.id,{revision:f.now().revision,opId:'age'},t=>{t.inputs.at(-1)!.at-=61_000;});
 const stuck=reconcile(f.state,f.now(),gone),view=taskView(f.state,stuck,gone);
 expect(view.attention).toMatchObject({category:'needs-you'});expect(view.attention.reason).toContain('Your approval was saved');expect(view.actions.resume).toBe(true);
 expect(autoRecover(f.state,stuck,gone).status).toBe('interrupted');
 const before=f.count();taskAction(f.state,{op:'resume',id:f.created.id,revision:f.now().revision,operationId:'again'},gone);
 expect(f.count()).toBe(before+1);expect(f.now().launch!.inputIds).toEqual(['x:continue']);
});
test('a second board leaves the first one\'s task alone while that board runs, and takes over once it is gone',async()=>{
 const f=fixture();f.ack();
 const other=Bun.spawn([process.execPath,'-e','setInterval(()=>{},1000)'],{stdout:'ignore',stderr:'ignore'});
 try{
  // The launch belongs to the other process; this one sees no terminal for it.
  mutateTask(f.state,f.created.id,{revision:f.now().revision,opId:'theirs'},t=>{t.launch!.board=boardMark(other.pid);});
  const here={...f.hooks,alive:()=>false},was=f.now().revision,before=f.count();
  expect(reconcile(f.state,f.now(),here).status).toBe('working');expect(autoRecover(f.state,f.now(),here).revision).toBe(was);
  expect(taskView(f.state,f.now(),here)).toMatchObject({agentAlive:true,actions:{resume:false,stop:true}});
  // A decision given here is saved, and its own board sends it.
  f.event({type:'proposal',text:'Build it'});taskAction(f.state,{op:'confirm',id:f.created.id,revision:f.now().revision,operationId:'yes',decisionId:f.now().pendingDecision!.id},here);
  expect(f.count()).toBe(before);expect(f.now().inputs.at(-1)!.state).toBe('queued');
  // Stop waits for that board to end its agent.
  taskAction(f.state,{op:'stop',id:f.created.id,revision:f.now().revision,operationId:'halt'},here);
  expect(reconcile(f.state,f.now(),here).status).toBe('stopping');
  other.kill();await other.exited;
  expect(reconcile(f.state,f.now(),here).status).toBe('interrupted');
  // The number again in use by another process is not that board.
  expect(boardRuns({...boardMark(process.pid),start:'another start'})).toBe(false);expect(boardRuns(boardMark(process.pid))).toBe(true);
 }finally{other.kill();}
});
test('a task marked as ended while its agent is alive goes back to work, and is noticed again when it really ends',()=>{
 const f=fixture();f.ack();
 expect(reconcile(f.state,f.now(),{...f.hooks,alive:()=>false}).status).toBe('interrupted');
 const back=reconcile(f.state,f.now(),f.hooks);expect(back).toMatchObject({status:'working',queuePaused:false});expect(back.error).toBeUndefined();
 expect(reconcile(f.state,f.now(),{...f.hooks,alive:()=>false}).status).toBe('interrupted');
});
// ---- the way a task goes: started anywhere, ended after any step
const later=()=>{const f=fixture();const t=taskAction(f.state,{op:'create',goal:'A drawing app',start:false,suggest:'concept',operationId:'later'},f.hooks).task;
 const texts:string[]=[],hooks={...f.hooks,launch:(_s:string,_r:string,text:string)=>{texts.push(text);return f.hooks.launch();}};
 const now=()=>readTask(f.state,t.id)!,run=()=>JSON.parse(readFileSync(join(f.state,'runs',now().activeRun!,'state.json'),'utf8')),view=()=>taskView(f.state,reconcile(f.state,now(),hooks as any),hooks as any) as any;
 const send=(op:string,more:any={})=>taskAction(f.state,{op,id:t.id,revision:now().revision,operationId:crypto.randomUUID(),...more},hooks as any).task;
 const event=(e:any)=>taskEvent(f.state,t.id,now().activeRun!,e,crypto.randomUUID()),ready=(a:string)=>{event({type:'ack',launchId:now().launch!.id});expect(setRunState(f.state,now().activeRun!,[`awaiting=${a}`])).toBeNull();};
 return {...f,now,run,view,send,event,ready,texts,kill:()=>f.hooks.stop()};};
test('a task starts at the step the person picked, and Explore first in the form is one of them',()=>{
 for(const [begin,stage,said] of [['explore','explore','kaizen-explore'],['concept','plan','kaizen-concept'],['plan','plan','planning only'],['build','plan','without a plan']] as const){
  const f=later();expect(f.view().suggest).toBe('concept');f.send('start',{begin});
  expect(f.run()).toMatchObject({stage,step:begin,steps:[begin]});expect(f.texts[0]).toContain(said);
  // Only Just build may build without an approved plan.
  expect(setRunState(f.state,f.now().activeRun!,['stage=build'])===null).toBe(begin==='build');
 }
 const g=later();g.send('start',{pick:{explore:true}});expect(g.run().stage).toBe('explore');
});
test('after Explore the person chooses what follows: designs, then no plan at all',()=>{
 const f=later();f.send('start',{begin:'explore'});expect(()=>f.send('next',{step:'plan'})).toThrow('moved on');
 f.ready('explore');expect(f.view()).toMatchObject({attention:{category:'needs-you'},path:{step:'explore',next:['concept','plan','build','finish']}});
 // Its agent may end while it waits: that is not a failure.
 f.kill();expect(f.view().attention.category).toBe('needs-you');expect(f.now().status).not.toBe('interrupted');
 f.send('next',{step:'concept'});expect(f.run()).toMatchObject({step:'concept',steps:['explore','concept'],stage:'plan',awaiting:null,explore_status:'completed'});expect(f.texts.at(-1)).toContain('kaizen-concept');
 f.ready('concept');expect(f.view().path.next).toEqual(['plan','build','finish']);
 f.send('next',{step:'build'});expect(f.run()).toMatchObject({direct:true,task_policy:{requirePlanConfirmation:false}});expect(setRunState(f.state,f.now().activeRun!,['stage=build'])).toBeNull();
});
test('a task ends after the step the person wanted, and Continue opens it there again',()=>{
 const f=later();f.send('start',{begin:'explore'});f.ready('explore');f.send('next',{step:'finish'});
 expect(f.view()).toMatchObject({attention:{category:'completed'},path:{ended:'explore',next:['continue']}});expect(f.run().stage).toBe('done');
 f.send('next',{step:'continue'});expect(f.run()).toMatchObject({stage:'explore',awaiting:'explore'});expect(f.view()).toMatchObject({attention:{category:'needs-you'},path:{next:['concept','plan','build','finish']}});
 const p=later();p.send('start',{begin:'plan'});p.event({type:'proposal',text:'Five steps'});expect(p.view().path.next).toEqual(['finish']);
 p.send('next',{step:'finish'});expect(p.view().attention.category).toBe('completed');
 p.send('next',{step:'continue'});expect(p.now().pendingDecision?.text).toBe('Five steps');p.send('confirm',{decisionId:p.now().pendingDecision!.id});expect(p.run().task_confirmed).toBeTruthy();
});
test('words instead of a choice go to the same step, and a choice typed to the agent counts',()=>{
 const f=later();f.send('start',{begin:'explore'});f.ready('explore');f.send('message',{text:'Look at tablets too',baseResultId:null});
 expect(f.run()).toMatchObject({stage:'explore',awaiting:null,step:'explore'});expect(f.texts.at(-1)).toContain('Look at tablets too');
 f.ready('explore');f.event({type:'next',step:'plan'});expect(f.run()).toMatchObject({step:'plan',awaiting:null});expect(f.now().status).toBe('working');
});
