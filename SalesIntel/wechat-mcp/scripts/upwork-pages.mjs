import {z} from 'zod';

// Only the client extracts these public fields. Never persist account or OAuth data.
const id=z.string().regex(/^(?:upwork:)?[0-9]+$/).transform(value=>'upwork:'+value.replace(/^upwork:/,''));
const page=z.object({
  cursor:z.string().min(1).nullish(),
  next_cursor:z.string().min(1).nullish(),
  hasMore:z.boolean(),
  jobs:z.array(z.object({id}))
});

export function officialPages(input){
  const seen=new Set();
  return z.array(page).parse(input).map(({cursor,next_cursor,hasMore,jobs})=>{
    if(hasMore!==Boolean(next_cursor) || (next_cursor && seen.has(next_cursor)))
      throw Error('Upwork 分页不完整或游标重复');
    if(next_cursor) seen.add(next_cursor);
    return {cursor,next_cursor,projects:jobs.map(({id})=>({source:'upwork',id})),
      source_status:{upwork:{status:jobs.length?'success':'empty',complete:!hasMore}}};
  });
}
