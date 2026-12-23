# 并阅 · Office 与 iWork 文件对比

**把两份文件放在一起，每一处改动都清楚。**

一款在本地运行的文档对比工具，专注中文合同、报价单、方案的审阅场景。支持 Word、Excel、PowerPoint、Pages、Numbers、Keynote，以及 TXT / Markdown 文本。

[![CI](https://github.com/nucked/bingyue-office-diff/actions/workflows/ci.yml/badge.svg)](https://github.com/nucked/bingyue-office-diff/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/nucked/bingyue-office-diff?label=release)](https://github.com/nucked/bingyue-office-diff/releases/latest)
[![macOS 12+](https://img.shields.io/badge/macOS-12%2B-1F4C3A)](https://github.com/nucked/bingyue-office-diff/releases/latest)
[![React + TypeScript](https://img.shields.io/badge/React-TypeScript-1F4C3A)](https://github.com/nucked/bingyue-office-diff)

![并阅首页](docs/screenshots/home.png)

## 快速开始

### 方式一：macOS 应用（推荐）

1. [下载 macOS 应用](https://github.com/nucked/bingyue-office-diff/releases/latest/download/Bingyue-OfficeDiff-macOS-arm64.zip)；
2. 解压后把 `并阅.app` 拖进「应用程序」；
3. 打开并阅，拖入「原始版本」和「对比版本」两份文件，点击「开始比对」。

- 系统要求：macOS 12 或更高版本；当前安装包为 Apple Silicon（arm64）构建。
- 应用使用本地 ad-hoc 签名。如果首次打开被系统拦截，请在 Finder 中右键点击应用 →「打开」。
- 应用内嵌完整的对比引擎，不需要联网，也不会启动本地服务器。

### 方式二：单文件离线版

下载 [dist/index.html](dist/index.html) 到本地，直接用 Chrome 或 Safari 打开即可。整个应用（脚本、样式、图标、iWork 解析器）都在这一个 HTML 文件里，不需要安装、不需要服务器。

也可以直接试用 [演示用原版与修订版文件](samples)：

| 类型 | 原始版本 | 修订版本 | 示例中的变化 |
| --- | --- | --- | --- |
| Word | `设备采购合同_原版.docx` | `设备采购合同_修订版.docx` | 交付期限、付款比例、争议管辖条款修改；整段新增/删除；表格数量和金额变化 |
| Excel | `报价单_原版.xlsx` | `报价单_修订版.xlsx` | 报价明细、交付计划修改；新增「验收标准」工作表；删除「旧版备注」工作表 |
| PowerPoint | `仓储服务方案_原版.pptx` | `仓储服务方案_修订版.pptx` | 四页修改（含表格与演讲者备注）；新增一页；删除一页 |
| Pages | `页面文稿_原版.pages` | `页面文稿_修订版.pages` | 版本号、目标值、计划周期、付款比例和有效期修改；新增/删除条款 |

Numbers 与 Keynote 同样支持，直接选择你的 `.numbers` / `.key` 文件即可；这两个格式暂未附带虚构示例。所有示例内容均为虚构，仅用于演示。

![Word、Excel、PowerPoint、Pages 对比效果](docs/screenshots/pages.png)

更多界面：[Word 对比](docs/screenshots/word.png) · [Excel 对比](docs/screenshots/excel.png) · [PowerPoint 对比](docs/screenshots/ppt.png) · [Pages 对比](docs/screenshots/pages.png) · [HTML 报告](docs/screenshots/report.png)

## 它能做什么

- **并排对照，按内容对齐**：不是简单显示两个文件，而是先对齐段落、表格行、单元格和幻灯片，再标出变化。相似的修改会配成一对，整段新增和删除则单独展示。
- **高亮到具体词句**：中文按字、英文与数字按词切分；修改处在两侧并排高亮，删除为红色，新增为绿色。
- **专用视图**：Word / Pages 保留标题、列表与表格结构；Excel 保留工作表、行列与公式；PowerPoint / Keynote 以幻灯片卡片呈现标题、正文、表格与演讲者备注；Numbers 以工作表标题加表格的形式逐表对齐单元格。
- **只看差异**：默认按文档结构浏览，也可以一键切到「仅看差异」模式，自动隐藏未变化的内容或行。
- **变更导航**：左侧按文档顺序列出全部变更，点击即可定位；可以用上一处 / 下一处按钮逐项走查。
- **导出报告**：生成独立的 HTML 对比报告，内联样式，可离线打开、可打印；Excel 以单元格变更表呈现，PowerPoint / Keynote 以幻灯片卡片呈现。
- **本地优先**：没有后端、没有遥测、没有 CDN 依赖；文档只在当前设备的内存中解析，不上传到任何服务器。

## 支持的格式与比较方式

| 类型 | 可读取格式 | 对齐与展示 | 比较内容 |
| --- | --- | --- | --- |
| Word | `.docx`、`.docm` | 标题 / 段落 / 列表 / 表格行 / 表格单元格 | 正文文字与表格（按接受修订后的最终文本） |
| Excel | `.xlsx`、`.xls`、`.xlsm` | 工作表 / 行 / 列 / 单元格 | 单元格值与公式、工作表新增和删除 |
| PowerPoint | `.pptx`、`.pptm` | 幻灯片 / 内容块 / 表格行 | 标题、正文、表格、演讲者备注 |
| Pages | `.pages` | 标题 / 段落 / 列表 / 表格行 / 表格单元格 | 正文、文本框与表格内容 |
| Numbers | `.numbers` | 工作表 / 表格行 / 单元格 | 工作表名称、表格文本与保存后的单元格值 |
| Keynote | `.key` | 幻灯片 / 内容块 / 表格行 | 标题、正文、表格、演讲者备注 |
| 文本 | `.txt`、`.md`、`.markdown`、`.csv` | 行 | 逐行文字；Markdown 会识别标题与列表 |

应用不设单文件大小、工作表行列数或变更条数上限；处理速度与可用内存由当前设备决定。两侧必须是同一类型，例如 Word 对 Word、Pages 对 Pages；不支持跨类型比较。旧版 Word/PPT 的 `.doc` / `.ppt` 会提示先另存为新格式；暂不支持 PDF。

### Excel 视图

- 原始与对比两个数据区并排显示，行号与列字母一一对齐；默认只显示有差异的行和列及邻近上下文，可切回「全部内容」。
- 新增 / 删除的行列以占位与底色区分，不会把空白占位误当成「空单元格变更」。
- 「ƒx 显示公式」可在计算值与公式之间切换；值模式下，公式以副行显示，并参与差异比较。
- 可以通过左侧工作表列表切换工作表；新增或删除的工作表有独立提示。
- 不再截断工作表：切换到「全部内容」会显示所有行与列；「仅看差异」会显示全部有差异的行列及上下文。变更导航也会列出全部变更。

### Pages / Numbers / Keynote（macOS iWork）

- 直接读取 iWork 文稿，无需安装或启动 Pages、Numbers、Keynote；文件仍只在当前设备的内存中解析。
- 支持现代 iWork（IWA）容器与 iWork ’09 容器；使用单文件形式的 `.pages`、`.numbers`、`.key`。
- **Pages**：一个大文本流会被拆成段落、标题和列表；表格独立对齐到行与单元格。
- **Numbers**：按工作表组织，每张表内的文本和保存后的数值按行、列对齐；新增或删除工作表会与表格一起进入变更导航。
- **Keynote**：每页幻灯片单独对比，标题会根据文本块的字号、粗细与位置推断，正文和演讲者备注也会参与对比。

## 比较范围与已知限制

| 类型 | 会对比 | 不会对比 |
| --- | --- | --- |
| Word | 正文文字、标题、列表、表格；按接受修订后的最终内容比较 | 页眉页脚、脚注尾注、批注、图片内容、文本样式、版式与页边距 |
| Excel | 单元格的值、公式、工作表结构 | 字体、颜色、边框、批注、图表等格式；公式以文件中的缓存值为准，没有缓存时直接展示公式 |
| PowerPoint | 幻灯片标题、文本框、表格、演讲者备注 | 版式、主题、母版、图表、SmartArt、图片内容、动画与切换效果 |
| Pages | 正文、文本框、标题、列表、表格内容 | 版式、字体样式、图形、图片、媒体、批注 |
| Numbers | 工作表名称、表格文本与保存后的单元格值 | 公式表达式与重算、单元格格式、图表、形状 |
| Keynote | 幻灯片文本、表格、演讲者备注 | 版式、主题、图表、图片、媒体、动画与切换效果；标题识别为启发式推断 |
| 文本 | 行内容；Markdown 的标题与列表 | 富文本样式、渲染效果 |

- 当前只比较**内容**，不比较视觉格式；版式变化不会出现在结果中。
- iWork 文档需要是**单文件容器**。如果 Finder 中显示为文件夹，或浏览器提示文件为空，请在对应的 iWork 应用中另存为单文件后再试；不支持直接选择文件夹形式的旧包。
- 当前不支持 PDF、旧版 `.doc` / `.ppt`、Word 对 Excel 等跨格式比较。
- 不限制文件大小、表格行列数或变更条数；但解析与渲染在主线程中完成，超大文件或超宽/超高表格的打开、滚动速度受设备可用内存与浏览器性能影响。
- 当前没有自动更新功能和云同步；文件始终只在本机处理。

## 隐私设计

- 没有后端服务、账号系统、统计脚本或第三方字体 / CDN 请求；`dist/index.html` 可以在断网环境使用。
- macOS 壳关闭了持久化网站数据，不申请额外文件系统权限；打开文件使用系统的 `NSOpenPanel`，导出报告使用 `NSSavePanel`。
- 每次对比只读取用户当次选择的两个文件；关闭窗口后不在本地保留文档副本。
- iWork 文件同样由内嵌的解析器本地读取，不会调用 Pages、Numbers、Keynote 或任何在线服务。

## 界面预览

| Word 对比 | Excel 对比 |
| --- | --- |
| ![Word 对比](docs/screenshots/word.png) | ![Excel 对比](docs/screenshots/excel.png) |

| PowerPoint 对比 | Pages 对比 |
| --- | --- |
| ![PowerPoint 对比](docs/screenshots/ppt.png) | ![Pages 对比](docs/screenshots/pages.png) |

| HTML 对比报告 |
| --- |
| ![HTML 对比报告](docs/screenshots/report.png) |

## 开发

技术栈：React 18、TypeScript、Vite；JSZip 解包 OOXML，SheetJS 解析 Excel 工作簿，jsdiff 做序列对齐，Lucide 提供图标；iWork 解析使用 [`@file-viewer/renderer-iwork`](https://github.com/flyfish-dev/file-viewer)；macOS 壳使用 Swift、AppKit 与 WebKit。界面样式全部手写，不依赖 UI 框架。

### 环境要求

- Node.js 22 或更高版本，pnpm 11；
- 端到端测试需要本机已安装 Google Chrome（脚本中可通过 `CHROME_PATH` 指定）；
- 只有重建 macOS 应用时才需要 macOS、Xcode Command Line Tools、`swiftc` 和带 Pillow 的 Python；
- 重新生成 Word / Excel / PowerPoint 示例需要 Python 3 以及 `python-docx`、`python-pptx`、`XlsxWriter`。

### 本地运行与测试

```bash
pnpm install
pnpm dev          # 开发服务器，默认 http://127.0.0.1:5173
pnpm test         # Vitest 单元与样例集成测试（30 项）
pnpm build        # 类型检查并生成单文件 dist/index.html
```

```bash
# 端到端测试：使用无头 Chrome 走通四种文档示例、1605 行大表、
# Markdown、相等文件、校验提示、导航、公式切换、报告下载等流程
CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  node tests/e2e.mjs
```

测试会在 `test-artifacts/` 生成截图与导出的报告样例。CI 只跑单元测试与网页构建；端到端测试需要本机 Chrome。

### 重建 macOS 应用

```bash
bash scripts/build_app.sh
```

脚本会依次完成：类型检查 → 构建单文件前端 → 生成图标 → 用 `swiftc` 编译原生壳 → 写入 Info.plist → ad-hoc 签名 → 压缩成 zip，并在临时目录解压 zip 后做签名校验和离屏 WebKit 自测。默认按当前 Mac 架构构建；如需其他架构，可在脚本的 `swiftc` 命令中调整 `-target`。

- 图标生成使用 `scripts/make_icon.py`，需要带 `Pillow` 的 Python（`pip install pillow`）；也可以设置 `PYTHON_BIN` 指定解释器。
- 如需指定 Node，可使用 `NODE_BIN=/path/to/node bash scripts/build_app.sh`。
- `并阅.app` 与 zip 是构建产物，不纳入 Git 版本控制；GitHub Release 中提供已签名的构建。

### 重新生成演示文档

```bash
python3 scripts/make_samples.py
```

Word、Excel、PowerPoint 示例由脚本生成；Pages 示例由 macOS Pages 创建，内容同样是虚构的。

### 项目结构

```text
office-diff/
├── src/
│   ├── lib/
│   │   ├── parsers/          # DOCX / XLSX / PPTX / iWork / 文本解析
│   │   ├── align.ts          # 序列对齐与表格行对齐
│   │   ├── diff.ts           # 中英词元切分、行内 diff、相似度
│   │   ├── compare.ts        # 各类对比结果模型
│   │   ├── report.ts         # 独立 HTML 报告
│   │   └── files.ts          # 文件分类、解析入口、错误提示
│   ├── components/           # 首页、侧栏、Word / Excel / PPT 视图
│   ├── test/                 # Vitest 单元与样例测试
│   ├── styles.css
│   ├── App.tsx
│   └── main.tsx
├── scripts/
│   ├── make_samples.py       # 生成 Word / Excel / PowerPoint 示例
│   ├── make_icon.py          # 生成应用图标
│   └── build_app.sh          # 构建单文件前端与 macOS 应用
├── tests/e2e.mjs             # Playwright + 本机 Chrome 端到端测试
├── macapp/Main.swift         # macOS 原生壳（含离屏自测模式）
├── samples/                  # Word / Excel / PowerPoint / Pages 示例
├── docs/screenshots/         # README 使用的界面截图
├── dist/index.html           # 单文件离线版构建产物
└── .github/workflows/ci.yml  # CI：测试与前端构建
```

### 实现要点

- **对齐**：先用 LCS 找出完全相同的段落或幻灯片；在变化区间内，用保序动态规划按文本相似度配对，从而区分「同一段被修改」与「一段删除 + 一段新增」。Word / Pages / Numbers 的表格内部用同一套方法对齐行。
- **分词**：中文按单字、英文和数字按词、空白单独切分；既不会把整句涂成一片，也不会拆碎英文单词。
- **相似度**：基于全文（含表格文本、公式与备注）的字符二元组 Dice 系数，只用于摘要展示，不参与对齐决策。
- **iWork 适配**：`@file-viewer/renderer-iwork` 将 IWA / iWork ’09 容器解析为场景图；本项目的适配层把 Pages 的文本流拆成段落，把 Numbers 的每张表转成可对齐的表格块，把 Keynote 的每个场景映射成幻灯片、表格与备注，并复用同一套 diff 引擎。
- **单文件交付**：Vite 将 React 代码、样式、iWork 解析器与所有依赖打进一个 HTML；macOS 应用内嵌同一个文件，由 AppKit 提供窗口、文件选择面板与下载保存面板。
- **应用自测**：`Bingyue --self-test` 会在屏幕外创建 WKWebView 加载内置页面，确认 React 首页已渲染、两个文件输入框存在、比对按钮初始为禁用，然后退出；构建脚本会自动执行该检查。

## 第三方依赖

- [JSZip](https://stuk.github.io/jszip/)（MIT）— 解包 OOXML 与 iWork 容器
- [SheetJS](https://sheetjs.com/)（Apache-2.0）— 读取 Excel 工作簿
- [jsdiff](https://github.com/kpdecker/jsdiff)（BSD-3-Clause）— 序列与词元对比
- [@file-viewer/renderer-iwork](https://github.com/flyfish-dev/file-viewer)（Apache-2.0）— 解析 Pages / Numbers / Keynote 文稿
- [Lucide](https://lucide.dev/)（ISC）— 界面图标
- [React](https://react.dev/)（MIT）— 界面渲染
- [Vite](https://vite.dev/)（MIT）、[TypeScript](https://www.typescriptlang.org/)（Apache-2.0）— 构建与类型系统
- [Vitest](https://vitest.dev/)（MIT）、[Playwright](https://playwright.dev/)（Apache-2.0）— 测试
- 示例文档生成：[python-docx](https://python-docx.readthedocs.io/)（MIT）、[python-pptx](https://python-pptx.readthedocs.io/)（MIT）、[XlsxWriter](https://xlsxwriter.readthedocs.io/)（BSD-2-Clause）；图标生成：[Pillow](https://python-pillow.org/)（MIT-CMU）

iWork 解析器打包的第三方代码及其许可证声明保留在依赖包中，并在 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 中列出。

## 反馈与贡献

使用中遇到问题或有改进建议，欢迎在 [Issues](https://github.com/nucked/bingyue-office-diff/issues) 反馈；提交代码前请先运行 `pnpm test` 和 `pnpm build`。如果这个工具对你有帮助，欢迎点一个 Star。
