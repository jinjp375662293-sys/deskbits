# DeskBits · 离线小工具

打开就能用的单文件工具集。每个工具都有示例、源码和测试，可以单独保存到电脑，在浏览器里离线使用。

[打开工具集](https://jinjp375662293-sys.github.io/deskbits/) · [MIT 许可证](LICENSE)

| 编号 | 工具与源码 | 能做什么 | 试用 |
| --- | --- | --- | --- |
| 010 | [蓝刻](tools/010-bluehour/) | 给照片调出蓝调夜色，保留暖色灯火，左右对比后按原尺寸导出 | [试修江南灯火](https://jinjp375662293-sys.github.io/deskbits/tools/010-bluehour/) |
| 009 | [格谜社](tools/009-dotclue/) | 手绘数织题，检查唯一解，分享可玩网页或打印题卡 | [玩一局双生星](https://jinjp375662293-sys.github.io/deskbits/tools/009-dotclue/#p=Fgnlj4znlJ_mmJ8wMDdmNjkBwYXgQnAhuAABAORp) |
| 008 | [回环动图](tools/008-loopmint/) | 截取视频片段做循环 GIF，按体积目标尝试缩小画面，预览实际文件再下载 | [试做《月夜速递》](https://jinjp375662293-sys.github.io/deskbits/tools/008-loopmint/#sample) |
| 007 | [折一册](tools/007-foldlet/) | 用照片或文字制作八页口袋书，自动生成一张 A4 印刷稿或八页阅读版 PDF | [试做《星星邮局》](https://jinjp375662293-sys.github.io/deskbits/tools/007-foldlet/#sample) |
| 006 | [晴屿修图](tools/006-daybay/) | 分区调整明暗，校正偏色，复用调色配方，裁剪后导出 JPEG、PNG 或 WebP | [试修灯塔照片](https://jinjp375662293-sys.github.io/deskbits/tools/006-daybay/#sample) |
| 005 | [拼豆图纸](tools/005-bead-grid/) | 将图片转成拼豆网格，逐格补色或擦除，导出带颜色编号与用量的 PNG | [试拼抱鱼橘猫](https://jinjp375662293-sys.github.io/deskbits/tools/005-bead-grid/#sample) |
| 004 | [找共同空档](tools/004-common-time/) | 按时长筛选多人共同空闲的时段，复制候选时间或下载不带姓名的 PNG | [试约 45 分钟](https://jinjp375662293-sys.github.io/deskbits/tools/004-common-time/#sample) |
| 003 | [截图拼长图](tools/003-longshot/) | 排列截图，逐张裁去顶部重复内容，调整宽度后导出 PNG | [试拼散步游记](https://jinjp375662293-sys.github.io/deskbits/tools/003-longshot/#sample) |
| 002 | [字幕对时](tools/002-subtitle-sync/) | 导入或粘贴 SRT，统一提前或延后，也能用两点校正逐渐增大的偏差，预览后另存字幕 | [试试两点校时](https://jinjp375662293-sys.github.io/deskbits/tools/002-subtitle-sync/#sample) |
| 001 | [名单找差异](tools/001-list-diff/) | 比对两列文本，区分仅一边有、共同和重复的编号，保留前导零 | [打开虚构报名表示例](https://jinjp375662293-sys.github.io/deskbits/tools/001-list-diff/#sample) |

## 试试示例

- **蓝刻**　打开「江南灯火」样片，保持「暮蓝」预设。把「暖灯保护」从 90 拉到 0，再调回 90，观察右岸窗灯和水中倒影的颜色。点「查看保护范围」，琥珀色越亮，保留的暖色越多。
- **格谜社**　在「灵感图案」中选双生星，点「对比两种解」。锁住第 1 行第 2 列以后，数字不变，答案只剩一种。点「开始试玩」从 1 / 10 开始，也可以下载[双生星题面](tools/009-dotclue/worksheet.png)在纸上玩。
- **回环动图**　截取《月夜速递》的前 2 秒，选 1:1 和「往返」，保持每秒 12 帧。先生成一次，再把体积目标设为 500 KB 重做。比较两次输出的尺寸与大小。转折处不重复首尾帧，两份动图都是 46 帧、3.83 秒。[看成品 GIF](tools/008-loopmint/moonlight.gif)
- **折一册**　点「试做《星星邮局》」，在拼版下排点左起第二格，把第 7 页的「小猫」改成「小橘」。选「怎么折」看剪口。上排倒着印，只剪开水平中线的中间两格。印刷稿是一张 A4，阅读版是正立的八页。
- **晴屿修图**　点「试修灯塔照片」，拖动分割线，看看渐变如何压暗天空、圆形如何提亮礁石。点「对比」退出分屏，两个局部调整都能撤销。选 4:5 裁剪，把选框向右拖以保留灯塔，点「应用」后导出 819 × 1024 的竖图。想从原图练习，选「打开工具」或「离线下载」。
- **拼豆图纸**　抱鱼橘猫的网格有 24 × 24 格，其中 134 格透明留空，实际用 6 色共 442 颗。试着擦掉一格橘色，看看 C 色从 122 颗变为 121 颗。A 到 F 是图纸内的颜色编号，备料时请对照实物选色。
- **找共同空档**　把同一天、同一时区的空闲时间按人分行粘贴。示例中，小林、阿禾和小夏在 10:00–10:30 和 15:00–16:00 都有空。想聊 45 分钟，只有下午那段够长，最晚 15:15 开始。
- **截图拼长图**　把三张 720 × 460 的虚构游记截图按灯塔、书店、日落排序。保留第一张，第二、三张各从顶部裁掉 80 像素。拼图高度从 1380 缩至 1220 像素，导出的 PNG 只保留一个导航栏。
- **字幕对时**　第一句从 10 秒调至 11.2 秒，最后一句从 110 秒调至 113.2 秒。统一延后 1.2 秒会让末句早出现 2 秒。用首尾两句校时后，中间 60 秒的字幕会调到 62.2 秒。若影片有删剪，请分段核对。
- **名单找差异**　读书会报名表有 9 行，签到表有 8 行，各有 1 行重复。去重后，5 个编号同时出现，3 个仅在报名表里，2 个仅在签到表里。

## 离线使用

在[工具集](https://jinjp375662293-sys.github.io/deskbits/)中选「离线下载」，或在上表中点击工具名称，打开对应的 `index.html`，点 **Download raw file** 下载。双击保存的 HTML 即可使用。无需账号，无需安装依赖。视频、图片、日程、字幕和名单都在当前浏览器内处理。

## 本地验证

在仓库根目录用 Node.js 22 或更新版本执行以下命令。核心测试仅用 Node.js 标准库。

```sh
node --test tools/010-bluehour/test-filter.cjs
node --test tools/009-dotclue/test-engine.cjs tools/009-dotclue/test-share.cjs
node tools/008-loopmint/test-timing.cjs
node tools/008-loopmint/test-gif.cjs
node --test "tools/007-foldlet/*.test.cjs"
node --test "tools/006-daybay/*.test.cjs"
node tools/005-bead-grid/test.cjs
node tools/004-common-time/test.cjs
node tools/003-longshot/test.cjs
node tools/002-subtitle-sync/test.cjs
node tools/001-list-diff/test.cjs
```

各期的 README 说明了界面测试所需环境、示例输出和使用限制。欢迎在 [Issues](https://github.com/jinjp375662293-sys/deskbits/issues) 提供脱敏的复现步骤，请勿上传含隐私的截图、真实名单或未获授权的字幕。
