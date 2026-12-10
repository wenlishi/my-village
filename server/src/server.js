const config = require('./config');
const db = require('./db');
const app = require('./app');

db.init();
// 启动时清理过期语音（被驳回 30 天后）
try { db.cleanExpiredVoices(); } catch (e) { console.warn('清理过期语音失败:', e.message); }

// 每天清理一次
const day = 86400000;
setInterval(() => {
  try { db.cleanExpiredVoices(); } catch (e) { console.warn('清理过期语音失败:', e.message); }
}, day).unref();

app.listen(config.PORT, '0.0.0.0', () => {
  console.log(`村子后端已启动: http://0.0.0.0:${config.PORT}`);
  console.log(`模式: ${config.DEMO_MODE ? '演示（无微信凭证，跳过内容安全/订阅消息）' : '正式'}`);
  console.log(`数据库: ${config.DB_PATH}`);
});
