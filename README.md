# Aurora Noel · 极光圣诞树

一棵能写祝福的裸眼 3D 极光圣诞树。线上站点：<https://noel.47.82.88.159.nip.io>

## 目录

| 文件 | 说明 |
| --- | --- |
| `index.html` | 站点首页：推门开屏、树体、祝福墙、上传、分享卡入口 |
| `tree.js` | 主体场景：夜空极光、雪地、圣诞树、背景雪松、灯串与相机 |
| `extra.js` / `extra.css` | 祝福墙、盲盒、给明年的信、分享卡等互动模块 |
| `enhance.js` / `enhance.css` | 灯色、小结、跨年模式、作者看板等增强层 |
| `intro.html` | 启动动画：光束沿轮廓「画」出圣诞树（纯 Three.js 单文件，可单独打开调试） |
| `admin.html` / `check.html` / `year.html` | 作者后台、自检页、年度「最亮十句」 |
| `face-embed.js` / `face-api.min.js` | 人脸识别（上传照片回找自己） |
| `hand/` / `vendor/mp/` | 手势与视觉模型加载器 |
| `sw.js` / `manifest.json` / `icons/` | PWA 安装与离线壳 |
| `bgm/aurora-loop.m4a` | 背景音乐 |
| `poster.*` / `share.*` / `qr.png` | 首屏海报、分享卡底图、二维码 |

## 离线版（offline/）

`offline/` 是一份不联网也能跑的完整站点：解压即用，双击 `启动预览.bat` 会自动起一个只监听 `127.0.0.1` 的静态服务并打开浏览器。

- 摄像头相关的「头瞄」「手势控制」必须在 `localhost` 或 `https` 下才被浏览器允许，所以别直接双击 `index.html` 测这两项（直接打开只能看树）。
- 保留：极光夜空、圣诞树、流星、篝火、飘雪、头瞄、手势、雪夜来信、祝福墙（只存本机 `localStorage`，别人看不到）、配色、运镜、陀螺仪、圣诞曲、新手教程。
- 去掉：祝福的联网共享、上传照片 / 流星 / 合影、分享卡与二维码、录屏反馈、作者看板、来客统计、Service Worker 与一切 `/api` 请求。
- 实现方式：`offline/index.html` 顶部加了一层 `window.__OFFLINE__` 补丁，拦掉所有 `/api/*` 与跨域请求，只给 `/api/wishes` 留了一个读写 `localStorage` 的本机假接口；联网 UI 用 CSS 隐藏。
- 因为要「拿下来就能跑」，`offline/` 里的模型二进制（`*.task`、`*.wasm`）做了 `.gitignore` 例外，会一起提交，约 33MB。

## 调试启动动画

页面支持用 `?t=秒` 定格到某一帧，例如 `intro.html?t=1.2`。

`intro.html` 顶部 `const SHOW_SANTA = false;` 控制是否播放圣诞老人雪橇入场；改成 `true` 就切回「光束画树 + 雪橇掠过」的完整版。

## 说明

仓库为了控制体积，没有包含体积较大的第三方模型二进制（`*.task`、`*.wasm`、`*.gz`，约 55MB）和线上历史备份（`*.bak-*`）。这些文件在部署目录里按需补齐即可，页面逻辑不受影响。
