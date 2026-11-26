// 插件重新載入後，已開啟的 GitHub 分頁（舊 content script）點擊時不可丟出 Extension context invalidated，
// 並交回 GitHub 原本行為
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

const EXT = path.join(__dirname, '..');
const PR = 'https://github.com/microsoft/vscode/pull/347437';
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

	const page = context.pages()[0] || await context.newPage();
	const errors = [];

	page.on('pageerror', error => errors.push(error.message));
	page.on('console', message => {
		if (message.type() === 'error' && /context invalidated/i.test(message.text())) {
			errors.push(message.text());
		}
	});

	await page.goto(PR, { waitUntil: 'domcontentloaded' });
	const body = page.locator('[id^="pullrequest-"] .js-comment-body').first();
	await body.waitFor({ timeout: 20000 });
	await page.evaluate(url => {
		const a = document.createElement('a');
		a.href = url;
		a.id = 'test-clickup-link';
		a.textContent = 'clickup';
		document.querySelector('[id^="pullrequest-"] .js-comment-body').prepend(a);
	}, CLICKUP_URL);
	await page.waitForTimeout(500);

	// 重新載入插件：已開啟分頁的 content script 失效
	await worker.evaluate(() => chrome.runtime.reload()).catch(() => {});
	await page.waitForTimeout(2000);

	// 點圖片：不出現 lightbox、不丟錯
	const firstImg = body.locator('a > img').first();
	let opened = null;
	const onPage = p => { opened = p; };

	context.on('page', onPage);
	await firstImg.click();
	await page.waitForTimeout(1500);
	context.off('page', onPage);
	check('重新載入後點圖片不出現 lightbox', !(await page.locator('.glightbox-container').isVisible().catch(() => false)));
	check('重新載入後點圖片走 GitHub 原本行為（開新分頁）', Boolean(opened));
	if (opened) {
		await opened.close();
	}

	// 點 ClickUp 連結：不丟錯，走 GitHub 原本行為（目前分頁跳轉）
	await page.locator('#test-clickup-link').click();
	await page.waitForTimeout(2000);
	check('重新載入後點 ClickUp 連結走 GitHub 原本行為', page.url().startsWith('https://app.clickup.com/'), page.url());
	check('沒有 Extension context invalidated 錯誤', errors.length === 0, JSON.stringify(errors));

	console.log(results.join('\n'));
	await context.close();
	fs.rmSync(userDataDir, { recursive: true, force: true });
})().catch(error => {
	console.error(error);
	process.exit(1);
});
