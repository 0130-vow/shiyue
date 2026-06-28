# 拾页 PWA

一个纯前端的开放书籍搜索与下载器：

- Project Gutenberg：公版书全文下载
- Open Library：书目发现与详情链接
- 支持安装为 PWA、离线打开应用外壳
- 支持通过系统分享面板发送电子书到网盘或阅读器 App
- 适配 iPhone/iPad 安全区域与主屏幕安装引导

## iPhone / iPad

请使用 Safari 打开部署后的 HTTPS 地址，点底部“分享”→“添加到主屏幕”。下载按钮会调起 iOS 分享面板，可选择“存储到‘文件’”、iCloud Drive 或已安装的阅读器。

## 本地运行

需要通过 HTTP 服务访问，不能直接双击 `index.html`：

```powershell
python -m http.server 4173 --directory .
```

然后访问 `http://localhost:4173`。

## 部署

整个目录可直接部署到 Cloudflare Pages、GitHub Pages、Netlify 或任意静态网站空间。PWA 安装与 Service Worker 在生产环境需要 HTTPS。
