// Client-side defense in depth only. Enforce every permission and limit on the server.
export type RateActionType = 'drink_invite' | 'mutual_accept' | 'chat_message' | 'check_in' | 'create_plan';
export interface ActionBucketConfig { maxPerMinute:number; maxViolationsBeforePenalty:number; penaltySeconds:number; }
export const DEFAULT_ACTION_LIMITS:Record<RateActionType,ActionBucketConfig> = {
 drink_invite:{maxPerMinute:6,maxViolationsBeforePenalty:2,penaltySeconds:45},
 mutual_accept:{maxPerMinute:8,maxViolationsBeforePenalty:3,penaltySeconds:30},
 chat_message:{maxPerMinute:18,maxViolationsBeforePenalty:3,penaltySeconds:60},
 check_in:{maxPerMinute:4,maxViolationsBeforePenalty:2,penaltySeconds:60},
 create_plan:{maxPerMinute:5,maxViolationsBeforePenalty:2,penaltySeconds:60}
};
export interface PersistedBucketState {timestamps:number[];violations:number;blockedUntilMs:number;}
export type MultiBucketRateState=Record<RateActionType,PersistedBucketState>;
const RATE_KEY='roundup_sec_buckets_v2',BLOCK_KEY='roundup_sec_blocklist_v2';
const ACTIONS:RateActionType[]=['drink_invite','mutual_accept','chat_message','check_in','create_plan'];
const INVISIBLE=/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const DANGEROUS=[/<\s*script\b/i,/javascript\s*:/i,/vbscript\s*:/i,/\bon[a-z]+\s*=/i,/data\s*:\s*text\/html/i];
export function generateSessionNonce():string{return typeof crypto!=='undefined'&&typeof crypto.randomUUID==='function'?crypto.randomUUID():`sec_${Date.now()}_${Math.random().toString(36).slice(2)}`;}
export function normalizeAndCleanInvisible(v:string):string{return typeof v==='string'?v.normalize('NFKC').replace(INVISIBLE,''):'';}
export function sanitizeStrictText(v:string,max=240):string{let x=normalizeAndCleanInvisible(v).trim();for(const r of DANGEROUS)x=x.replace(r,'');return x.replace(/[<>]/g,'').slice(0,max).trim();}
export function isSuspiciousPayload(v:string):boolean{const x=normalizeAndCleanInvisible(v);return DANGEROUS.some(r=>r.test(x));}
export function createInitialRateState():MultiBucketRateState{return ACTIONS.reduce((state,action)=>{state[action]={timestamps:[],violations:0,blockedUntilMs:0};return state;},{} as MultiBucketRateState);}
export function loadPersistedRateState():MultiBucketRateState{
 const state=createInitialRateState();try{const raw=typeof localStorage!=='undefined'?localStorage.getItem(RATE_KEY):null;if(!raw)return state;const parsed=JSON.parse(raw);
 for(const a of ACTIONS){const b=parsed?.[a];if(b&&Array.isArray(b.timestamps))state[a]={timestamps:b.timestamps.filter((n:unknown)=>typeof n==='number'&&Number.isFinite(n)&&n<=Date.now()&&n>Date.now()-86400000),violations:Number.isInteger(b.violations)&&b.violations>=0?Math.min(b.violations,100):0,blockedUntilMs:Number.isFinite(b.blockedUntilMs)?Math.min(b.blockedUntilMs,Date.now()+3600000):0};}
 }catch{}return state;
}
export function savePersistedRateState(s:MultiBucketRateState):void{try{if(typeof localStorage!=='undefined')localStorage.setItem(RATE_KEY,JSON.stringify(s));}catch{}}
export function consumeActionQuota(state:MultiBucketRateState,action:RateActionType,customMax?:number,now=Date.now()){
 const cfg=DEFAULT_ACTION_LIMITS[action],limit=Math.max(1,Math.min(100,customMax??cfg.maxPerMinute)),b=state[action];
 if(b.blockedUntilMs>now)return{allowed:false,nextState:state,retryAfterSec:Math.ceil((b.blockedUntilMs-now)/1000),reason:`Cooldown active for ${action}.`};
 const recent=b.timestamps.filter(t=>now-t>=0&&now-t<60000);
 if(recent.length>=limit){const violations=b.violations+1,penalty=violations>=cfg.maxViolationsBeforePenalty,next={...state,[action]:{timestamps:recent,violations:penalty?0:violations,blockedUntilMs:penalty?now+cfg.penaltySeconds*1000:0}};savePersistedRateState(next);const retry=penalty?cfg.penaltySeconds:Math.max(1,Math.ceil((60000-(now-recent[0]))/1000));return{allowed:false,nextState:next,retryAfterSec:retry,reason:`Rate limit reached for ${action}. Retry in ${retry}s.`};}
 const next={...state,[action]:{timestamps:[...recent,now],violations:0,blockedUntilMs:0}};savePersistedRateState(next);return{allowed:true,nextState:next,retryAfterSec:0};
}
export function loadPersistedBlocklist():string[]{try{const a=typeof localStorage!=='undefined'?JSON.parse(localStorage.getItem(BLOCK_KEY)||'[]'):[];return Array.isArray(a)?a.filter((x:unknown)=>typeof x==='string'&&x.length<=128).slice(0,5000):[];}catch{return[];}}
export function savePersistedBlocklist(ids:string[]):void{try{if(typeof localStorage!=='undefined')localStorage.setItem(BLOCK_KEY,JSON.stringify([...new Set(ids.filter(x=>typeof x==='string'&&x.length<=128))].slice(0,5000)));}catch{}}
