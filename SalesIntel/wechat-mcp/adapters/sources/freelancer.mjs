import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const run = promisify(execFile);
export async function freelancer(query) {
  const url = new URL('https://www.freelancer.com/api/projects/0.1/projects/active/');
  url.search = new URLSearchParams({query,limit:'20',full_description:'true'});
  const {stdout} = await run('curl',['-q','-fsS','--max-time','15',url.href],{maxBuffer:4*1024*1024});
  const data = JSON.parse(stdout);
  if (data.status !== 'success' || !Array.isArray(data.result?.projects)) throw new Error('项目接口异常');
  return data.result.projects;
}
