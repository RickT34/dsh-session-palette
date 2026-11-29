# 会话命令面板 · Session Palette

**给 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的类 VS Code 命令面板。** 在聊天输入框里按下空格键，就能跳到最近的会话或执行会话命令——不用鼠标，也不用翻侧边栏。

[![npm version](https://img.shields.io/npm/v/dsh-session-palette?color=4c8bf5)](https://www.npmjs.com/package/dsh-session-palette)
[![MIT license](https://img.shields.io/badge/license-MIT-4c8bf5.svg)](https://github.com/RickT34/dsh-session-palette/blob/main/LICENSE)
[![DSH](https://img.shields.io/badge/DSH-%E2%89%A50.2.2--rc.5-4c8bf5.svg)](#环境要求)

[中文](https://github.com/RickT34/dsh-session-palette/blob/main/README.zh-CN.md) · [English](https://github.com/RickT34/dsh-session-palette/blob/main/README.md)

![会话命令面板覆盖在 DSH 聊天界面上，列出带数字快捷键的最近会话和工作区名](https://raw.githubusercontent.com/RickT34/dsh-session-palette/main/docs/screenshots/session-switching.png)

`dsh-session-palette` 为 DSH Web 界面加上一个键盘优先的快速切换器。它的交互和 VS Code 的命令面板一样，但唤起方式是你本来就要按下的空格键：聊天输入框为空时按 `Space`，就会打开一个可搜索的最近会话和会话操作列表。

## 亮点

### 按 `Space`，而不是 `Ctrl+Shift+P`

VS Code 的命令面板藏在 `Ctrl+Shift+P` 后面；这里最短的路径是单独按一次 `Space`。

当聊天输入框获得焦点、草稿为空（没有文字、附件或 `@` 引用），并且没有正在输入的斜杠命令或输入法组合时，`Space` 会打开面板，而不是输入空格。按住不放、带修饰键的按键和输入法组合都不会触发，正常打字不会被打断。该行为默认开启，可以在设置中关闭。

### 最近会话，两次按键

面板打开时就是最近会话列表，按最近活动时间排序。当前会话、空白草稿、子代理会话和已归档会话不会出现。按 `1`–`9` 直接打开对应项，`0` 打开第十项。最近会话和搜索结果都会显示 DSH 的实时状态：等待回答、等待审批、计划待审、运行中、子智能体运行中、完成未读或空闲。

### 按你记得的线索搜索

输入会话标题、工作区名或路径的一部分即可筛选。空格分隔的每个词都要在行内命中，顺序不限，例如 `palette release` 能找到 `palette` 工作区里的「整理发布清单」。大小写和全角字符会被归一化处理。

标题和工作区信息都没有命中时，面板会搜索用户和助手的历史消息，并显示命中摘录。用 `/s 关键词` 可以直接搜正文，即使标题已有命中。正文匹配使用 DSH 的词和短语规则，不保证命中中文句中的任意子串。[查看正文搜索配置](#正文搜索)。

### 用 `/` 执行快捷操作

输入 `/` 列出全部命令，继续输入即可筛选：

- `/n [工作区名]`：选择工作区并在其中新建会话。
- `/s 关键词`：直接搜索会话正文。
- `/open`：不离开当前会话，直接添加工作区。
- `/r`、`/pin`、`/archive`、`/fork`：重命名、置顶、归档或分叉当前会话。
- `/files`、`/terminal`：跳到文件或终端页签。
- `/copy id`、`/copy markdown`：复制会话 ID 或整段 Markdown。
- `/settings`：打开 DSH 设置。

需要会话的命令作用于前台会话。主区域显示的不是对话，或者当前没有已保存的会话时，这些命令会被禁用，而不是静默失败。面板里的斜杠命令不会发送到聊天。

### 原生、不打扰

这是一个标准的 DSH 客户端插件：使用 DSH 的浮层插槽、主题变量、双语资源，以及重命名、归档、添加工作区和设置等原生操作与弹窗。它跟随明暗主题，支持中英文，没有生产依赖。正文搜索只通过 DSH 服务端，不调用外部服务。

## 环境要求

- DeepSeek Harness `>=0.2.2-rc.5 <0.3.0`，Web 端。
- 安装时不需要构建：浏览器 bundle 已经预构建好。

版本范围写在 `package.json` 的 `engines.dsh` 中，DSH 会在安装和启动时拒绝不兼容的版本。

## 安装

### 在插件页面安装

1. 打开 DSH Web，在侧边栏进入 **插件（Plugins）**。
2. 点击 **添加插件（Add plugin）**。
3. 输入 `dsh-session-palette`。
4. 点击 **安装（Install）**，完成后点击 **立即启用（Enable now）**。
5. 如果面板没有出现，刷新页面；仍未加载时重启 DSH。

### 用命令行安装

```sh
dsh plugin --profile web add dsh-session-palette
```

把 `web` 换成你实际启动的 profile。插件会立即加入该 profile，并在下次启动时加载；开启 HMR 时可能无需重启。

从 Git 地址安装不会构建浏览器 bundle，因为 `dist/` 没有提交。使用源码时请先运行 `npm ci && npm run build`，再按 [开发](#开发) 中的方式安装目录。

### 验证

让空的聊天输入框获得焦点后按 `Space`，或按 `Ctrl+Shift+,`（macOS 为 `Cmd+Shift+,`）。面板应该覆盖在对话上方打开。

## 使用

### 打开与关闭

| 输入 | 操作 |
| --- | --- |
| `Ctrl+Shift+;` / `Cmd+Shift+;` | 从 DSH 页面内聚焦当前聊天输入框（Linux Web 需手动绑定） |
| `Space` | 聊天输入框有焦点且为空时打开面板 |
| `Ctrl+Shift+,` / `Cmd+Shift+,` | 在任意位置打开或关闭面板 |
| `/` | 列出全部会话命令 |
| `↑` / `↓` | 移动选择，到两端后循环 |
| `1`–`9`、`0` | 打开对应的最近会话（仅在搜索框为空时） |
| `Enter` | 打开选中项，或补全选中的命令 |
| `Esc` | 关闭面板 |
| 点击对话框外部 | 关闭面板 |

默认快捷键可以在 **设置 → 通用 → 编辑快捷键** 中修改，搜索「会话命令面板」即可。某个按键能否使用取决于 DSH 对浏览器快捷键的限制。`Space` 唤起有独立开关，见下文。

### 切换会话

第一栏是最近会话。前十条旁边会显示数字键，按数字会直接打开该会话，无需确认。开始输入后，数字恢复为普通文字，因此也能搜索以数字开头的标题。匹配时会排除当前会话，列表不会提示你重新打开正在看的会话。

### 会话命令

| 命令 | 操作 | 需要会话 |
| --- | --- | --- |
| `/n [工作区名]` | 筛选工作区，并在选中的工作区中新建会话。回车进入原生新会话界面，不发送消息。 | 否 |
| `/open` | 打开原生「添加工作区」流程；侧边栏收起时会先展开。 | 否 |
| `/r` | 用原生弹窗重命名当前会话。 | 是 |
| `/pin` | 置顶或取消置顶当前会话。 | 是 |
| `/archive` | 归档当前会话；归档运行中的会话仍保留原生确认。 | 是 |
| `/fork` | 从最近一次已完成的轮次分叉当前会话。 | 是 |
| `/files` | 打开文件页签，优先复用已经打开的页签。 | 是 |
| `/terminal` | 打开终端页签，尽量复用正在运行的终端。 | 是 |
| `/copy id` | 复制当前会话 ID。 | 是 |
| `/copy markdown` | 复制当前会话的 Markdown。 | 是 |
| `/settings` | 打开 DSH 设置。 | 否 |

命令先按 token 前缀匹配，再按 token、名称和别名中的词匹配，所以 `/term` 和 `terminal` 都能找到 `/terminal`。

## 设置

### 空格键唤起

**设置 → 通用** 中有「空输入框按空格打开会话命令面板」。开关默认开启，按浏览器保存在 `localStorage` 中，同一浏览器的各个标签页共享，不影响其他浏览器或机器。

### 正文搜索

DSH Web 默认不启用全文索引。未启用时，面板仍可按标题和工作区信息搜索；仅在进入正文搜索时才提示配置。要启用，在 Web profile 的 `cordis.patch.yml` 中添加或更新这一项：

```yaml
- id: session-query-sqlite
  config:
    path: ':memory:'
    openAt: first-search
```

如果已经配置了磁盘索引，请保留原有的 `path` 及其他设置。`first-search` 会在第一次搜正文时打开索引，因此首搜可能较慢。正文只通过 DSH 服务端查询，不会发给模型。

### 快捷键

在 **设置 → 通用 → 编辑快捷键** 搜索「聚焦聊天输入框」或「会话命令面板」，即可改键或取消绑定。聚焦快捷键可从同一 DSH 页面里的终端或文本编辑器跳回当前聊天，不改动草稿；弹窗和未转发按键的 iframe 除外。普通 `Tab` 和 `Shift+Tab` 保持原生导航。

Windows 默认 `Ctrl+Shift+;`，macOS 默认 `Cmd+Shift+;`。Linux Web 的可选组合较少，聚焦快捷键默认未绑定。可以在官方设置里把 `Ctrl+Shift+.` 分配给它；如果设置提示已被检查器占用，先清除或调整检查器的绑定。

## 截图

截图来自独立的 DSH 实例，所有会话和工作区名称都是虚构的。界面支持中英文，这里展示的是中文界面。

**切换会话**：面板打开即列出最近会话，按数字键直接跳转，也可以输入关键词筛选。

![带数字快捷键提示的最近会话列表](https://raw.githubusercontent.com/RickT34/dsh-session-palette/main/docs/screenshots/session-switching.png)

**快捷命令**：输入 `/` 浏览命令；用 `/open` 添加工作区、`/n` 新建会话，或用 `/r` 打开原生重命名弹窗。

![输入斜杠后的会话命令列表](https://raw.githubusercontent.com/RickT34/dsh-session-palette/main/docs/screenshots/quick-commands.png)

## 实现方式

`dsh-session-palette` 是一个 DSH 客户端 bundle。`package.json` 声明了 `dsh.bundle.patch` 和 `dsh.client`。补丁把包加入 profile，包的 `dsh.client` 清单挂载 `dist/client.js`；这个预构建的浏览器模块负责注册：

- 承载面板对话框的浮层插槽；
- **通用**设置里的空格键开关；
- 可改键的快捷键。

React 由 DSH 的模块加载器提供，样式使用 DSH 主题 CSS 变量，会话和工作区数据来自 DSH 已有的客户端服务（`sessions`、`workspaces`、`layout`、`contextMenus`、`remoteAccess` 等）。没有 Host 端运行时代码，也没有网络访问。

## 开发

```sh
git clone https://github.com/RickT34/dsh-session-palette.git
cd dsh-session-palette
npm ci
npm test
npm run build
```

`npm test` 运行 Node 测试（`node --test`）。`npm run build` 把 `src/` 打包到 `dist/client.js`；`dist/` 不提交到 Git，打包或发布时会由 `prepack` 重新构建。

把当前目录装进 profile：

```sh
dsh plugin --profile web add "$PWD"
```

也可以在 **插件 → 添加插件** 中填写绝对路径。修改客户端代码后，运行 `npm run build` 并刷新页面；如果旧 bundle 仍被加载，重启 DSH。

## 发布

维护者使用：

```sh
npm login
npm test
npm pack --dry-run   # 检查将发布哪些文件
npm publish
git tag v0.1.0
git push origin main --tags
```

`prepack` 会构建 `dist/client.js`，因此即使 `dist/` 没有提交，发布出的 tarball 里也一定包含浏览器 bundle。

## 许可证

[MIT](https://github.com/RickT34/dsh-session-palette/blob/main/LICENSE) © 2026 RickT34

问题反馈和 Pull Request 欢迎提交到 [github.com/RickT34/dsh-session-palette](https://github.com/RickT34/dsh-session-palette)。
