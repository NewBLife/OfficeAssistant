let token;
let expires = 0;
let pending;
async function request(path, body, auth) {
  const url = new URL(path,'https://api.weixin.qq.com');
  if (auth) url.searchParams.set('access_token',auth);
  const json = !(body instanceof FormData);
  let data;
  try {
    const res = await fetch(url,{
      method:'POST', redirect:'error',signal:AbortSignal.timeout(25000),
      headers:json ? {'content-type':'application/json'} : {},
      body:json ? JSON.stringify(body) : body
    });
    if (!res.ok) throw new Error();
    data = await res.json();
    if (!data || typeof data !== 'object') throw new Error();
  } catch {
    throw new Error('微信请求未获有效响应；写操作结果未知，先核对素材或草稿，勿直接重试');
  }
  if (data.errcode) {
    const hints = {40164:'检查服务器出口 IP 白名单',48001:'当前账号没有接口权限，请使用人工方式',
      40013:'检查 AppID',40125:'检查 AppSecret',40014:'令牌无效',42001:'令牌过期'};
    if ([40014,42001].includes(data.errcode)) expires=0;
    throw new Error('微信错误 '+Number(data.errcode)+'：'+(hints[data.errcode] || '请核对接口权限与请求参数'));
  }
  return data;
}

async function refresh() {
  const {WECHAT_APP_ID:appid,WECHAT_APP_SECRET:secret}=process.env;
  if (!appid || !secret) throw new Error('未配置公众号凭据，离线工具仍可使用');
  const data=await request('/cgi-bin/stable_token',{grant_type:'client_credential',appid,secret,force_refresh:false});
  if (!data.access_token) throw new Error('微信未返回令牌');
  token=data.access_token;
  expires=Date.now()+Math.max(0,Number(data.expires_in)-180)*1000;
}

export async function wechat(path,body) {
  if (Date.now() >= expires || !token) {
    pending ??= refresh().finally(()=>{pending=undefined});
    await pending;
  }
  return request(path,body,token);
}
