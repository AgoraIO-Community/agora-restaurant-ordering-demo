# Agora 外带与外送点餐 Demo

[English](README.md) | [简体中文](README.zh-CN.md) | [日本語](README.ja.md)

本文仅翻译文档；应用界面使用英语。语音对话使用英语。

通过语音或点击，在 North Pier Pizza、Stack Burger 和 Mesa Bowl 三家虚构餐厅点餐。每日特价由服务器当地日期动态生成；模拟支付对有效请求自动批准，显示订单号后结束演示。

**[在线试用 →](https://agora-restaurant-ordering-demo.vercel.app/?utm_source=github&utm_medium=referral&utm_campaign=recipes_top10&utm_content=readme_live_demo_v1)**

![Takeout & Delivery Ordering recipe cover](docs/recipe-cover.webp)

**[Explore more voice AI demos on Agora Recipes →](https://recipes.agora.io/topics/popular-use-cases?utm_source=github&utm_medium=referral&utm_campaign=recipes_top10&utm_content=readme_topics_v1#recipes)**

[![Agora](https://img.shields.io/badge/Voice_AI-Agora-099DFD)](https://www.agora.io/en/products/conversational-ai-engine/)
[![Next.js](https://img.shields.io/badge/Next.js-black?logo=nextdotjs&logoColor=white)](https://nextjs.org/docs)
[![MIT License](https://img.shields.io/badge/License-MIT-green)](LICENSE)

[功能](#features) · [技术栈](#tech-stack) · [本地运行](#run-locally) · [部署到 Vercel](#deploy-to-vercel) · [使用流程](#how-it-works) · [定制](#customize) · [常见问题](#faq) · [更多](#more)

<a id="what-you-can-do"></a>
<a id="features"></a>

## 功能

- 浏览示例菜单，选择菜品和数量。
- 轮到你说话时，字幕下方的 **Try saying** 会显示一句示例。可以点右侧换一句，也可以自由回答。
- 选择自取或配送，并在对话中修改订单。
- 配置业务工具后可确认模拟订单或订桌记录。
- **意见反馈：** 通话结束后告诉我们体验如何、你想做什么。如果这不是你的场景，点击开始按钮下方的 **Don't see your use case?**。自托管时，在 `lib/submit-feedback.ts` 中配置提交方式即可收集反馈。

<a id="tech-stack"></a>

## 技术栈

- **前端：**  Next.js、React、TypeScript。
- **语音 AI：**  Agora Conversational AI v3（`agora-agents` 3.x）、RTC、RTM。v2 版本保留在 [`v2` 分支](https://github.com/AgoraIO-Community/agora-restaurant-ordering-demo/tree/v2)。
- **模型：**  Deepgram STT、OpenAI LLM、MiniMax TTS。

<a id="quick-start"></a>

<a id="run-it"></a>

<a id="try-it"></a>

<a id="conversation"></a>

## 快速开始

<a id="run-locally"></a>

### 使用 npm 创建项目

使用 Node.js 24 创建完整、可编辑的项目：

```bash
npx agora-restaurant-ordering-demo@latest my-app
cd my-app
```

然后按照下方步骤安装依赖并配置凭据。目标目录必须不存在或为空；生成器不会安装依赖或配置凭据。`@latest` 使用 npm 最新已发布版本，可能与仓库不同。维护者请参阅 [npm 发布与 Vercel 自动化说明（英文）](https://github.com/AgoraIO-Community/agora-restaurant-ordering-demo/blob/main/docs/npm-release.md)。

### 本地运行

配置 `RESTAURANT_TOOL_ORIGIN`、`AGORA_CUSTOMER_ID`、`AGORA_CUSTOMER_SECRET` 及三个 `RESTAURANT_*_VOICE_ID`；Vercel 需配置 `REDIS_URL`。浏览器通过 RTM 更新状态，不使用定时轮询。无需支付平台或银行卡；不包含厨房模拟、订单追踪或取消。详见 [RECIPE](RECIPE.md)。

需要 Node.js 24、pnpm 9.15.9，以及已启用 Conversational AI 的 [Agora 项目](https://console.agora.io/)。

**1. 安装与配置**

克隆或下载本仓库，然后在仓库目录打开终端。如果已用 npm 创建项目，直接在生成的目录继续。

```bash
pnpm install --frozen-lockfile

if [ ! -f .env.local ]; then
  cp env.local.example .env.local
fi
```

在 [Agora Console](https://console.agora.io/) 创建或选择项目。打开 **Manage credentials**，将 **App ID** 和 **Primary certificate** 复制到 `.env.local`（[操作说明](https://docs.agora.io/en/introduction/console-setup)）：

```dotenv
NEXT_PUBLIC_AGORA_APP_ID=your_agora_app_id
NEXT_AGORA_APP_CERTIFICATE=your_agora_app_certificate
```

默认语音和语言模型无需单独配置 API Key。App Certificate 仅限服务端使用，请保存在 `.env.local`，不要暴露在浏览器代码中。配置模板见 [env.local.example](env.local.example)。

**2. 启动应用**

```bash
pnpm run doctor
pnpm run dev
```

打开 [http://localhost:3000](http://localhost:3000)，选择 **Talk to the order desk** 并允许使用麦克风。需要时可请助手总结对话，点击挂断按钮（**End session**）结束。

每次会话满 10 分钟自动结束，点击 Start again 可重新开始。

<a id="deployment"></a>

<a id="deploy-to-vercel"></a>

### 部署到 Vercel

[![部署到 Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FAgoraIO-Community%2Fagora-restaurant-ordering-demo&env=NEXT_PUBLIC_AGORA_APP_ID%2CNEXT_AGORA_APP_CERTIFICATE&envDescription=Agora%20App%20ID%20and%20App%20Certificate%20from%20Agora%20Console.%20Enable%20Conversational%20AI%20for%20the%20project.&envLink=https%3A%2F%2Fdocs.agora.io%2Fen%2Fintroduction%2Fconsole-setup&project-name=agora-restaurant-ordering-demo&repository-name=agora-restaurant-ordering-demo)

1. 点击按钮，将本仓库克隆到你的 Git 账户并导入 Vercel。
2. 选择 **Next.js** 和 Node.js 24。
3. 在 **Environment Variables** 中填写 `NEXT_PUBLIC_AGORA_APP_ID` 和 `NEXT_AGORA_APP_CERTIFICATE`，然后部署。

Community 官方演示站通过 GitHub Actions 在验证通过后部署生产环境。仅修改 README 或文档不会部署；`main` 上的应用、静态资源、依赖和构建配置变更会触发部署。凭据、路径过滤和手动部署详见[维护者部署说明（英文）](https://github.com/AgoraIO-Community/agora-restaurant-ordering-demo/blob/main/docs/npm-release.md#production-website-deployment-with-github-actions)。生产部署 workflow 仅在 Community 仓库运行。

<a id="how-it-works"></a>

## 使用流程

1. 选择 **Talk to the order desk** 并允许麦克风访问。
2. 试说 “I would like two Garden Pizzas for delivery.”
3. 接着说 “Change that to one Garden Pizza and make it pickup.”
4. 检查报价，点击模拟支付；有效请求自动批准，订单号显示后结束演示。

### 架构

```mermaid
flowchart TB
  Browser[浏览器语音工作区] <-->|RTC 音频| Agent[Agora 语音 AI Agent]
  Agent -->|RTM 转写和事件| Browser
  Browser -->|启动和停止请求| Server[Next.js 服务端]
  Server -->|RTC 和 RTM token| Browser
  Server -->|启动和停止| Agent
  Reference[内置场景参考资料] -->|提示词上下文| Server
```

Next.js 启动 Agora Agent 时注入餐厅、日期和特价信息。Agent 工具调用服务器处理菜单、购物车和订单；浏览器通过 RTM 获取更新，模拟支付后显示订单号。详见 [ARCHITECTURE.md](ARCHITECTURE.md)。

<a id="faq-and-limitations"></a>

<a id="faq"></a>

## 常见问题

### 可以尝试什么？

I would like two Garden Pizzas for delivery.

### 能力范围是什么？

浏览示例菜单，选择菜品和数量。 选择自取或配送，并在对话中修改订单。 配置业务工具后可确认模拟订单或订桌记录。

### 哪些内容不会实际执行？

演示无法下单、收款、确认配送范围或保证过敏原安全。请使用虚构信息，避免提供联系方式或支付信息。 演示不会计算最终总价或把草稿发送到厨房。

### 为什么无法启动语音会话？

检查浏览器麦克风权限、输入设备、Agora App ID、App Certificate 和 Conversational AI 权限。请使用 localhost 或 HTTPS。运行 `pnpm run doctor` 检查本地配置，再按页面错误提示重试。

### 可以保存对话副本吗？

可以。在 Inspector 中选择 **Export session evidence**，将当前或最近一次通话下载为 JSON。请在开始新通话或刷新页面前导出。

<a id="customize"></a>

### 如何让演示更贴近真实业务？

通过 [RAG](https://docs.agora.io/en/ai/build/custom-model-integration/custom-llm)、[工具调用](https://docs.agora.io/en/ai/build/tools/custom-tools)或 [MCP](https://docs.agora.io/en/ai/build/tools/mcp-tools) 连接自己的知识库和业务服务。 工具已在 [Agent 配置](app/api/invite-agent/route.ts)启用。替换服务器适配器即可连接真实服务。

### 如何适配自己的场景？

按你的场景定制 Agent 提示词、业务工具和界面。

### 怎样验证改动？

运行 `pnpm run verify` 检查模板、模拟 API 契约和生产构建。通过实际浏览器语音通话验证对话。详见[场景指南](RECIPE.md)。

## 许可与来源

采用 [MIT License](LICENSE)。请保留[第三方声明](THIRD_PARTY_NOTICES.md)。

场景灵感来自 [LiveKit 首页示例](https://github.com/livekit/agents/tree/main/examples/homepage)，采用独立编写的提示词和虚构示例。

<a id="more"></a>

## 更多

- **[Recipes](https://recipes.agora.io/)：** 探索更多 Agora 演示与集成。
- **[Docs](https://docs.agora.io/en/ai)：** 学习构建和扩展语音 Agent。
- **[Console](https://console.agora.io/)：** 创建项目，管理凭据和用量。

### 结算与升级

每通电话使用独立的 Agent UID 收发 RTC 和 RTM 消息。语音修改购物车时遇到版本冲突，服务器会保留原始商品和选项供重试。如果网页和语音对同一商品做了不同修改，助手会询问顾客要保留哪一项。语音改餐有待确认的变更时，系统暂停结算。应用或取消变更后，需重新核对总价再付款。

语音只添加或修改一条商品时会设置 `preserveUnrelated`，保留购物车中其他商品。助手读取新报价返回的格式化小计、税额和总价，不根据旧的对话内容重新计算。

模拟支付批准和订单创建在同一个服务器原子操作中完成。重试返回相同订单；完成后的会话不能重新报价。页面操作通过每次通话独立的上下文标识通知 Agent，不显示为用户字幕。升级到 v2 会话结构后，旧 Redis 会话需要重新开始。

`pnpm run doctor` 会检查 HTTPS 工具回调地址、RTM 凭据和三个餐厅语音 ID。环境变量优先于 `.env.local`，不会输出密钥值。前后端分离或代理部署需明确配置 `RESTAURANT_BROWSER_ORIGIN`；本地浏览器可使用 HTTP localhost。服务器绑定 `0.0.0.0` 时，直接部署使用浏览器 Host；不信任任意转发请求头进行授权。
