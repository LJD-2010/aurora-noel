# Aurora Noel · 极光圣诞树

一棵能写祝福的裸眼 3D 极光圣诞树。线上站点：<https://noel-47-82-88-159.sslip.io>

**GitHub Pages（在线版，https，摄像头可用）**：<https://ljd-2010.github.io/aurora-noel/>
轻量版：<https://ljd-2010.github.io/aurora-noel/light/>

## 离线版下载（不联网，解压即用）

离线包不做网页，直接下载 zip：[`downloads/aurora-noel-offline.zip`](downloads/aurora-noel-offline.zip)
直链：<https://github.com/LJD-2010/aurora-noel/raw/main/downloads/aurora-noel-offline.zip>

解压后双击 `启动预览.bat`（或直接打开 `index.html`）即可运行，无需联网。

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

## 离线版源码（offline/）

`offline/` 是离线包的源码与打包目录；**给访客下载请用上面 `downloads/aurora-noel-offline.zip`**，不要把 `offline/` 当网页打开。这份壳不联网也能跑：解压即用，双击 `启动预览.bat` 会自动起一个只监听 `127.0.0.1` 的静态服务并打开浏览器。

- 摄像头相关的「头瞄」「手势控制」必须在 `localhost` 或 `https` 下才被浏览器允许。直接双击 `index.html` 时页面顶部会自动弹一条提示，并把「头瞄 / 手势 / 挡位」三个按钮置灰（`body.anFileMode`），不会再出现「点了没反应」。
- 保留：极光夜空、圣诞树、流星、篝火、飘雪、头瞄、手势、雪夜来信、祝福墙（只存本机 `localStorage`，别人看不到）、配色、运镜、陀螺仪、圣诞曲、新手教程。
- 祝福墙带「导出 / 导入」：导出成 json，之后导回来按 `id` 去重合并，清缓存或换机器不丢。
- 去掉：祝福的联网共享、上传照片 / 流星 / 合影、分享卡与二维码、录屏反馈、作者看板、来客统计、Service Worker 与一切 `/api` 请求；写祝福里的「语音祝福」整块隐藏（本机无处保存录音）。
- 手势挡位在离线版只剩「标准 / 精准」，因为「流畅」档要额外的 `gesture_recognizer.task` 与 `hand/wasm`（约 18MB），没打进包。
- 实现方式：`offline/index.html` 顶部加了一层 `window.__OFFLINE__` 补丁，拦掉所有 `/api/*` 与跨域请求，只给 `/api/wishes` 留了一个读写 `localStorage` 的本机假接口；联网 UI 用 CSS 隐藏。
- 因为要「拿下来就能跑」，`offline/` 里的模型二进制（`*.task`、`*.wasm`）做了 `.gitignore` 例外，会一起提交，约 33MB。

## 轻量版（light/）

`light/` 是离线版再砍一刀的产物：拿掉 `hand/`、`vendor/mp/`、`face-weights/`、`face-embed.js`、`face-api.min.js`，只剩看树、雪夜来信、写祝福，整包约 3MB。

- 没有头瞄与手势（缺模型），对应按钮自动置灰（`body.anLightMode`）。
- 因为不碰摄像头，`file://` 直接双击也能完整跑，不用起本地服务。
- 入口同样是 `启动预览.bat` 或 `index.html`。

### 手机上怎么跑

- 安卓 / 鸿蒙：把文件夹放进 HAP 的 `rawfile`，或用任意「本地静态服务器」App 指到该目录，再用 `http://127.0.0.1:端口` 打开；手机上双击 html 仍是 `file://`，摄像头会被浏览器拒绝（页面会提示）。
- 真机验证（2026-12-20）：安卓手机系统浏览器打开 Pages 地址，头瞄与手势均正常；摄像头授权、模型下载、识别都跑通。
- 仍属未验证：微信内置浏览器、鸿蒙原生 WebView、iOS Safari。这三处若卡在「识别中」，先用 `light/` 看树，不影响主场景。

## 调试启动动画

页面支持用 `?t=秒` 定格到某一帧，例如 `intro.html?t=1.2`。

`intro.html` 顶部 `const SHOW_SANTA = false;` 控制是否播放圣诞老人雪橇入场；改成 `true` 就切回「光束画树 + 雪橇掠过」的完整版。

## 说明

线上站点的历史备份（`*.bak-*`）与部署脚本不进仓库。`offline/` 与 `light/` 里的模型二进制是 `.gitignore` 的例外，会一起提交；其中大头是 `vendor/mp/*.wasm`（约 19MB）与两个 `*.task`（约 11MB），这也是仓库偏大的原因。
