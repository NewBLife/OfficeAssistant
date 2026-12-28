import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';
import {httpServer} from './http.mjs';
import {createMcp} from './gateway.mjs';

process.umask(0o077);
if (process.argv.includes('--http')) {
  const port = Number(process.env.MCP_PORT || 8787);
  if (!Number.isInteger(port) || port<1 || port>65535) throw new Error('MCP_PORT 无效');
  httpServer(createMcp,process.env.MCP_BEARER_TOKEN).listen(port,'127.0.0.1');
} else {
  await createMcp().connect(new StdioServerTransport());
}
