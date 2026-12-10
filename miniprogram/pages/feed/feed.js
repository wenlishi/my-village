const vc = require('../../utils/vc.js');
const NAVI = require('../../utils/navi.js');
Page({
  data: { posts: [], shopCount: 0, houses: vc.HOUSES, houseIdx: 0, tags: vc.FEED_TAGS, tagIdx: 0, draft: '' },
  onLoad() {
    const gi = vc.HOUSES.indexOf('公公');
    this.setData({ houseIdx: gi >= 0 ? gi : 0 });
  },
  onShow() {
    const posts = vc.getPosts();
    this.setData({
      posts: posts,
      shopCount: posts.filter((x) => x.house === '公公').length
    });
  },
  onHouse(e) { this.setData({ houseIdx: +e.detail.value }); },
  onTag(e) { this.setData({ tagIdx: +e.currentTarget.dataset.i }); },
  onDraft(e) { this.setData({ draft: e.detail.value }); },
  publish() {
    const text = this.data.draft.trim();
    if (!text) { wx.showToast({ title: '先写一句要发的话', icon: 'none' }); return; }
    const now = new Date();
    const t = '今天 ' + ('0' + now.getHours()).slice(-2) + ':' + ('0' + now.getMinutes()).slice(-2);
    vc.publishPost({ id: 'p' + Date.now(), house: vc.HOUSES[this.data.houseIdx], tag: vc.FEED_TAGS[this.data.tagIdx], text: text, time: t });
    const posts = vc.getPosts();
    this.setData({
      posts: posts,
      shopCount: posts.filter((x) => x.house === '公公').length,
      draft: ''
    });
    wx.showToast({ title: '已发布', icon: 'success' });
  },
  goShop() { wx.navigateTo({ url: '/pages/shop/shop' }); },
  goVillage() { wx.navigateTo({ url: '/pkg3d/pages/village/village' }); },
  findHouse(e) {
    const h = e.currentTarget.dataset.house;
    wx.showActionSheet({
      itemList: ['三维指路', '地图导航'],
      success: (res) => {
        if (res.tapIndex === 0) {
          wx.navigateTo({ url: '/pkg3d/pages/village/village?guide=' + encodeURIComponent(h) });
        } else if (res.tapIndex === 1) {
          const c = NAVI[h];
          if (!c) { wx.showToast({ title: '这户暂无地图坐标', icon: 'none' }); return; }
          wx.openLocation({ latitude: c[0], longitude: c[1], name: h + '家', address: '村里', scale: 18 });
        }
      }
    });
  }
});
