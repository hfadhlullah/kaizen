// Coordinates durable Tasks with the existing workflow launcher. The store never
// starts a process: launch intent is committed before this adapter calls the agent.
import { randomUUID, createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import * as T from './tasks.ts';
import * as R from './task-results.ts';
import { choosesNext, enter, isBegin, nextOf, pathOf, SAID, stepText, type Begin, type Next } from './task-path.ts';
import { read as scalar } from './config-values.ts';
import { moveTask, detectDefaultAgent, home, readInbox, writeInbox, abandonRun, setArchived, readArchive, readRuns, readText, requestIndex, requestOf, requestTitle, RUNNING_WITHIN_MS, type InboxLine, type Run, saveAttachment, logStage, acceptance, acceptedAt, gateOf, recordAcceptance, finishRun } from './state.ts';

type Hooks = { launch: (state:string, run:string, text:string, task:T.Task, pick?:any) => {ok:boolean; pty?:string; why?:string}; alive:(pty:string)=>boolean; stop:(pty:string)=>boolean; find?:(state:string,run:string)=>string|undefined;
  // Sends the run's own Approve (review or open findings) to its agent, as the run panel does.
  approve?:(state:string,run:string,awaiting:string)=>string|null;
  // The agent stopped on a permission/choice prompt, and the user's yes or no typed into it.
  asking?:(pty:string)=>boolean; idle?:(pty:string)=>number; answer?:(pty:string,yes:boolean)=>void };
export const HUNG_MS=5*60_000;
// A run left at review with nothing awaited, its result published and its agent quiet this long (or gone), is over:
// Looks good comes back and finishes it as the review approval. While the agent prints, the review is still running.
export const QUIET_MS=2*60_000;
// Started by another board that still runs: only that one sees the agent's terminal, so it alone judges, recovers and sends.
const elsewhere=(task:T.Task)=>!!task.launch?.board&&task.launch.board.pid!==process.pid&&T.boardRuns(task.launch.board);
const leftInReview=(run:any,task:T.Task,key:string|undefined,hooks?:Hooks)=>!elsewhere(task)&&run.stage==='review'&&!run.awaiting&&!!task.currentResult
  &&(!key||!hooks?.alive(key)||(hooks.idle?.(key)??0)>=QUIET_MS);
// How long a saved message may wait with nothing able to send it before the task says so.
export const STUCK_MS=60_000;
// The two reasons reconcile gives for an agent it cannot find. One ended on purpose (HUNG_MS) is not among them.
const MISJUDGED=/^(The agent ended before|The launch was interrupted)/;
const runtimeLaunches = new Set<string>();
const parse = (file:string) => { try { return JSON.parse(readFileSync(file,'utf8')); } catch { return null; } };
const put = (file:string,value:unknown) => { const temp = file + `.${process.pid}.${randomUUID()}.tmp`; writeFileSync(temp,JSON.stringify(value,null,2)+'\n'); renameSync(temp,file); };
const stableUuid=(key:string)=>{const h=createHash('sha256').update(key).digest('hex');return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;};
const config = (state:string,key:string,fallback:string) => [join(state,'config.yml'),join(home,'.kaizen','config.yml')].map(f=>{try{return scalar(readText(f),key);}catch{return null;}}).find(x=>x!==null) ?? fallback;
export const taskDefaults = (state:string) => ({ agent: detectDefaultAgent(dirname(state)).name, workflow:config(state,'runner','full'), permissions:'Uses your configured account and tool permissions. Permission requests remain explicit in Technical details.' });
export function resultViews(state:string,id:string) {
  return R.listResults(state,id).map((r:any)=>({...r,createdAt:r.createdAt??r.created,summary:r.summary??'',checks:r.checks??r.validation??[],artifacts:r.artifacts.map((a:any)=>({...a,url:a.url??`/task-artifact?dir=${encodeURIComponent(state)}&task=${id}&result=${r.id}&artifact=${a.id}`,preview:a.preview??'download'}))}));
}
// The one place that says which buttons a task may use; the page only draws this list and taskAction refuses the rest.
const agentKey=(state:string,t:T.Task,hooks?:Hooks)=>t.launch?.pty??(t.activeRun?hooks?.find?.(state,t.activeRun):undefined);
const agentAlive=(task:T.Task,key:string|undefined,hooks?:Hooks)=>!!(key&&hooks?.alive(key))||(['working','stopping'].includes(task.status)&&elsewhere(task));
export function allowedActions(state:string,task:T.Task,hooks?:Hooks) {
  const run=runState(state,task),finished=!!run&&(['done','abandoned'].includes(run.stage)||!!run.healed),live=!!task.activeRun&&!!run&&!finished;
  const key=agentKey(state,task,hooks),alive=agentAlive(task,key,hooks);
  let accept=false,acceptWhy:string|undefined;
  try{T.acceptTask(structuredClone(task),task.currentResult??'');accept=true;}catch{/* not acceptable now */}
  // Looks good on a run that waits for its review approval (or open findings) is that approval: it is sent to the run.
  const approvable=!!run&&!run.healed&&(['approvals.review','findings'].includes(run.awaiting)||leftInReview(run,task,key,hooks))&&!!hooks?.approve;
  if(accept&&run&&!finished&&!approvable){accept=false;acceptWhy=run.awaiting?'Resolve the blocking workflow decision first.':run.stage==='review'&&task.currentResult?'The workflow is still reviewing this result. Looks good appears once the agent has been quiet for two minutes.':'The workflow is still reviewing this result';}
  return {accept,...(acceptWhy?{acceptWhy}:{}),
    stop:(live&&['draft','waiting','working','ready'].includes(task.status))||(['failed','interrupted','working'].includes(task.status)&&alive),
    // A ready task whose run is still in review but whose agent is gone can only finish by relaunching it.
    resume:(['interrupted','failed','stopping'].includes(task.status)||(task.status==='ready'&&live))&&!alive,
    abandon:live||task.status==='stopping',archive:true,delete:!task.runIds.length&&!task.activeRun,
    start:task.status==='draft'&&!task.activeRun&&!task.currentResult&&!!task.project,
    // Work finished some other way is marked done without a run, and can be opened again.
    done:T.notStarted(task),reopen:T.markedDone(task)};
}
// The agents that worked on a task: one per tool across its runs, in the order first used. The run that is live says whether
// its agent is working or stopped, the rest are done. A task whose runs name no agent shows none.
const AGENT_NAMES:Record<string,string>={claude:'Claude',codex:'Codex',gemini:'Gemini',agy:'Antigravity',opencode:'OpenCode',cursor:'Cursor'};
// A run's agent is written once at its start, so it is read once per run, not on every poll of the task list.
const runAgents=new Map<string,string>();
const agentOf=(state:string,id:string)=>{const k=state+'\0'+id,c=runAgents.get(k);if(c)return c;const a=parse(join(state,'runs',id,'state.json'))?.agent;if(typeof a==='string'&&a){runAgents.set(k,a);return a;}return '';};
export function taskAgents(state:string,task:T.Task,live:boolean,alive:boolean) {
  const out=new Map<string,{agent:string;name:string;state:'working'|'stopped'|'done';current:boolean}>();
  for(const id of task.runIds){
    const agent=agentOf(state,id);if(!agent)continue;
    const current=live&&id===task.activeRun,was=out.get(agent);
    out.set(agent,{agent,name:AGENT_NAMES[agent]??agent,state:current?(alive?'working':'stopped'):was&&was.state!=='done'?was.state:'done',current:current||!!was?.current});
  }
  return [...out.values()];
}
export function taskView(state:string,task:T.Task,hooks?:Hooks) {
  const run=runState(state,task), finished=run&&(['done','abandoned'].includes(run.stage)||run.healed);
  const key=agentKey(state,task,hooks);
  // Its run was abandoned and nothing was asked since: it is over, whatever the task last waited for.
  const abandoned=run?.stage==='abandoned'&&!task.currentResult&&task.status!=='stopping'&&!task.inputs.some(i=>i.state==='queued'||i.state==='received')&&!(key&&hooks?.alive(key));
  const p=abandoned?{filter:'completed' as const,label:'Abandoned',reason:'Abandoned',action:'Open task'}
    :choosesNext(run)&&!task.pendingDecision&&['working','draft','waiting'].includes(task.status)?{filter:'needs-you' as const,label:'What comes next',reason:'Choose what comes next',action:'Choose'}:T.taskProjection(task);
  // Where to begin, until it has: what the chat advised, else Explore when Settings has it first.
  const suggest=T.notStarted(task)?task.suggest??(config(state,'explore.enabled','false')==='true'?'explore':'plan'):task.suggest;
  if(abandoned)task={...task,pendingDecision:null};
  // Adopted from a run: named as the Board names the run.
  const title=(task.legacyKey?.startsWith('run:')&&requestTitle(task.goal))||task.title;
  return {...task,title,suggest,path:abandoned?undefined:pathOf(run),agents:taskAgents(state,task,!!run&&!finished,agentAlive(task,key,hooks)),actions:allowedActions(state,task,hooks),runStage:run&&!finished?String(run.stage??''):undefined,...(hooks?.asking?{agentAsking:!!(agentKey(state,task,hooks)&&hooks.asking(agentKey(state,task,hooks)!))}:{}),...(hooks?{agentAlive:agentAlive(task,key,hooks)}:{}),activeRun:finished&&['ready','accepted'].includes(task.status)?null:task.activeRun,projectName:task.project?.split(/[\\/]/).pop()??'Choose a project',dir:state,updatedAt:task.updated,attention:{category:p.filter,reason:p.reason,action:p.action,...(abandoned?{abandoned:true}:{})},statusLabel:p.label,decision:!task.project?{id:'project',kind:'project',text:'Choose a named project for your saved goal.'}:task.pendingDecision,messages:task.events,runs:task.runIds,currentResultId:task.currentResult,acceptedResultId:task.acceptedResult};
}
// An inbox line is known by its words and its stamp. Its place in the file changes with every line added or removed.
const lineId=(l:T.InboxRef)=>`${l.added??'legacy'}\0${l.text}`;
const lineKey=(l:T.InboxRef,n:number)=>`inbox:${l.added??'legacy'}:${createHash('sha256').update(l.text).digest('hex').slice(0,12)}:${n}`;
const RUN_WORD:Record<string,[string,string]>={explore:['Exploring','exploring'],plan:['Planning','planning'],build:['Building','building'],review:['In review','in review']};
// What a run from before Tasks says about itself, in the Board's words.
function runAttention(run:Run,now:number) {
  if(run.stage==='abandoned')return {category:'completed',reason:'Abandoned',action:'Open',abandoned:true};
  if(run.awaiting)return {category:'needs-you',reason:'Waits for your decision',action:'Open'};
  if(run.stage==='done')return {category:'completed',reason:'Done',action:'Open'};
  const [word,at]=RUN_WORD[run.stage]??['Working','working'];
  return {category:'in-progress',reason:now-run.moved<RUNNING_WITHIN_MS?word:`Stopped while ${at}`,action:'Open'};
}
export function taskList(states:string[],hooks?:Hooks) {
  const now=Date.now(),index=requestIndex(states),tasks:any[]=[];
  for(const state of states) {
    const stored=T.listTasks(state),archive=readArchive(state),lines=readInbox(state),of=new Map<string,InboxLine[]>();
    for(const l of lines)of.set(lineId(l),[...(of.get(lineId(l))??[]),l]);
    // Runs and lines already held by a task, archived ones included. Two lines with the same words and stamp count twice.
    const runs=new Set(stored.flatMap(t=>[...t.runIds,t.legacyKey?.startsWith('run:')?t.legacyKey.slice(4):'']));
    const held=new Map<string,number>();
    for(const task of stored) {
      const ref=T.inboxRef(task);
      if(ref)held.set(lineId(ref),(held.get(lineId(ref))??0)+1);
      if(task.archived)continue;
      // Not started here, and its line is gone, closed or already a run: the Board moved on without it.
      if(ref&&T.notStarted(task)&&!task.inputs.length&&!of.get(lineId(ref))?.some(l=>l.status==='open'&&!index.retired(state,l)))continue;
      const view=taskView(state,reconcile(state,task,hooks),hooks);
      if(view.attention.category==='completed'&&task.activeRun&&archive.has(task.activeRun))continue;
      tasks.push(view);
    }
    // Runs and inbox lines no task holds yet are listed from their own files, which stay as they are.
    for(const run of readRuns(state)) {
      if(runs.has(run.id)||archive.has(run.id))continue;
      const goal=index.body(state,run.id)||run.id;
      tasks.push({id:`legacy-run-${run.id}`,dir:state,title:requestTitle(goal)||run.id,goal,revision:0,updatedAt:run.moved,status:run.stage==='done'?'ready':run.stage==='abandoned'?'abandoned':'working',attention:runAttention(run,now),legacy:{kind:'run',id:run.id},runIds:[run.id],runs:[run.id]});
    }
    const seen=new Map<string,number>();
    for(const line of lines) {
      const id=lineId(line),n=seen.get(id)??0;seen.set(id,n+1);
      if(line.status!=='open'||n<(held.get(id)??0)||index.retired(state,line))continue;
      tasks.push({id:`legacy-${lineKey(line,n)}`,dir:state,title:line.text,goal:requestOf(line.text,line.notes),revision:0,updatedAt:line.added??0,status:'draft',attention:{category:'not-started',reason:'Not started',action:'Start'},legacy:{kind:'inbox',text:line.text,added:line.added,n},runIds:[],runs:[]});
    }
  }
  const ranks:Record<string,number>={'needs-you':0,'in-progress':1,'not-started':2,completed:3};
  return tasks.sort((a,b)=>ranks[a.attention.category]-ranks[b.attention.category]||b.updatedAt-a.updatedAt);
}
// Changes the one line a task was made from; a task typed in Tasks has none, so another line with its words is left alone.
function setLine(state:string,task:T.Task,from:string[],to:string|null) {
  const ref=T.inboxRef(task);if(!ref)return;
  const lines=readInbox(state),at=lines.findIndex(l=>lineId(l)===lineId(ref)&&from.includes(l.status));if(at<0)return;
  if(to)lines[at]={...lines[at]!,status:to};else lines.splice(at,1);
  writeInbox(state,lines);
}
// A task nobody started, to another project: its line and that line's files go along, and nothing starts.
export function moveDraft(state:string,task:T.Task,to:string):T.Task {
  if(!T.notStarted(task))throw new T.TaskError('This task already started, so it stays in its project.');
  const ref=T.inboxRef(task);if(!ref)return T.transferDraft(state,task.id,to,dirname(to));
  const added=ref.added??Date.now(),why=moveTask(state,to,ref.text,{was:ref.added,now:added});
  if(why)throw new T.TaskError(why==='no such task'?'This task is no longer in the list. Refresh.':'That project already has a task with these words.');
  const line=readInbox(to).find(l=>l.added===added&&l.text===ref.text)!,goal=requestOf(line.text,line.notes,to);
  return T.transferDraft(state,task.id,to,dirname(to),{goal,inbox:{text:line.text,added},events:task.events.map(e=>e.type==='goal'?{...e,text:goal}:e)});
}
const readTextSafe=(f:string)=>{try{return readText(f);}catch{return null;}};
export function reconcile(state:string,task:T.Task,hooks?:Hooks):T.Task {
  let reason='';
  // Opening a finished run in Tasks once turned it into interrupted work. Nothing was asked of it since: it is done.
  if(task.legacyKey?.startsWith('run:')&&task.status==='interrupted'&&!task.currentResult&&!task.inputs.length&&!task.launch&&runState(state,task)?.stage==='done'&&gateOf(state,task.activeRun!)!=='needs')
    return T.mutateTask(state,task.id,{revision:task.revision,opId:`was-done:${task.revision}`},t=>{t.status='accepted';t.safe=true;t.queuePaused=false;t.error=undefined;});
  if(T.normalizePause(structuredClone(task)))task=T.mutateTask(state,task.id,{revision:task.revision,opId:`heal:${task.revision}`},t=>{T.normalizePause(t);});
  if(hooks&&elsewhere(task))return task;
  // Marked as ended by a board that could not see its terminal, while the agent works on in this one.
  if(task.status==='interrupted'&&MISJUDGED.test(task.error??'')&&task.launch?.pty&&hooks?.alive(task.launch.pty))
    return T.mutateTask(state,task.id,{revision:task.revision,opId:`alive:${task.revision}`},t=>{t.status='working';t.queuePaused=false;t.error=undefined;if(t.launch!.phase==='interrupted')t.launch!.phase='started';});
  // Saved for the agent, and nothing here can send it: say so instead of waiting in silence.
  const waits=task.inputs.filter(i=>i.state==='queued');
  if(hooks&&['draft','ready'].includes(task.status)&&task.activeRun&&!task.pendingDecision&&waits.length&&Date.now()-Math.min(...waits.map(i=>i.at))>STUCK_MS&&!T.dispatchInputs(structuredClone(task)).length)
    return T.mutateTask(state,task.id,{revision:task.revision,opId:`stuck:${task.revision}`},t=>{t.status='interrupted';t.queuePaused=true;t.safe=false;t.error=`Your ${waits.some(i=>i.id.endsWith(':continue'))?'approval':'message'} was saved but could not be sent to the agent. Resume to send it again.`;});
  // The run finished with a saved result and nothing left to apply: the task is ready, whatever became of the agent.
  // Not while its agent is still alive: clearing launch would stop tracking it; the heal runs once it ends.
  if(['working','interrupted'].includes(task.status)&&task.currentResult&&!task.pendingDecision&&task.inputs.every(i=>['applied','failed'].includes(i.state))&&!(hooks&&task.launch?.pty&&hooks.alive(task.launch.pty))){
    const run=runState(state,task);
    if(run&&(run.stage==='done'||run.healed))return T.mutateTask(state,task.id,{revision:task.revision,opId:`finished:${task.revision}`},t=>{t.status='ready';t.safe=true;t.writePhase=false;t.queuePaused=false;t.error=undefined;t.launch=null;T.addEvent(t,'system','finished','The run finished and the saved result is ready to review.');});
  }
  // The run's acceptance (its Approve in the run panel, or kaizen done --user-approved after a yes in the terminal)
  // is the task's Looks good, when it came after the current result.
  if(task.status==='ready'&&task.currentResult&&task.activeRun&&acceptance(state,task.activeRun)==='user'){
    const at=acceptedAt(state,task.activeRun)??0,made=Date.parse(String(resultViews(state,task.id).find((r:any)=>r.id===task.currentResult)?.createdAt??''))||0;
    if(at>=made){try{const probe=structuredClone(task);T.acceptTask(probe,task.currentResult);return T.mutateTask(state,task.id,{revision:task.revision,opId:`run-accepted:${task.currentResult}`},t=>{T.acceptTask(t,t.currentResult!);});}catch{/* not acceptable yet */}}
  }
  if(task.status==='stopping'&&hooks){
    // Stop is finished when the terminal is gone, or when there is none to wait for. A live one is asked again.
    const key=agentKey(state,task,hooks);
    if(key&&hooks.alive(key)){hooks.stop(key);return task;}
    return T.mutateTask(state,task.id,{revision:task.revision,opId:`stopped:${task.revision}`},t=>stopped(t,key));
  }
  if(task.launch && ['intent','started'].includes(task.launch.phase) && !runtimeLaunches.has(task.launch.id) && hooks && !(task.launch.pty&&hooks.alive(task.launch.pty))) reason='The launch was interrupted before the agent acknowledged it. Review the existing session before resuming.';
  // No terminal id on record (or none left): the agent is gone when none is found for the run and the launch is old enough not to be starting.
  else if(task.status==='working'&&task.launch&&hooks&&!task.safe&&!(agentKey(state,task,hooks)&&hooks.alive(agentKey(state,task,hooks)!))&&(task.launch.pty||Date.now()-task.launch.at>60_000))reason='The agent ended before reporting a safe handback. Your requests and previous results are saved.';
  // It waits for the user's choice, with or without its agent: choosing starts one again.
  if(reason&&!choosesNext(runState(state,task))) return T.mutateTask(state,task.id,{revision:task.revision,opId:`interrupted:${task.launch?.id}:${task.revision}`},t=>{T.recoverLaunch(t);t.status='interrupted';t.error=reason;t.queuePaused=true;});
  return task;
}
function stopped(t:T.Task,key?:string) {
  T.confirmStopped(t);
  if(!key)T.addEvent(t,'system','stop-unverified','No agent terminal was found on this board. If the agent runs somewhere else it may still be working. Resume starts a new session.');
}
function runState(state:string,task:T.Task) { return task.activeRun?parse(join(state,'runs',task.activeRun,'state.json')):null; }
// The step a task starts with; the start forms' Explore switch is one way to say it.
const beginOf=(body:any):Begin|undefined=>isBegin(body.begin)?body.begin:body.pick?.explore===true?'explore':undefined;
// The user's word on what follows Explore, Concept or Plan. `event` when the agent passes on what they typed to it.
function takeNext(state:string,t:T.Task,step:Next,how:'board'|'terminal',operationId:string) {
  const run=runState(state,t);
  if(!run||!nextOf(run).includes(step))throw new T.TaskError('This task moved on. Refresh and choose again.');
  const file=join(state,'runs',t.activeRun!,'state.json'),log=(r:any)=>{put(file,r);logStage(state,t.activeRun!,r.stage,r.awaiting);};
  if(step==='finish'){
    const after=t.pendingDecision?.kind==='proposal'?'plan':run.awaiting==='explore'?'explore':'concept';
    log({...run,stage:'done',awaiting:null,updated:new Date().toISOString(),...(after==='explore'?{explore_status:'completed'}:{}),ended:{step:after,...(t.pendingDecision?.kind==='proposal'?{decision:t.pendingDecision}:{})}});
    for(const i of t.inputs)if(i.state!=='failed')i.state='applied';
    Object.assign(t,{pendingDecision:null,safe:true,writePhase:false,queuePaused:false,error:undefined,launch:null,status:'accepted',acceptedResult:t.currentResult});
    return T.addEvent(t,'user','finish',`Finished after ${{explore:'exploring',concept:'the design',plan:'the plan'}[after]}.`);
  }
  if(step==='continue'){
    // Nothing was built and nothing asked since, so the same run opens again where it was ended.
    const {ended,...rest}=run,plan=ended.step==='plan'&&ended.decision;
    log({...rest,stage:ended.step==='explore'?'explore':'plan',awaiting:ended.step==='plan'?'approvals.plan':ended.step,updated:new Date().toISOString()});
    Object.assign(t,{status:'waiting',safe:true,acceptedResult:null,...(plan?{pendingDecision:plan}:{})});
    return T.addEvent(t,'system','continue','Opened again.');
  }
  log(enter(run,step));
  T.settleDispatched(t);
  Object.assign(t,{pendingDecision:null,safe:true,writePhase:false,queuePaused:false,error:undefined,status:how==='terminal'?'working':'draft',...(step==='build'?{initialConfirmed:true}:{})});
  if(t.launch)t.launch.phase='acknowledged';
  if(how==='terminal')T.addEvent(t,'user','message',SAID[step]+' (in the agent terminal)');
  else T.receiveInput(t,{id:operationId+':next',text:SAID[step],intent:'answer',baseResult:t.currentResult});
}
function goNext(state:string,task:T.Task,mutation:T.Mutation,step:Next,hooks:Hooks):T.Task {
  const key=agentKey(state,task,hooks);
  task=T.mutateTask(state,task.id,mutation,t=>takeNext(state,t,step,'board',mutation.opId));
  // Ended here: its agent has nothing left to do, and Continue starts one again.
  if(step==='finish'){if(key&&hooks.alive(key))hooks.stop(key);return task;}
  return step==='continue'?task:dispatchReady(state,task.id,hooks);
}
export function dispatchReady(state:string,id:string,hooks:Hooks,initial=false,pick?:any,begin?:Begin):T.Task {
  let task=T.readTask(state,id)!;
  if(task.pendingDecision||task.queuePaused||!task.safe||task.status==='accepted'||elsewhere(task))return task;
  // Nothing to send: the file stays as it is.
  if(!initial&&!T.dispatchInputs(structuredClone(task)).length)return task;
  const previous=runState(state,task);
  const finished=!previous||['done','abandoned'].includes(previous.stage);
  const run=finished?`${new Date().toISOString().slice(0,10)}-task-${id.slice(0,8)}-${task.runIds.length+1}`:task.activeRun!;
  let ids:string[]=[];
  task=T.mutateTask(state,id,{revision:task.revision,opId:`dispatch:${task.revision}`},t=>{
    const batch=T.dispatchInputs(t);ids=batch.map(i=>i.id);
    if(!initial&&!batch.length)return;
    if(begin==='build')t.initialConfirmed=true; // the user's own go-ahead, given with the start
    if(pick?.asks===true)t.asks=true; // Yolo turned off for this task: launchRun reads it for every run of it
    const launch=T.beginLaunch(t,ids);launch.run=run;launch.board=T.boardMark();
    t.activeRun=run;if(!t.runIds.includes(run))t.runIds.push(run);
  });
  if(!task.launch||task.launch.phase!=='intent')return task;
  if(finished){
    const folder=join(state,'runs',run);mkdirSync(folder,{recursive:true});
    const fresh={id:run,mode:config(state,'mode','auto'),runner:pick?.kind==='lite'||pick?.kind==='full'?pick.kind:config(state,'runner','full'),agent:pick?.agent||detectDefaultAgent(dirname(state)).cmd,track:'code',stage:'plan',awaiting:null,iteration:0,updated:new Date().toISOString(),task_id:id,task_policy:{requirePlanConfirmation:!task.initialConfirmed},...(task.initialConfirmed?{task_confirmed:{direction:'routine revision',at:Date.now()}}:{})};
    put(join(folder,'state.json'),begin?enter(fresh,begin):fresh);logStage(state,run,begin==='explore'?'explore':'plan',null);
    writeFileSync(join(folder,'00-request.md'),[...(previous&&ids.length?[]:[task.goal]),...task.inputs.filter(i=>ids.includes(i.id)).map(i=>i.text)].join('\n\n')+`\n\nTask: ${id}\n`+(previous?`Follow-up of: ${previous.id}\n`:'')+task.files.map(f=>`Reference: ${f.name} (${f.path})`).join('\n'));
  }
  const context=JSON.stringify({task:id,launch:task.launch.id,inputIds:ids,currentResult:task.currentResult,initialConfirmed:task.initialConfirmed});
  const command=`${JSON.stringify(process.execPath)} ${JSON.stringify(join(import.meta.dir,'install.ts'))}`;
  const protocol=join(dirname(import.meta.dir),'skills','kaizen','spec.md');
  const way=stepText(runState(state,task),run,command);
  const text=`Resume run ${run} for the persistent task. Read its state and request. Task context: ${context}. ${way?way:task.initialConfirmed?'Routine revision is authorized; preserve the accepted direction. Material scope changes require a new proposal.':'Perform intake/clarification and planning only. Publish a concise proposal and wait for explicit confirmation before any production, even in auto mode.'} Task protocol source: ${protocol}. Use the current implementation command ${command} task (the globally installed kaizen may be older). First acknowledge this launch with ${command} task event --task ${id} --run ${run} --json '${JSON.stringify({type:'ack',launchId:task.launch.id})}'. Structured event types: ack {launchId}, reply/question/proposal {text,details?,options?}, approved {} and answered {text} when the user approves the plan or answers in this terminal, work {text}, receipt {inputIds,outcome:'applied'|'failed'}, boundary {text}, result {title,summary,artifacts:[{path|url,name?}],checks:[],limitations:[]}. Pass --operation a stable id for replay. A receipt acknowledges only dispatched ids; boundary means no active writes. Publish only settled completed files; never claim registration backend checks from a rendered form. Read the source workflow Task protocol. Inputs: ${task.inputs.filter(i=>ids.includes(i.id)).map(i=>`[${i.id}] ${i.text}`).join('\n')}`;
  runtimeLaunches.add(task.launch.id);
  let outcome;try{
    const selected=detectDefaultAgent(dirname(state)), requested=config(state,'agent.default','auto');
    outcome=!pick?.agent && requested!=='auto' && ![selected.cmd,selected.name].includes(requested) ? {ok:false,why:`Configured agent ${requested} is unavailable. Enable/install it or choose an available default in Settings, then retry. Your goal is saved.`} : hooks.launch(state,run,text,task,pick);
  }catch(e){outcome={ok:false,why:String(e)};}
  task=T.readTask(state,id)!;
  return T.mutateTask(state,id,{revision:task.revision,opId:`launched:${task.launch!.id}`},t=>{if(outcome.ok){if(t.launch!.phase==='intent')t.launch!.phase='started';if(outcome.pty)t.launch!.pty=outcome.pty;}else{t.status='failed';t.error=outcome.why||'Agent could not start. Your goal is saved.';t.launch!.phase='interrupted';t.queuePaused=true;} });
}
export function taskAction(state:string,body:any,hooks:Hooks):{state:string;task:T.Task} {
  const op=String(body.op??'');const operationId=String(body.operationId??'');if(!operationId)throw new T.TaskError('A request id is required',400);
  if(op==='create'){
    const goal=String(body.goal??'').trim();if(goal.length>50000)throw new T.TaskError('Goal is too long',400);
    let task=T.createTask(state,{goal,...(isBegin(body.suggest)?{suggest:body.suggest}:{}),project:state===join(home,'.kaizen')?null:dirname(state)},operationId);
    if(body.files?.length&&!task.files.length){const files=body.files.map((f:any)=>{if(typeof f.name!=='string'||typeof f.data!=='string'||f.data.length>100_000_000)throw new T.TaskError('Invalid attachment',400);const path=saveAttachment(state,null,f.name,Buffer.from(f.data.replace(/^data:[^,]*,/,''),'base64'));return {name:f.name,path:join(state,path)};});task=T.mutateTask(state,task.id,{revision:task.revision,opId:operationId+':files'},t=>{t.files=files;});}
    // `start: false` saves it for later (Simple's "Make task"); `pick` is how it runs, as for a start.
    if(body.start!==false&&task.project&&task.runIds.length===0)task=dispatchReady(state,task.id,hooks,true,body.pick&&typeof body.pick==='object'?body.pick:undefined,beginOf(body));
    return {state,task};
  }
  if(op==='adopt'){
    const l=body.legacy??{};let goal='',key='',ref:T.InboxRef|undefined;
    if(l.kind==='run'){const run=readRuns(state).find(r=>r.id===l.id);if(!run)throw new T.TaskError('Existing run unavailable',404);key=`run:${run.id}`;goal=readTextSafe(join(state,'runs',run.id,'00-request.md'))??run.id;}else{
      ref={text:String(l.text??''),added:typeof l.added==='number'?l.added:undefined};const n=Number(l.n)||0,line=readInbox(state).filter(x=>lineId(x)===lineId(ref!))[n];
      if(!line||line.status!=='open')throw new T.TaskError('This task changed. Refresh and try again.');key=lineKey(ref,n);goal=requestOf(line.text,line.notes,state);
    }
    let task=T.adoptTask(state,key,{goal,project:dirname(state),title:ref?ref.text:requestTitle(goal)||undefined},ref);
    if(l.kind==='run'&&!task.activeRun)task=T.mutateTask(state,task.id,{revision:task.revision,opId:`link:${l.id}`},t=>{
      const file=join(state,'runs',l.id,'state.json'),run=parse(file);t.activeRun=l.id;t.runIds=[l.id];
      // Over, unless it was marked done without the person's yes: that still asks for it.
      const finished=run&&['done','abandoned'].includes(run.stage),over=finished&&gateOf(state,l.id)!=='needs';
      if(finished){
        const report=readTextSafe(join(state,'runs',l.id,'03-impl.md'))??'',preview=/^## Preview[^\n]*\n([\s\S]*?)(?=^## |$(?![\s\S]))/m.exec(report)?.[1]??'';
        const artifacts:R.ArtifactInput[]=[];
        for(const m of preview.matchAll(/!?\[([^\]]*)\]\((attachments\/[^)]+)\)/g))artifacts.push({name:m[1]||undefined,path:join(state,'runs',l.id,m[2])});
        for(const m of preview.matchAll(/https?:\/\/[^\s<>\)]+/g)){const url=R.liveUrl(m[0]);if(url&&!artifacts.some(a=>a.url===url))artifacts.push({url,name:'Existing live preview (mutable)'});}
        if(artifacts.length){
          try{const result=R.publishResult(state,t.id,{runId:l.id,title:'Existing result',summary:'Preserved from the existing run Preview.',artifacts,roots:[dirname(state)],limitations:['Legacy checks are available in Technical details. Live links remain mutable; only copied files are preserved.'],id:stableUuid(`legacy-result:${t.id}:${l.id}`)});t.currentResult=result.id;t.safe=true;if(over){t.acceptedResult=result.id;t.status='accepted';}else t.status='ready';}
          catch(e){t.status='failed';t.error=(e as Error).message;}
        }else if(over){t.status='accepted';t.safe=true;}
        else{t.status='interrupted';t.error='This earlier run has no typed result or Preview output. Its files and evidence remain in Technical details. Resume to publish a result.';}
      }else{
        const plan=readTextSafe(join(state,'runs',l.id,'01-plan.md'));
        const exploreBrief=readTextSafe(join(state,'runs',l.id,'00-explore.md'));
        put(file,{...run,task_id:t.id,task_policy:{requirePlanConfirmation:run.awaiting==='approvals.plan'}});
        if(run.awaiting==='approvals.plan'&&plan){t.pendingDecision={id:randomUUID(),kind:'proposal',text:'Review the existing plan before production continues.',details:plan,run:l.id,iteration:run.iteration??0,result:null};t.status='waiting';t.safe=true;}
        else if(run.awaiting==='explore'&&exploreBrief){t.pendingDecision={id:randomUUID(),kind:'question',text:'Explore finished. Continue to Plan, or explore further?',details:exploreBrief,options:['Continue to Plan','Explore further'],run:l.id,iteration:run.iteration??0,result:null};t.status='waiting';t.safe=true;}
        else if(hooks.find?.(state,l.id)){t.status='working';t.safe=false;}
        else{t.status='interrupted';t.error='Existing work is preserved. Review its current session in Technical details before resuming.';}
      }
    });
    return {state,task};
  }
  const found=T.resolveTask(state,String(body.id??''));if(!found)throw new T.TaskError('Unknown task',404);state=found.state;let task=reconcile(state,found.task,hooks);
  // Reconcile may bump the revision between the page's read and this call; a page that held the revision read just before it is not stale.
  const mutation={revision:Number(body.revision)===found.task.revision&&['stop','abandon','archive'].includes(op)?task.revision:Number(body.revision),opId:operationId};
  if(task.operations.includes(operationId))return {state,task};
  const allowed=allowedActions(state,task,hooks);
  if(op==='start'){task=T.mutateTask(state,task.id,mutation,t=>{if(t.status!=='draft')throw new T.TaskError('Task already started');
    // The line's notes may have been written after the task was saved: the run gets what the line says now.
    const ref=T.inboxRef(t),line=ref&&!t.runIds.length?readInbox(state).find(l=>lineId(l)===lineId(ref)&&l.status==='open'):undefined;
    if(line){t.inbox=ref!;t.goal=requestOf(line.text,line.notes,state);}});return {state,task:dispatchReady(state,task.id,hooks,true,body.pick&&typeof body.pick==='object'?body.pick:undefined,beginOf(body))};}
  if(op==='next')return {state,task:goNext(state,task,mutation,body.step,hooks)};
  if(op==='edit'){
    // Other words for work that has not started. A task that came from an inbox line keeps that line: the run reads it.
    const goal=String(body.goal??'').trim();if(!goal)throw new T.TaskError('Empty task',400);if(goal.length>50000)throw new T.TaskError('Goal is too long',400);
    if(!T.notStarted(task))throw new T.TaskError('This task already started. Send a message instead.');
    task=T.mutateTask(state,task.id,mutation,t=>{
      const ref=T.inboxRef(t),lines=ref?readInbox(state):[],line=ref&&lines.find(l=>lineId(l)===lineId(ref)&&l.status==='open');
      // `notes`, when sent, are the task's words under its title; without them they stay as they are.
      if(line){line.added??=Date.now();line.text=goal.split('\n')[0]!.trim();if(typeof body.notes==='string')line.notes=body.notes.trim().replaceAll(`](${join(state,'attachments')}/`,'](attachments/')||undefined;writeInbox(state,lines);t.inbox={text:line.text,added:line.added};t.goal=requestOf(line.text,line.notes,state);}
      else t.goal=typeof body.notes==='string'?requestOf(goal,body.notes):goal;
      t.title=goal.split('\n')[0]!.trim().slice(0,160);
      const first=t.events.find(e=>e.type==='goal');if(first)first.text=t.goal;
    });
    return {state,task};
  }
  if(op==='prompt'){
    // The agent waits on a permission prompt: the user's answer goes into its terminal, so nobody has to open it.
    const key=agentKey(state,task,hooks);
    if(!key||!hooks.asking?.(key)||!hooks.answer)throw new T.TaskError('The agent is not waiting for an answer',409);
    hooks.answer(key,body.answer==='yes');return {state,task};
  }
  if(op==='delete'||op==='archive'||op==='abandon'){
    // Closing a task: Delete only before any run exists; Archive hides it; Abandon ends its run.
    if(op==='delete'){
      if(!allowed.delete)throw new T.TaskError('A run already started. Archive or abandon it instead.');
      setLine(state,task,['open','started'],null);T.deleteTask(state,task.id);return {state,task};
    }
    if(op==='abandon'&&!task.activeRun)throw new T.TaskError('No run to abandon');
    // Side effects run inside the mutation, after the revision check and under the task lock, so a stale page changes nothing.
    // A run that is already done, already abandoned or gone counts as success: the task is archived either way.
    return {state,task:T.mutateTask(state,task.id,mutation,t=>{
      if(op==='abandon'){
        const run=runState(state,t);
        if(run&&!['done','abandoned'].includes(run.stage)){const key=agentKey(state,t,hooks);if(key&&hooks.alive(key))hooks.stop(key);const bad=abandonRun(state,t.activeRun!,String(body.why??'').trim()||'abandoned from the task page');if(bad)throw new T.TaskError(bad);}
      }else if(t.activeRun)setArchived(state,t.activeRun,true);
      else setLine(state,t,['open'],'archived');
      t.archived=true;
    })};
  }
  if(op==='done'||op==='reopen')return {state,task:T.mutateTask(state,task.id,mutation,t=>{
    if(op==='done'){if(!T.notStarted(t))throw new T.TaskError('Only a task that has not started can be marked done');t.status='accepted';T.addEvent(t,'system','done','Marked done.');setLine(state,t,['open'],'done');}
    else{if(!T.markedDone(t))throw new T.TaskError('This task was not marked done');t.status='draft';T.addEvent(t,'system','reopen','Opened again.');setLine(state,t,['done'],'open');}
  })};
  if(op==='stop'&&!allowed.stop)return {state,task};
  task=T.mutateTask(state,task.id,mutation,t=>{
    if(op==='message'){
      const text=String(body.text??'').trim();const status=body.intent==='question'||/^\s*(status\??|what(?:'s| is) (?:the )?(?:status|progress)\??|how (?:is|are) (?:it|things|the task) (?:going|doing)\??)\s*$/i.test(text);
      if(status){T.receiveInput(t,{id:operationId,text,intent:'status',baseResult:body.baseResultId??null});return;}
      const answer=t.pendingDecision?.kind==='question';
      T.receiveInput(t,{id:operationId,text,intent:answer?'answer':'change',baseResult:body.baseResultId??null});
      if(answer||t.pendingDecision?.kind==='proposal'){t.pendingDecision=null;t.safe=true;t.status='draft';}
      // Words in place of a choice: the step goes on with them.
      const run=runState(state,t);
      if(choosesNext(run)){put(join(state,'runs',t.activeRun!,'state.json'),{...run,awaiting:null,updated:new Date().toISOString()});T.settleDispatched(t);t.safe=true;t.status='draft';if(t.launch)t.launch.phase='acknowledged';}
    }else if(op==='stop'){T.requestStop(t);}
    else if(op==='resume'){const key=agentKey(state,t,hooks);if(key&&hooks.alive(key))throw new T.TaskError('The existing agent is still alive. Stop it or reconcile it in Technical details before resuming.');if(!allowed.resume)throw new T.TaskError('This task does not need recovery');T.resumeTask(t);}
    else if(op==='accept'){
      if(!allowed.accept)throw new T.TaskError(allowed.acceptWhy??'Finish the active work and pending decisions before accepting this result');
      T.acceptTask(structuredClone(t),String(body.resultId??''));
      // Looks good is also the run's approval, so neither page is left waiting on the other.
      const run=runState(state,t);
      if(run&&t.activeRun){
        if(run.healed||run.stage==='done'){if(gateOf(state,t.activeRun)==='needs'){const why=recordAcceptance(state,t.activeRun,'board');if(why)throw new T.TaskError(why,409);}if(run.healed){const why=finishRun(state,t.activeRun);if(why)throw new T.TaskError(why,409);}}
        else if(['approvals.review','findings'].includes(run.awaiting)||run.stage==='review'){const why=hooks.approve?hooks.approve(state,t.activeRun,run.awaiting||'approvals.review'):'This board cannot approve the run';if(why)throw new T.TaskError(why,409);}
      }
      T.acceptTask(t,String(body.resultId??''));
    }else if(op==='confirm'){
      const d=t.pendingDecision;if(!d||d.kind!=='proposal'||d.id!==body.decisionId||d.run!==t.activeRun||d.result!==t.currentResult)throw new T.TaskError('This plan changed. Refresh and review it again.');
      approvePlan(state,t,d,'board');t.status='draft';
      // The same run continues with a durable input receipt.
      T.receiveInput(t,{id:operationId+':continue',text:'The current plan is approved. Continue production under the frozen task policy.',intent:'answer',baseResult:t.currentResult});
    }else throw new T.TaskError('Unknown task action',400);
  });
  if(op==='stop'){
    const key=agentKey(state,task,hooks);
    if(key&&hooks.alive(key))hooks.stop(key);
    else if(!elsewhere(task))try{task=T.mutateTask(state,task.id,{revision:task.revision,opId:operationId+':stopped'},t=>stopped(t,key));}
    catch{task=T.readTask(state,task.id)!;/* the pump confirmed the stop first: same outcome */}
  }else if(['message','confirm','resume'].includes(op)){
    // A working agent that has printed nothing for HUNG_MS is hung (a live one redraws its spinner every second): a message ends it,
    // and the recovery below, or the pump once the process is gone, starts it again with the message.
    const hung=agentKey(state,task,hooks);
    if(op==='message'&&task.status==='working'&&hung&&hooks.alive(hung)&&!hooks.asking?.(hung)&&(hooks.idle?.(hung)??0)>HUNG_MS){
      hooks.stop(hung);
      task=T.mutateTask(state,task.id,{revision:task.revision,opId:operationId+':hung'},t=>{t.status='interrupted';t.queuePaused=true;t.safe=false;t.error='The agent ended because it stopped responding.';});
    }
    // The agent is gone (interrupted/failed, queue paused): a message is the user asking to go on, so recover instead of leaving it queued.
    if(op==='message'&&['interrupted','failed'].includes(task.status)&&allowedActions(state,task,hooks).resume)task=T.mutateTask(state,task.id,{revision:task.revision,opId:operationId+':recover'},t=>{T.resumeTask(t);});
    task=dispatchReady(state,task.id,hooks,op==='resume'&&!task.inputs.some(i=>['queued','received'].includes(i.state)));}
  return {state,task};
}

// CLI-only structured events. Raw terminal text is never an acknowledgement.
// The plan's approval, wherever the user gave it: the task page, the run panel, or a yes typed to the agent.
function approvePlan(state:string,t:T.Task,d:T.TaskDecision,via:'board'|'terminal'){
  const file=join(state,'runs',d.run!,'state.json'),run=parse(file);if(!run||Number(run.iteration??0)!==d.iteration||(run.awaiting!=='approvals.plan'&&run.task_confirmed?.proposal!==d.id))throw new T.TaskError('This run is no longer waiting for this plan.');
  put(file,{...run,task_confirmed:{proposal:d.id,iteration:d.iteration,at:Date.now(),via},awaiting:null});
  const approval=join(state,'runs',d.run!,'02-approval.md');writeFileSync(approval,(readTextSafe(approval)??'')+`\nTask proposal ${d.id} explicitly confirmed by user via ${via} at ${new Date().toISOString()}.\n`);
  t.initialConfirmed=true;t.pendingDecision=null;t.safe=true;T.settleDispatched(t);T.addEvent(t,'user','confirm',via==='terminal'?'Plan approved in the agent terminal.':'Plan approved.');
}
export function taskEvent(state:string,id:string,runId:string,event:any,operationId:string):T.Task {
  const task=T.readTask(state,id);if(!task||task.activeRun!==runId)throw new T.TaskError('This run does not own the task');
  let preserving=false;
  try { return T.mutateTask(state,id,{revision:task.revision,opId:operationId},t=>{
    const run=runState(state,t);if(!run||run.task_id!==id)throw new T.TaskError('Run task identity does not match');
    const agent=typeof run.agent==='string'?run.agent:undefined;
    if(event.type==='ack'){T.acknowledgeLaunch(t,String(event.launchId),runId,t.launch?.pty);}
    else if(event.type==='reply'){T.addEvent(t,'assistant','reply',String(event.text??''),undefined,agent);}
    else if(event.type==='question'||event.type==='proposal'){
      if(!event.text?.trim())throw new T.TaskError('Question/proposal text is required',400);
      t.pendingDecision={id:randomUUID(),kind:event.type,text:String(event.text),run:runId,iteration:run.iteration??0,result:t.currentResult,...(event.details?{details:String(event.details)}:{}),...(Array.isArray(event.options)?{options:event.options.map(String)}:{})};t.status='waiting';t.safe=true;T.addEvent(t,'assistant',event.type,event.text,undefined,agent);
      if(t.launch)t.launch.phase='acknowledged';
      if(event.type==='proposal'){T.settleDispatched(t);put(join(state,'runs',runId,'state.json'),{...run,awaiting:'approvals.plan',task_policy:{requirePlanConfirmation:true},task_confirmed:null});}
    }else if(event.type==='approved'){
      // The user approved the plan by typing to the agent: the agent records it and goes on, nothing is queued.
      const d=t.pendingDecision;
      if(d?.kind==='proposal'&&d.run===runId){approvePlan(state,t,d,'terminal');t.status='working';}
      else if(!run.task_confirmed)throw new T.TaskError('No plan is waiting for approval on this run',409);
    }else if(event.type==='answered'){
      // The user answered (or asked for plan changes) in the agent terminal: the decision is settled there.
      const text=String(event.text??'').trim();if(!text)throw new T.TaskError('The answer text is required',400);
      if(!t.pendingDecision||t.pendingDecision.run!==runId)throw new T.TaskError('Nothing is waiting for an answer on this run',409);
      t.pendingDecision=null;t.safe=true;t.status='working';T.addEvent(t,'user','message',text+' (in the agent terminal)');
    }else if(event.type==='next'){takeNext(state,t,event.step,'terminal',operationId);
    }else if(event.type==='work'){
      if(run.task_policy?.requirePlanConfirmation&&!run.task_confirmed)throw new T.TaskError('Plan approval is required before the build');
      t.safe=false;t.status='working';T.addEvent(t,'assistant','work',String(event.text??'Working on the task'),undefined,agent);
    }else if(event.type==='receipt'){T.acknowledgeInputs(t,event.inputIds??[],event.outcome==='failed'?'failed':'applied',event.error);}
    else if(event.type==='boundary'){T.safeBoundary(t,runId,String(event.text??'Work reached a safe boundary'));}
    else if(event.type==='result'){
      if(run.task_policy?.requirePlanConfirmation&&!run.task_confirmed)throw new T.TaskError('Plan approval is required');
      if(t.inputs.some(i=>i.state==='dispatched'))throw new T.TaskError('Acknowledge the dispatched requests before publishing a result');
      preserving=true;const result=R.publishResult(state,id,{...event,runId,iteration:run.iteration??0,roots:[dirname(state),...(typeof run.worktree==='string'?[run.worktree]:[])],id:stableUuid(`${id}:${runId}:${operationId}`)});
      preserving=false;
      // A result that lands while the task is stopping is saved, but the stop stands.
      if(['stopping','interrupted'].includes(t.status)){t.currentResult=result.id;t.acceptedResult=null;T.addEvent(t,'assistant','result',String(event.summary??event.title??'Result ready'),undefined,agent);return;}
      t.currentResult=result.id;t.acceptedResult=null;t.status='ready';t.safe=true;t.pendingDecision=null;t.queuePaused=false;t.error=undefined;if(t.launch)t.launch.phase='acknowledged';T.addEvent(t,'assistant','result',String(event.summary??event.title??'Result ready'),undefined,agent);
    }else throw new T.TaskError('Unknown task event',400);
  }); } catch (error) {
    if(event.type==='result'){
      const current=T.readTask(state,id)!,disk=preserving&&((error as T.TaskError).status===507||!(error instanceof T.TaskError));
      // Only a failed copy to disk pauses the task. A refused result (unreceipted input, unconfirmed proposal, bad output) is fixed and published again.
      T.mutateTask(state,id,{revision:current.revision,opId:operationId+':preservation-failed'},t=>{
        if(disk){t.error=(error as Error).message;t.status='failed';t.queuePaused=true;T.addEvent(t,'system','preservation-failed',`This result could not be preserved. ${t.error} Earlier saved results remain available.`);}
        else T.addEvent(t,'system','result-refused',`The result was not accepted yet: ${(error as Error).message}. The agent can fix this and publish again.`);
      });
    }
    throw error;
  }
}

// A run's agent that ended mid-work (crash, closed terminal, the board restarting) is started again by itself, so the user never
// has to open the terminal to Resume. Three tries, then one more every half hour; a launch that cannot start stays failed.
const ENDED=/^(The agent ended|The launch was interrupted)/;
export function autoRecover(state:string,task:T.Task,hooks:Hooks):T.Task {
  if(!['interrupted','failed'].includes(task.status)||!task.queuePaused||task.archived||elsewhere(task)||!ENDED.test(task.error??''))return task;
  const run=runState(state,task);if(!run||['done','abandoned'].includes(run.stage)||run.healed)return task;
  const n=task.recoveries??0;if(n>=3&&Date.now()-(task.recoveredAt??0)<30*60_000)return task;
  if(!allowedActions(state,task,hooks).resume)return task;
  task=T.mutateTask(state,task.id,{revision:task.revision,opId:`auto-recover:${task.revision}`},t=>{T.resumeTask(t);t.recoveries=n>=3?1:n+1;t.recoveredAt=Date.now();t.events.push({id:randomUUID(),at:Date.now(),role:'system',type:'auto-resume',text:'The agent ended, so kaizen started it again and it continues from the saved run.'} as any);});
  return dispatchReady(state,task.id,hooks,!task.inputs.some(i=>['queued','received'].includes(i.state)));
}
