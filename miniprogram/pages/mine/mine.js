const vc = require('../../utils/vc.js');

Page({
  data: {
    user: {},
    roleText: '',
    seed: false,
    mine: null,
    myStatus: '',
    pending: 0,
    pendingFirst: ''
  },

  onShow() { this.refresh(); },

  refresh() {
    const u = vc.getUser();
    const apps = vc.getApps();
    const mine = apps.filter((a) => a.mine)[0] || null;
    const pending = apps.filter((a) => a.status === 'pending' && !a.mine);

    let st = '';
    if (mine) {
      const info = vc.voteInfo(mine);
      st = mine.status === 'approved' ? '已进村'
         : mine.status === 'rejected' ? '没通过'
         : '审核中 · ' + info.pass + ' 人认可，还差 ' + info.need + ' 人投票';
    }

    this.setData({
      user: u,
      seed: !!u.seed,
      roleText: u.seed ? '种子村民 · 能审后来的人' : '村民',
      mine: mine,
      myStatus: st,
      pending: pending.length,
      pendingFirst: pending.length ? pending[0].name : ''
    });
  },

  goReview() { wx.navigateTo({ url: '/pages/review/review' }); },
  goApply() { wx.navigateTo({ url: '/pages/apply/apply' }); },
  goVillage() { wx.navigateTo({ url: '/pkg3d/pages/village/village' }); }
});
