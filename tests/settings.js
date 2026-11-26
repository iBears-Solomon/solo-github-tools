// 設定開關實測：在右上角設定頁關閉功能後，PR 頁不重新整理即恢復 GitHub 原本行為；重新開啟後恢復插件行為
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

const EXT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'shots');
const PR = 'https://github.com/microsoft/vscode/pull/347437';
const EXTERNAL_URL = 'https://example.com/';

(async () => {
	fs.mkdirSync(OUT, { recursive: true });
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

	// 設定頁
	const popup = await context.newPage();
	await popup.setViewportSize({ width: 320, height: 260 });
	await popup.goto(`chrome-extension://${extensionId}/popup.html`);
	const lightboxSwitch = popup.locator('#imageLightbox');
	const linkSwitch = popup.locator('#linkHandling');
	await lightboxSwitch.waitFor({ state: 'attached' });
	await popup.waitForTimeout(300);
	check('預設兩個開關皆開啟', await lightboxSwitch.isChecked() && await linkSwitch.isChecked());
	await popup.screenshot({ path: path.join(OUT, 'settings-popup-on.png') });

	// PR 頁：插入一條外部連結供測試
	const page = await context.newPage();
	await page.goto(PR, { waitUntil: 'domcontentloaded' });
	const body = page.locator('[id^="pullrequest-"] .js-comment-body').first();
	await body.waitFor({ timeout: 20000 });
	await page.evaluate(url => {
		const a = document.createElement('a');
		a.href = url;
		a.id = 'test-external-link';
		a.textContent = 'external';
		document.querySelector('[id^="pullrequest-"] .js-comment-body').prepend(a);
	}, EXTERNAL_URL);
	const firstImg = body.locator('a > img').first();
	const link = page.locator('#test-external-link');
	const lightboxVisible = () => page.locator('.glightbox-container').isVisible().catch(() => false);
	const cursor = () => firstImg.evaluate(img => getComputedStyle(img).cursor);
	const clickAndWatch = async locator => {
		let opened = null;
		const onPage = p => { opened = p; };
		context.on('page', onPage);
		await locator.click();
		await page.waitForTimeout(1500);
		context.off('page', onPage);
		if (opened) {
			await opened.close();
		}
		return { opened: Boolean(opened), url: page.url() };
	};

	// 1. 全部開啟
	check('開啟時圖片游標為 zoom-in', await cursor() === 'zoom-in');
	await firstImg.click();
	await page.waitForTimeout(1000);
	check('開啟時點圖片出現 lightbox', await lightboxVisible());
	await page.keyboard.press('Escape');
	await page.waitForTimeout(800);
	let result = await clickAndWatch(link);
	check('開啟時點連結開新分頁且原頁不跳轉', result.opened && result.url === PR, JSON.stringify(result));

	// 2. 關閉圖片放大
	await lightboxSwitch.click({ force: true });
	await page.waitForTimeout(500);
	check('關閉圖片放大後游標恢復', await cursor() !== 'zoom-in', await cursor());
	result = await clickAndWatch(firstImg);
	check('關閉圖片放大後點圖片不出現 lightbox', !(await lightboxVisible()));
	check('關閉圖片放大後點圖片照連結開新分頁（連結功能仍開）', result.opened && result.url === PR, JSON.stringify(result));

	// 3. 再關閉連結
	await linkSwitch.click({ force: true });
	await page.waitForTimeout(500);
	result = await clickAndWatch(link);
	check('關閉連結功能後點連結回到 GitHub 原本行為（目前分頁跳轉）', !result.opened && result.url === EXTERNAL_URL, JSON.stringify(result));
	await popup.screenshot({ path: path.join(OUT, 'settings-popup-off.png') });

	// 4. 設定有保存，重開設定頁仍為關閉
	await popup.reload();
	await popup.waitForTimeout(300);
	check('重開設定頁仍為關閉', !(await lightboxSwitch.isChecked()) && !(await linkSwitch.isChecked()));

	// 5. 重新開啟兩個功能
	await lightboxSwitch.click({ force: true });
	await linkSwitch.click({ force: true });
	await page.goto(PR, { waitUntil: 'domcontentloaded' });
	await body.waitFor({ timeout: 20000 });
	await page.waitForTimeout(500);
	await firstImg.click();
	await page.waitForTimeout(1000);
	check('重新開啟後點圖片出現 lightbox', await lightboxVisible());

	console.log(results.join('\n'));
	await context.close();
	fs.rmSync(userDataDir, { recursive: true, force: true });
})().catch(error => {
	console.error(error);
	process.exit(1);
});
