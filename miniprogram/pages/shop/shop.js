const vc = require('../../utils/vc.js');
const NAVI = require('../../utils/navi.js');
const TAGS = ['新到零食', '新到饮料', '新到日用品', '其他消息'];
Page({
  data: { posts: [], draft: '', tagIdx: 0, tags: TAGS },
  onShow() { this.setData({ posts: vc.getPosts().filter((x) => x.house === '公公') }); },
  onDraft(e) { this.setData({ draft: e.detail.value }); },
  onTag(e) { this.setData({ tagIdx: +e.currentTarget.dataset.i }); },
  publish() {
    const text = this.data.draft.trim();
    if (!text) { wx.showToast({ title: '先写一句上新内容', icon: 'none' }); return; }
    const now = new Date();
    const t = '今天 ' + ('0' + now.getHours()).slice(-2) + ':' + ('0' + now.getMinutes()).slice(-2);
    vc.publishPost({ id: 'p' + Date.now(), house: '公公', tag: TAGS[this.data.tagIdx], text: text, time: t });
    this.setData({ posts: vc.getPosts().filter((x) => x.house === '公公'), draft: '' });
    wx.showToast({ title: '已发布，三维村里会出现气泡', icon: 'success' });
  },
  goVillage() { wx.navigateTo({ url: '/pkg3d/pages/village/village' }); },
  guideShop() { wx.navigateTo({ url: '/pkg3d/pages/village/village?guide=' + encodeURIComponent('公公') }); },
  naviShop() {
    const c = NAVI['公公'];
    if (!c) { wx.showToast({ title: '暂无小卖部坐标', icon: 'none' }); return; }
    wx.openLocation({ latitude: c[0], longitude: c[1], name: '公公的小卖部', address: '村里', scale: 18 });
  }
});
