// 側邊欄實測：side panel 本身無法在 Playwright 開啟，改為
// 1) 直接開 sidepanel.html 驗證能嵌入 ClickUp（declarativeNetRequest 規則生效）
// 2) 在公開 PR 說明插入 ClickUp 連結並點擊，驗證頁面不跳轉、不開新分頁，背景腳本收到訊息且無錯誤
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

const EXT = path.join(__dirname, '..');
const PR = 'https://github.com/microsoft/vscode/pull/347437';
// 不存在的範例卡片：未登入時 ClickUp 一律顯示登入頁，足以驗證能否嵌入
const CLICKUP_URL = 'https://app.clickup.com/t/example-task';

(async () => {
	const userDataDir = fs.mkdtempSync(path.join(__dirname, 'profile-'));
	const context = await chromium.launchPersistentContext(userDataDir, {
		headless: true,
		channel: 'chromium',
		viewport: { width: 1400, height: 900 },
		args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
	});
	const results = [];
	const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'} ${name} ${extra}`);

	const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker', { timeout: 10000 });
	const extensionId = new URL(worker.url()).host;

	// 等 background.js 註冊好 declarativeNetRequest 規則
	for (let i = 0; i < 50; i++) {
		const count = await worker.evaluate(async () => (chrome.declarativeNetRequest ? (await chrome.declarativeNetRequest.getDynamicRules()).length : 0)).catch(() => 0);

		if (count > 0) {
			break;
		}

		await new Promise(resolve => setTimeout(resolve, 100));
	}

	// 1. 側邊欄頁嵌入 ClickUp
	const panelPage = await context.newPage();
	await panelPage.goto(`chrome-extension://${extensionId}/sidepanel.html?${new URLSearchParams({ url: CLICKUP_URL, title: 'clickup' })}`);
	await panelPage.waitForTimeout(6000);
	const clickupFrame = panelPage.frames().find(f => f.url().startsWith('https://app.clickup.com/'));
	const text = clickupFrame ? await clickupFrame.evaluate(() => document.body.innerText.trim().slice(0, 40)).catch(() => '') : '';
	check('側邊欄頁可嵌入 ClickUp', Boolean(text), JSON.stringify(text));

	// ClickUp 在框架內自行整頁換頁（登入逾時會轉到 /login），發起者是 app.clickup.com
	if (clickupFrame) {
		await clickupFrame.evaluate(() => { location.href = 'https://app.clickup.com/login?from=self-navigation'; });
		await panelPage.waitForTimeout(5000);
		const selfNavigated = panelPage.frames().find(f => f.url().startsWith('https://app.clickup.com/login?from=self-navigation'));
		const selfText = selfNavigated ? await selfNavigated.evaluate(() => document.body.innerText.trim().slice(0, 30)).catch(() => '') : '';
		check('ClickUp 框架內自行換頁仍可顯示', Boolean(selfText), JSON.stringify(selfText));
	}
	await panelPage.screenshot({ path: path.join(__dirname, 'shots', 'sidepanel-page.png') });
	await panelPage.close();

	// 2. 點 PR 說明裡的 ClickUp 連結
	const page = context.pages()[0];
	let popup = null;

	context.on('page', p => { popup = p; });
	await worker.evaluate(() => {
		globalThis.__received = [];
		chrome.runtime.onMessage.addListener(message => { globalThis.__received.push(message); });
		globalThis.__errors = [];
		self.addEventListener('unhandledrejection', event => { globalThis.__errors.push(String(event.reason && event.reason.message)); });
	});
	await page.goto(PR, { waitUntil: 'domcontentloaded' });
	await page.locator('[id^="pullrequest-"] .js-comment-body').first().waitFor({ timeout: 20000 });
	await page.evaluate(url => {
		const a = document.createElement('a');
		a.href = url;
		a.id = 'test-clickup-link';
		a.textContent = 'clickup';
		document.querySelector('[id^="pullrequest-"] .js-comment-body').prepend(a);
	}, CLICKUP_URL);
	await page.locator('#test-clickup-link').click();
	await page.waitForTimeout(1500);

	const state = await worker.evaluate(() => ({ received: globalThis.__received, errors: globalThis.__errors }));
	check('背景腳本收到開側邊欄訊息', state.received.some(m => m.type === 'open-side-panel' && m.url === CLICKUP_URL), JSON.stringify(state.received));
	check('背景腳本沒有錯誤', state.errors.length === 0, JSON.stringify(state.errors));
	check('沒有開新分頁', popup === null);
	check('GitHub 頁不跳轉', page.url() === PR, page.url());

	console.log(results.join('\n'));
	await context.close();
	fs.rmSync(userDataDir, { recursive: true, force: true });
})().catch(error => {
	console.error(error);
	process.exit(1);
});
