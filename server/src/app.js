const path = require('node:path');
const fs = require('node:fs');
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const config = require('./config');
const db = require('./db');
const auth = require('./auth');
const wx = require('./wxapi');

const app = express();
app.disable('x-powered-by');
app.use(cors({ origin: config.CORS_ORIGIN }));
app.use(express.json({ limit: '1mb' }));

// ---- 通用工具 ----
const err = (res, status, msg) => res.status(status).json({ error: msg });
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// 鉴权中间件：所有 /api 下除登录/meta 外都要带 token
function requireUser(req, res, next) {
  const openid = auth.fromHeader(req);
  if (!openid) return err(res, 401, '请先登录');
  const user = db.getUser(openid);
  if (!user) return err(res, 401, '用户不存在');
  req.openid = openid;
  req.user = user;
  next();
}
// 只有村民/种子村民能投票、评论、听语音
function requireVillager(req, res, next) {
  if (!['villager', 'seed'].includes(req.user.role)) return err(res, 403, '进村后才能操作');
  next();
}

// ---- 静态资源：语音文件。按角色限制访问（语音属敏感个人信息）----
const upload = multer({
  dest: config.UPLOAD_DIR,
  limits: { fileSize: config.MAX_VOICE_MB * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (/^audio\//.test(file.mimetype) || /\.(silk|amr|mp3|wav|m4a|webm)$/i.test(file.originalname)) cb(null, true);
    else cb(new Error('只接受音频文件'));
  },
});

// ---- 路由 ----

// 健康检查
app.get('/health', (req, res) => res.json({ ok: true, time: Date.now() }));

// 前端常量：HOUSES / QUESTIONS / REVIEW 等从服务端下发，前端不再硬编码
app.get('/api/meta', (req, res) => {
  res.json({
    houses: db.HOUSES,
    questions: db.QUESTIONS,
    voicePrompt: db.VOICE_PROMPT,
    review: db.REVIEW,
    feedTags: db.FEED_TAGS,
    demoMode: config.DEMO_MODE,
  });
});

// 登录：wx.login 的 code 换 openid，签发 token
app.post('/api/auth/login', wrap(async (req, res) => {
  const { code, name, house } = req.body || {};
  if (!code) return err(res, 400, '缺少 code');
  try {
    const session = await wx.code2session(code);
    const user = db.upsertUser(session.openid, name, house);
    res.json({ token: auth.sign(session.openid), user: {
      openid: user.openid, name: user.name, house: user.house,
      role: user.role, seed: !!user.seed,
    }});
  } catch (e) {
    err(res, 502, '登录失败：' + e.message);
  }
}));

app.get('/api/me', requireUser, (req, res) => {
  const u = req.user;
  res.json({ openid: u.openid, name: u.name, house: u.house, role: u.role, seed: !!u.seed });
});

// 语音上传：村民或申请者都能传。返回文件名，前端提交申请时带上。
app.post('/api/upload/voice', requireUser, upload.single('voice'), (req, res) => {
  if (!req.file) return err(res, 400, '没有收到音频文件');
  res.json({ voiceFile: req.file.filename });
});

// 语音文件访问：仅村民可读，防止外人直接抓 URL
app.get('/api/voice/:file', requireUser, requireVillager, (req, res) => {
  const name = path.basename(req.params.file);
  const file = path.join(config.UPLOAD_DIR, name);
  if (!fs.existsSync(file)) return err(res, 404, '语音不存在');
  res.setHeader('Content-Type', 'audio/mpeg');
  res.setHeader('Cache-Control', 'private, max-age=86400');
  fs.createReadStream(file).pipe(res);
});

// 申请列表
app.get('/api/applications', requireUser, (req, res) => {
  res.json({ list: db.listApplications(req.openid) });
});

// 提交申请（文本先过内容安全）
app.post('/api/applications', requireUser, wrap(async (req, res) => {
  const { name, house, method, voiceFile, voiceSec, answers, note } = req.body || {};
  if (!name || !house || !['voice', 'qa'].includes(method)) return err(res, 400, '姓名/认领户/方式是必填的');
  if (method === 'voice' && !voiceFile) return err(res, 400, '语音申请需要上传录音');

  const check = await wx.msgSecCheck([note, ...(answers || [])].filter(Boolean).join(' '), req.openid, 2);
  if (!check.pass) return err(res, 400, '内容未通过安全检查，请修改后再提交');

  db.upsertUser(req.openid, name, house);
  const a = db.createApplication({
    openid: req.openid, name, house, method, voiceFile, voiceSec, answers, note,
  });
  res.status(201).json({ id: a.id, status: a.status, vote: db.voteInfo(a.id) });
}));

// 投票：服务端计票 + 状态流转 + 通过后自动升角色
app.post('/api/applications/:id/vote', requireUser, requireVillager, wrap(async (req, res) => {
  const { value } = req.body || {};
  const a = db.castVote(req.params.id, req.openid, value);
  res.json({ status: a.status, vote: db.voteInfo(a.id) });
}));

// 评论：过内容安全
app.post('/api/applications/:id/comments', requireUser, requireVillager, wrap(async (req, res) => {
  const { text } = req.body || {};
  if (!text || !String(text).trim()) return err(res, 400, '评论不能为空');
  const check = await wx.msgSecCheck(text, req.openid, 2);
  if (!check.pass) return err(res, 400, '评论未通过安全检查');
  db.addComment(req.params.id, req.openid, String(text).trim());
  res.status(201).json({ ok: true });
}));

// 动态列表 / 发布
app.get('/api/posts', requireUser, (req, res) => res.json({ list: db.listPosts() }));
app.post('/api/posts', requireUser, wrap(async (req, res) => {
  const { house, tag, text } = req.body || {};
  if (!house || !text) return err(res, 400, '户名和内容必填');
  if (!db.HOUSES.includes(house)) return err(res, 400, '认领户不在名单里');
  const check = await wx.msgSecCheck(text, req.openid, 2);
  if (!check.pass) return err(res, 400, '内容未通过安全检查');
  db.publishPost(house, tag || '自家消息', String(text).trim());
  res.status(201).json({ list: db.listPosts() });
}));

// 统一错误处理：把带 status 的业务错误映射成 HTTP 状态码
app.use((e, req, res, next) => {
  if (res.headersSent) return next(e);
  const status = e.status || 500;
  if (status === 500) console.error('[error]', e);
  res.status(status).json({ error: e.message || '服务器内部错误' });
});

module.exports = app;
