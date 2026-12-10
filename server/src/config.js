const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const ROOT = path.join(__dirname, '..');

module.exports = {
  ROOT,
  PORT: Number(process.env.PORT) || 3000,
  // 开发期没有 AppID/Secret 时自动进“演示模式”：登录接口放一个固定测试身份，
  // 内容安全与订阅消息跳过。正式上线填好 appid/secret 即自动退出演示模式。
  DEMO_MODE: !process.env.WX_APPID || !process.env.WX_APPSECRET,
  WX_APPID: process.env.WX_APPID || '',
  WX_APPSECRET: process.env.WX_APPSECRET || '',
  JWT_SECRET: process.env.JWT_SECRET || 'dev-only-secret-change-me',
  DB_PATH: path.join(ROOT, 'data', 'village.db'),
  UPLOAD_DIR: path.join(ROOT, 'uploads'),
  MAX_VOICE_MB: Number(process.env.MAX_VOICE_MB) || 10,
  // 被驳回申请里的语音保留天数，到期清理（隐私要求）
  REJECTED_VOICE_TTL_DAYS: Number(process.env.REJECTED_VOICE_TTL_DAYS) || 30,
  CORS_ORIGIN: process.env.CORS_ORIGIN || '*',
};
