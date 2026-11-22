# AGY Selection Translate（Antigravity 划词翻译浮窗扩展）

为 **Antigravity Desktop** 聊天界面打造的轻量划词翻译小扩展——**选中文本后先弹出 `翻译` 按钮，点击才发起翻译**，告别误触弹窗，支持最长 `12,000` 字符长文本分段翻译，适配浅色/深色双主题。

## 功能特性

- **按需点击翻译**：在聊天区选中英文（2～12,000 字符）后，选区旁弹出紧凑的 `翻译` 小按钮，点击后才请求翻译。
- **长文本分段 & 缓存**：使用 Google Translate 免费接口 `POST` 分段请求（每段 3,500 字符），内置 80 条内存缓存。
- **便捷交互**：支持一键复制译文、`Esc` 或点击空白关闭；自动忽略输入框、代码块编辑器和终端区域。
- **热重载安全**：内置 `__ag_translate_cleanup` 自清理钩子，配合 `theme-patch` 热重载不会残留僵尸监听器。
- **双主题适配**：自动跟随 Antigravity 浅色/深色主题切换浮窗配色。

## 安装方法（顺带安利 Antigravity 汉化主题补丁）

本扩展基于开源项目 **[chuanban-antigravity-theme-patch](https://github.com/Anarcadia/chuanban-antigravity-theme-patch)** 的用户自定义扩展口（`user/custom.js` 与 `user/custom.css`）运行：

1. **先安装汉化与主题补丁**（强烈推荐，顺带解决中文界面和字体美化）：
   前往 https://github.com/Anarcadia/chuanban-antigravity-theme-patch 按说明安装。
2. **放入本扩展文件**：
   - 下载本仓库文件（或从 [Releases](https://github.com/wsnmm3/agy-selection-translate/releases) 下载压缩包）。
   - 找到本机的 `theme-patch/user/` 目录（默认通常位于 `~/.gemini/antigravity/theme-patch/user/`）。
   - 将 `custom.js` 与 `custom.css` 放入该目录（若你此前已有自定义内容，将本仓库代码**追加**到对应文件末尾即可）。
3. **重载生效**：
   在 Antigravity 窗口按 `Ctrl+R` 热重载，或重新执行一次 `theme-patch` 的 `install`。

## 注意事项

- 翻译请求直连 `translate.googleapis.com`，请确保本机网络环境（或代理）可正常访问该域名。
- 本扩展仅注入于 `theme-patch` 用户层，不修改 Antigravity 核心程序文件。
