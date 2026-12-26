# 在 Windows 上用 Orca 和 Claude Code 继续开发见一面

## 先选安装包

打开 Windows「设置 → 系统 → 关于」，查看「系统类型」中的处理器架构。仅看到「64 位操作系统」还不够。

| 系统类型 | [Orca 官方下载页](https://orca.dev/download)上的选项 |
| --- | --- |
| Windows 11，基于 ARM 的处理器 | [Windows ARM64](https://orca.dev/download/started?platform=windows-arm64) |
| Windows 10 或 11，基于 x64 的处理器，常见于 Intel 或 AMD 电脑 | [Windows x64](https://orca.dev/download/started?platform=windows) |

安装 Git for Windows、Node.js 22.13 或更新版，按 [Anthropic 安装说明](https://code.claude.com/docs/en/setup) 安装 Claude Code。重新打开 PowerShell，依次执行 `git --version`、`node --version` 和 `claude --version`。运行 `claude` 完成首次登录。想用已有订阅额度时，核对登录的 Claude 账户与计费方式。[Orca](https://orca.dev/docs) 使用已安装的代理和现有授权，不额外提供模型额度。

## 打开包含本次改动的版本

1. **有本地 Git 仓库**时，在 Orca 侧栏点击 **Add project**，选择包含 `package.json` 和 `src` 的仓库根目录。若只有源码 ZIP，可先在解压目录运行下方 npm 命令。要使用工作树，请先在该目录建立 Git 仓库，核对文件后创建首个本地提交。
2. **只有远程仓库**时，等代码已推到新库，再用 PowerShell 执行下面两行。粘贴该库 **Code → HTTPS** 下的克隆地址，然后在 **Add project** 中选择生成的文件夹。空仓库里没有项目代码。

```powershell
$repository = Read-Host "输入新仓库的 HTTPS 克隆地址"
git clone $repository meetpoint-local
```

点击项目旁的 **+**，创建一个工作区。在 **Branch from** 选包含本次改动的分支或提交。新工作树只带已提交的文件，先检查是否有 `docs/FIELD.md` 和 `src/visits.ts`。在启动器选 **Claude Code**。找不到时打开 **Settings → Agents → Refresh**，若仍未显示，在 **Command** 填入 `(Get-Command claude).Source` 输出的可执行文件路径。参见 [Orca 首次会话](https://orca.dev/docs/first-session) 与 [Claude Code 设置](https://orca.dev/docs/agents/claude-code)。

## 本地启动与验收

在新工作树的终端执行以下命令，打开 Vite 输出的本地地址。先用演示模式走一遍，不需要高德或模型密钥。

```powershell
npm ci
npm run dev
```

保持开发服务运行，在同一工作树另开终端执行检查。若 PowerShell 拦截 `npm.ps1`，可改用 `npm.cmd`。

```powershell
npm test
npm run build
```

## 发给 Claude Code 的单次任务

```text
请在当前 MeetPoint AI 工作树完成一次工程验收。仅优化市场调研开场，让受访者讲最近发生的事，避免先暗示对方有某种痛点。

先读 AGENTS.md、docs/FIELD.md、package.json，检查 git status -sb，保留已有修改。在新工作树执行 npm ci。若已经安装并检查过依赖就复用。先运行 npm test 和 npm run build 建立基线。用 npm run dev 启动或复用本工作树的开发服务，用独立浏览器上下文测试，不清空用户数据。

用杭州演示地图检查 FlowPilot 在梦想小镇和浙大紫金港校区的试访优先级分别为 86 和暂不排名，换 StudyBuddy 后应为暂不排名和 89。切回 FlowPilot，分别检查推广体验和市场调研的开场、提词卡与打卡记录。若调研开场预设对方会漏掉承诺，改为“最近一次和客户聊完，你接着做了什么？”并给出不引导答案的追问。其他产品避免套用销售场景。保持推广体验、地图选点和评分逻辑不变。已有等效实现时，只补缺失测试。

在空白演示记录下，用同一产品、同一天在两地分别打卡，按触达/体验/线索填 8/5/2 和 4/1/0。检查日报合计 12/6/2，线索率 16.7%，调研与推广开场可区分，记录不混入实地来源、其他日期或产品。验证窄屏能完成操作。密钥、个人信息和现场原声都不要写入仓库。不要登录比赛平台、提交作品、推送代码或新增依赖。

补针对性测试后复跑 npm test、npm run build 和 git diff --check。给出改动文件、实际检查结果、失败项及最短复现步骤。没有浏览器或真实服务凭据时，明确标记对应项目未验证。演示数字仅作软件验收，不能写成获客结果。
```

最后在 Orca 的差异视图核对改动，确认分支、远程仓库和文件清单后再决定是否提交。
