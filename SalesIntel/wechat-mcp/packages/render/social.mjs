import MarkdownIt from 'markdown-it';

const parser = new MarkdownIt();
export const socialTargets = ['youtube','instagram','facebook','x'];

function plainText(markdown) {
  const blocks = [];
  const images = [];
  for (const block of parser.parse(markdown, {})) {
    if (block.type === 'fence' || block.type === 'code_block') blocks.push(block.content.trim());
    if (block.type !== 'inline') continue;
    let text = '';
    let href;
    for (const part of block.children) {
      switch (part.type) {
        case 'text':
        case 'code_inline': text += part.content; break;
        case 'softbreak':
        case 'hardbreak': text += '\n'; break;
        case 'link_open': href = part.attrGet('href'); break;
        case 'link_close':
          if (/^https?:\/\//i.test(href) && !text.endsWith(href)) text += ' ' + href;
          break;
        case 'image': images.push({src:part.attrGet('src'),alt:part.content}); break;
      }
    }
    if (text.trim()) blocks.push(text.trim());
  }
  return {blocks,images};
}

// Keep URLs and grapheme clusters intact. This is a drafting budget, not X's validator.
function thread(text, warnings) {
  const posts = [];
  const segmenter = new Intl.Segmenter(undefined,{granularity:'grapheme'});
  let post = '';
  function push() {
    if (post.trim()) posts.push(post.trim());
    post = '';
  }
  for (const word of text.match(/https?:\/\/\S+|\s+|\S+/gu) || []) {
    if (Buffer.byteLength(post+word)>260) push();
    if (Buffer.byteLength(word)<=260 || /^https?:\/\//i.test(word)) {
      post += word;
      continue;
    }
    for (const {segment} of segmenter.segment(word)) {
      if (Buffer.byteLength(post+segment)>260) push();
      post += segment;
    }
  }
  push();
  warnings.push('串文按保守字节预算拆分，发布前请在 X 核对实际计数和断句。');
  return posts;
}

export function socialExport({platform,title,markdown},warnings,errors) {
  const {blocks,images} = plainText(markdown);
  if (blocks[0] === title) blocks.shift();
  const body = blocks.join('\n\n');
  const caption = [title,body].filter(Boolean).join('\n\n');
  const result = {platform,title,images,warnings,errors,mode:'export_only'};
  if (platform === 'youtube') {
    warnings.push('仅生成视频元数据，需另备视频文件。');
    if (Buffer.byteLength(body)>5000) warnings.push('简介超过本工具的 5000 字节建议值，请精简。');
    return {...result,format:'video_metadata',body};
  }
  if (platform === 'x') return {...result,format:'thread',body:thread(caption,warnings)};
  if (platform === 'instagram') {
    warnings.push('需要图片或视频素材，正文链接仅作为文字。');
    if ([...caption].length>2200) warnings.push('说明较长，请精简到 2200 字以内。');
    return {...result,format:'caption',body:caption};
  }
  return {...result,format:'page_post',body:caption};
}
