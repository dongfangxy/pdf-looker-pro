# Changelog

All notable changes are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [3.0.0] - 2026-12-08

### Fixed

- **页面修饰保存后不再变成不可管理的普通页面内容。** 白色遮盖、页面文字和图片统一进入批注模型，分别写为标准 `Square`/`FreeText`/`Stamp`；重开后可选择、移动、缩放、改字和删除，连续保存替换旧对象而不是叠加内容层。面板显示专用修饰名称，边车与撤销快照保留类型。
- **中文页面文字不再栅格化。** 使用真实 Unicode `/Contents`、嵌入 Apache-2.0 Droid Sans Fallback、Type0/CIDFontType2、Identity-H 和 ToUnicode；首次使用增加约 3.94 MB，同一文档连续保存和整文重写复用字体对象。
- **图章及其他批注选中后的 `✕` 删除按钮恢复可用。** 滚动容器不再于捕获阶段把选择工具条上的点击当作页面手势，避免删除按钮未触发反而在原地新建图章；删除后可立即 Ctrl+Z 恢复。
- **页面结构操作不会丢失尚未保存的页面修饰。** 删除、重排、插入/提取、裁剪、复制/粘贴和合并前会先固化待保存修饰；标签圆点与原生窗口未保存状态也计入这些修饰。多轮图片保存使用唯一 XObject 名称，不再覆盖较早图片。
- **待保存页面修饰会在缩放、旋转、翻页、视图切换和单页渲染后重新定位**，不再与页面错位；“更多”菜单也不再重复列出已有工具栏入口的修饰命令。
- **连续保存不再因间接 `/Annots` 数组产生嵌套或丢失批注。** 保存按会话排队，写盘成功后才提交对象映射；切换标签不会重复导入 PDF 批注或让旧 sidecar 覆盖新状态。
- **删除最后一条批注后仍可保存。** 页面旋转、删除、重排、合并、新建和图片文档均纳入未保存状态与关闭保护；关闭时可选择保存进 PDF、不保存或取消。
- **回复对象在重开后仍会被替换。** 回复输入在 Electron 中使用应用内对话框，并支持删除单条回复。
- **最近文件在重启后恢复精确读取授权。** 保存改为同目录临时文件、同步刷盘和原子替换，失败时保留旧文件。
- 页面重排、粘贴和合并的异步完成路径绑定发起时的标签，不再把批注或字节写入等待期间切换到的另一标签；关闭进行中的标签会丢弃迟到的重写结果。
- 单个标签关闭改为“保存进 PDF / 不保存 / 取消”三选一，保存失败或取消均保留标签。
- 修复 pdf.js 6 的文档销毁 API、密码回调和表单保存生命周期。
- 修复可选内容配置实例不共享，以及 `isVisible()` 收到组对象后在当前 pdf.js 版本中始终返回 `true` 的兼容问题；图层勾选现在使用同一份渲染配置。
- 附件名称树写入按名称去重/排序并保留 `/ID`、`/Info`；修正源文件已以换行结尾时文本对象与二进制对象的拼接顺序，以及 MIME 名称的二次转义。

### Added

- **有限页面修饰（标准批注）**：白色视觉遮盖、可编辑页面文字和本地图片可从“批注”菜单或“更多”菜单使用。拖出区域后可选择、删除、撤销/重做；保存为 `/Annots` 中的标准 Square/FreeText/Stamp，保存重开后仍可管理。**白色遮盖不删除底层对象，不是彻底脱敏；页面文字位于批注 `/Contents`，不进入原页面正文的普通搜索层。** 旧版已固化的 `PLPE` 页面内容不能自动还原。
- **原生菜单分类重组**：文件、编辑、视图、页面、工具、批注、表单与识别、文档、帮助九个顶级菜单；页面操作、OCR/签名、附件/图层等不再全部堆在文件菜单。“更多”菜单同步按文件、页面修饰、表单与识别、文档等区域分组，中英文案齐全。
- **离线 OCR（英文 / 简体中文+英文）**：指定页码范围按约 216 DPI 渲染，Tesseract worker、LSTM WASM 核心与语言数据全部随包；逐页显示进度、置信度和文本，可复制或导出 UTF-8 `.ocr.txt`。识别不访问云服务，也不写回 PDF 或重建原文字层；切换语言会重建 worker。
- **数字签名字段展示与 CMS 密码学验证**：读取 `/ByteRange`、`/Contents`、签名原因/时间、修订信息及证书链中的证书，使用 Pki.js/ASN.1.js 验证 `adbe.pkcs7.detached` SignedData 签名值和摘要，并区分“密码学有效”与“ByteRange 精确覆盖到当前文件末尾”。其他 SubFilter、多 SignerInfo、缺失证书或不支持算法显示“无法完成验证”，不与篡改失败混淆；仅摘要失配或签名值 false 作为密码学失败。保存含签名的文档后，最终状态栏保留签名失效提示。**不提供签名签发、可信根链、CRL/OCSP 吊销判定。**
- **另存为**独立命令：即使文档没有未保存修改，也可强制选择新的 PDF 目标；桌面端不覆盖当前路径，浏览器端走下载。
- **文档信息编辑**：属性对话框可修改标题、作者、主题、关键词，保存时增量更新 `/Info` 并保留其他已有键；未保存前不写文件。XMP 数据包暂不同步。
- **XFDF/FDF 表单数据交换**：新增 XFDF/FDF 导出，原 JSON 导出保留；导入自动识别 JSON、XFDF 和常见未压缩 FDF 名称/值字典。不执行表单脚本，也不导入数字签名。
- **可填写常见 AcroForm 字段**：文本、复选框、单选框、下拉/列表；支持重置及 JSON 数据导入导出。字段值由 pdf.js 生成外观并写入 PDF。
- **加密 PDF 密码打开**，错误密码可重试；加密源保持只读，不会被直接覆盖。保存被拒绝后可确认导出**图像化未加密副本**：逐页 JPEG 重建，不保留文字层、表单、链接、书签或附件；这不是保留文字层的解密。
- 页面复制/粘贴、范围导出 PNG/JPEG、导出 UTF-8 文本。
- 附件列出、添加、同名替换、删除与导出；保存时重建文档级 `/Names /EmbeddedFiles` 名称树，未保存前不修改原文件。
- 可选内容图层切换，并按文档指纹在本机持久化可见性；ID 因重写变化时以唯一图层名回退匹配。
- 任意折线周长、多边形面积测量和自定义图片图章：支持顶点编辑、PDF `/PolyLine`、`/Polygon`、`/Stamp` 与图片 XObject 往返、展平及中英文案。
- 按文档指纹保存的本地阅读书签。
- 查找支持包含批注和大纲；文件夹搜索可停止并保留部分结果。
- 新增多边形、折线和云线：逐点绘制、双击/Enter 完成、Esc 取消、顶点拖动，支持 PDF 双向读写、样式预设和展平。
- 新增命令可从“更多”菜单和原生菜单访问，中英文案同步。

### Changed

- 阅读与批注命令按使用场景重新归类，保留稳定命令 ID、快捷键和工具栏自定义；`tools/e2e-desktop.mjs` 新增 `--source` 以明确验证源码启动的 Electron，而不是旧的解包产物。
- OCR 识别任务串行化；worker 初始化失败后可重试，进度显示当前页码；渲染绑定发起时的文档代理与旋转角度，切换标签不会把另一文档送入识别；关闭结果窗口后丢弃迟到结果并释放 worker。
- 升级到 pdf.js 6.2.108、Electron 44.12.1、electron-builder 26.18.1；生产依赖审计为 0 漏洞。
- 主窗口仅允许本地 bundle 导航，禁止 webview，外部链接仅允许 HTTP(S)。
- README 的源码启动命令和能力边界已与实际实现同步。

### Verification

- 3.0.0 版本标注：`package.json`、`package-lock.json` 两处根版本和“关于”对话框均为 **3.0.0**；`npm run build` 通过，入口 `assets/index-BenkFdh6.js`。版本标注后复跑 `e2e-page-edits` **30/30**、`e2e-stamp` **28/28**。发布前另修复 `e2e-page-edits` 在全新检出且没有 `.cache/` 时无法保存临时 PDF 的问题，测试现在会自行创建目录。下文便携包大小与 SHA-256 是此前开发阶段的验证产物，不是 3.0.0 发布包记录；正式 Release 附件以 Actions 的 3.0.0 构建为准。
- 持久对象化修正：`e2e-page-edits` **30/30**，覆盖保存重开后改字/删除、Unicode 字体与 ToUnicode、连续保存及整文重写后的字体复用；`e2e-stamp` 28/28、`e2e-ux` 36/36、`e2e-pageops` 27/27、`e2e-i18n` 47/47。最终全量 `npm test` 退出码 0：41 组 **898 条断言、0 失败**，另有桌面 IPC 29 条 `ok`；`npm audit --omit=dev` 0 漏洞。
- 桌面 `npm run test:desktop` 28/28 + 24/24 + 8/8 通过；Electron 真实遮盖保存 20,682 → 21,834 字节，确认 `/Subtype /Square` 与 `/PE /cover`。真实中文 FreeText 保存通过，输出 3,963,418 字节，含 `/FontFile2` 与 `/PLPUnicodeFont`。
- 最终 portable：`release/PDFLookerPro-portable.exe` **135,271,708 字节（129.01 MiB）**，2026-12-07 18:16:41，SHA-256 `ACE3F5B78F17B78B76E88D49CFBFAA25F8983D22A759856EDA2950A371730DB2`。asar 入口 `assets/index-xw8yXCDQ.js`，含 `PLPUnicodeFont`、`CIDFontType2`、`pageEdit`、`DroidSansFallback`；字体与 Apache NOTICE 各 1 项，OCR 13 项、fixtures 0 项。
- 本轮专项：`e2e-stamp` 28/28（含真实 `✕` 删除与撤销）、`e2e-page-edits` 30/30、`e2e-pageops` 27/27、`e2e-desktop --source` 24/24（九菜单完整顺序）。`npm run build` 通过，最终入口 `assets/index-Dr890yOR.js`，`npm audit --omit=dev` 0 漏洞。
- 最终全量 `npm test` 退出码 0：**41 个结果组共 898 条 `✓`、0 失败**，另有桌面 IPC 29 条 `ok`；启用本机 AES 加密样本，OCR 11/11、签名 9/9、加密 13/13。
- `npm run test:desktop` 退出码 0：Electron 外壳 **28/28**、桌面集成 **24/24**、真实保存 **8/8**，共 60 条通过；新解包版另完成图章 `✕` 删除 + 白色遮盖 + Ctrl+S 原地保存冒烟，20,682 → 21,658 字节，磁盘确认 `/Subtype /Ink`、`1 1 1 rg` 和 `re f`，保存后无待保存修饰及 dirty 标记。
- 本轮重打包退出码 0：`release/PDFLookerPro-portable.exe` **133,898,297 字节（127.70 MiB）**，2026-12-07 15:24:06，SHA-256 `73C4DE8A0D268DB91519BF433ACA4C8811C6FE747E94D599DB83912AA44897B7`。asar 入口 `dist/assets/index-Dr890yOR.js`，含 `page-edit-delete`、`edit-cover`、`PLPE_` 标记；`dist` 224 项、OCR 13 项、fixtures 0 项。
- 对 portable 本体直接运行同一自动化冒烟时，Playwright 在 45 秒启动等待后超时，未能接管窗口；该次不计为通过。上述真实交互与保存证据来自新 `win-unpacked`，便携包本身已完成打包和 asar 核对。
- 新增会话安全、表单往返和桌面 IPC 回归；真实 Electron 验证连续两次保存、标签切换、删除全部批注和便携产物保存。
- 新增 `e2e-free-measure-image` 12/12、`e2e-attachments` 15/15、`e2e-layers` 7/7；加密专项 13/13（使用本机临时 AES 样本），覆盖无密码重开、页数、无文字绘制操作和原件哈希不变。
- 最终 `npm test` 退出码 0：37 个结果组共 853 条断言通过、0 失败（启用本机 AES 加密样本）；另有资源容器、字体等非“结果组”检查。
- `npm run test:desktop` 退出码 0：26 + 21 + 8，共 55 条通过；真实 Ctrl+S 保存成功。
- `npm run pack -- --publish never` 退出码 0；`release/PDFLookerPro-portable.exe` 为 122,657,911 字节，2026-12-07 09:52:14，SHA-256 `EE1941BE92B3816C4923AF71AE204CB07BC80824E11C24DA91E010778883B603`。
- 最终 `win-unpacked` 真实墨迹保存冒烟通过（20,682 → 21,591 字节）；app.asar 的 `dist/index.html` 指向 `assets/index-vDwg0Gxi.js`，其中含本轮附件、图层、图像副本、自由测量和图片图章代码。
- 后续补充：`e2e-saveas-metadata` 13/13、`e2e-form-fdf` 9/9 通过；最终 `npm test` 39 个结果组共 875 条断言、0 失败；`npm run test:desktop` 55/55 通过。
- OCR/签名专项：`e2e-ocr` 9/9（含真实中文识别、无外部 OCR/CDN 请求、文本导出）；`e2e-signatures` 8/8（真实 pyHanko 自签名样本 CMS 验证、证书解析、完整覆盖，篡改签署字节后返回 `Message digest doesn't match`）。`tsc --noEmit` 与 Vite build 通过，最终入口为 `assets/index-CRCxclpa.js`。
- 第一轮全量 `npm test` 退出码 0：40 个“结果”组共 863 条 `✓`、0 失败；另有桌面 IPC 29 条 `ok` 及资源容器/字体检查。启用本机 AES 加密样本，加密专项 13/13。
- 稳定性修正后的最终全量 `npm test` 退出码 0：40 个“结果”组共 **866 条 `✓`、0 失败**，另有桌面 IPC 29 条 `ok` 及资源容器/字体检查；OCR 11/11、签名 9/9、加密 13/13。`npm audit --omit=dev` 0 漏洞；`git diff --check` 无空白错误（仅有既有 CRLF 转换提示）。
- 本轮重打包：`release/PDFLookerPro-portable.exe` 122,658,886 字节，2026-12-07 10:33:22，SHA-256 `9C047714ADDD84A2FE7549448D0C46ADCFAC9EF0FAEFBF928635E6D9D8F3436D`；asar 内为 `assets/index-Cm3gKKJi.js`。
- 本轮解包版真实墨迹保存 20,682 → 21,527 字节，输出确认含 `/Ink`、`/PLP` 与 `/Annots`。
- OCR/签名版本重打包退出码 0：`release/PDFLookerPro-portable.exe` 133,811,736 字节（127.61 MiB），2026-12-07 11:39:28，SHA-256 `02209328702C4E6E1CA4E8BDA0BF2E2A664D9BF9625236EC1518B1862FE6D0B3`。较上一版增大约 11.15 MB（十进制），主要为 OCR 模型与 WASM。
- asar 核对：入口 `dist/assets/index-CRCxclpa.js`，含 `ocr/worker.min.js`、OCR/签名 UI 与 CMS `ContentInfo` 代码；`dist/ocr` 13 个条目齐全，`dist/fixtures` 为 0。
- 解包版 Electron 扩展回归 28/28：除原有外壳检查外，真实 OCR 识别 `OCR VERIFICATION 2026`，CMS 面板显示有效且覆盖到文件末尾，无页面/控制台错误。
- 最终代码（`assets/index-QQ2ENhZZ.js`）重打包退出码 0：`release/PDFLookerPro-portable.exe` **133,892,792 字节（127.69 MiB）**，2026-12-07 12:27:17，SHA-256 `5E19FD987645F58252D1A3280CE8425BF4E3405BA85F00C9D37ECBFB1503D0C4`。asar 内 OCR 13 个条目齐全、fixtures 0 个，含多 SignerInfo 防护与最终签名分类。
- 最终解包版 Electron 28/28、桌面集成 21/21、真实保存 8/8；保存 20,682 → 21,583 字节，确认 `/Ink`、`/PLP`、`/Annots`。本次 `electron-builder` 默认 Electron 缓存准备阶段曾挂起；改用本机同版本 `node_modules/electron/dist` 并传入 `--config.electronDist=node_modules/electron/dist` 后打包成功，未改 Electron 版本。
- 额外的 portable 本体自动化启动检查未完成：窗口已打开并显示测试文档，但 Playwright 未进入保存步骤；已终止该测试进程，因此不把此项计为通过。上述保存结果均来自 `win-unpacked`。

### Existing notes

- **Annotations are written into the PDF itself.** A self-authored incremental
  writer appends objects to the original file, adds a new cross-reference section
  with a `/Prev` pointer, and rewrites only the page dictionaries that gained
  annotations. The original bytes are never touched, so a reader that does not
  understand the new section still sees a valid document.
- **PDF annotations are read back on open.** A file that already carries markup
  shows it straight away, editable, with colours, line styles, text sizes and text
  preserved. Both directions are implemented without a third-party PDF library.
- `Ctrl+S` now writes into the PDF. The sidecar save moved to `Ctrl+Shift+S`.

### Changed

- **Save is one action again.** The separate "write into PDF" verb is gone: `Ctrl+S`
  now writes the annotations back into the file that is open, overwriting it in place
  with no dialog. A file that refuses the write falls back to Save As.
- **`Ctrl+Z` undoes and `Ctrl+Shift+Z` redoes** annotation changes. Rapid edits such
  as a drag coalesce into one step, so one undo reverses the whole gesture.
- **The sidebar toggle moved into Settings**, along with the status bar. `Ctrl+B`
  still works for readers who know it.
- The toolbar save button is a floppy disk, as tradition demands.

### Added

- **Magnifier.** A lens follows the pointer and enlarges the page under it, read from
  the already-rendered canvas so it costs nothing per frame and always matches the
  current zoom.
- **Printing** with a settings dialogue: page range (`1-5, 8, 11-`), scale, and
  orientation. Pages are rasterised at 144 DPI into a container that only exists on
  paper; the print stylesheet hides the whole shell, so the packaged window and a
  browser tab print the same document.
- **Actual size** and **fit visible** as zoom modes, `Ctrl+P`, and `Ctrl+0`.
- **Four view modes**, matching the original: single, continuous, facing (one pair), and
  continuous facing.
- **View history** on `Alt+Left` / `Alt+Right`, and a go-to-page dialogue on `Ctrl+G`.

### Added

- **Whole-document rewrite.** Rebuilds the page tree, copies every object through and
  recomputes the cross-reference, which is what makes deleting, reordering, inserting,
  extracting and cropping pages possible at all.
- **Merge another document** — copies its object graph into this one with every
  reference renumbered, and inserts its pages at any position.
- **Page operations** with a dialogue for a range: delete, rotate, insert blank pages,
  extract, crop and reorder. Annotations travel with their pages.
- **New documents** — blank pages, or a single page from an image.
- **Standard stamps**, written as `/Stamp` with the `/Name` other readers recognise.
- **Annotation replies**, written as `/IRT` annotations so a thread survives a save.
- **A named author**, written as `/T` and read back on open.
- **Form fields are highlighted** — `/Widget` rectangles are tinted from a setting, so
  a reader can see where a form asks for input. (Filling was added in Unreleased above.)
- **Replace text** — strikes out a selection and carries the substitute in the
  annotation's comment, written as a `/StrikeOut` so other readers show the strike.
- **Flatten** annotations into the page, and **summarise** the annotated pages into a
  new document.
- **A search panel** listing matches by page, **folder search** across documents, and
  **saved searches** that re-run in one click.
- **A magnifier** and **printing**, **actual size** and **fit visible area**, **view
  history** on `Alt`+arrows, and four view modes.

### Notes

- Text boxes store their text in full and ask for Helvetica, so another reader
  without a matching glyph falls back to a substitute font. This reader is exact.
- Repeated saves append another section each time. The file stays valid, and a PDF
  optimiser will compact it.

### Planned

- Reduce the packaged download size (see the 1.0.0 release notes)
- XFA / dynamic JavaScript and direct page-object editing
- Digital-signature signing, trusted-root chain building and CRL/OCSP revocation checks
- Writing OCR results back as a PDF text layer
- Lossless decryption of encrypted sources with the text layer preserved
- An installer, in addition to the portable build

## [2.0.0] - 2026-10-18

### Fixed

- **Saving no longer duplicates annotations, and a deleted one is really removed.** The
  incremental writer appended to `/Annots` without dropping what it had written before,
  so every save added another copy of every annotation and a deletion was undone by the
  next save. The writer now drops the objects it produced last time before appending the
  current set, and a page whose annotations were all deleted is still rewritten.
- **Horizontal wheel scrolling** no longer scrolls the wrong container.

### Added

- Whole-document rewrite, with rotate/delete/insert/extract/crop/reorder, blank
  documents, documents from an image, and merging another PDF in.
- Four view modes, actual size, fit visible area, zoom-to, view history, magnifier and
  printing with a page range, scale and orientation.
- Six standard stamps, replace text, flattening, annotation summary, measurement labels,
  annotation authors, replies and form-field highlighting.
- A search results panel, folder search across documents, and saved searches.

## [1.0.0] - 2026-02-14

First public release.

### Added

- **Reading** — continuous, single-page, two-page and full-screen view modes over a
  virtualised renderer; text layer with selection and copy; find with match
  highlighting; fit-width, fit-page, free zoom and `Ctrl` + wheel; 90° rotation;
  outline, thumbnails and an annotation list in a collapsible sidebar.
- **Appearance** — light, dark, sepia and high-contrast themes; Chinese and English
  language packs, switchable at runtime.
- **Annotations** — highlight, underline, strikeout, freehand ink, sticky note,
  rectangle, ellipse, arrow, text box and callout.
- **Annotation editing** — selection under any tool, drag to move, in-place text
  editing, and boxes that fit their own content unless you size them by hand.
- **Styling** — adjustable colour, line style, line width and text size, applied to
  the selection or to the next annotation, plus named style presets.
- **Measurement** — distance, perimeter and area, in millimetres, centimetres,
  inches or points, honouring each page's `/UserUnit`.
- **Multiple documents** — tabbed sessions, each keeping its own scroll position,
  zoom and annotations.
- **Customisable toolbar** — every command is listed in the *More* menu with a tick
  box that puts it on the bar.
- **Export** — the current page as an image, annotations as JSON or `.arpk`.
- **Desktop shell** — native menu, recent files and window geometry, all restored
  between launches.
- **Original assets** — an icon set and a text font produced for this project, packed
  into a self-authored resource container.

### Known limitations

- Annotations are not written back into the PDF; they live in a `.arpk` sidecar.
- Windows portable build only; no installer and no code signing.
- Measurement covers two-point distance and rectangular perimeter/area only.
- No forms, digital signatures or OCR.

[Unreleased]: https://github.com/dongfangxy/pdf-looker-pro/compare/v3.0.0...HEAD
[3.0.0]: https://github.com/dongfangxy/pdf-looker-pro/compare/v2.0.0...v3.0.0
[2.0.0]: https://github.com/dongfangxy/pdf-looker-pro/compare/v1.0.0...v2.0.0
[1.0.0]: https://github.com/dongfangxy/pdf-looker-pro/releases/tag/v1.0.0
