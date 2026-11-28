# AGY Selection Translate（Antigravity 独立划词翻译插件）

为 **Antigravity Desktop** 打造的独立划词翻译插件——**选中文本后先弹出 `翻译` 按钮，点击才发起翻译**，告别误触弹窗，支持最长 `12,000` 字符长文本分段翻译，适配浅色/深色双主题，现在已支持通过原生 Antigravity 插件 + CDP 独立运行（零依赖 `theme-patch`）**（`v2.0.0`）。

## 功能特性

- **完全独立插件化**：内置轻量 Node stdio MCP 服务与 `2000ms` CDP 自动注入守护（[`server/translate_mcp.mjs`](server/translate_mcp.mjs)），启用插件即自动注入所有 Antigravity 窗口，无需挂载 `theme-patch`。
- **按需点击翻译**：在聊天区选中英文（2～12,000 字符）后，选区旁弹出紧凑的 `翻译` 小按钮，点击后才请求翻译。
- **长文本分段 & 双通道**：优先走 Google Translate 免费接口 `POST` 分段请求（每段 3,500 字符），异常时自动回退 MyMemory，内置 80 条内存缓存。
- **便捷交互**：支持一键复制译文、`Esc` 或点击空白关闭；自动忽略输入框、代码块编辑器和终端区域。
- **双主题适配**：自动跟随 Antigravity 浅色/深色主题切换浮窗配色。

## 安装方法

### 方式一：独立插件模式（推荐，零依赖）

**一键命令安装（需已安装 `agy` CLI）：**

```bash
agy plugin install https://github.com/wsnmm3/agy-selection-translate
```

**或手动部署：**

1. 将本仓库克隆到 Antigravity 插件目录 `~/.gemini/config/plugins/agy-selection-translate/`（Windows 下为 `%USERPROFILE%\.gemini\config\plugins\agy-selection-translate\`）。
2. 确保仓库根目录自带的 `mcp_config.json`、`plugin.json`、`assets/logo.svg` 与 `server/translate_mcp.mjs` 完整存在（默认直接通过 `node server/translate_mcp.mjs` 启动）。
3. 确保 Antigravity 启动参数带有 `--remote-debugging-port=0`，重启 Antigravity 后在「扩展插件」中启用 **划词翻译 · Selection Translate** 即可生效。

### 方式二：通过 AGY Dock 安装

本插件已遵循 [`AGY-Dock`](https://github.com/haoan33/AGY-Dock) 插件规范（内置 `agy-plugin.json` 与 `--daemon` / `--stop` 无头守护模式），可直接从 Releases 下载 `wsnmm3.agy-selection-translate-v*.zip` 拖入 **AGY Dock → 我的插件** 安装，或在第三方市场一键安装。

### 方式三：兼容 `theme-patch` 注入模式

如果你仍在使用 [chuanban-antigravity-theme-patch](https://github.com/Anarcadia/chuanban-antigravity-theme-patch)，也可继续将根目录的 `custom.js` 与 `custom.css` 放入 `theme-patch/user/` 目录使用。

## 贡献者 / Contributors

- **wsnmm3** — 项目发起与初版实现
- **Gemini 4 Hydrogen (Hajimi)** — 独立插件化改造（CDP 自动注入守护与 `theme-patch` 解耦）
