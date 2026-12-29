# DeskBits · 离线小工具

打开就能用的单文件工具集。每个工具都有示例、源码和测试，可以单独保存到电脑，在浏览器里离线使用。

[打开工具集](https://jinjp375662293-sys.github.io/deskbits/) · [MIT 许可证](LICENSE)

| 编号 | 工具与源码 | 能做什么 | 试用 |
| --- | --- | --- | --- |
| 002 | [字幕对时](tools/002-subtitle-sync/) | 导入或粘贴 SRT，统一提前或延后，也能用两点校正逐渐增大的偏差，预览后另存字幕 | [试试两点校时](https://jinjp375662293-sys.github.io/deskbits/tools/002-subtitle-sync/#sample) |
| 001 | [名单找差异](tools/001-list-diff/) | 比对两列文本，区分仅一边有、共同和重复的编号，保留前导零 | [打开虚构报名表示例](https://jinjp375662293-sys.github.io/deskbits/tools/001-list-diff/#sample) |

## 为什么只平移字幕还会错位？

在第 002 期的虚构示例中，第一句要从 10 秒调到 11.2 秒，最后一句要从 110 秒调到 113.2 秒。如果整段统一延后 1.2 秒，最后一句仍会早 2 秒出现。用首尾两句校时后，中间原本在 60 秒的字幕会调到 62.2 秒。若影片有删剪或跳段，请分段核对。

## 离线使用

在[工具集](https://jinjp375662293-sys.github.io/deskbits/)中选「离线下载」，或在上表中点击工具名称，打开对应的 `index.html`，点 **Download raw file** 下载。双击保存的 HTML 即可使用。无需账号，无需安装依赖。字幕和名单都在当前浏览器内处理。

## 本地验证

在仓库根目录用 Node.js 22 或更新版本执行以下命令。核心测试仅用 Node.js 标准库。

```sh
node tools/002-subtitle-sync/test.cjs
node tools/001-list-diff/test.cjs
```

各期的 README 说明了界面测试所需环境、示例输出和使用限制。欢迎在 [Issues](https://github.com/jinjp375662293-sys/deskbits/issues) 提供脱敏的复现步骤，请勿上传真实名单或未获授权的字幕。
