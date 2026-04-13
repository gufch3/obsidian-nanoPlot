# Simple Charts for Obsidian

一个尽量简单的 Obsidian 图表插件。

目标只有两个：

- 直接从 Markdown 表格画图
- 或者用很短的 YAML 结构画图

当前只支持两种图：

- `line`
- `scatter`

底层使用 ECharts，但插件本身不暴露完整 ECharts 配置，目的是把输入方式压到最简单。

## 用法

代码块名称是 `simplechart`。

### 1. 用 Markdown 表格画折线图

````markdown
```simplechart
type: line
title: 月度销量
x: month
smooth: true

| month | sales |
| --- | --- |
| Jan | 12 |
| Feb | 18 |
| Mar | 15 |
| Apr | 24 |
```
````

### 2. 用 Markdown 表格画多条折线

````markdown
```simplechart
type: line
title: 双系列折线
x: month

| month | teamA | teamB |
| --- | --- | --- |
| Jan | 12 | 8 |
| Feb | 18 | 11 |
| Mar | 15 | 13 |
| Apr | 24 | 17 |
```
````

### 3. 用 Markdown 表格画散点图

````markdown
```simplechart
type: scatter
title: 实验点
x: length
y: weight
height: 360

| length | weight |
| --- | --- |
| 1.2 | 3.4 |
| 2.5 | 4.1 |
| 3.0 | 5.6 |
| 4.1 | 6.8 |
```
````

### 4. 用 YAML `points` 画散点图

````markdown
```simplechart
type: scatter
title: Sample Points
points:
  - [1, 2]
  - [2, 2.8]
  - [3, 3.5]
  - [4, 4.2]
```
````

### 5. 用 YAML 数组画折线图

````markdown
```simplechart
type: line
title: Weekly Trend
xLabel: day
yLabel: value
x:
  - Mon
  - Tue
  - Wed
  - Thu
  - Fri
y:
  - 3
  - 5
  - 4
  - 8
  - 6
```
````

## 支持的配置

- `type`: `line` 或 `scatter`
- `title`: 图标题
- `height`: 图高度，默认 `320`
- `smooth`: 仅折线图有效
- `x`: 表格输入时，指定 x 轴列名
- `y`: 表格输入时，指定 y 轴列名；折线图可用逗号指定多个列
- `xLabel`: 轴标题
- `yLabel`: 轴标题

## 开发

安装依赖：

```bash
npm install
```

开发监听：

```bash
npm run dev
```

构建：

```bash
npm run build
```

构建完成后，将这些文件复制到你的 vault 插件目录：

- `manifest.json`
- `main.js`
- `styles.css`

插件目录示例：

```text
.obsidian/plugins/obsidian-simple-charts/
```
