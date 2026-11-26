# Solo GitHub Tools

Chrome 插件（Manifest V3），只作用在 GitHub PR 的 Conversation 頁「PR 說明」（第一則留言）：

1. 點說明裡的圖片 → 用 [GLightbox](https://github.com/biati-digital/glightbox) 在頁內放大，可左右切換說明內的所有圖片、縮放、拖曳，`Esc` 關閉。
2. 點說明裡的 ClickUp 連結（`app.clickup.com`）→ 開在 Chrome 右側的側邊欄：拖曳左邊緣調整寬度、側邊欄右上角關閉、工具列「在新分頁開啟」。側邊欄只在該 GitHub 分頁啟用，切到其他分頁會收起。
3. 點說明裡的其他連結 → 一律另開分頁（`noopener,noreferrer`），目前分頁不跳轉；同頁 `#錨點` 維持原行為。

Cmd／Ctrl／Shift／Alt＋點擊與中鍵點擊維持瀏覽器原生行為。其他留言、review、Files changed 頁不受影響。

## 設定

點 Chrome 右上角的插件圖示，可分別開關兩個功能，切換後不必重新整理頁面即生效：

- **圖片放大**：關閉後點圖片回到 GitHub 原本行為（另開分頁看原圖）。
- **連結開啟方式**：關閉後 ClickUp 與其他連結都回到 GitHub 原本行為（在目前分頁開啟）。

設定存在 `chrome.storage.sync`，登入同一個 Chrome 帳號的裝置會同步。

## 畫面

> 截圖中的帳號、頭像、repo 名稱、PR 標題與 ClickUp 內容皆已打碼。

### ClickUp 連結開在 Chrome 側邊欄

![ClickUp 連結開在 Chrome 側邊欄](docs/screenshots/clickup-side-panel.png)

### PR 說明圖片以 GLightbox 放大

| 點擊前 | 開啟 lightbox | 切到下一張 |
|---|---|---|
| ![點擊前](docs/screenshots/lightbox-before.png) | ![開啟 lightbox](docs/screenshots/lightbox-open.png) | ![切到下一張](docs/screenshots/lightbox-next.png) |

### 側邊欄嵌入 ClickUp（未登入時顯示登入頁）

![側邊欄嵌入 ClickUp](docs/screenshots/side-panel-clickup-login.png)

## 支援版本

目前確定支援 Chrome 158.0.8127.37（正式版本）（arm64），其他版本尚未驗證。

## 安裝

1. Chrome 開 `chrome://extensions`，右上角打開「開發人員模式」。
2. 「載入未封裝項目」→ 選這個資料夾。
3. 重新整理已開啟的 GitHub 分頁。

更新程式後在擴充功能卡片按重新載入，再重新整理 GitHub 分頁。重新載入前已開啟、尚未重新整理的分頁，插件功能會暫停（點擊回到 GitHub 原本行為），不會報錯。

## 權限

- content script 注入 `https://github.com/*`。注入整個 github.com 是因為 GitHub 是 SPA，從其他頁換頁進 PR 不會重新注入；是否為 PR 頁在點擊當下以網址判斷。
- `sidePanel`：ClickUp 連結開在側邊欄。
- `storage`：保存兩個功能開關。
- `declarativeNetRequest` ＋ `https://*.clickup.com/*`：ClickUp 回應帶 `frame-ancestors`，禁止被其他網站嵌入。`background.js` 註冊兩條動態規則，對 `app.clickup.com` 子框架移除 `Content-Security-Policy` 與 `X-Frame-Options`：一條限「由本插件頁面發起」，另一條限「ClickUp 在框架內自行換頁」（例如登入逾時轉到 `/login`）。其他網站第一次嵌入 ClickUp 仍會被擋，所以不影響 ClickUp 對其他網站的防護。
- 網站權限必須涵蓋 `*.clickup.com`：登入後的 ClickUp 會呼叫 `id.app.clickup.com`、`frontdoor-*.clickup.com` 等子網域，只給 `app.clickup.com` 時側邊欄會顯示「拒絕連線」（Chrome 158 實測）。
- 不發任何自己的網路請求。
- 曾試過嵌在 GitHub 頁面上的浮動視窗：ClickUp 在 github.com 底下屬於第三方，Chrome 會隔離它的登入資料，在浮動視窗內登入（Email／Google 皆試過）也留不住，一直轉回登入頁。側邊欄的最上層是插件頁，可沿用一般分頁的 ClickUp 登入，因此採用側邊欄。

## 結構

| 檔案 | 用途 |
|---|---|
| `manifest.json` | MV3 設定，`document_start` 注入 |
| `background.js` | 註冊移除 ClickUp 防嵌入標頭的動態規則；收到 content.js 訊息後對該分頁開啟側邊欄 |
| `sidepanel.html`／`sidepanel.js` | 側邊欄頁：工具列＋嵌入 ClickUp，只允許白名單網域 |
| `settings.js` | 功能開關的預設值與讀寫（content script 與設定彈窗共用） |
| `popup.html`／`popup.js` | 右上角設定彈窗，兩個開關 |
| `content.js` | 在 `window` capture 階段攔點擊；判斷是否在 PR 說明內，圖片開 GLightbox、ClickUp 連結開側邊欄、其他連結開新分頁 |
| `content.css` | 圖片游標、lightbox 層級、動畫縮短為 0.2 秒 |
| `vendor/glightbox.min.{js,css}` | GLightbox 3.3.1（npm 取得，MIT，見 `vendor/LICENSE.md`），打包在插件內不走 CDN |
| `tests/e2e.js` | Playwright 實測（載入插件、對公開 PR 驗證圖片、連結與 SPA 換頁） |
| `tests/settings.js` | Playwright 實測設定開關：關閉後恢復 GitHub 原本行為、設定保存、重新開啟 |
| `tests/reload.js` | Playwright 實測插件重新載入後，已開啟分頁點擊不丟錯並交回 GitHub 原本行為 |
| `tests/sidepanel.js` | Playwright 實測側邊欄頁可嵌入 ClickUp（含框架內自行換頁）、點連結送出開側邊欄訊息（側邊欄本身無法在 Playwright 開啟） |

## 選取器

- PR 頁：`location.pathname` 符合 `/:owner/:repo/pull/:number`
- PR 說明（新版 React 頁，登入後）：含 `[data-telemetry-action^="pull_requests.description."]` 的 `section` 底下的 `.markdown-body`
- PR 說明（舊版頁，未登入）：id 為 `pullrequest-<數字>` 的留言群組（排除 `pullrequestreview-`）底下的 `.js-comment-body`
- 圖片：`img` 與包住它的連結都指向 `private-user-images`／`user-images`／`camo`／`github.com/user-attachments/assets/` 或圖片副檔名
- lightbox 圖片網址用 `img.currentSrc`（已載入，命中快取，避開 private-user-images 簽章過期）

GitHub 改版 DOM 時，優先檢查 `content.js` 的 `getPrBody()`。

## 測試

```bash
npm install
npx playwright install chromium
npm test
```

截圖輸出在 `tests/shots/`。

## 授權

MIT，見 [LICENSE](LICENSE)。內含的 GLightbox 亦為 MIT（見 `vendor/LICENSE.md`）。
