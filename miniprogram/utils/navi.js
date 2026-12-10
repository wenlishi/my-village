// 户名→经纬度。真实坐标放本地 private-data.js（gitignore 排除）。
// 没有该文件时返回空对象，导航功能会自动跳过。
let NAVI = {};
try {
  const priv = require('./private-data.js');
  if (priv && priv.navi && Object.keys(priv.navi).length) NAVI = priv.navi;
} catch (e) { /* 无私密数据 */ }
module.exports = NAVI;
