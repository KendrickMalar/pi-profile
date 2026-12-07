import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {delimiter,join} from 'node:path';
import {execFile} from 'node:child_process';
import {fileURLToPath} from 'node:url';

async function api(){assert.ok(existsSync(new URL('../../src/spawn.ts',import.meta.url)),'spawn not implemented');return import('../../src/spawn.ts');}

const HOME='/h',CWD='/w/proj',OK='fqn=sovereign.alps.x.y\nmac=alps\nplace=host\n';
const MUU={PI_PROFILE_ACTIVE:'developer',PI_CODING_AGENT_DIR:HOME+'/.pi/agent-muu'};
type Res={code:number;stdout:string;stderr:string};
type Tool=(args:string[])=>Promise<Res>;
type Opts={pane?:string;name?:string;mac?:string;args:string[];env:NodeJS.ProcessEnv;home:string;cwd:string;tool:Tool};

// tool の偽物。呼ばれた引数を記録し、与えた応答を返す。
function stub(reply:Partial<Res>={}){
 const calls:string[][]=[];
 const tool:Tool=async a=>{calls.push(a);return{code:reply.code??0,stdout:reply.stdout??OK,stderr:reply.stderr??''};};
 return{calls,tool};
}
function opts(tool:Tool,env:NodeJS.ProcessEnv,extra:Partial<Opts>={}):Opts{return{args:[],home:HOME,cwd:CWD,tool,env,...extra};}
// kec-orb-tool spawn に渡る期待の引数列。
function expectedArgs(profile:string,account:string,name?:string,mac?:string){
 return['spawn','--agent','pi','--in','host','--profile',profile,'--account',account,'--cwd',CWD,'--prompt','none',...(name?['--name',name]:[]),...(mac?['--mac',mac]:[])];
}
async function capture(fn:()=>Promise<number>){
 let out='',err='';
 const ow=process.stdout.write,ew=process.stderr.write;
 process.stdout.write=((s:string)=>{out+=s;return true;}) as typeof process.stdout.write;
 process.stderr.write=((s:string)=>{err+=s;return true;}) as typeof process.stderr.write;
 try{const code=await fn();return{code,out,err};}finally{process.stdout.write=ow;process.stderr.write=ew;}
}

test('正常: kec-orb-tool spawn を 1 回だけ仕様どおりの引数で呼び、FQN を 1 行出して 0 を返す',async()=>{
 const a=await api(),s=stub(),r=await capture(()=>a.runSpawn(opts(s.tool,MUU,{name:'x'})));
 assert.equal(r.code,0);
 assert.equal(s.calls.length,1);
 assert.deepEqual(s.calls[0],expectedArgs('developer','muu','x'));
 assert.equal(r.out,'sovereign.alps.x.y\n');
 assert.equal(r.err,'');
});

test('name 未指定なら --name を付けず、mac があれば末尾に --mac を付ける',async()=>{
 const a=await api(),s=stub(),r1=await capture(()=>a.runSpawn(opts(s.tool,MUU)));
 assert.equal(r1.code,0);
 assert.deepEqual(s.calls[0],expectedArgs('developer','muu'));
 assert.ok(!s.calls[0].includes('--name'));
 const s2=stub(),r2=await capture(()=>a.runSpawn(opts(s2.tool,MUU,{name:'x',mac:'alps'})));
 assert.equal(r2.code,0);
 assert.deepEqual(s2.calls[0],expectedArgs('developer','muu','x','alps'));
 assert.deepEqual(s2.calls[0].slice(-2),['--mac','alps']);
});

test('PI_PROFILE_ACTIVE が未設定なら standard で呼び、標準 Profile で起動した旨を stderr に出す',async()=>{
 const a=await api(),s=stub(),r=await capture(()=>a.runSpawn(opts(s.tool,{PI_CODING_AGENT_DIR:HOME+'/.pi/agent-muu'},{name:'x'})));
 assert.equal(r.code,0);
 assert.deepEqual(s.calls[0],expectedArgs('standard','muu','x'));
 assert.ok(r.err.includes('PI_PROFILE_ACTIVE がないため標準 Profile で起動しました'),r.err);
 assert.equal(r.out,'sovereign.alps.x.y\n');
});

test('口座（kuno・muu・rbx）× Profile（developer・research・未設定）の組み合わせが仕様どおりに呼ばれる',async()=>{
 const a=await api();
 const accounts:[string,string|undefined,string][]=[
  ['kuno',undefined,'kuno'],['kuno',HOME+'/.pi/agent','kuno'],
  ['muu',HOME+'/.pi/agent-muu','muu'],['rbx',HOME+'/.pi/agent-rbx','rbx'],
 ];
 for(const[label,dir,account]of accounts)for(const profile of['developer','research',undefined]){
  const env:NodeJS.ProcessEnv={};if(dir)env.PI_CODING_AGENT_DIR=dir;if(profile)env.PI_PROFILE_ACTIVE=profile;
  const s=stub(),r=await capture(()=>a.runSpawn(opts(s.tool,env,{name:'x'})));
  const where=label+' dir='+String(dir)+' profile='+String(profile);
  assert.equal(r.code,0,where);
  assert.equal(s.calls.length,1,where);
  assert.deepEqual(s.calls[0],expectedArgs(profile??'standard',account,'x'),where);
 }
});

test('kec-orb-tool が非0を返したら同じ code を返し、stderr を中継し、標準出力には何も出さない',async()=>{
 const a=await api(),s=stub({code:71,stdout:'',stderr:'kec-orb-tool: 断られました\n'}),r=await capture(()=>a.runSpawn(opts(s.tool,MUU,{name:'x'})));
 assert.equal(r.code,71);
 assert.ok(r.err.includes('kec-orb-tool: 断られました'),r.err);
 assert.equal(r.out,'');
});

test('kec-orb-tool が 0 でも fqn= 行が無ければ 1 を返し、説明を stderr に出す',async()=>{
 const a=await api(),s=stub({code:0,stdout:'mac=alps\nplace=host\n'}),r=await capture(()=>a.runSpawn(opts(s.tool,MUU,{name:'x'})));
 assert.equal(r.code,1);
 assert.equal(s.calls.length,1);
 assert.notEqual(r.err,'');
 assert.equal(r.out,'');
});

test('pane が指定されたら（どんな値でも）tool を呼ばず 2 を返し、案内を stderr に出す',async()=>{
 const a=await api();
 for(const pane of['w1:p1','','w1 p1']){
  const s=stub(),r=await capture(()=>a.runSpawn(opts(s.tool,MUU,{pane})));
  const where='pane='+JSON.stringify(pane);
  assert.equal(r.code,2,where);
  assert.equal(s.calls.length,0,where);
  assert.ok(r.err.includes('--pane は使えません。pi-profile spawn --name <名前>（中で kec-orb-tool spawn）を使ってください'),where+' '+r.err);
  assert.equal(r.out,'',where);
 }
});

test('Pi の引数が 1 つでもあれば tool を呼ばず 2 を返す',async()=>{
 const a=await api();
 for(const args of[['--model','x'],['']]){
  const s=stub(),r=await capture(()=>a.runSpawn(opts(s.tool,MUU,{args,name:'x'})));
  assert.equal(r.code,2,JSON.stringify(args));
  assert.equal(s.calls.length,0,JSON.stringify(args));
  assert.ok(r.err.includes('Pi の引数は渡せません'),r.err);
 }
});

test('PI_CODING_AGENT_DIR が既知のアカウントでなければ tool を呼ばず 1 を返す',async()=>{
 const a=await api();
 for(const dir of['/elsewhere/.pi/agent',HOME+'/.pi/agent-other']){
  const s=stub(),r=await capture(()=>a.runSpawn(opts(s.tool,{PI_PROFILE_ACTIVE:'developer',PI_CODING_AGENT_DIR:dir},{name:'x'})));
  assert.equal(r.code,1,dir);
  assert.equal(s.calls.length,0,dir);
 }
});

test('PI_PROFILE_ACTIVE が形式に合わなければ tool を呼ばず 1 を返す',async()=>{
 const a=await api();
 for(const p of['a b','A','x/y','a_b','a'.repeat(41)]){
  const s=stub(),r=await capture(()=>a.runSpawn(opts(s.tool,{PI_PROFILE_ACTIVE:p,PI_CODING_AGENT_DIR:HOME+'/.pi/agent-muu'},{name:'x'})));
  assert.equal(r.code,1,JSON.stringify(p));
  assert.equal(s.calls.length,0,JSON.stringify(p));
 }
});

test('PI_PROFILE_ACTIVE の境界: 40 文字・数字とハイフンだけの名前は通る',async()=>{
 const a=await api();
 for(const p of['a'.repeat(40),'p-1']){
  const s=stub(),r=await capture(()=>a.runSpawn(opts(s.tool,{PI_PROFILE_ACTIVE:p,PI_CODING_AGENT_DIR:HOME+'/.pi/agent-muu'},{name:'x'})));
  assert.equal(r.code,0,p);
  assert.deepEqual(s.calls[0],expectedArgs(p,'muu','x'),p);
 }
});

test('accountFromAgentDir は kuno・muu・rbx の既知の dir だけを口座に変え、それ以外は undefined',async()=>{
 const a=await api();
 assert.equal(a.accountFromAgentDir(undefined,HOME),'kuno');
 assert.equal(a.accountFromAgentDir(HOME+'/.pi/agent',HOME),'kuno');
 assert.equal(a.accountFromAgentDir(HOME+'/.pi/agent-muu',HOME),'muu');
 assert.equal(a.accountFromAgentDir(HOME+'/.pi/agent-rbx/',HOME),'rbx');
 assert.equal(a.accountFromAgentDir(HOME+'/.pi/agent-other',HOME),undefined);
});

// ---- 別プロセスの CLI（代表 1 件）----
const REPO=fileURLToPath(new URL('../../',import.meta.url));
type Run={code:number;stdout:string;stderr:string};
function runChild(file:string,args:string[],cwd:string,env:NodeJS.ProcessEnv):Promise<Run>{
 return new Promise(done=>execFile(file,args,{cwd,env,timeout:30000},(error,stdout,stderr)=>{
  done({code:error?(typeof error.code==='number'?error.code:1):0,stdout:String(stdout),stderr:String(stderr)});
 }));
}
// 偽の kec-orb-tool と偽の herdr を置く。引数と herdr の呼び出しは印のファイルに残す。
function fakeBin(dir:string){
 mkdirSync(dir,{recursive:true});
 writeFileSync(join(dir,'kec-orb-tool'),'#!/bin/sh\nprintf \'%s\\n\' "$@" > "$KEC_FAKE_ARGS"\nprintf \'fqn=sovereign.alps.x.y\\nmac=alps\\nplace=host\\n\'\nexit "${KEC_FAKE_EXIT:-0}"\n',{mode:0o755});
 writeFileSync(join(dir,'herdr'),'#!/bin/sh\ntouch "$KEC_FAKE_HERDR_MARK"\nexit 1\n',{mode:0o755});
}

test('CLI 代表 1 件: spawn --name x は kec-orb-tool spawn を 1 回だけ呼び、FQN を出す（herdr は呼ばない）',async()=>{
 const d=mkdtempSync(join(tmpdir(),'spawn-cli-')),home=join(d,'home'),argsFile=join(d,'args'),mark=join(d,'herdr-called');
 try{
  const dir=join(d,'fake');
  fakeBin(dir);
  const env={PATH:dir+delimiter+String(process.env.PATH),HOME:home,PI_PROFILE_ACTIVE:'developer',PI_CODING_AGENT_DIR:join(home,'.pi','agent-muu'),KEC_FAKE_ARGS:argsFile,KEC_FAKE_HERDR_MARK:mark,KEC_FAKE_EXIT:'0'};
  const r=await runChild(process.execPath,['--experimental-strip-types','src/cli.ts','spawn','--name','x'],REPO,env);
  assert.equal(r.code,0,r.stderr);
  assert.equal(r.stdout,'sovereign.alps.x.y\n');
  const cwd=realpathSync(REPO);
  assert.deepEqual(readFileSync(argsFile,'utf8').split('\n').slice(0,-1),['spawn','--agent','pi','--in','host','--profile','developer','--account','muu','--cwd',cwd,'--prompt','none','--name','x']);
  assert.equal(existsSync(mark),false,'herdr を呼んでいます');
 }finally{rmSync(d,{recursive:true,force:true});}
});

test('CLI 代表 1 件: spawn --pane は終了 2 で案内し、kec-orb-tool も herdr も呼ばない',async()=>{
 const d=mkdtempSync(join(tmpdir(),'spawn-cli-')),home=join(d,'home'),argsFile=join(d,'args'),mark=join(d,'herdr-called');
 try{
  const dir=join(d,'fake');
  fakeBin(dir);
  const env={PATH:dir+delimiter+String(process.env.PATH),HOME:home,PI_PROFILE_ACTIVE:'developer',PI_CODING_AGENT_DIR:join(home,'.pi','agent-muu'),KEC_FAKE_ARGS:argsFile,KEC_FAKE_HERDR_MARK:mark,KEC_FAKE_EXIT:'0'};
  const r=await runChild(process.execPath,['--experimental-strip-types','src/cli.ts','spawn','--pane','w1:p1'],REPO,env);
  assert.equal(r.code,2,r.stderr);
  assert.ok(r.stderr.includes('--pane は使えません。pi-profile spawn --name <名前>（中で kec-orb-tool spawn）を使ってください'),r.stderr);
  assert.equal(r.stdout,'');
  assert.equal(existsSync(argsFile),false,'kec-orb-tool を呼んでいます');
  assert.equal(existsSync(mark),false,'herdr を呼んでいます');
 }finally{rmSync(d,{recursive:true,force:true});}
});

test('本物の spawn の約束: 依頼文を渡さないので --prompt none を付ける（無ければ本物は終了 2 で断る）',async()=>{
 const a=await api();
 const calls:string[][]=[];
 const real:Tool=async args=>{
  calls.push(args);
  const i=args.indexOf('--prompt');
  if(!(i>=0&&args[i+1]==='none'))return{code:2,stdout:'',stderr:'kec-orb-tool spawn: 依頼文を書いてください（--prompt none のときだけ省けます）\n'};
  return{code:0,stdout:OK,stderr:''};
 };
 const r=await capture(()=>a.runSpawn(opts(real,MUU,{name:'x'})));
 assert.equal(r.code,0,r.err);
 assert.equal(calls.length,1);
 assert.equal(calls[0][calls[0].indexOf('--prompt')+1],'none');
 assert.equal(r.out,'sovereign.alps.x.y\n');
});
