# DeskBits · 离线小工具

打开就能用的单文件工具集。每个工具都有示例、源码和测试，可以单独保存到电脑，在浏览器里离线使用。

[打开工具集](https://jinjp375662293-sys.github.io/deskbits/) · [MIT 许可证](LICENSE)

| 编号 | 工具与源码 | 能做什么 | 试用 |
| --- | --- | --- | --- |
| 001 | [名单找差异](tools/001-list-diff/) | 比对两列文本，区分仅一边有、共同和重复的编号，保留前导零 | [打开虚构报名表示例](https://jinjp375662293-sys.github.io/deskbits/tools/001-list-diff/#sample) |

## 离线使用

在表中点击工具名称，打开该目录中的 `index.html`，点 **Download raw file** 下载。双击下载的 HTML 即可使用。无需账号，无需安装依赖。所有名单比对都在当前浏览器完成。

## 本地验证

在仓库根目录用 Node.js 22 或更新版本执行以下命令。核心测试仅用 Node.js 标准库。

```sh
node tools/001-list-diff/test.cjs
```

各期的 README 说明了界面测试所需环境、示例输出和使用限制。欢迎在 [Issues](https://github.com/jinjp375662293-sys/deskbits/issues) 提供脱敏的复现步骤，请勿上传真实名单。
