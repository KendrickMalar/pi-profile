import {execFile} from 'node:child_process';import {join,resolve} from 'node:path';
export type Account='kuno'|'muu'|'rbx';
export type Tool=(args:string[])=>Promise<{code:number;stdout:string;stderr:string}>;
export function accountFromAgentDir(agentDir:string|undefined,home:string):Account|undefined{
 if(!agentDir)return 'kuno';const dir=resolve(agentDir);
 for(const[name,account]of[['agent','kuno'],['agent-muu','muu'],['agent-rbx','rbx']]as const)if(dir===resolve(join(home,'.pi',name)))return account;
 return undefined;
}
// kec-orb-tool を呼ぶ実体。終了コードは error.code が数値ならそれ、無ければ 1。
export const realKecOrbTool:Tool=args=>new Promise(done=>execFile('kec-orb-tool',args,(error,stdout,stderr)=>done({code:error?(typeof error.code==='number'?error.code:1):0,stdout:String(stdout),stderr:String(stderr)||(error?error.message:'')})));
const PROFILE=/^[a-z0-9-]{1,40}$/;
export async function runSpawn(o:{pane?:string;name?:string;mac?:string;args:string[];env:NodeJS.ProcessEnv;home:string;cwd:string;tool:Tool}):Promise<number>{
 if(o.pane!==undefined){process.stderr.write('--pane は使えません。pi-profile spawn --name <名前>（中で kec-orb-tool spawn）を使ってください\n');return 2;}
 if(o.args.length>0){process.stderr.write('Pi の引数は渡せません（kec-orb-tool spawn は任意の起動語を受けません）\n');return 2;}
 const account=accountFromAgentDir(o.env.PI_CODING_AGENT_DIR,o.home);
 if(!account){process.stderr.write('PI_CODING_AGENT_DIR が既知のアカウントではないため起動を拒否しました\n');return 1;}
 const profileId=o.env.PI_PROFILE_ACTIVE||'standard';
 if(!PROFILE.test(profileId)){process.stderr.write('Profile 名は小文字の英数字とハイフンだけの 1〜40 文字にしてください: '+profileId+'\n');return 1;}
 if(!o.env.PI_PROFILE_ACTIVE)process.stderr.write('PI_PROFILE_ACTIVE がないため標準 Profile で起動しました\n');
 const r=await o.tool(['spawn','--agent','pi','--in','host','--profile',profileId,'--account',account,'--cwd',o.cwd,'--prompt','none',...(o.name?['--name',o.name]:[]),...(o.mac?['--mac',o.mac]:[])]);
 if(r.code!==0){process.stderr.write(r.stderr);return r.code;}
 const fqn=/^fqn=(.+)$/m.exec(r.stdout);
 if(!fqn){process.stderr.write('kec-orb-tool spawn の結果に fqn= の行がありませんでした\n');return 1;}
 process.stdout.write(fqn[1]+'\n');return 0;
}
