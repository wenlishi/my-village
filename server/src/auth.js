// 极简 JWT：用 node:crypto 做 HMAC 签名，不引第三方依赖。
// 有效期 30 天，小程序端登录一次长期免登。
const crypto = require('node:crypto');
const config = require('./config');

const TTL = 30 * 86400;

function b64url(buf) {
  return Buffer.from(buf).toString('base64url');
}

function sign(openid) {
  const payload = b64url(JSON.stringify({ sub: openid, exp: Math.floor(Date.now() / 1000) + TTL }));
  const sig = crypto.createHmac('sha256', config.JWT_SECRET).update(payload).digest('base64url');
  return payload + '.' + sig;
}

function verify(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expect = crypto.createHmac('sha256', config.JWT_SECRET).update(payload).digest('base64url');
  // 定长比较，防时序侧信道
  const a = Buffer.from(sig), b = Buffer.from(expect);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.sub || data.exp < Math.floor(Date.now() / 1000)) return null;
    return data.sub;
  } catch (_) { return null; }
}

function fromHeader(req) {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Bearer ')) return null;
  return verify(h.slice(7));
}

module.exports = { sign, verify, fromHeader };
