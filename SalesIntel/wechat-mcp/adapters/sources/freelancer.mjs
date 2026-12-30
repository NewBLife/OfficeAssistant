import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const run = promisify(execFile);
export async function freelancer(query,offset=0) {
  const url = new URL('https://www.freelancer.com/api/projects/0.1/projects/active/');
  url.search = new URLSearchParams({query,offset:String(offset),limit:'20',full_description:'true'});
  const {stdout} = await run('curl',['-q','-sS','-w','%{http_code}','--max-time','15',url.href],{maxBuffer:4*1024*1024});
  const status=Number(stdout.slice(-3));
  if(status!==200) throw Error("HTTP "+status);
  const data = JSON.parse(stdout.slice(0,-3));
  if (data.status !== 'success' || !Array.isArray(data.result?.projects)) throw new Error('项目接口异常');
  return data.result.projects;
}
