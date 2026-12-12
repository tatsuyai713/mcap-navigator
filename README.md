# MCAP Navigator + Lichtblick (統合版 / Integrated)

## 日本語

左側のフォルダツリーから ROS2 の `.mcap` を選択し、右側の Lichtblick（Web）へ読み込ませるブラウザ UI です。ファイル選択は左ペインのみで行い、Lichtblick 側のトップメニューと起動時の案内画面は表示しない構成にしています。

### 構成

- `./lichtblick` は上流の Lichtblick を参照するサブモジュール
- `./packages/mcap-portal` が UI と起動制御
- `./packages/mcap-file-server` が MCAP ツリー取得と配信 API
- `./desktop` と `./scripts` がローカルアプリと起動・インストール処理
- `./integration/lichtblick.patch` が Lichtblick との接続に必要な差分
- `./mcap-data` が既定の MCAP ルート（存在すればこちらを優先）

### 前提

- Node.js 24 以上
- Corepack（`package.json` で指定された Yarn を使用）
- Bash（Ubuntu 24.04 LTS で動作確認）

### Ubuntu・macOS のローカルアプリ

Node.js 24 以上と Corepack を用意し、このリポジトリのルートで次を実行してください。インストーラーが依存関係を取得してアプリをビルドします。

```bash
git submodule update --init --recursive
./scripts/install-local-app.sh
```

- **Ubuntu** ではアプリ一覧に **MCAP Navigator** が登録されます。AppArmor でユーザー名前空間が制限されている環境では、利用可能なシステムのサンドボックスヘルパーを使うか、Navigator 用の AppArmor プロファイルを登録します。プロファイルの初回登録には管理者権限が必要です。
- **macOS** では Finder から `~/Applications/MCAP Navigator.app` を開きます。インストーラーはローカル実行用にアプリへ署名します。

起動時はホームフォルダから、MCAP が入ったフォルダを選択します。切り替えるには **File → Open MCAP Folder…**（Ubuntu は `Ctrl+O`、macOS は `⌘O`）を使います。フォルダを直接指定して起動することもできます。

```bash
./scripts/mcap-app.sh "/path/to/MCAP recordings"
```

アプリは `127.0.0.1:43100` を内部で使用します。Ubuntu の `.desktop` ファイルは `${XDG_DATA_HOME:-$HOME/.local/share}/applications/` に登録されます。Ubuntu でリポジトリを移動した場合や、どちらの OS でもアプリを更新する場合は、インストーラーを再実行してください。

### クラウドの MCAP を開く

1. [rclone](https://rclone.org/install/) をインストールし、`rclone config` で接続先を登録します。例として AWS S3 は `s3`、Google Drive は `drive`、Azure Blob は `azureblob` を選択します。S3 互換サービスは提供元に合わせてエンドポイントを設定します。
2. `rclone lsf aws:my-bucket/recordings` などで一覧を確認します。対象の一覧取得と読み取りを許可してください。
3. `~/.config/mcap-navigator/sources.json` に、表示名と登録済みの接続先を記載します。以下は記入例です。使用する接続先だけを記載し、認証情報は rclone で管理します。

```json
{
  "S3": "aws:my-bucket/recordings",
  "Google Drive": "drive:recordings",
  "Azure Blob": "azure:my-container/recordings"
}
```

再起動後、デスクトップ版では **Cloud storage**、Web 版では左ペインの **Storage** から選択します。デスクトップ版でローカルフォルダに戻るには **File → Open MCAP Folder…** を使います。接続先の変更時は画面を再読み込みします。

ファイル一覧は指定先以下を再帰的に取得するので、記録のあるフォルダに絞ってください。再生時は必要な範囲を読み取ります。`MCAP_SOURCES_FILE` で設定ファイル、`MCAP_RCLONE` で実行ファイルを指定できます。アプリから起動する rclone は対話式パスワード入力に対応していません。

### Web 版のクイックスタート

1. サブモジュールを含めて取得

```bash
git submodule update --init --recursive
```

2. MCAP を配置

```text
./mcap-data/
```

`.mcap` を置いてください。`.mcap.*` のメタファイルも表示できます。

3. リポジトリのルートで開発サーバを起動（初回はビルド用コピーを作成し、依存関係をインストール）

```bash
./scripts/dev-start.sh
```

4. ブラウザを開く

- UI: `http://127.0.0.1:8080/`
- API: `http://127.0.0.1:3100/api/health`

初回は Web のビルドが終わるまでお待ちください。ポート `8080` が使用中の場合は、たとえば次のように Web UI を `18080` で起動できます。API は引き続き `3100` を使用します。

```bash
WEB_PORT=18080 ./scripts/dev-start.sh
```

停止は次で行います。

```bash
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
./scripts/dev-stop.sh
./scripts/dev-start.sh
```

#### 画面が古い／メニューが消えない

- ハードリロード（キャッシュ削除）を実行
- `http://127.0.0.1:8080/` を開いているか確認

### Lichtblick の更新

起動・インストール時に、選択中のサブモジュールのコミットを `./.mcap-build/` に展開し、親リポジトリのソースと統合パッチを組み込みます。ビルド用コピーと依存関係は Git の管理対象外です。

上流の取り込み時は、`./lichtblick` のチェックアウトを更新し、`./scripts/prepare-lichtblick.sh` で統合パッチを適用できるか確認してください。パッチや Yarn のロックファイルに調整が必要な場合は、親リポジトリの `./integration/lichtblick.patch` を更新します。Web とローカルアプリの動作確認後、親リポジトリにサブモジュール参照とパッチの変更を記録します。

### ログ

`./.dev-logs/` に保存されます。

- `web-dev-server.log`
- `mcap-file-server.log`

---

## English

This is a browser UI that lets you pick a ROS2 `.mcap` from a left-side tree and load it into Lichtblick (Web) on the right. File selection is only done from the left pane, and the Lichtblick top menu plus first-run prompts are suppressed.

### Layout

- `./lichtblick` is the upstream Lichtblick submodule
- `./packages/mcap-portal` provides the UI and boot control
- `./packages/mcap-file-server` provides the MCAP tree and file API
- `./desktop` and `./scripts` contain the desktop app, installer, and launchers
- `./integration/lichtblick.patch` contains the changes needed to connect the app to Lichtblick
- `./mcap-data` is the default MCAP root when present

### Prerequisites

- Node.js 24+
- Corepack (uses the Yarn version pinned in `package.json`)
- Bash (verified on Ubuntu 24.04 LTS)

### Local app on Ubuntu and macOS

With Node.js 24+ and Corepack installed, run these commands from the repository root. The installer fetches dependencies and builds the app.

```bash
git submodule update --init --recursive
./scripts/install-local-app.sh
```

- On **Ubuntu**, launch **MCAP Navigator** from the applications menu. On systems where AppArmor restricts user namespaces, the installer uses an available system sandbox helper or installs an AppArmor profile for Navigator. Installing that profile for the first time requires administrator access.
- On **macOS**, open `~/Applications/MCAP Navigator.app` in Finder. The installer signs the app for local use.

The initial picker opens in your home folder. To switch folders, use **File → Open MCAP Folder…** (`Ctrl+O` on Ubuntu, `⌘O` on macOS). You can also launch with a folder path.

```bash
./scripts/mcap-app.sh "/path/to/MCAP recordings"
```

The app uses `127.0.0.1:43100` internally. On Ubuntu, the installer registers the `.desktop` entry under `${XDG_DATA_HOME:-$HOME/.local/share}/applications/`. Run the installer again to update the app on either platform or after moving the repository on Ubuntu.

### Cloud recordings

Install [rclone](https://rclone.org/install/) and create a remote with `rclone config`. Use the provider for AWS S3, S3-compatible storage, Google Drive or Azure Blob. Check list and read access, e.g. `rclone lsf aws:my-bucket/recordings`. Create `~/.config/mcap-navigator/sources.json` with display labels and your configured remote paths. Keep credentials in rclone.

```json
{
  "S3": "aws:my-bucket/recordings",
  "Google Drive": "drive:recordings",
  "Azure Blob": "azure:my-container/recordings"
}
```

Restart and select **Cloud storage** on desktop or use **Storage** in the sidebar. Switching sources reloads the viewer. Choose **File → Open MCAP Folder…** to return to a local folder on desktop. Scope each remote to a recordings folder because listing is recursive. Playback reads byte ranges. Override the config path with `MCAP_SOURCES_FILE` and the rclone executable with `MCAP_RCLONE`. Use non-interactive authentication.

### Web quick start

1. Initialize the submodule

```bash
git submodule update --init --recursive
```

2. Place MCAP files

```text
./mcap-data/
```

Place `.mcap` files here. `.mcap.*` meta files are also shown.

3. Start the dev servers from the repository root. The first run prepares the build copy and installs dependencies.

```bash
./scripts/dev-start.sh
```

4. Open the UI

- UI: `http://127.0.0.1:8080/`
- API: `http://127.0.0.1:3100/api/health`

Wait for the initial Web build to finish. If port `8080` is already in use, start the Web UI on another port such as `18080`. The API still uses `3100`.

```bash
WEB_PORT=18080 ./scripts/dev-start.sh
```

Stop servers with:

```bash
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
./scripts/dev-stop.sh
./scripts/dev-start.sh
```

#### UI looks old / menu is still visible

- Hard reload to clear cache
- Ensure you are using `http://127.0.0.1:8080/`

### Updating Lichtblick

The start and install scripts export the checked-out upstream commit under `./.mcap-build/`, then integrate the parent repository's source and patch. Git ignores the generated build copy and its dependencies.

To update upstream, check out the new commit in `./lichtblick` and run `./scripts/prepare-lichtblick.sh` to verify that the integration patch still applies. If the integration or Yarn lockfile needs changes, update `./integration/lichtblick.patch` in the parent repository. Test the Web and local apps, then commit the updated submodule pointer and patch in the parent repository.

### Logs

Logs are stored in `./.dev-logs/`.

- `web-dev-server.log`
- `mcap-file-server.log`
