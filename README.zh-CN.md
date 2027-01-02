# EnvLens

[在线演示](https://day7post.github.io/envlens/) · [CI](https://github.com/day7post/envlens/actions/workflows/ci.yml)

![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)
![Node >= 18](https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg)
![Zero dependencies](https://img.shields.io/badge/dependencies-zero-brightgreen.svg)
![Tests: node --test](https://img.shields.io/badge/tests-node%20--test-brightgreen.svg)

**Paste your .env files. See the drift. Your secrets never leave the tab.**
（粘贴你的 .env 文件，看清漂移，密钥永不离开这个标签页。）

EnvLens 是一个本地优先的 `.env` 漂移审计工具。粘贴 2–4 份环境文件
（`.env.example`、`.env.staging`、`.env.production` 等），它会给出漂移矩阵——
每个键在每个环境里是存在、缺失、为空还是占位符——以及按严重程度分组的问题
清单，并能重新生成一份同步好的 `.env.example`。值永远不会被显示、存储或发送：
你能看到的只有键名、状态和短指纹。

[English README](README.md)

![虚构示例数据的漂移矩阵](docs/screenshot.png)

## 痛点

只要团队有不止一个环境，下面三幕就一定上演过：

- **新人入职。** 第一天照着 `.env.example` 配好环境，一跑就崩：三个月前加进
  生产环境的变量从没同步进 example。接下来一下午都在到处问值，而没人愿意把
  密钥粘到聊天窗口里。
- **悄悄轮换的密钥。** 有人在生产环境轮换了密钥，staging 还留着旧的，example
  里还是 `changeme`，没人知道——直到某次部署失败，或者更糟，staging 悄悄连
  到了错误的服务。
- **脱节的 example。** `.env.example` 是一份没人维护的文档，因为核对它意味着
  把三份满是密钥的文件并排打开逐行比对。于是它慢慢烂掉，每次新人入职都要
  为它买单。

修复听起来很简单——把文件 diff 一下——直到你想起这些文件里装的全是生产密钥。

## 为什么这个问题多年没被解决？

- **密钥不敢粘进在线工具。** 任何「env 对比」网站都要你交出你正想保护的东西。
  有安全意识的团队理所当然拒绝，于是这类工具在最需要它的地方永远用不起来。
- **SaaS 密钥管理要你交出托管权。** Vault 和托管配置服务解决的是更大的问题：
  它们接管你的密钥——账号、同步、权限、计费。那是一次迁移，不是一次审计。
  如果你只想知道「我这四份文件还一致吗」，那是杀鸡用牛刀，而且依然要把生产
  值托付给第三方。
- **现有工具做同步，不做只审计。** 大多数 `.env` 工具负责在环境之间复制、加密
  或部署值。几乎没有工具回答那个只读的问题——*这些文件在哪里漂移了？*——
  而且不把密钥搬到任何地方。
- **`.env` 没有标准格式。** 引号、`export` 前缀、行内注释、重复键、混进值里
  的空格——每个解析器的选择都略有不同，逐行 diff 只会产生噪声，而不是答案。

EnvLens 反其道而行：**只审计、纯本地、永不显示值。** 一个可以直接从磁盘打开
的 HTML 文件，或一个零依赖的 CLI（给脚本和 CI 用）。无需安装，无需把密钥托付
给任何人——因为密钥从不离开你的机器。

## 功能

- **漂移矩阵** —— 每个键 × 每个环境，带 `present` / `missing` / `empty` /
  `placeholder` 状态标签和每个值的短指纹，不看值也能分辨「相同」与「不同」。
- **问题检测**，按严重程度分组：
  - `missing-key`（错误）—— 参考集里有、别处缺失
  - `invalid-key`（错误）—— 格式错误的行、带点/连字符的键、引号不闭合
  - `empty-value`、`placeholder-value`（`changeme`、`TODO`、`your-…`、`xxx` 等）
  - `duplicate-key` —— 重复赋值；后者生效，但你应该知道
  - `type-mismatch` —— 比如这边 `APP_PORT=8080`、那边 `APP_PORT=auto`
    （推断类型：url、port、boolean、number、email、path、string）
  - `whitespace-value` —— 藏在引号里的首尾空格
  - `extra-key`（提示）—— 某处存在、参考集里没有
- **同步 `.env.example` 导出** —— 所有键的并集、按类型生成的占位值
  （`DATABASE_URL=postgres://user:password@localhost:5432/dbname`、
  `TOKEN=changeme` 等），默认省略参考集注释，按需明确勾选保留。赋值内容不会复制到生成文件。
- **Markdown 报告导出** —— 只有键、状态与按键比较分组。相同组代表相同值；不导出可被反推的值指纹。分享前仍需检查键名与环境名。
- **遮蔽编辑器** —— 粘贴的值显示为圆点；预览列只显示键名和指纹。
- **2–4 个环境**，第一个是参考集；可自由增删。
- **Load demo** —— 虚构的 example/staging/production 文件，预埋了各种漂移
  （缺失、为空、重复、占位符、类型不一致、空格、多余键），一次看全所有问题类型。
- **浅色 / 深色 / 自动主题**，响应式，键盘可达，单文件完全离线可用。
- **CLI**，带适合 CI 的退出码（见下）。

## 工作原理

```mermaid
flowchart LR
    subgraph Browser["index.html（单文件，离线）"]
        UI["Audit / Matrix / Issues / Export 界面"]
    end
    subgraph CLI["tools/envlens.mjs（Node >= 18）"]
        CMD["audit / example 命令"]
    end
    subgraph Core["src/core.mjs（纯逻辑，无 DOM，零依赖）"]
        P["parseEnv"]
        A["auditEnvSets"]
        B["buildExample"]
        R["renderReport"]
        F["fingerprint（FNV-1a）"]
    end
    UI --> P --> A
    CMD --> P
    A --> B
    A --> R
    A -.-> F
    B --> OUT1["同步的 .env.example<br/>（只有占位符）"]
    R --> OUT2["Markdown 报告<br/>（比较分组）"]
```

网页内嵌了与 `src/core.mjs` 相同的核心逻辑（有测试保证两者同步），
所以浏览器和 CLI 的结论永远一致。

## 快速开始

### 浏览器（免安装）

用任意现代浏览器打开 `index.html`——双击、起个静态服务、或者放在 U 盘里都行。
它支持 `file://`，完全离线。点 **Load demo** 看预埋的漂移，或粘贴你自己的
2–4 份 `.env`（第一份是参考集），点 **Run audit**。

### 命令行（Node >= 18，零依赖）

```sh
# 审计：打印 Markdown 报告；有错误（漂移）退出码 1，否则 0
node tools/envlens.mjs audit examples/.env.example examples/.env.staging examples/.env.production

# 生成同步的 .env.example（只有占位符，永不含真实值）
node tools/envlens.mjs example examples/.env.example examples/.env.staging examples/.env.production

node tools/envlens.mjs --help
```

退出码：`0` 干净，`1` 审计发现错误，`2` 用法错误或输入不可读——
所以 `audit` 可以直接放进 CI 当漂移门禁。

### 跑测试

```sh
node --test
```

## 隐私模型

EnvLens 的设计目标是：用它不需要信任它。

- **值永不显示。** 编辑器把输入遮蔽为圆点；本地矩阵只显示键名、状态和
  8 位十六进制指纹（FNV-1a 哈希前缀），不暴露值也能比较是否相同。导出报告改用分组标记。
- **值永不存储。** `localStorage` 里只存你的主题选择。粘贴的文本只活在当前
  标签页的内存里。
- **值永不发送。** `index.html` 零外部引用——没有脚本、字体、图片或统计——
  并带 `default-src 'none'` 的 Content-Security-Policy，页面想联网也联不了。
  可以断网打开，审计你那份与世隔绝的生产文件。
- **导出不含真实值。** 生成的 `.env.example` 用按类型推断的通用占位符；
  Markdown 报告用按键比较分组。默认省略参考集注释，因为注释也可能含密钥；在导出界面或命令行 `example --include-comments` 中显式选择保留，分享前检查。
- **指纹是用来比较的，不是用来保密的。** FNV-1a 快但非密码学哈希；短的或
  可猜的值理论上能从指纹反推。不要分享含本地指纹的截图。报告不含指纹，但键名和环境名仍可能敏感，分享前请检查。

## 项目结构

```
index.html            单文件 Web 应用（内嵌核心逻辑，零外部引用）
src/core.mjs          解析器、审计器、example 生成、报告渲染
tools/envlens.mjs     零依赖 Node CLI
tests/core.test.mjs   node --test 测试套件
examples/             预埋漂移的虚构演示 env 文件
```

## 路线图

- [ ] CLI `--json` 输出（给工具链用的机器可读审计结果）
- [ ] GitHub Action 封装：与 `.env.example` 漂移的 PR 直接失败
- [ ] 更多占位符模式与按键忽略规则（`.envlensignore`）
- [ ] 同时审计 `docker-compose.yml` / Kubernetes `env:` 块
- [x] 截图 + 在线演示页
- [ ] 界面多语言

欢迎提想法和 issue——尤其是你被咬过的新的漂移模式。

## 许可证

[MIT](LICENSE)
