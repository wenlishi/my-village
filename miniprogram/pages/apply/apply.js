const vc = require('../../utils/vc.js');
Page({
  data: {
    houses: vc.HOUSES, houseIdx: 0,
    questions: vc.QUESTIONS.slice(0, 2), voicePrompt: vc.VOICE_PROMPT,
    name: '', method: 'voice', recording: false, voiceSec: 0, note: '',
    myApp: null, myStatusText: ''
  },
  onShow() { this.refreshMine(); },
  refreshMine() {
    const apps = vc.getApps();
    const mine = apps.filter((a) => a.mine)[0] || null;
    let txt = '';
    if (mine) {
      const info = vc.voteInfo(mine);
      txt = mine.status === 'approved' ? '已通过，你是村民了' :
            mine.status === 'rejected' ? '未通过，可以补充信息重新申请' :
            '审核中：' + info.pass + ' 人认可，还差 ' + info.need + ' 人投票';
    }
    this.setData({ myApp: mine, myStatusText: txt });
  },
  onName(e) { this.setData({ name: e.detail.value }); },
  onHouse(e) { this.setData({ houseIdx: +e.detail.value }); },
  onMethod(e) { this.setData({ method: e.detail.value }); },
  onNote(e) { this.setData({ note: e.detail.value }); },
  onAnswer(e) {
    const i = +e.currentTarget.dataset.i;
    const key = 'answers[' + i + ']';
    const obj = {}; obj[key] = e.detail.value;
    this.setData(obj);
  },
  toggleRecord() {
    if (!this.rec) {
      try {
        this.rec = wx.getRecorderManager();
        this.rec.onStop((res) => {
          this.setData({ recording: false, voiceSec: Math.max(1, Math.round(res.duration / 1000)) });
          this.voicePath = res.tempFilePath;
        });
        this.rec.onError(() => { this.setData({ recording: false }); wx.showToast({ title: '录音不可用，可直接提交演示', icon: 'none' }); });
      } catch (e) { wx.showToast({ title: '当前环境不支持录音', icon: 'none' }); return; }
    }
    if (this.data.recording) { this.rec.stop(); return; }
    this.rec.start({ format: 'mp3', duration: 60000 });
    this.setData({ recording: true, voiceSec: 0 });
  },
  submit() {
    const d = this.data;
    if (!d.name.trim()) { wx.showToast({ title: '先填你的称呼', icon: 'none' }); return; }
    if (d.method === 'qa') {
      const a = (this.data.answers || []).filter((x) => x && x.trim());
      if (!a.length) { wx.showToast({ title: '至少回答一个问题', icon: 'none' }); return; }
    }
    const apps = vc.getApps();
    const now = new Date();
    const t = '今天 ' + ('0' + now.getHours()).slice(-2) + ':' + ('0' + now.getMinutes()).slice(-2);
    apps.unshift({
      id: 'u' + Date.now(), name: d.name.trim(), house: vc.HOUSES[d.houseIdx],
      method: d.method, voiceSec: d.voiceSec, voicePath: this.voicePath || '',
      answers: d.method === 'qa' ? (this.data.answers || []) : [],
      note: d.note, time: t, mine: true, votes: { pass: [], fail: [] }, comments: [], status: 'pending'
    });
    vc.saveApps(apps);
    wx.showToast({ title: '已提交，等村民审核', icon: 'success' });
    this.refreshMine();
    setTimeout(() => { wx.navigateTo({ url: '/pages/review/review' }); }, 700);
  },
  goReview() { wx.navigateTo({ url: '/pages/review/review' }); }
});
