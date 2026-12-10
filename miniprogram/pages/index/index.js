const PINS = require('../../utils/housepins.js');
const vc = require('../../utils/vc.js');
const NAVI = require('../../utils/navi.js');

Page({
  data: {
    pins: PINS,
    shownPins: PINS,
    picked: '',
    query: '',
    showMap: false,
    posts: []
  },
  onLoad() {
    const last = wx.getStorageSync('lastHouse') || '';
    if (last && PINS.some((p) => p.n === last)) this.setData({ picked: last });
  },
  onShow() {
    this.setData({ posts: vc.getPosts().slice(0, 3) });
  },
  toggleMap() { this.setData({ showMap: !this.data.showMap }); },
  onSearch(e) {
    const q = (e.detail.value || '').trim();
    const shownPins = q ? PINS.filter((p) => p.n.indexOf(q) >= 0) : PINS;
    const patch = { query: q, shownPins: shownPins };
    if (q && shownPins.length === 1 && shownPins[0].n !== this.data.picked) {
      patch.picked = shownPins[0].n;
      wx.setStorageSync('lastHouse', patch.picked);
    }
    this.setData(patch);
  },
  pickHouse(e) {
    const house = e.currentTarget.dataset.house;
    wx.setStorageSync('lastHouse', house);
    this.setData({ picked: house });
  },
  flyHome() {
    const h = this.data.picked;
    if (!h) return;
    wx.navigateTo({ url: '/pkg3d/pages/village/village?guide=' + encodeURIComponent(h) });
  },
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
  },
  goVillage() { wx.navigateTo({ url: '/pkg3d/pages/village/village' }); },
  goApply() { wx.navigateTo({ url: '/pages/apply/apply' }); }
});
