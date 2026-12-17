# PDF Looker Pro

**从零实现的桌面 PDF 阅读器：连续滚动、真正的批注、测量工具，以及一个可以自己定义的工具栏。**

简体中文 · [English](README.md)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Version](https://img.shields.io/badge/version-3.0.0-green.svg)](CHANGELOG.md)
[![arXiv](https://img.shields.io/badge/arXiv-2612.25222-b31b1b.svg)](https://arxiv.org/abs/2612.25222)
[![Platform](https://img.shields.io/badge/platform-Windows-0078d4.svg)](#下载)
[![Electron](https://img.shields.io/badge/Electron-44-47848f.svg)](https://www.electronjs.org/)
[![pdf.js](https://img.shields.io/badge/pdf.js-6.2-orange.svg)](https://mozilla.github.io/pdf.js/)

![PDF Looker Pro](docs/screenshots/main.png)

---

## 这是什么

PDF Looker Pro 是一个界面完全自研的桌面 PDF 阅读器。渲染使用
[pdf.js](https://mozilla.github.io/pdf.js/)，外壳使用 [Electron](https://www.electronjs.org/)——
两者都是宽松许可的第三方库；而这之外的所有部分都是本项目自己的代码：视图层、批注引擎、
图标集、内置字体，以及把它们打包起来的资源容器格式。

它起初是一次逆向重建练习，后来长成了一个真正适合读论文和做标注的工具。

## 功能

### 阅读

- **连续滚动、单页、双页对开、全屏**四种视图模式
- **页面虚拟化**——只渲染视口附近的页面，200 页文档和 2 页文档打开速度相当
- **文本层**，可选中、可复制
- **查找**（`Ctrl+F`）并高亮命中项
- **缩放**：适应宽度、适应页面、自由缩放、`Ctrl` + 滚轮
- **旋转**，每次 90°
- **大纲、缩略图、批注列表**，侧栏可折叠
- **四套主题**：浅色、深色、护眼、高对比
- **中文与英文**，运行时可切换
- **多文档标签页**，各自保留滚动位置与缩放

### 批注

- **常用批注**：高亮、下划线、删除线、替换文本、自由墨迹、便签、矩形、椭圆、箭头、文本框、标注气泡、标准图章、自定义图片图章、多边形、折线和云线
- 多边形/折线/云线支持逐点绘制与顶点拖动；批注可写入 PDF、读回、回复、展平和汇总
- **不用切回选取工具**——任何工具下点击已有批注都会选中它，创建完自动回到选取态
- **拖动即可移动**，选中时有明显轮廓与右下角把手
- **就地编辑文字**——双击文本框直接打字，中间没有弹窗
- **框会适应文字**：点击生成的框收缩到文字包络；手动拖出大小的框保持你给的尺寸
- **颜色、线型、线宽、字号**可调，作用于选中的批注或下一个新建的批注
- **样式预设**：把当前组合命名保存，随时套用

### 页面修饰（标准批注，可持续管理）

- 「批注」菜单中的**白色遮盖、添加页面文字、添加页面图片**用于有限的页面修饰；它们分别保存为标准 `Square`、`FreeText`、`Stamp` 批注，保存重开后仍可选中、移动、缩放、删除和撤销
- 中文页面文字保存为真实 Unicode 文本，可在本阅读器中双击继续编辑；嵌入 Apache-2.0 Droid Sans Fallback 字体及 ToUnicode，其他阅读器可识别标准批注结构。实际改字界面仍取决于该阅读器对 FreeText 的支持
- 保存时复用现有批注对象替换与去重链路，不会每保存一次就叠加一层；页面删除、重排、复制/粘贴、合并时随批注迁移
- 首次加入页面文字会嵌入约 3.94 MB 的完整中文字体；同一文档后续保存和整文重写会复用字体对象，不重复嵌入
- **白色遮盖只是视觉覆盖，不删除底层文字、矢量或图片对象，不能作为彻底脱敏。** 页面文字属于批注 `/Contents`，不会混入原页面正文的普通文本选择/搜索结果

### 测量

- **距离、矩形周长/面积，以及任意折线周长和多边形面积**，结果直接标在页面上
- 自由测量支持逐点绘制、顶点拖动和 PDF 往返；毫米、厘米、英寸、点
- 支持页面 `/UserUnit`，大幅面图纸也能量准

### 其他

- **工具栏可定制**——在「更多」菜单里勾选，命令就出现在主工具栏上
- **批注直接写进 PDF 文件本身**——采用增量更新，原始字节不被改动，其他阅读器也能看到
- **打开已有批注的 PDF 时会自动读回**
- **导出**：当前页为图像，批注为 JSON 或 `.arpk`
- **另存为**：可选择新的 PDF 位置；文档标题、作者、主题、关键词可在属性对话框中编辑并随 PDF 保存
- **表单交换**：除 JSON 外，支持 XFDF 与常见 FDF 名称/值数据的导入导出
- **离线 OCR**：对指定页以约 216 DPI 渲染后本地识别，支持英文或简体中文+英文；可复制结果、导出 UTF-8 文本。Worker、WASM 核心和语言数据随应用打包，不调用云 OCR，也不把识别结果写回 PDF 或重建原文字层
- **数字签名验证**：列出签名字段、原因、时间、ByteRange、修订信息与证书 subject/issuer/序列号/有效期；验证 `adbe.pkcs7.detached` CMS SignedData 的签名值、摘要和签署字节覆盖范围，并单独提示是否精确覆盖到文件末尾。其他 SubFilter、多 SignerInfo、缺失证书或不支持的算法明确标为“无法完成验证”，不会冒充篡改结论；只有摘要失配或签名值 false 才作为密码学失败。**不做证书链信任、CRL/OCSP 吊销判定，也不能签发签名**
- **原生菜单按文件、编辑、视图、页面、工具、批注、表单与识别、文档、帮助分类**；页面操作与识别功能不再全部堆在「文件」中。「更多」菜单提供同一套命令入口和工具栏自定义
- **原生菜单、最近文件、窗口位置**，重启后恢复

## 下载

到 [最新 Release](https://github.com/dongfangxy/pdf-looker-pro/releases/latest) 下载
`PDFLookerPro-portable.exe`。绿色版，无需安装，双击即用。

> ### 关于体积
>
> 当前便携版大约 **129 MiB（135 MB）**。其中大部分仍是 Electron 运行时；界面代码约 1.2 MB，
> 随包 OCR 模型、worker 与 WASM 核心约 23 MB（未压缩），使便携包较加入 OCR 前增大约 11 MB。
>
> **压缩体积仍是后续路线上的重要事项**。具体机会写在
> [2.0.0 发布说明](docs/RELEASE-2.0.0.md) 里；简要说，更轻的打包方式和裁剪过的运行时应能在
> 后续版本里降低基础体积，按需下载 OCR 语言模型则可进一步缩小安装包。

## 开始使用

### 环境要求

- **Node.js 24+**
- 打包需要 **Windows**（应用本身是跨平台的 Electron 代码）

### 从源码运行

```bash
git clone https://github.com/dongfangxy/pdf-looker-pro.git
cd pdf-looker-pro
npm install
npm run fixtures     # 生成测试套件用的 PDF
npm run dev          # 浏览器渲染调试（http://127.0.0.1:5173）
npm run build        # 生成 Electron 加载的 dist/
npm run electron     # 启动桌面外壳
```

### 构建

```bash
npm run build        # 类型检查并打包渲染进程到 dist/
npm run pack         # 产出 release/PDFLookerPro-portable.exe
```

## 验证

本项目的每一项功能都是通过**真正运行应用**来验证的，而不是对着 mock 断言。测试套件会驱动
无头浏览器和打包后的 Electron 产物：

```bash
npm test             # 全部浏览器端套件
npm run test:desktop # 打包产物
```

| 套件 | 覆盖范围 |
| --- | --- |
| `test-container` | `.arpk` 资源容器 |
| `test-font` | 内置字体 |
| `e2e` | 渲染、缩放、旋转、文本层 |
| `e2e-i18n` | 语言包与回退 |
| `e2e-resources` | 打包的图标与字体 |
| `e2e-p5` | 批注 |
| `e2e-settings` | 设置、主题、滚轮缩放 |
| `e2e-ux` | 工具栏、选中、就地编辑 |
| `e2e-tabs` | 多文档标签页 |
| `e2e-session-safety` | 标签切换、零批注保存、关闭三选一和会话隔离 |
| `e2e-session-race` | 异步页面操作期间切换标签的会话竞态 |
| `e2e-encrypted` | 加密 PDF 密码重试、拒绝直接写回、图像化未加密副本（需临时测试样本） |
| `e2e-free-measure-image` | 自由周长/面积测量与图片图章的绘制、PDF 往返 |
| `e2e-attachments` | 附件添加、同名替换、删除、保存和真实重开 |
| `e2e-layers` | 图层开关、pdf.js 兼容与按文档持久化 |
| `e2e-styles` | 样式预设 |
| `e2e-pdfwrite` | 把批注写入 PDF，并用 pdf.js 读回验证 |
| `e2e-pdfroundtrip` | 批注 → 保存 → 重开，逐项核对 |
| `e2e-stamp` | 标准图章放置、`✕` 删除/撤销、PDF 写入、读回与展平 |
| `e2e-page-edits` | 标准遮盖/文字/图片批注、保存重开后改字与删除、Unicode 嵌入字体、连续保存去重、像素验证及页面重写 |
| `e2e-polygons` | 多边形/折线/云线绘制、顶点编辑和 PDF 往返 |
| `e2e-form-fill` | AcroForm 填写、保存和重开 |
| `e2e-form-fdf` | XFDF/FDF 编解码、真实文件导入与 XFDF 下载 |
| `e2e-ocr` | 真实离线 OCR：英文、中文（SimHei 可用时）、无外网请求、结果导出；样本按需生成 |
| `e2e-signatures` | 真实 CMS 签名/摘要、证书解析、ByteRange 全覆盖与篡改检测；缺少样本时跳过 |
| `e2e-saveas-metadata` | 另存为、`/Info` 元数据写入与 Unicode 重开 |
| `e2e-electron` | 打包后的桌面外壳；OCR/签名样本存在时额外验证 `app://` 下真实 OCR 与 CMS 验证 |
| `e2e-desktop` | 原生菜单、最近文件、窗口状态 |

测试结果以 `npm test` 和 `npm run test:desktop` 的实际输出为准。上表是节选而非全量：`npm test` 实际串联 `package.json` 里的 42 个脚本。`e2e-encrypted` 只有在通过 `ENCRYPTED_PDF`、`ENCRYPTED_PASSWORD` 提供加密样本时才会运行；不提供时该套件打印 `SKIP`，整轮为 885 条断言，提供后为 898 条。套件包含 PDF 结构读回、真实浏览器交互、会话安全和隔离的桌面 IPC 故障注入。

## 目录结构

```
src/
  annotations/   批注模型、图层、边车文件、样式预设
  pdf/           PDF 对象语法、交叉引用读取、增量写入、批注导入
  i18n/          语言包与命令描述表
  platform/      Electron 桥接
  resources/     .arpk 容器读取
  sidebar/       大纲、缩略图、批注列表
  tabs/          文档会话与标签栏
  tools/         工具状态、测量几何与单位换算
  ui/            对话框
  viewer/        渲染、虚拟化、缩放、文本层
electron/        主进程与 preload 桥
tools/           构建脚本与验证套件
docs/            格式文档与设计笔记
```

## 文档

描述 PDF 写入器、批注模型与验证方法的论文在 [`paper/`](paper/)：[阅读 PDF](paper/main.pdf)，或看它背后的 LaTeX 源码。预印本发表于 [arXiv:2612.25222](https://arxiv.org/abs/2612.25222)（cs.HC；交叉 cs.DL、cs.SE；CC BY 4.0）：第一版（2026 年 10 月）对应 2.0；为 3.0 修订的第二版已于 2026 年 12 月提交，公告后出现在同一编号下。引用见下文[引用](#引用)一节。

- [`docs/format-arpk.md`](docs/format-arpk.md) — `.arpk` 资源容器格式
- [`docs/design-notes.md`](docs/design-notes.md) — 设计取舍、踩过的坑、bug 是怎么被找出来的
- [`docs/RELEASE-3.0.0.md`](docs/RELEASE-3.0.0.md) — 3.0.0 发布说明：页面编辑、嵌入字体、OCR、表单与签名
- [`docs/RELEASE-2.0.0.md`](docs/RELEASE-2.0.0.md) — 2.0.0 发布说明
- [`docs/RELEASE-1.0.0.md`](docs/RELEASE-1.0.0.md) — 1.0.0 发布说明，含体积问题的讨论
- [`docs/PUBLISHING.md`](docs/PUBLISHING.md) — 如何发布新版本

## 已知限制

如实列出，因为一个隐瞒短板的阅读器很难让人信任：

- **加密文档的批注不直接写回。** 支持密码打开常见标准加密 PDF；可导出图像化未加密副本（逐页 JPEG，不保留文字层、表单、链接或附件），不会覆盖加密原件。需要保留文字层时，请先在其他工具中生成未加密副本。
- **文本框中的文字会完整保存，但在其他阅读器里可能以替代字体渲染。** 文字本身不丢；
  文本框声明使用 Helvetica，找不到字形的阅读器会回退。本阅读器显示始终正确。
- **增量更新会让文件变大。** 反复保存同一文档会不断追加小节；用 PDF 优化工具可以压缩回去。
- **只有 Windows 便携版。** 没有安装程序，产物未做代码签名。
- **支持常见 AcroForm 文本框、复选框、单选框、下拉/列表字段的填写、重置和 JSON 数据往返**；XFA 与动态 JavaScript 不执行。数字签名目前只做字段展示和 CMS 密码学验证，不支持签发、证书链信任、CRL/OCSP 吊销检查；OCR 只生成可复制/导出的文本，不写回 PDF，也不重建原文字层。
- **支持密码打开常见标准加密 PDF 阅读**；加密源上的批注、表单和页面修改不能直接写回，只能生成图像化未加密副本。复杂安全处理器仍可能无法读取；图像副本不保留文字层、表单、链接、书签或附件。
- **支持附件列出、添加、同名替换、删除和导出**；添加/删除在保存 PDF 后写入名称树，未保存前不改变原文件。可选内容图层支持显示切换，并按文档指纹在本机持久化；阅读书签同样保存在本地。
- 页面可复制/粘贴、提取、重排、合并和导出为 PNG/JPEG/文本；白色遮盖、页面文字和图片以标准批注保存并可继续管理，但尚不能像排版软件一样直接编辑或删除原有页面对象。此前版本已经固化为普通页面内容的 `PLPE` 修饰无法自动还原为批注。
- 内置字体只保证覆盖它包含的拉丁与中日韩范围，且没有 hinting 与 kerning。

## 参与贡献

欢迎提 Issue 和 Pull Request——见 [CONTRIBUTING.md](CONTRIBUTING.md)。提交前请先跑通验证套件。

## 引用

如果本软件或论文对你的工作有帮助，请引用这篇预印本：

```bibtex
@misc{zhang2026pdflookerpro,
  title         = {PDF Looker Pro: an open-source annotating PDF reader and document editor},
  author        = {Zhang, Chengxi},
  year          = {2026},
  eprint        = {2612.25222},
  archivePrefix = {arXiv},
  primaryClass  = {cs.HC},
  doi           = {10.48550/arXiv.2612.25222},
  url           = {https://arxiv.org/abs/2612.25222}
}
```

软件本身采用 MIT 许可，见 [LICENSE](LICENSE)。

## 许可

[MIT](LICENSE) © Paolu

第三方组件遵循各自的许可：[pdf.js](https://mozilla.github.io/pdf.js/)（Apache-2.0）、
[Electron](https://www.electronjs.org/)（MIT）、[Vite](https://vite.dev/)（MIT）、
[TypeScript](https://www.typescriptlang.org/)（Apache-2.0）、
[Tesseract.js](https://github.com/naptha/tesseract.js) 与 Tesseract WASM 核心（Apache-2.0）、
[Pki.js](https://github.com/PeculiarVentures/PKI.js) / ASN.1.js（BSD-3-Clause）。
随包 OCR 语言数据为 Tesseract `tessdata_fast` 的英文与简体中文模型，许可见 `public/ocr/` 下的许可证文件。
项目不包含任何第三方美术素材、字体或界面文案——图标与内置字体均为本项目自制。

## 联系

**Paolu** — dongfangxy@163.com · [github.com/dongfangxy](https://github.com/dongfangxy)
