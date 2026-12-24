# Agora Takeout & Delivery Ordering Demo

[English](README.md) | [简体中文](README.zh-CN.md) | [日本語](README.ja.md)

Order by voice or click at three fictional restaurants: North Pier Pizza, Stack Burger and Mesa Bowl. Daily specials, server tools and an automatically approved simulated payment lead to a final order number.

**[Try the live demo →](https://agora-restaurant-ordering-demo.vercel.app/?utm_source=github&utm_medium=referral&utm_campaign=recipes_top10&utm_content=readme_live_demo_v1)**

![Takeout & Delivery Ordering recipe cover](docs/recipe-cover.webp)

**[Explore more voice AI demos on Agora Recipes →](https://recipes.agora.io/topics/popular-use-cases?utm_source=github&utm_medium=referral&utm_campaign=recipes_top10&utm_content=readme_topics_v1#recipes)**

[![Agora](https://img.shields.io/badge/Voice_AI-Agora-099DFD)](https://www.agora.io/en/products/conversational-ai-engine/)
[![Next.js](https://img.shields.io/badge/Next.js-black?logo=nextdotjs&logoColor=white)](https://nextjs.org/docs)
[![MIT License](https://img.shields.io/badge/License-MIT-green)](LICENSE)

[Features](#features) · [Tech stack](#tech-stack) · [Run locally](#run-locally) · [Deploy to Vercel](#deploy-to-vercel) · [How it works](#how-it-works) · [Customize](#customize) · [FAQ](#faq) · [More](#more)

<a id="what-you-can-do"></a>
<a id="features"></a>

## Features

- Browse three profile-specific menus, required modifiers and dynamically dated specials.
- Read a **Try saying** example below the captions or use the refresh button for another idea. Speak in your own words whenever you like.
- Choose a dining option and revise the order during the conversation.
- Review a server quote, tap Pay (simulated), and finish at the order number. No card information or payment provider is needed.
- Receive RTM-driven state updates without interval polling; reconnect and explicit retry recover state.
- **Feedback:** after a call, tell us how it went and what you want to build. If the demo is not your use case, choose **Don't see your use case?** under the start button. For a self-hosted demo, configure delivery in `lib/submit-feedback.ts` to collect responses.

## Tech Stack

- **Frontend:** Next.js, React, TypeScript.
- **Voice AI:** Agora Conversational AI v3 (`agora-agents` 3.x, Platform API `https://agents.api.agora.io`), RTC and RTM. The v2 implementation is kept on the [`v2` branch](https://github.com/AgoraIO-Community/agora-restaurant-ordering-demo/tree/v2).
- **Models:** Deepgram STT, OpenAI LLM, MiniMax TTS.

<a id="quick-start"></a>
<a id="run-it"></a>
<a id="try-it"></a>
<a id="conversation"></a>

## Getting Started

### Create with npm

Use Node.js 24 to create a complete editable project:

```bash
npx agora-restaurant-ordering-demo@latest my-app
cd my-app
```

Then follow the installation and configuration steps below. The destination must be new or empty; the creator does not install dependencies or configure credentials. `@latest` uses the latest published version, which may differ from this repository. Maintainers: see [npm releases and Vercel automation](https://github.com/AgoraIO-Community/agora-restaurant-ordering-demo/blob/main/docs/npm-release.md).

### Run Locally

You need Node.js 24, pnpm 9.15.9, and an [Agora project](https://console.agora.io/) with Conversational AI enabled.

**1. Install and configure**

Clone or download this repository and open a terminal in its directory. If you used npm above, continue in the generated directory.

```bash
pnpm install --frozen-lockfile

if [ ! -f .env.local ]; then
  cp env.local.example .env.local
fi
```

The first local install records its start time in `.agora-demo-install-time`. pnpm writes it before dependency resolution. With `npm install`, the install script reads the npm process start time when available. Reinstalling preserves the original value.

Create or select a project in [Agora Console](https://console.agora.io/). Open **Manage credentials** and copy its **App ID** and **Primary certificate** into `.env.local` ([instructions](https://docs.agora.io/en/introduction/console-setup)):

```dotenv
NEXT_PUBLIC_AGORA_APP_ID=your_agora_app_id
NEXT_AGORA_APP_CERTIFICATE=your_agora_app_certificate
```

You don’t need separate API keys for the default speech and language models. Put the App Certificate in `.env.local` and never expose it in browser code.

Set `RESTAURANT_TOOL_ORIGIN` to the public HTTPS origin serving the restaurant API and configure `REDIS_URL` on Vercel for business tool callbacks. Ordering startup requires the tool origin and server RTM credentials. Configure `AGORA_CUSTOMER_ID`, `AGORA_CUSTOMER_SECRET` and the three `RESTAURANT_*_VOICE_ID` values. There is no conversation-only fallback. See [env.local.example](env.local.example) for the configuration template.

**2. Start the app**

```bash
pnpm run doctor
pnpm run dev
```

Open [http://localhost:3000](http://localhost:3000), choose **Talk to the order desk**, and allow microphone access. Ask the assistant to summarize the conversation if needed, then click the hang-up button (**End session**).

Each session ends automatically after 10 minutes; choose Start again to continue.

<a id="deployment"></a>

### Deploy to Vercel

[![Import into Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FAgoraIO-Community%2Fagora-restaurant-ordering-demo&env=NEXT_PUBLIC_AGORA_APP_ID%2CNEXT_AGORA_APP_CERTIFICATE&envDescription=Agora%20App%20ID%20and%20App%20Certificate%20from%20Agora%20Console.%20Enable%20Conversational%20AI%20for%20the%20project.&envLink=https%3A%2F%2Fdocs.agora.io%2Fen%2Fintroduction%2Fconsole-setup&project-name=agora-restaurant-ordering-demo&repository-name=agora-restaurant-ordering-demo)

1. Click the button to clone this repository into your Git account and import it into Vercel.
2. Select **Next.js** and Node.js 24.
3. Add `NEXT_PUBLIC_AGORA_APP_ID` and `NEXT_AGORA_APP_CERTIFICATE` under **Environment Variables**. Also configure the server RTM credentials, public restaurant tool origin, all three restaurant voice IDs and Redis connection described above before deploying.

The maintained Community demo uses GitHub Actions for production deployment after verification. README/documentation-only updates do not deploy; application, asset, dependency and build configuration changes on `main` do. See [maintainer deployment setup](https://github.com/AgoraIO-Community/agora-restaurant-ordering-demo/blob/main/docs/npm-release.md#production-website-deployment-with-github-actions) for credentials, path filters and manual deployment. The production workflow runs only in the Community repository.

## How It Works

1. Choose **Talk to the order desk** and allow microphone access.
2. Say “I would like two Garden Pizzas for delivery.”
3. Then say “Change that to one Garden Pizza and make it pickup.”
4. Confirm the revised order when business tools are configured. Try saying “A table for four tomorrow at 6:30 p.m.” to check seating.

### Architecture

```mermaid
flowchart TB
  Browser[Browser voice workspace] <-->|Audio over RTC| Agent[Agora voice AI Agent]
  Agent -->|Transcript and events over RTM| Browser
  Browser -->|Start and stop requests| Server[Next.js server]
  Server -->|RTC and RTM tokens| Browser
  Server -->|Start and stop| Agent
  Reference[Bundled scenario reference] -->|Prompt context| Server
```

Next.js issues browser tokens and supplies the scenario instructions when starting the Agora Agent. Business tools use simulated data and keep each call’s state in Redis on Vercel. See [ARCHITECTURE.md](ARCHITECTURE.md) for details.

<a id="faq-and-limitations"></a>

## FAQ

### What should I say?

I would like two Garden Pizzas for delivery.

### What is available?

Explore the sample menu and choose dishes and quantities. Choose a dining option and revise the order during the conversation. Review and confirm simulated orders or table reservations when business tools are configured.

### What remains simulated?

With business tools configured, the demo calculates totals, checks simulated delivery coverage, and records demo orders and reservations. Use the sample locations and leave out contact and payment information. Ingredient guidance uses the sample menu.

### Why can’t I start a voice session?

Check browser microphone permission, the selected input device, and your Agora App ID, App Certificate, and Conversational AI access. Use localhost or HTTPS. Run `pnpm run doctor` for local configuration checks, then use the page’s error message to guide a retry.

### Can I save a copy of the conversation?

Yes. Open Inspector and select **Export session evidence** to download the current or latest call as JSON. Export it before starting another call or refreshing the page.

<a id="customize"></a>

### How do I make this demo more realistic?

Connect your own knowledge base and business services using [RAG](https://docs.agora.io/en/ai/build/custom-model-integration/custom-llm), [tool calling](https://docs.agora.io/en/ai/build/tools/custom-tools), or [MCP](https://docs.agora.io/en/ai/build/tools/mcp-tools). Tools are already enabled in [Agent setup](app/api/invite-agent/route.ts); replace the server adapters to integrate your services.

### How do I adapt this demo to my own use case?

Customize the agent’s prompt, business tools, and interface for your scenario.

### How do I verify a change?

Run `pnpm run verify` to check the template, mocked API contracts and production build. Verify the conversation in a real browser call. See the [scenario guide](RECIPE.md).

## License and Attribution

Licensed under the [MIT License](LICENSE). Retain the [third-party notices](THIRD_PARTY_NOTICES.md).

This scenario draws on the [LiveKit homepage examples](https://github.com/livekit/agents/tree/main/examples/homepage) and uses original prompts and fictional examples.

## More

- **[Recipes](https://recipes.agora.io/):** Explore more Agora demos and integrations.
- **[Docs](https://docs.agora.io/en/ai):** Learn how to build and extend voice agents.
- **[Console](https://console.agora.io/):** Create projects and manage credentials and usage.

### Checkout and upgrade behavior

Each call uses its own agent UID for RTC and RTM. When a voice edit conflicts with a browser update, the server retains the requested items for retry. The assistant asks for clarification if both edits change the same item differently. Checkout pauses while a voice change is pending. Review a new total after applying or canceling the change.

Targeted voice adds or line changes set `preserveUnrelated` so unrelated cart lines remain in the order. The assistant reads the exact formatted subtotal, tax and total returned with the fresh quote.

Simulated payment approval and order creation are one atomic server operation. Retries return the same order; re-quoting a completed session is rejected. Browser action instructions reach the agent but are excluded from customer captions using per-call context IDs. Older Redis sessions require a restart after upgrading to schema v2.

`pnpm run doctor` checks the callback origin, RTM credentials and all three profile voice IDs, in addition to Agora App ID/certificate. Environment variables override `.env.local`; values are never printed. For separate frontend/backend or proxy hosting set `RESTAURANT_BROWSER_ORIGIN` explicitly. Direct standalone hosting supports the browser Host even when the server binds to `0.0.0.0`. Forwarded headers are not trusted as authorization.

## Start with Agora CLI

With Node.js 24, pnpm 9.15.9 and the authenticated Agora CLI, choose an existing project with RTC, Signaling and Conversational AI enabled. Replace `PROJECT_NAME` with its name.

```sh
agora init my-app --recipe agora-restaurant-ordering-demo --project "PROJECT_NAME"
cd my-app
pnpm install --frozen-lockfile
```

Keep the CLI-generated `.env.local`. Set the public HTTPS `RESTAURANT_TOOL_ORIGIN` and server-side `AGORA_CUSTOMER_ID` and `AGORA_CUSTOMER_SECRET` for voice tools and live UI updates. Keep the three configured `RESTAURANT_*_VOICE_ID` values in the template. Ask for a table before dining in, or request a delivery quote to Copley Square. Routes, reservations and payments are simulated. Run `pnpm run dev` and open http://localhost:3000.

For an embedded preview, append `?embed=true` and delegate microphone access with `allow="microphone"` on an HTTPS iframe. Start voice explicitly. End the session before leaving. If microphone permissions or storage are blocked, open the demo in a new tab.
