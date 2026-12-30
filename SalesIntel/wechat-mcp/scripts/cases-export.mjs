// Render a local Odoo draft package without writing to the website.
import {readFileSync} from 'node:fs';
import {z} from 'zod';
import {registerRender} from '../packages/render/index.mjs';

const input = JSON.parse(readFileSync(process.argv[2], 'utf8'));
registerRender((name, description, schema, run) => {
  if (name !== 'odoo_multilingual') return;
  const args = z.object(schema).parse({
    ...input, theme: 'bamboo', content_type: 'overseas_cases', blog_id: 6
  });
  const result = run(args);
  if (result.errors.length) throw new Error(result.errors.join('\n'));
  console.log(JSON.stringify(result));
});
