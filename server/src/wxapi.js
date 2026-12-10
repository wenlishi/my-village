// 微信开放接口封装：登录凭证校验、内容安全、订阅消息。
// 演示模式（无 AppID/Secret）下全部走本地桩，方便本机先跑通流程。
const config = require('./config');

let tokenCache = { token: '', expire: 0 };

async function httpJson(url, options) {
  const res = await fetch(url, options);
  return res.json();
}

async function getAccessToken() {
  if (config.DEMO_MODE) return 'demo-token';
  if (tokenCache.token && Date.now() < tokenCache.expire - 60000) return tokenCache.token;
  const url = `https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=${config.WX_APPID}&secret=${config.WX_APPSECRET}`;
  const data = await httpJson(url);
  if (!data.access_token) throw new Error('获取 access_token 失败: ' + JSON.stringify(data));
  tokenCache = { token: data.access_token, expire: Date.now() + data.expires_in * 1000 };
  return tokenCache.token;
}

// code2session：小程序 wx.login 拿到的 code 换 openid
async function code2session(code) {
  if (config.DEMO_MODE) {
    // 演示身份：种子村民（审核方视角），与 vc.js getUser() 一致
    return { openid: 'seed_3', unionid: null };
  }
  const url = `https://api.weixin.qq.com/sns/jscode2session?appid=${config.WX_APPID}&secret=${config.WX_APPSECRET}&js_code=${code}&grant_type=authorization_code`;
  const data = await httpJson(url);
  if (data.errcode) throw new Error('code2session 失败: ' + JSON.stringify(data));
  return data;
}

// 文本内容安全：申请留言、评论、动态都过这道
async function msgSecCheck(text, openid, scene = 2) {
  if (config.DEMO_MODE) return { pass: true };
  const token = await getAccessToken();
  const url = `https://api.weixin.qq.com/wxa/msg_sec_check?access_token=${token}`;
  const data = await httpJson(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content: String(text || ''), version: 2, scene, openid }),
  });
  // result.suggest: pass / review / risk
  const suggest = data.result && data.result.suggest;
  return { pass: suggest === 'pass', suggest, label: data.result && data.result.label };
}

// 语音异步质检：结果通过回调返回，这里只负责提交任务
async function mediaCheckAsync(mediaUrl, openid) {
  if (config.DEMO_MODE) return { pass: true, trace_id: '' };
  const token = await getAccessToken();
  const url = `https://api.weixin.qq.com/wxa/media_check_async?access_token=${token}`;
  return httpJson(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ media_url: mediaUrl, media_type: 2, version: 2, scene: 2, openid }),
  });
}

// 订阅消息：审核结果 / 新申请提醒。模板 ID 从环境变量读，没配就跳过。
async function sendSubscribeMessage(openid, templateId, data, page) {
  if (config.DEMO_MODE || !templateId) return { skipped: true };
  const token = await getAccessToken();
  const url = `https://api.weixin.qq.com/cgi-bin/message/subscribe/send?access_token=${token}`;
  return httpJson(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ touser: openid, template_id: templateId, data, page: page || '' }),
  });
}

module.exports = { code2session, msgSecCheck, mediaCheckAsync, sendSubscribeMessage, getAccessToken };
