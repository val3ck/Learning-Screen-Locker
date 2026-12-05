import type {LiveTicket,TicketProject} from '../src/core/daily-tickets';

const root='https://api.github.com';
const repoPattern=/^[a-z\d][a-z\d-]{0,38}\/[a-z\d_.-]{1,100}$/i;
const shaPattern=/^[a-f\d]{40}$/;
type Issue={number:number;title:string;body:string|null;state:string;assignees:unknown[];pull_request?:unknown;labels:{name:string}[]};

async function github<T>(endpoint:string):Promise<T> {
  const response=await fetch(root+endpoint,{signal:AbortSignal.timeout(9000),headers:{Accept:'application/vnd.github+json'}});
  if(!response.ok)throw Error(response.status===403||response.status===429?
    'GitHub тимчасово обмежив запити. Спробуй пізніше.':`GitHub повернув ${response.status}.`);
  return response.json() as Promise<T>;
}
const skill = /paginat|page size|next page|404|not found|help (text|output)|option choices|configureoutput/i;
const sensitive = /security|cve|advisory|exploit|injection|xss|traversal|prototype pollution|denial of service|vulnerab/i;
const eligible = (issue:Issue)=>!issue.pull_request && issue.state==='open' && !issue.assignees.length &&
  !sensitive.test([issue.title,issue.body,...issue.labels.map(label=>label.name)].join(' '));

export async function liveSuggestions(project:TicketProject) {
  const entries=await github<Issue[]>(`/repos/${project.repo}/issues?state=open&sort=updated&per_page=30`);
  return entries.filter(issue=>eligible(issue)&&skill.test(issue.title))
    .slice(0,4).map(issue=>({number:issue.number,title:issue.title}));
}

export async function recheckIssue(repo:string,number:number) {
  const issue=await github<Issue>(`/repos/${repo}/issues/${number}`);
  if(issue.pull_request||sensitive.test([issue.title,issue.body,...issue.labels.map(label=>label.name)].join(' ')))
    throw Error('Ця задача не підходить для щоденної практики.');
  if(issue.state==='closed')return {issue,status:'closed' as const};
  if(issue.assignees.length)return {issue,status:'claimed' as const};
  const [comments,search]=await Promise.all([
    github<{body:string}[]>(`/repos/${repo}/issues/${number}/comments?per_page=20`),
    github<{total_count:number}>('/search/issues?q='+encodeURIComponent(`repo:${repo} is:pr is:open "#${number}"`)+'&per_page=1'),
  ]);
  const claimed=search.total_count>0||comments.some(entry=>/\b(i(?:'d| would) like to (work|take)|can i (work|take|try)|i(?:'m| am) working on|assign (this to )?me)\b/i.test(entry.body));
  return {issue,status:claimed?'claimed' as const:'available' as const};
}

export async function takeLive(project:TicketProject,number:number):Promise<LiveTicket> {
  const {issue,status}=await recheckIssue(project.repo,number);
  if(status!=='available')throw Error('Тікет уже взяли або закрили. Вибери іншу задачу.');
  const repo=await github<{default_branch:string}>(`/repos/${project.repo}`);
  const commit=await github<{sha:string}>(`/repos/${project.repo}/commits/${encodeURIComponent(repo.default_branch)}`);
  if(!shaPattern.test(commit.sha))throw Error('GitHub повернув некоректну версію.');
  return {repo:project.repo,number,title:issue.title,base:repo.default_branch,revision:commit.sha,status};
}

export async function verifyFork(fork:string,upstream:string) {
  if(!repoPattern.test(fork))throw Error('Введи назву своєї копії у форматі користувач/репозиторій.');
  const repo=await github<{fork:boolean;source?:{full_name:string}}>(`/repos/${fork}`);
  if(!repo.fork||repo.source?.full_name.toLowerCase()!==upstream.toLowerCase())throw Error('Ця копія має належати до вихідного проєкту задачі.');
}

export function pullForm(live:LiveTicket,fork:string,branch:string) {
  const [owner]=fork.split('/');
  const compare=encodeURIComponent(live.base)+'...'+encodeURIComponent(owner+':'+branch);
  const url=new URL(`https://github.com/${live.repo}/compare/${compare}`);
  url.searchParams.set('expand','1');
  url.searchParams.set('title',live.title);
  url.searchParams.set('body',`Refs #${live.number}\n\n## What was wrong?\n\n## What changed?\n\n## How did you verify it?\n`);
  return url.href;
}

export async function refreshLive(live:LiveTicket,number?:number):Promise<LiveTicket> {
  const pr=number??live.pr;
  if(pr){
    const [result,issue]=await Promise.all([
      github<{state:string;merged:boolean;base:{repo:{full_name:string}};body:string|null}>(`/repos/${live.repo}/pulls/${pr}`),
      github<Issue>(`/repos/${live.repo}/issues/${live.number}`),
    ]);
    if(result.base.repo.full_name.toLowerCase()!==live.repo.toLowerCase()||
      !new RegExp(`(?:#|/issues/)${live.number}\\b`).test(result.body??''))throw Error('PR має посилатися на цей тікет.');
    return {...live,pr,status:result.merged?'merged':result.state==='closed'?'closed':'published',
      issueState:issue.state==='closed'?'closed':'open'};
  }
  const {status}=await recheckIssue(live.repo,live.number);
  return {...live,status,issueState:status==='closed'?'closed':'open'};
}
