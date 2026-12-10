const vc = require('../../utils/vc.js');
const STATUS_TXT = { pending: '审核中', approved: '已通过 · 已进村', rejected: '未通过' };
Page({
  data: { apps: [], review: vc.REVIEW, questions: vc.QUESTIONS, commentDraft: {}, showRule: false },
  toggleRule() { this.setData({ showRule: !this.data.showRule }); },
  onShow() { this.refresh(); },
  refresh() {
    const me = vc.getUser().name;
    const apps = vc.getApps().map((a) => {
      const myVote = a.votes.pass.indexOf(me) >= 0 ? 'pass' : (a.votes.fail.indexOf(me) >= 0 ? 'fail' : '');
      const info = vc.voteInfo(a);
      let progress = '已投 ' + info.total + ' 人 · 通过率 ' + info.pct + '%';
      if (a.status === 'pending') {
        progress += info.need > 0
          ? ' · 还差 ' + info.need + ' 人投票才计结果'
          : ' · 通过率到 80% 通过、降到 40% 以下驳回';
      }
      return Object.assign({}, a, {
        statusText: STATUS_TXT[a.status],
        progressText: progress,
        myVote: myVote,
        canVote: !a.mine && !myVote && a.status === 'pending'
      });
    });
    this.setData({ apps: apps });
  },
  vote(e) {
    const id = e.currentTarget.dataset.id, kind = e.currentTarget.dataset.kind, me = vc.getUser().name;
    const apps = vc.getApps();
    const app = apps.filter((a) => a.id === id)[0];
    if (!app || app.mine) return;
    if (app.votes.pass.indexOf(me) >= 0 || app.votes.fail.indexOf(me) >= 0) return;
    app.votes[kind].push(me);
    app.status = vc.tally(app);
    vc.saveApps(apps);
    if (app.status === 'approved') wx.showToast({ title: app.name + ' 已通过进村', icon: 'success' });
    if (app.status === 'rejected') wx.showToast({ title: '该申请未通过', icon: 'none' });
    this.refresh();
  },
  onCommentInput(e) {
    const id = e.currentTarget.dataset.id;
    const obj = {}; obj['commentDraft.' + id] = e.detail.value;
    this.setData(obj);
  },
  sendComment(e) {
    const id = e.currentTarget.dataset.id, me = vc.getUser().name;
    const text = (this.data.commentDraft[id] || '').trim();
    if (!text) return;
    const apps = vc.getApps();
    const app = apps.filter((a) => a.id === id)[0];
    if (!app) return;
    app.comments.push({ by: me, text: text });
    vc.saveApps(apps);
    const obj = {}; obj['commentDraft.' + id] = '';
    this.setData(obj);
    this.refresh();
  },
  playVoice(e) {
    const p = e.currentTarget.dataset.path;
    if (!p) { wx.showToast({ title: '演示数据没有音频，真机申请可播放', icon: 'none' }); return; }
    if (!this.audio) this.audio = wx.createInnerAudioContext();
    this.audio.src = p; this.audio.play();
  }
});
