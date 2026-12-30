import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {wechat} from './adapters/platforms/wechat.mjs';
import {registerRender} from './packages/render/index.mjs';
import {registerPublish} from './packages/publish/index.mjs';
import {registerAnalytics} from './packages/analytics/index.mjs';
import {mailConfig} from './packages/mail/config.mjs';
import {registerMail} from './packages/mail/index.mjs';
import {registerCollect} from './packages/collect/index.mjs';
import {registerEcosystem} from './packages/ecosystem/index.mjs';

export function createMcp({request=wechat,state=new URL('./state/',import.meta.url),mailAccounts=mailConfig(process.env),mailAdapters}={}) {
  const server = new McpServer({name:'salesintel', version:'0.5.1'});
  function tool(name,description,inputSchema,run,write=false) {
    server.registerTool(name,{description,inputSchema,annotations:{readOnlyHint:!write,destructiveHint:false}},async args=>{
      try {
        const result=await run(args);
        return {content:[{type:'text',text:JSON.stringify(result)}]};
      } catch (e) {
        return {isError:true,content:[{type:'text',text:e.message}]};
      }
    });
  }
  registerRender(tool);
  registerPublish(tool,request);
  const snapshots = registerAnalytics(tool,request,state);
  registerCollect(tool,snapshots);
  registerEcosystem(tool,state);
  registerMail(tool,{accounts:mailAccounts,state,adapters:mailAdapters});
  return server;
}
