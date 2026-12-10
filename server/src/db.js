// SQLite 数据层：表结构与前端 utils/vc.js 的数据模型一一对应。
// 用 Node 22 内置的 node:sqlite，无需编译原生模块。
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const config = require('./config');

// ---- 与 vc.js 完全一致的领域常量（前端将来从 /api/meta 拉取，不再硬编码）----
// 真实户名放在 data/private-houses.json（gitignore 排除，不进公开仓库）。
// 没有该文件时用占位名单，保证 clone 后服务仍能启动。
const PLACEHOLDER_HOUSES = ["第1户","第2户","第3户","公公","第5户","第6户","第7户","第8户","第9户","第10户","第11户","第12户","第13户","第14户","第15户","第16户","第17户","第18户","第19户","第20户","第21户","第22户","第23户","第24户","第25户","第26户","第27户","第28户","第29户","第30户","第31户","第32户","第33户","其他户（名单里没有）"];
let HOUSES = PLACEHOLDER_HOUSES;
try {
  const privPath = path.join(__dirname, '..', 'data', 'private-houses.json');
  const priv = JSON.parse(fs.readFileSync(privPath, 'utf8'));
  if (Array.isArray(priv.houses) && priv.houses.length) HOUSES = priv.houses;
} catch (e) { /* 无私密数据，使用占位 */ }
const QUESTIONS = [
  { q: "村里广场上铺的是什么场？打什么球？", hint: "在村里生活过的人都知道" },
  { q: "广场北头那栋蓝色屋顶的楼，是做什么用的？", hint: "" },
  { q: "村南边大塘边上有一栋深蓝色尖顶的大房子，知道是谁家的吗？", hint: "答不上来也没关系，审核的人会结合其他信息判断" }
];
const VOICE_PROMPT = "用家乡话说一段：「我是___家的___，平时在___（地方）做事，过年回来待几天。」";
const REVIEW = { MIN_VOTERS: 5, PASS_RATE: 0.8, REJECT_RATE: 0.4 };
const FEED_TAGS = ['自家消息', '新到货', '帮带东西', '找人帮忙', '喜事通知', '其他'];

fs.mkdirSync(path.dirname(config.DB_PATH), { recursive: true });
const db = new DatabaseSync(config.DB_PATH);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  openid      TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  house       TEXT,
  role        TEXT NOT NULL DEFAULT 'visitor',   -- visitor / applicant / villager / seed
  seed        INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS applications (
  id          TEXT PRIMARY KEY,
  openid      TEXT NOT NULL,                     -- 申请人
  name        TEXT NOT NULL,
  house       TEXT NOT NULL,
  method      TEXT NOT NULL,                     -- voice / qa
  voice_file  TEXT,                              -- uploads/ 下的文件名
  voice_sec   INTEGER NOT NULL DEFAULT 0,
  answers     TEXT NOT NULL DEFAULT '[]',        -- JSON 数组
  note        TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'pending',   -- pending / approved / rejected
  created_at  INTEGER NOT NULL,
  decided_at  INTEGER
);

CREATE TABLE IF NOT EXISTS votes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  app_id      TEXT NOT NULL REFERENCES applications(id),
  voter       TEXT NOT NULL,                     -- openid，一人一票
  value       TEXT NOT NULL,                     -- pass / fail
  created_at  INTEGER NOT NULL,
  UNIQUE (app_id, voter)
);

CREATE TABLE IF NOT EXISTS comments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  app_id      TEXT NOT NULL REFERENCES applications(id),
  author      TEXT NOT NULL,
  text        TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS posts (
  id          TEXT PRIMARY KEY,
  house       TEXT NOT NULL UNIQUE,              -- 每户只保留最新一条
  tag         TEXT NOT NULL,
  text        TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);
`;

function now() { return Date.now(); }
function newId(prefix = 'x') {
  return prefix + '_' + crypto.randomBytes(8).toString('hex');
}

function seed() {
  const n = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (n > 0) return;

  const t = now();
  const addUser = db.prepare('INSERT INTO users (openid,name,house,role,seed,created_at) VALUES (?,?,?,?,?,?)');
  const addApp = db.prepare('INSERT INTO applications (id,openid,name,house,method,voice_file,voice_sec,answers,note,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
  const addVote = db.prepare('INSERT INTO votes (app_id,voter,value,created_at) VALUES (?,?,?,?)');
  const addComment = db.prepare('INSERT INTO comments (app_id,author,text,created_at) VALUES (?,?,?,?)');
  const addPost = db.prepare('INSERT INTO posts (id,house,tag,text,created_at) VALUES (?,?,?,?,?)');

  db.exec('BEGIN');
  try {
    // 种子村民：演示版默认身份。33 户真名里的“公公”是村主爷爷的小卖部。
    HOUSES.forEach((h, i) => {
      addUser.run('seed_' + i, h, h, i === 3 ? 'seed' : 'villager', 1, t);
    });

    // 两条预置申请，对应 vc.js 的 demo1 / demo2
    const a1 = 'demo1', a2 = 'demo2';
    addApp.run(a1, 'applicant_demo1', '第10户家小儿子', '第10户', 'voice', '', 18, '[]',
      '在南昌上班，过年回来待到初七', 'pending', t - 86400000);
    const idxGuo = HOUSES.indexOf('第4户'), idxFu = HOUSES.indexOf('第17户'),
      idxHai = HOUSES.indexOf('第11户'), idxWu = HOUSES.indexOf('第22户');
    [idxGuo, idxFu, idxHai].forEach(i => addVote.run(a1, 'seed_' + i, 'pass', t));
    addVote.run(a1, 'seed_' + idxWu, 'fail', t);
    addComment.run(a1, 'seed_' + idxFu, '这口音一听就是他，没错', t);

    addApp.run(a2, 'applicant_demo2', '第11户的女儿', '第11户', 'qa', '', 0,
      JSON.stringify(['广场是篮球场，绿色塑胶的', '那栋蓝顶楼是村委会']),
      '嫁到县城了，想进群看看村里事', 'pending', t - 3600000);
    const idxGong = HOUSES.indexOf('公公'), idxGuai = HOUSES.indexOf('第5户'), idxNiu = HOUSES.indexOf('第9户');
    addVote.run(a2, 'seed_' + idxGong, 'pass', t);
    addVote.run(a2, 'seed_' + idxGuai, 'fail', t);
    addVote.run(a2, 'seed_' + idxNiu, 'fail', t);

    addPost.run('p0', '公公', '新到零食', '辣条、碎冰冰刚到货，放学来店里看看', t);
    addPost.run('p1', '第17户', '自家消息', '屋后橘子熟了，想吃的自己来摘，五块钱一兜', t);
    addPost.run('p2', '第11户', '帮带东西', '明早去县城办事，要带东西的今晚来家里说一声', t);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

function init() {
  db.exec(SCHEMA);
  seed();
}

// ---- 领域查询 ----

function getUser(openid) {
  return db.prepare('SELECT * FROM users WHERE openid = ?').get(openid) || null;
}

function upsertUser(openid, name, house) {
  const u = getUser(openid);
  if (u) {
    db.prepare('UPDATE users SET name = ?, house = COALESCE(?, house) WHERE openid = ?')
      .run(name || u.name, house || null, openid);
  } else {
    db.prepare('INSERT INTO users (openid,name,house,role,seed,created_at) VALUES (?,?,?,?,0,?)')
      .run(openid, name || '我', house || null, 'visitor', now());
  }
  return getUser(openid);
}

function voteInfo(appId) {
  const row = db.prepare(`
    SELECT
      SUM(CASE WHEN value='pass' THEN 1 ELSE 0 END) AS p,
      SUM(CASE WHEN value='fail' THEN 1 ELSE 0 END) AS f
    FROM votes WHERE app_id = ?
  `).get(appId);
  const pass = row.p || 0, fail = row.f || 0, total = pass + fail;
  return {
    pass, fail, total,
    rate: total ? pass / total : 0,
    pct: total ? Math.round((pass / total) * 100) : 0,
    need: Math.max(0, REVIEW.MIN_VOTERS - total),
  };
}

// 与 vc.js 的 tally 完全一致：先过最低人数，再看通过率/驳回率
function tally(appId) {
  const info = voteInfo(appId);
  if (info.total < REVIEW.MIN_VOTERS) return 'pending';
  if (info.rate >= REVIEW.PASS_RATE) return 'approved';
  if (info.rate <= REVIEW.REJECT_RATE) return 'rejected';
  return 'pending';
}

function shapeApp(row) {
  const info = voteInfo(row.id);
  let answers = [];
  try { answers = JSON.parse(row.answers || '[]'); } catch (_) {}
  return {
    id: row.id,
    name: row.name, house: row.house, method: row.method,
    voicePath: row.voice_file ? '/api/voice/' + row.voice_file : '',
    voiceSec: row.voice_sec, answers, note: row.note,
    time: timeAgo(row.created_at),
    status: row.status, vote: info,
    mine: false,
  };
}

function timeAgo(ts) {
  const d = Date.now() - ts;
  if (d < 60000) return '刚刚';
  if (d < 3600000) return Math.floor(d / 60000) + ' 分钟前';
  if (d < 86400000) return Math.floor(d / 3600000) + ' 小时前';
  return Math.floor(d / 86400000) + ' 天前';
}

function listApplications(viewerOpenid) {
  const rows = db.prepare('SELECT * FROM applications ORDER BY created_at DESC').all();
  return rows.map(r => {
    const app = shapeApp(r);
    app.mine = r.openid === viewerOpenid;
    // 评论与投票人名单
    app.comments = db.prepare(`
      SELECT c.author, c.text, c.created_at, u.name AS author_name
      FROM comments c LEFT JOIN users u ON u.openid = c.author
      WHERE c.app_id = ? ORDER BY c.created_at ASC
    `).all(r.id).map(c => ({ by: c.author_name || c.author, text: c.text }));
    app.votes = db.prepare('SELECT value, u.name AS voter_name FROM votes v LEFT JOIN users u ON u.openid = v.voter WHERE v.app_id = ?')
      .all(r.id).reduce((acc, v) => {
        acc[v.value === 'pass' ? 'pass' : 'fail'].push(v.voter_name || v.voter);
        return acc;
      }, { pass: [], fail: [] });
    return app;
  });
}

function getApplication(id) {
  return db.prepare('SELECT * FROM applications WHERE id = ?').get(id) || null;
}

function createApplication(data) {
  const id = newId('app');
  db.prepare(`INSERT INTO applications
    (id,openid,name,house,method,voice_file,voice_sec,answers,note,status,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,'pending',?)`)
    .run(id, data.openid, data.name, data.house, data.method,
      data.voiceFile || '', Number(data.voiceSec) || 0,
      JSON.stringify(data.answers || []), data.note || '', now());
  return getApplication(id);
}

// 投票 + 状态流转放在一个事务里，前端不能直接改状态。
// 通过时把申请人角色升为 villager——这就是“进村的人审后来的人”。
function castVote(appId, voter, value) {
  if (value !== 'pass' && value !== 'fail') throw Object.assign(new Error('vote 只能是 pass 或 fail'), { status: 400 });
  const app = getApplication(appId);
  if (!app) throw Object.assign(new Error('申请不存在'), { status: 404 });
  if (app.status !== 'pending') throw Object.assign(new Error('该申请已结束'), { status: 409 });
  if (app.openid === voter) throw Object.assign(new Error('不能给自己投票'), { status: 403 });

  db.exec('BEGIN');
  try {
    db.prepare('INSERT INTO votes (app_id,voter,value,created_at) VALUES (?,?,?,?)')
      .run(appId, voter, value, now());
    const status = tally(appId);
    if (status !== 'pending') {
      db.prepare('UPDATE applications SET status = ?, decided_at = ? WHERE id = ?')
        .run(status, now(), appId);
      if (status === 'approved') {
        const a = getApplication(appId);
        const u = getUser(a.openid);
        if (u && u.role === 'visitor') {
          db.prepare("UPDATE users SET role = 'villager' WHERE openid = ?").run(a.openid);
        }
      }
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    if (String(e.message).includes('UNIQUE')) {
      throw Object.assign(new Error('你已经投过票了'), { status: 409 });
    }
    throw e;
  }
  return getApplication(appId);
}

function addComment(appId, author, text) {
  const app = getApplication(appId);
  if (!app) throw Object.assign(new Error('申请不存在'), { status: 404 });
  db.prepare('INSERT INTO comments (app_id,author,text,created_at) VALUES (?,?,?,?)')
    .run(appId, author, text, now());
}

function weightOf(house) { return house === '公公' ? 100 : 10; }

function listPosts() {
  const rows = db.prepare('SELECT * FROM posts').all();
  rows.sort((a, b) => weightOf(b.house) - weightOf(a.house) || b.created_at - a.created_at);
  return rows.map(r => ({
    id: r.id, house: r.house, tag: r.tag, text: r.text, time: timeAgo(r.created_at),
  }));
}

// 每户只保留最新一条：新动态顶掉自家旧动态
function publishPost(house, tag, text) {
  const id = newId('p');
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM posts WHERE house = ?').run(house);
    db.prepare('INSERT INTO posts (id,house,tag,text,created_at) VALUES (?,?,?,?,?)')
      .run(id, house, tag, text, now());
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  return listPosts();
}

function cleanExpiredVoices() {
  const cutoff = now() - config.REJECTED_VOICE_TTL_DAYS * 86400000;
  const rows = db.prepare("SELECT voice_file FROM applications WHERE status='rejected' AND decided_at < ? AND voice_file != ''").all(cutoff);
  rows.forEach(r => {
    const p = path.join(config.UPLOAD_DIR, r.voice_file);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  });
  if (rows.length) {
    db.prepare("UPDATE applications SET voice_file='' WHERE status='rejected' AND decided_at < ?").run(cutoff);
  }
  return rows.length;
}

module.exports = {
  init, db, HOUSES, QUESTIONS, VOICE_PROMPT, REVIEW, FEED_TAGS,
  getUser, upsertUser, voteInfo, tally,
  listApplications, getApplication, createApplication, castVote, addComment,
  listPosts, publishPost, cleanExpiredVoices, timeAgo,
};
