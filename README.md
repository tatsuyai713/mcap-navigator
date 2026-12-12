# MCAP Navigator + Lichtblick (統合版 / Integrated)

## 日本語

左側のフォルダツリーから ROS2 の `.mcap` を選択し、右側の Lichtblick（Web）へ読み込ませるブラウザ UI です。ファイル選択は左ペインのみで行い、Lichtblick 側のトップメニューと起動時の案内画面は表示しない構成にしています。

### 構成

- `./lichtblick` が本体（Lichtblick のサブモジュール）
- `./lichtblick/packages/mcap-portal` が UI と起動制御
- `./lichtblick/packages/mcap-file-server` が MCAP ツリー取得と配信 API
- `./mcap-data` が既定の MCAP ルート（存在すればこちらを優先）

### 前提

- Node.js 24 以上
- Corepack（`package.json` で指定された Yarn を使用）
- Bash（Ubuntu 24.04 LTS で動作確認）

### Ubuntu のローカルアプリ

Node.js 24 以上と Corepack を用意し、このリポジトリのルートで次を実行してください。インストーラーが依存関係を取得してビルドし、Ubuntu のアプリ一覧に **MCAP Navigator** を登録します。

```bash
git submodule update --init --recursive
./lichtblick/scripts/install-local-app.sh
```

アプリ一覧から **MCAP Navigator** を起動し、MCAP が入ったフォルダを選択します。切り替えるには **File → Open MCAP Folder…**（`Ctrl+O`）を使います。フォルダを直接指定して起動することもできます。

```bash
./lichtblick/scripts/mcap-app.sh "/path/to/MCAP recordings"
```

アプリは `127.0.0.1:43100` を内部で使用します。起動用の `.desktop` ファイルは `${XDG_DATA_HOME:-$HOME/.local/share}/applications/` に登録されます。リポジトリを移動または更新した場合は、インストーラーを再実行してください。

### Web 版のクイックスタート

1. サブモジュールを含めて取得

```bash
git submodule update --init --recursive
```

2. 依存関係のインストール

```bash
(cd lichtblick && corepack yarn install)
```

3. MCAP を配置

```text
./mcap-data/
```

`.mcap` を置いてください。`.mcap.*` のメタファイルも表示できます。

4. 開発サーバ起動（安定版）

```bash
cd lichtblick
./scripts/dev-start.sh
```

5. ブラウザを開く

- UI: `http://127.0.0.1:8080/`
- API: `http://127.0.0.1:3100/api/health`

初回は Web のビルドが終わるまでお待ちください。ポート `8080` が使用中の場合は、たとえば次のように Web UI を `18080` で起動できます。API は引き続き `3100` を使用します。

```bash
WEB_PORT=18080 ./scripts/dev-start.sh
```

停止は次で行います。

```bash
cd lichtblick
./scripts/dev-stop.sh
```

### 画面仕様

- 左ペインは MCAP ツリー
- `.mcap` と `.mcap.*`（メタファイル）を表示
- `.mcap.*` を選ぶと対応する `.mcap` に自動解決
- 右ペインは Lichtblick 本体
- トップメニュー非表示
- Open Data Source / New to Lichtblick の案内画面は抑止
- 追加アイコンは Extensions / Layout / Topics / Alerts / Variables / Logs / App Settings など

### MCAP ルートの解決

- 既定で `./mcap-data` を優先
- `./mcap-data` が無い場合は `./lichtblick/mcap-data` を参照
- 明示指定したい場合は `MCAP_ROOT` を使用

```bash
MCAP_ROOT=/path/to/mcap-data ./scripts/dev-start.sh
```

### API（mcap-file-server）

- `GET /api/tree` … MCAP ツリー取得
- `GET /api/file/<path>` … ファイル配信
- `GET /api/health` … ヘルスチェック

### よくあるトラブル

#### `Failed to fetch: /api/tree` が出る

```bash
curl -I http://127.0.0.1:3100/api/health
lsof -n -iTCP:3100 -sTCP:LISTEN
lsof -n -iTCP:8080 -sTCP:LISTEN
```

問題があれば再起動してください。

```bash
cd lichtblick
./scripts/dev-stop.sh
./scripts/dev-start.sh
```

#### 画面が古い／メニューが消えない

- ハードリロード（キャッシュ削除）を実行
- `http://127.0.0.1:8080/` を開いているか確認

### 更新を取り込みやすくする方針

Lichtblick 本体の改変は最小限にしています。差分は以下に集約されています。

- `packages/mcap-portal`（UI と起動制御）
- `packages/mcap-file-server`（API）
- `web/src/entrypoint.tsx`（エントリの差し替え）
- `packages/suite-web/src/CompatibilityBanner.tsx`（互換性バナー抑止）

上流更新時は `./lichtblick` を更新し、上記の差分だけを維持する運用です。

### ログ

`./lichtblick/.dev-logs/` に保存されます。

- `web-dev-server.log`
- `mcap-file-server.log`

---

## English

This is a browser UI that lets you pick a ROS2 `.mcap` from a left-side tree and load it into Lichtblick (Web) on the right. File selection is only done from the left pane, and the Lichtblick top menu plus first-run prompts are suppressed.

### Layout

- `./lichtblick` is the main codebase (Lichtblick submodule)
- `./lichtblick/packages/mcap-portal` provides the UI and boot control
- `./lichtblick/packages/mcap-file-server` provides the MCAP tree and file API
- `./mcap-data` is the default MCAP root when present

### Prerequisites

- Node.js 24+
- Corepack (uses the Yarn version pinned in `package.json`)
- Bash (verified on Ubuntu 24.04 LTS)

### Local app on Ubuntu

With Node.js 24+ and Corepack installed, run these commands from the repository root. The installer fetches dependencies, builds the app, and adds **MCAP Navigator** to your applications menu.

```bash
git submodule update --init --recursive
./lichtblick/scripts/install-local-app.sh
```

Launch **MCAP Navigator** and choose a folder containing recordings. To switch folders, use **File → Open MCAP Folder…** (`Ctrl+O`). You can also launch with a folder path.

```bash
./lichtblick/scripts/mcap-app.sh "/path/to/MCAP recordings"
```

The app uses `127.0.0.1:43100` internally. The installer registers its `.desktop` entry under `${XDG_DATA_HOME:-$HOME/.local/share}/applications/`. Run the installer again after moving or updating the repository.

### Web quick start

1. Initialize the submodule

```bash
git submodule update --init --recursive
```

2. Install dependencies

```bash
(cd lichtblick && corepack yarn install)
```

3. Place MCAP files

```text
./mcap-data/
```

Place `.mcap` files here. `.mcap.*` meta files are also shown.

4. Start the dev servers (stable script)

```bash
cd lichtblick
./scripts/dev-start.sh
```

5. Open the UI

- UI: `http://127.0.0.1:8080/`
- API: `http://127.0.0.1:3100/api/health`

Wait for the initial Web build to finish. If port `8080` is already in use, start the Web UI on another port such as `18080`. The API still uses `3100`.

```bash
WEB_PORT=18080 ./scripts/dev-start.sh
```

Stop servers with:

```bash
cd lichtblick
./scripts/dev-stop.sh
```

### UI behavior

- Left pane shows the MCAP tree
- `.mcap` and `.mcap.*` meta files are listed
- Selecting `.mcap.*` resolves to the matching `.mcap`
- Right pane hosts Lichtblick
- Top menu is hidden
- Open Data Source / New to Lichtblick prompts are suppressed
- Extra icons include Extensions / Layout / Topics / Alerts / Variables / Logs / App Settings

### MCAP root resolution

- Prefer `./mcap-data`
- If missing, use `./lichtblick/mcap-data`
- Override with `MCAP_ROOT`

```bash
MCAP_ROOT=/path/to/mcap-data ./scripts/dev-start.sh
```

### API (mcap-file-server)

- `GET /api/tree` — MCAP tree
- `GET /api/file/<path>` — file streaming
- `GET /api/health` — health check

### Troubleshooting

#### `Failed to fetch: /api/tree`

```bash
curl -I http://127.0.0.1:3100/api/health
lsof -n -iTCP:3100 -sTCP:LISTEN
lsof -n -iTCP:8080 -sTCP:LISTEN
```

Restart if needed:

```bash
cd lichtblick
./scripts/dev-stop.sh
./scripts/dev-start.sh
```

#### UI looks old / menu is still visible

- Hard reload to clear cache
- Ensure you are using `http://127.0.0.1:8080/`

### Update strategy

We keep upstream changes easy by minimizing modifications. The main diffs live here:

- `packages/mcap-portal` (UI and boot control)
- `packages/mcap-file-server` (API)
- `web/src/entrypoint.tsx` (entry swap)
- `packages/suite-web/src/CompatibilityBanner.tsx` (banner suppression)

Update `./lichtblick` and re-apply only those diffs.

### Logs

Logs are stored in `./lichtblick/.dev-logs/`.

- `web-dev-server.log`
- `mcap-file-server.log`
