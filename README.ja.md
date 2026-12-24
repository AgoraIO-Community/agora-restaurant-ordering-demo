# Agora テイクアウト・デリバリー注文デモ

[English](README.md) | [简体中文](README.zh-CN.md) | [日本語](README.ja.md)

この文書のみ翻訳しています。画面は英語です。会話は英語です。

North Pier Pizza、Stack Burger、Mesa Bowl の3つの架空レストランで、音声とクリックによる注文を体験できます。当日の特別メニューをサーバーの現地日付から生成し、有効な模擬決済を自動承認します。注文番号を表示してデモを終了します。

**[オンラインデモを試す →](https://agora-restaurant-ordering-demo.vercel.app/?utm_source=github&utm_medium=referral&utm_campaign=recipes_top10&utm_content=readme_live_demo_v1)**

![Takeout & Delivery Ordering recipe cover](docs/recipe-cover.webp)

**[Explore more voice AI demos on Agora Recipes →](https://recipes.agora.io/topics/popular-use-cases?utm_source=github&utm_medium=referral&utm_campaign=recipes_top10&utm_content=readme_topics_v1#recipes)**

[![Agora](https://img.shields.io/badge/Voice_AI-Agora-099DFD)](https://www.agora.io/en/products/conversational-ai-engine/)
[![Next.js](https://img.shields.io/badge/Next.js-black?logo=nextdotjs&logoColor=white)](https://nextjs.org/docs)
[![MIT License](https://img.shields.io/badge/License-MIT-green)](LICENSE)

[機能](#features) · [技術構成](#tech-stack) · [ローカル実行](#run-locally) · [Vercel へのデプロイ](#deploy-to-vercel) · [使い方](#how-it-works) · [カスタマイズ](#customize) · [よくある質問](#faq) · [関連リンク](#more)

<a id="what-you-can-do"></a>
<a id="features"></a>

## 機能

- サンプルメニューから品目と数量を選びます。
- 話す番になると字幕の下に **Try saying** の回答例が表示されます。右側の更新ボタンで別の例を表示したり、自分の言葉で答えたりできます。
- 店頭受け取りか配達を選び、会話中に注文内容を変更します。
- 業務ツールを設定すると、デモの注文や席予約を確定できます。
- **フィードバック：** 通話後に使い心地と作りたいものを伝えられます。用途が合わない場合は、開始ボタンの下の **Don't see your use case?** を選びます。セルフホストの場合は、`lib/submit-feedback.ts` で送信先を設定すると回答を収集できます。

<a id="tech-stack"></a>

## 技術構成

- **フロントエンド：**  Next.js、React、TypeScript。
- **音声 AI：**  Agora Conversational AI v3（`agora-agents` 3.x）、RTC、RTM。v2 版は [`v2` ブランチ](https://github.com/AgoraIO-Community/agora-restaurant-ordering-demo/tree/v2)にあります。
- **モデル：**  Deepgram STT、OpenAI LLM、MiniMax TTS。

<a id="quick-start"></a>

<a id="run-it"></a>

<a id="try-it"></a>

<a id="conversation"></a>

## はじめに

<a id="run-locally"></a>

### npm でプロジェクトを作成

Node.js 24 で編集可能なプロジェクト全体を作成します。

```bash
npx agora-restaurant-ordering-demo@latest my-app
cd my-app
```

続いて、以下の手順で依存関係と認証情報を設定してください。作成先は存在しないか、空のディレクトリである必要があります。生成ツールは依存関係のインストールや認証情報の設定を行いません。`@latest` は npm の最新公開版を使用するため、リポジトリと異なる場合があります。メンテナー向けの説明は [npm リリースと Vercel 自動化（英語）](https://github.com/AgoraIO-Community/agora-restaurant-ordering-demo/blob/main/docs/npm-release.md) を参照してください。

### ローカル実行

`RESTAURANT_TOOL_ORIGIN`、`AGORA_CUSTOMER_ID`、`AGORA_CUSTOMER_SECRET` と3つの `RESTAURANT_*_VOICE_ID` を設定してください。Vercel には `REDIS_URL` が必要です。画面は RTM で更新し、定期ポーリングしません。決済サービスやカード入力は不要です。厨房シミュレーション・注文追跡・キャンセルは対象外です。[RECIPE](RECIPE.md) を参照してください。

Node.js 24、pnpm 9.15.9、Conversational AI を有効にした [Agora プロジェクト](https://console.agora.io/)が必要です。

**1. インストールと設定**

このリポジトリをクローンまたはダウンロードし、そのディレクトリでターミナルを開きます。npm で作成した場合は、生成先のディレクトリで続けます。

```bash
pnpm install --frozen-lockfile

if [ ! -f .env.local ]; then
  cp env.local.example .env.local
fi
```

[Agora Console](https://console.agora.io/) でプロジェクトを作成または選択します。**Manage credentials** を開き、**App ID** と **Primary certificate** を `.env.local` にコピーします（[手順](https://docs.agora.io/en/introduction/console-setup)）。

```dotenv
NEXT_PUBLIC_AGORA_APP_ID=your_agora_app_id
NEXT_AGORA_APP_CERTIFICATE=your_agora_app_certificate
```

デフォルトの音声・言語モデルには別途 API キーは不要です。App Certificate はサーバー専用です。`.env.local` に保存し、ブラウザーのコードに公開しないでください。設定例は [env.local.example](env.local.example) を参照してください。

**2. アプリを起動**

```bash
pnpm run doctor
pnpm run dev
```

[http://localhost:3000](http://localhost:3000) を開き、**Talk to the order desk** を選んでマイクの使用を許可します。必要に応じて要約を依頼し、終了ボタン（**End session**）で通話を終えます。

各セッションは10分後に自動終了します。続けるには Start again を選択してください。

<a id="deployment"></a>

<a id="deploy-to-vercel"></a>

### Vercel へのデプロイ

[![Vercel にデプロイ](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FAgoraIO-Community%2Fagora-restaurant-ordering-demo&env=NEXT_PUBLIC_AGORA_APP_ID%2CNEXT_AGORA_APP_CERTIFICATE&envDescription=Agora%20App%20ID%20and%20App%20Certificate%20from%20Agora%20Console.%20Enable%20Conversational%20AI%20for%20the%20project.&envLink=https%3A%2F%2Fdocs.agora.io%2Fen%2Fintroduction%2Fconsole-setup&project-name=agora-restaurant-ordering-demo&repository-name=agora-restaurant-ordering-demo)

1. ボタンからリポジトリを自分の Git アカウントにクローンし、Vercel に取り込みます。
2. **Next.js** と Node.js 24 を選びます。
3. **Environment Variables** で `NEXT_PUBLIC_AGORA_APP_ID` と `NEXT_AGORA_APP_CERTIFICATE` を設定してデプロイします。

Community の公式デモは、GitHub Actions で検証に成功した後に本番へデプロイします。README やドキュメントのみの変更ではデプロイせず、`main` のアプリ、静的アセット、依存関係、ビルド設定の変更で実行します。認証情報、パスフィルター、手動デプロイは[メンテナー向けデプロイ設定（英語）](https://github.com/AgoraIO-Community/agora-restaurant-ordering-demo/blob/main/docs/npm-release.md#production-website-deployment-with-github-actions)を参照してください。本番デプロイの workflow は Community リポジトリでのみ実行します。

<a id="how-it-works"></a>

## 使い方

1. **Talk to the order desk** を選び、マイクへのアクセスを許可します。
2. 次のように話します “I would like two Garden Pizzas for delivery.”
3. 続けて話します “Change that to one Garden Pizza and make it pickup.”
4. 要約を依頼し、変更内容が口頭の下書きに反映されているか確認します。

### アーキテクチャ

```mermaid
flowchart TB
  Browser[ブラウザーの音声画面] <-->|RTC 音声| Agent[Agora 音声 AI Agent]
  Agent -->|RTM 文字起こしとイベント| Browser
  Browser -->|開始と停止のリクエスト| Server[Next.js サーバー]
  Server -->|RTC と RTM のトークン| Browser
  Server -->|開始と停止| Agent
  Reference[同梱のシナリオ資料] -->|プロンプトのコンテキスト| Server
```

Next.js は起動時にレストラン・日付・特別メニューを渡します。Agent ツールがサーバーでカートと注文を処理し、RTM で画面を更新します。模擬決済後に注文番号を表示します。詳細は [ARCHITECTURE.md](ARCHITECTURE.md) を参照してください。

<a id="faq-and-limitations"></a>

<a id="faq"></a>

## よくある質問

### 何を試せますか？

I would like two Garden Pizzas for delivery.

### 対応範囲は何ですか？

サンプルメニューから品目と数量を選びます。 店頭受け取りか配達を選び、会話中に注文内容を変更します。 業務ツールを設定すると、デモの注文や席予約を確定できます。

### 実行されないことは何ですか？

注文の送信、決済、配達エリアの確認、アレルゲンの安全保証は行いません。連絡先や決済情報は伝えず、架空の情報を使ってください。 最終合計額の計算や厨房への注文送信は行いません。

### 音声セッションを開始できないのはなぜですか？

ブラウザーのマイク権限、入力機器、Agora App ID、App Certificate、Conversational AI の利用権限を確認します。localhost または HTTPS を使ってください。`pnpm run doctor` でローカル設定を確認し、画面のエラーに従って再試行します。

### 会話のコピーを保存できますか？

はい。Inspector で **Export session evidence** を選び、現在または直前の通話を JSON でダウンロードできます。次の通話やページ更新の前にエクスポートしてください。

<a id="customize"></a>

### 実際の業務に近づけるにはどうしますか？

[RAG](https://docs.agora.io/en/ai/build/custom-model-integration/custom-llm)、[ツール呼び出し](https://docs.agora.io/en/ai/build/tools/custom-tools)、[MCP](https://docs.agora.io/en/ai/build/tools/mcp-tools) で独自のナレッジベースや業務サービスに接続します。 ツールは [Agent 設定](app/api/invite-agent/route.ts)ですでに有効です。実サービスにはサーバーアダプターを置き換えて接続します。

### 自分の用途に合わせるにはどうしますか？

用途に合わせて Agent のプロンプト、業務ツール、インターフェースを変更します。

### 変更を確認するにはどうしますか？

`pnpm run verify` でテンプレート、モック API の契約、本番ビルドを確認します。会話はブラウザーで実際に通話して確認してください。[シナリオガイド](RECIPE.md)を参照してください。

## ライセンスと出典

[MIT License](LICENSE) の下で公開しています。[第三者の権利表記](THIRD_PARTY_NOTICES.md)を保持してください。

[LiveKit のホームページのサンプル](https://github.com/livekit/agents/tree/main/examples/homepage)を参考に、独自に作成したプロンプトと架空の例を使用しています。

<a id="more"></a>

## 関連リンク

- **[Recipes](https://recipes.agora.io/)：** Agora のデモや連携例を探せます。
- **[Docs](https://docs.agora.io/en/ai)：** 音声 Agent の構築と拡張を学べます。
- **[Console](https://console.agora.io/)：** プロジェクト、認証情報、使用量を管理します。

### 決済とアップグレード

RTC と RTM には通話ごとに固有のエージェント UID を使用します。音声操作と画面操作が競合した場合、サーバーは再試行のために元の商品とオプションを保存します。同じ商品に異なる変更があった場合は、どちらを優先するかをお客様に確認します。音声で依頼した変更が保留中の間は決済が停止します。変更の適用または取り消し後に、新しい合計額を確認してから支払います。

音声で一つの商品を追加または変更する場合は `preserveUnrelated` を設定し、カート内の他の商品を保持します。Agent は新しい見積もりが返す書式済みの小計、税額、合計額を読み上げ、以前の会話から再計算しません。

模擬決済の承認と注文作成は、サーバー上の一つのアトミック操作で完了します。再試行は同じ注文を返し、完了したセッションの再見積もりは拒否されます。画面操作は通話ごとのコンテキスト ID で Agent に通知され、ユーザーの字幕には表示されません。v2 への更新後、古い Redis セッションは再開始が必要です。

`pnpm run doctor` は HTTPS ツール URL、RTM 認証情報、3 種類の音声 ID を確認します。環境変数は `.env.local` より優先され、秘密値は表示しません。フロントエンド分離やプロキシ構成では `RESTAURANT_BROWSER_ORIGIN` を指定してください。ローカルブラウザーでは HTTP localhost が利用できます。`0.0.0.0` にバインドした直接ホスティングはブラウザーの Host を使い、任意の転送ヘッダーを認可には使用しません。
