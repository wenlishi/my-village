// 私密数据模板：复制成 private-data.js 并填入真实名单与坐标。
// private-data.js 已被 .gitignore 排除，不会进公开仓库。
// 没有这个文件也能跑，会退回占位数据（见 vc.js / navi.js / housepins.js）。
module.exports = {
  houses: [],      // 33 户真名数组，顺序与 vc.js 演示一致
  navi: {},        // { 户名: [纬度, 经度] }
  pins: [],        // [{ n, x, y, dx, dy }] 平面图上的户名点位
};
