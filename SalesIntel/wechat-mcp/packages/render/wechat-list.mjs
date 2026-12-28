// WeChat may turn whitespace between <li> elements into additional items.
// Output explicit markers inside ordinary paragraphs, never editor-managed lists.
export function flattenLists(tokens) {
  const stack=[];
  const result=[];
  for (const token of tokens) {
    switch (token.type) {
      case 'ordered_list_open':
      case 'bullet_list_open':
        stack.push({next:token.type==='ordered_list_open'?Number(token.attrGet('start')??1):null});
        continue;
      case 'ordered_list_close':
      case 'bullet_list_close':
        stack.pop();
        continue;
      case 'list_item_open':
        stack.at(-1).pending=true;
        continue;
      case 'list_item_close':
        stack.at(-1).pending=false;
        continue;
    }
    if (stack.length) {
      if (token.type==='paragraph_open'||token.type==='paragraph_close') token.hidden=false;
      const list=stack.at(-1);
      if (list.pending && token.type==='inline' && token.content.trim()) {
        const marker=new token.constructor('text','',0);
        marker.content='　'.repeat(stack.length-1)+(list.next===null?'• ':list.next++ + '. ');
        token.children.unshift(marker);
        list.pending=false;
      }
    }
    result.push(token);
  }
  return result;
}
