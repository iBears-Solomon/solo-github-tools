const path = require('path');
const os = require('os');
const fs = require('fs');
const { chromium } = require('playwright');

const EXT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'shots');
const PR = 'https://github.com/microsoft/vscode/pull/347437';
const PR_LINK = 'https://github.com/microsoft/vscode/pull/349458';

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

	const page = context.pages()[0] || await context.newPage();

	// SPA：先進 PR 列表，再在頁內點進 PR
	await page.goto('https://github.com/microsoft/vscode/pulls?q=is%3Apr+347437', { waitUntil: 'domcontentloaded' });
	const prLink = page.locator('a[href$="/pull/347437"]').first();
	await prLink.waitFor({ timeout: 20000 });
	// 列表頁是 React，等 hydration 完成再點，否則點擊會被吃掉
	await page.waitForLoadState('load');
	await page.waitForTimeout(2000);
	await prLink.click();
	await page.waitForURL(/\/pull\/347437$/, { timeout: 20000, waitUntil: 'commit' });
	const body = page.locator('[id^="pullrequest-"] .js-comment-body').first();
	await body.waitFor({ timeout: 20000 });
	const navType = await page.evaluate(() => performance.getEntriesByType('navigation')[0]?.name);
	check('進 PR 是 SPA 換頁（navigation entry 仍是列表頁）', !/\/pull\/347437$/.test(navType || ''), navType);

	// 1. 點說明裡第一張圖
	let popup = null;
	context.on('page', p => { popup = p; });
	const firstImg = body.locator('a > img').first();
	await firstImg.scrollIntoViewIfNeeded();
	await page.screenshot({ path: path.join(OUT, '01-before-click-image.png') });
	await firstImg.click();
	await page.locator('.glightbox-container').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
	await page.waitForTimeout(1200);
	const lbOpen = await page.locator('.glightbox-container').isVisible().catch(() => false);
	check('點圖片開啟 GLightbox', lbOpen);
	check('點圖片沒有開新分頁', popup === null);
	check('點圖片網址不變', page.url() === PR, page.url());
	const loaded = await page.evaluate(() => {
		const img = document.querySelector('.gslide.current img');
		return img ? img.complete && img.naturalWidth > 0 : false;
	});
	check('lightbox 內圖片有載入', loaded);
	await page.screenshot({ path: path.join(OUT, '02-lightbox-open.png') });

	const slideCount = await page.locator('.gslide').count();
	const bodyImgCount = await body.locator('a > img').count();
	check('lightbox 圖片數 = 說明內圖片數', slideCount === bodyImgCount && slideCount > 1, `slides ${slideCount} / body ${bodyImgCount}`);
	await page.keyboard.press('ArrowRight');
	await page.waitForTimeout(800);
	const idx = await page.evaluate(() => [...document.querySelectorAll('.gslide')].findIndex(s => s.classList.contains('current')));
	check('右鍵切到第 2 張', idx === 1, `index ${idx}`);
	await page.screenshot({ path: path.join(OUT, '03-lightbox-next.png') });
	await page.keyboard.press('Escape');
	await page.waitForTimeout(800);
	check('Esc 關閉', !(await page.locator('.glightbox-container').isVisible().catch(() => false)));

	// 2. 點說明裡的連結（Fixes #264341）
	popup = null;
	await page.goto(PR_LINK, { waitUntil: 'domcontentloaded' });
	await body.waitFor({ timeout: 20000 });
	const link = body.locator('a[href*="/issues/264341"]').first();
	await link.click();
	await page.waitForTimeout(2500);
	check('點連結開新分頁', popup !== null, popup ? popup.url() : '');
	check('點連結原分頁不跳轉', page.url() === PR_LINK, page.url());
	if (popup) {
		await popup.close();
	}

	// 3. Cmd/Ctrl+click 圖片維持原生行為（不開 lightbox）
	popup = null;
	await page.goto(PR, { waitUntil: 'domcontentloaded' });
	await firstImg.waitFor({ timeout: 20000 });
	await firstImg.click({ modifiers: ['ControlOrMeta'] });
	await page.waitForTimeout(1500);
	check('修飾鍵點圖不開 lightbox', !(await page.locator('.glightbox-container').isVisible().catch(() => false)));

	console.log(results.join('\n'));
	await context.close();
	fs.rmSync(userDataDir, { recursive: true, force: true });
})().catch(error => {
	console.error(error);
	process.exit(1);
});
