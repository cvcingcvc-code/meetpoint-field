# 见一面 · 开发交接

北京时间 2026 年 12 月 27 日。仓库 `cvcingcvc-code/meetpoint-field`，工作分支 `meetpoint/shanghai-field-demo`。这次从 `ef0bf09` 继续。最后交付的提交号以源码包内的版本记录和远端分支为准。

## 先看一遍效果

Windows x64 完整解压便携版，双击 `01-打开见一面.cmd`，保留命令窗口。首选上海徐汇模速空间。查看地图分析，试一次「不带产品 → 了解行业」，记一条发现。再试「FlowPilot → 验证产品」，同意后改虚构回访日期，标一条反例。点「核对下一问」，改完带回开口卡。刷新后从「走访计划 → 用于开口卡」主动恢复。

原始选点、产品和足迹属于特定浏览器及来源。联调、演练和升级测试使用独立浏览器配置。不要拿有真实存档的浏览器做删除、损坏模拟或填入练习数据。[三分钟逐字稿](competition/08-三分钟演示稿.md)给出完整操作和合成示例。

## 接手顺序

1. 跑 `git status -sb`、`git log -5 --oneline`，确认分支与未提交内容，保护现有修改。读[工程规范](../AGENTS.md)、[变更记录](CHANGELOG.md)、[验收报告](ACCEPTANCE.md)、[评分口径](SCORING.md)和[真实地图核对项](AMAP.md)。
2. Node.js 24 执行 `npm ci`。开发执行 `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort`，打开终端显示的地址。当前云工作区若已运行 Vite，直接使用已有服务。不要把开发服务器暴露到公网。
3. 复现问题先写回归。每轮运行 `git diff --check`、`npm test`、`npm run offline`、`npm run test:browser`。最后一项需要 Playwright 和 Chromium，安装与浏览器路径见[操作清单](CHECKS.md)。运行 `git diff --cached --check`，核对改动、截图、凭据和文档。
4. 复验单文件时运行 `node scripts/start.mjs --bundled --no-open`。默认只监听 `127.0.0.1:3000`。这个预览读取启动时的文件，重新构建后须重启。服务只会复用相同内容的实例。

## 按问题找代码

| 用户动作 | 入口与职责 | 重点回归 |
|---|---|---|
| 选产品、看地图和试访顺序 | `src/App.tsx` 统一当前状态，`composition.ts` 解释样本与客群，`recommend.ts` 限制排名，`Recommendations.tsx`、`ProductMatch.tsx` 和 `Panels.tsx` 显示结果 | 混合场景、并列、样本不足、500 米和 1 公里分开。不带产品隐藏分数 |
| 高德连接及地图操作 | `amapLoader.ts` 加载脚本与插件，`amapSession.ts` 协调请求，`mapSearch.ts` 与 `spatial.ts` 核对地址、区划、坐标和 POI，`amapOverlays.ts` 与 `useAmap.ts` 处理地图生命周期 | 首查、近名、迟到回调、配额、底图重载、同楼点位。空结果不补演示值 |
| 演示沙盘和足迹 | `CityMap.tsx`、`City3D.tsx`、`demoTrail.ts` | 无 WebGL 退到 2D。同坐标可合并标记，保留顺序、记录与当日路线 |
| 怎么开口、练习和现场体验 | `business.ts` 识别工作步骤，`strategy.ts` 组装本地提词和可选模型请求，`privacy.ts` 识别常见敏感线索，`conversation.ts`、`Conversation.tsx`、`Trial.tsx`、`Dialogs.tsx` | 三种目的、档案更换、预演与现场分别征询。拒绝就停。模型不改评分和地点 |
| 打卡、反例和下一次走访 | `visits.ts`、`validation.ts`、`ValidationReview.tsx`、`planning.ts`、`DailyPlanner.tsx`、`weekly.ts` | 见闻独立。支持和反例由人标记。计划需主动确认后带回，不能继承同意 |
| 恢复、保存与导出 | `location.ts`、`localData.ts`、`useLocal.ts`、`qianyu.ts`，本机启动见 `scripts/` | 失败保留原点。受限存储保留可读项并提示下载。不向模型传笔记或反馈 |

## 旧数据与回退

- 沿用 `field.products`、`field.visits`、`field.notes`、`field.demo` 和 `field.plans`。不带产品的 ID 为空字符串。历史无可靠日期的记录不补日期。计划按本地自然日、产品和来源分组。改变主机、协议、端口、浏览器或配置文件会看到不同存档。
- 足迹新增可选 `hypothesis` 和 `workKind`。旧记录没有原假设就直说缺失。计划新增可选 `check`，只存用户核对后的对象、问题、假设和提问方式。提问草稿、同意状态与外部凭据不会进入计划。原反馈仍保留在记录里。
- 复盘按当前日期范围、来源、产品、任务类别、选点及同一原假设限定。仅纳入有手记且适于复盘的记录。旧反例无假设时只回顾该条。样本数按手记，不等于人数。文本只帮助挑下一问，不能替代手动标签或同意。
- 存档告警出现时先下载本页可读数据，保护另一标签页的原值。浏览器本地没有跨设备同步或自动恢复。不要清站点数据，也不要把导出的原声放进仓库。下载的 JSON 不能自动导回，恢复前需另存原文、离线核验并征得本人确认。
- 回退优先使用保留的旧提交版压缩包或在单独目录打开 `ef0bf09`。先在独立浏览器验证。旧版写回计划可能忽略新字段，不要在同一份正式数据上交替写入。无需重写 Git 历史。

## 下一轮先解决什么

1. 在获准网络按[高德清单](AMAP.md)从 `02-连接高德.cmd` 进入。首查「上海 徐汇 模速空间」。核对真实名称、行政区、地址、坐标、时间和来源，再目视瓦片、版权与路线。云代理 CONNECT 403 发生在鉴权之前。当前没有密钥有效性的证据。
2. 在 Windows x64 实机、手机软键盘与原生地图上各做一次演练。只在允许的实际来源中临时输入授权配置。密钥不进入环境变量、源码、浏览器存档、截图、日志和包。现场结束清配置并刷新，按需轮换。在线模型仅做过受控响应测试。
3. 依照[赛事逐项清单](competition/13-赛事核对清单.md)取得本届官方依据，核对本人资格、千舆、V1/V2 和提交要求。不得把历史方案当作当前进度。真实访谈按[空白模板](competition/12-访谈与试点模板.md)另行授权。

[项目入口](../README.md) · [参赛准备材料](competition/README.md) · [早期交付记录](DELIVERY.md)（仅作历史参考）
