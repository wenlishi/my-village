// 进村审核 · 本地演示数据层
// 真实户名放在本地 private-data.js（被 .gitignore 排除，不进公开仓库）。
// 没有该文件时用占位名单，保证 clone 下来仍能跑通流程。
const PLACEHOLDER_HOUSES = ["第1户","第2户","第3户","公公","第5户","第6户","第7户","第8户","第9户","第10户","第11户","第12户","第13户","第14户","第15户","第16户","第17户","第18户","第19户","第20户","第21户","第22户","第23户","第24户","第25户","第26户","第27户","第28户","第29户","第30户","第31户","第32户","第33户","其他户（名单里没有）"];
let HOUSES = PLACEHOLDER_HOUSES;
try {
  const priv = require('./private-data.js');
  if (priv && Array.isArray(priv.houses) && priv.houses.length) HOUSES = priv.houses;
} catch (e) { /* 本地无私密数据，使用占位 */ }
const QUESTIONS = [
  { q: "村里广场上铺的是什么场？打什么球？", hint: "在村里生活过的人都知道" },
  { q: "广场北头那栋蓝色屋顶的楼，是做什么用的？", hint: "" },
  { q: "村南边大塘边上有一栋深蓝色尖顶的大房子，知道是谁家的吗？", hint: "答不上来也没关系，审核的人会结合其他信息判断" }
];
const VOICE_PROMPT = "用家乡话说一段：「我是___家的___，平时在___（地方）做事，过年回来待几天。」";
// 审核阈值（用户定版思路）：百分比通过率 + 最低投票人数，两个条件同时满足才出结果
const REVIEW = { MIN_VOTERS: 5, PASS_RATE: 0.8, REJECT_RATE: 0.4 };

function getUser() {
  let u = wx.getStorageSync('vc_user');
  if (!u || !u.name) {
    u = { name: '我', role: 'villager', seed: true };
    wx.setStorageSync('vc_user', u);
  }
  return u;
}
function tally(app) {
  const info = voteInfo(app);
  if (info.total < REVIEW.MIN_VOTERS) return 'pending';
  if (info.rate >= REVIEW.PASS_RATE) return 'approved';
  if (info.rate <= REVIEW.REJECT_RATE) return 'rejected';
  return 'pending';
}
function voteInfo(app) {
  const p = app.votes.pass.length, f = app.votes.fail.length, total = p + f;
  return {
    pass: p, fail: f, total: total,
    rate: total ? p / total : 0,
    pct: total ? Math.round((p / total) * 100) : 0,
    need: Math.max(0, REVIEW.MIN_VOTERS - total)
  };
}
function seedApps() {
  return [
    { id: 'demo1', name: '第10户家小儿子', house: '第10户', method: 'voice', voiceSec: 18, voicePath: '',
      answers: [], note: '在南昌上班，过年回来待到初七', time: '昨天 20:14', mine: false,
      votes: { pass: ['第4户', '第17户', '第11户'], fail: ['第22户'] },
      comments: [{ by: '第17户', text: '这口音一听就是他，没错' }], status: 'pending' },
    { id: 'demo2', name: '第11户的女儿', house: '第11户', method: 'qa', voiceSec: 0, voicePath: '',
      answers: ['广场是篮球场，绿色塑胶的', '那栋蓝顶楼是村委会'], note: '嫁到县城了，想进群看看村里事', time: '今天 09:02', mine: false,
      votes: { pass: ['公公'], fail: ['第5户', '第9户'] }, comments: [], status: 'pending' }
  ];
}
function getApps() {
  let a = wx.getStorageSync('vc_apps');
  if (!a || !a.length) { a = seedApps(); wx.setStorageSync('vc_apps', a); }
  a.forEach((x) => { x.status = tally(x); });
  return a;
}
function saveApps(a) { wx.setStorageSync('vc_apps', a); }
module.exports = { HOUSES, QUESTIONS, VOICE_PROMPT, REVIEW, voteInfo, getUser, getApps, saveApps, tally };

// ---- 小卖部动态（公公的小卖部）----
const DEMO_POSTS = [
  { id: 'p0', house: '公公', tag: '新到零食', text: '辣条、碎冰冰刚到货，放学来店里看看', time: '今天 12:30' },
  { id: 'p1', house: '第17户', tag: '自家消息', text: '屋后橘子熟了，想吃的自己来摘，五块钱一兜', time: '今天 10:05' },
  { id: 'p2', house: '第11户', tag: '帮带东西', text: '明早去县城办事，要带东西的今晚来家里说一声', time: '昨天 19:40' }
];
// 权重：公公（村主爷爷的小卖部）最高，永远置顶；其余按时间倒序
function weightOf(post) { return post.house === '公公' ? 100 : 10; }
function sortPosts(p) {
  return p.map((x, i) => [x, i]).sort((a, b) => (weightOf(b[0]) - weightOf(a[0])) || (a[1] - b[1])).map((x) => x[0]);
}
function getPosts() {
  let p = wx.getStorageSync('vc_posts');
  if (!p) { p = DEMO_POSTS.slice(); wx.setStorageSync('vc_posts', p); }
  return sortPosts(p);
}
function savePosts(p) { wx.setStorageSync('vc_posts', p); }
// 每户只保留最新一条：发布新动态即顶掉自家旧动态
function publishPost(post) {
  const rest = getPosts().filter((x) => x.house !== post.house);
  rest.unshift(post);
  savePosts(rest);
  return getPosts();
}
module.exports.publishPost = publishPost;
module.exports.getPosts = getPosts;
module.exports.weightOf = weightOf;
module.exports.FEED_TAGS = ['自家消息', '新到货', '帮带东西', '找人帮忙', '喜事通知', '其他'];
module.exports.savePosts = savePosts;
