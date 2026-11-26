/* global GLightbox */
(() => {
	'use strict';

	// 只處理 PR 的 Conversation 頁（GitHub 是 SPA，content script 注入在整個 github.com，於點擊當下判斷網址）
	const PR_PATH = /^\/[^/]+\/[^/]+\/pull\/\d+\/?$/;
	// PR 說明所在的留言群組 id 為 pullrequest-<數字>；review 是 pullrequestreview-<數字>，要排除
	const PR_BODY_GROUP_ID = /^pullrequest-\d+$/;
	// 這些網域的連結開在 Chrome 側邊欄（background.js），其他連結另開分頁
	const SIDE_PANEL_HOSTS = new Set(['app.clickup.com']);
	const PR_DESCRIPTION_ACTION = '[data-telemetry-action^="pull_requests.description."]';
	const IMAGE_HOSTS = new Set([
		'private-user-images.githubusercontent.com',
		'user-images.githubusercontent.com',
		'camo.githubusercontent.com',
	]);
	const IMAGE_EXTENSION = /\.(?:apng|avif|bmp|gif|jpe?g|png|svg|webp)$/i;
	// GitHub 上傳圖片時自動產生的 alt（image、image (15)），不當作說明文字
	const GENERIC_ALT = /^image(?: \(\d+\))?$/i;

	let lightbox = null;
	// 設定載入前先用預設值（全部開啟），避免頁面剛載入時點擊沒反應
	let settings = { ...globalThis.SoloSettings.DEFAULTS };

	function getPrBody() {
		if (!PR_PATH.test(location.pathname)) {
			return null;
		}

		return getReactPrBody() || getLegacyPrBody();
	}

	// 新版 React PR 頁：說明所在的 section 內有 pull_requests.description.* 的操作按鈕
	function getReactPrBody() {
		const section = document.querySelector(`section:has(${PR_DESCRIPTION_ACTION})`);

		return section ? section.querySelector('.markdown-body') : null;
	}

	// 舊版 PR 頁：說明所在的留言群組 id 為 pullrequest-<數字>
	function getLegacyPrBody() {
		const group = [...document.querySelectorAll('[id^="pullrequest-"]')]
			.find(element => PR_BODY_GROUP_ID.test(element.id));

		return group ? group.querySelector('.js-comment-body') : null;
	}

	function isModifiedClick(event) {
		return event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
	}

	function isImageUrl(value) {
		try {
			const url = new URL(value, location.href);

			return IMAGE_HOSTS.has(url.hostname)
				|| (url.hostname === 'github.com' && url.pathname.startsWith('/user-attachments/assets/'))
				|| IMAGE_EXTENSION.test(url.pathname);
		} catch {
			return false;
		}
	}

	// 可放大的圖片：img 本身或包住它的連結指向圖片
	function isZoomableImage(img) {
		const anchor = img.closest('a[href]');

		return isImageUrl(img.currentSrc || img.src) && (!anchor || isImageUrl(anchor.href));
	}

	function getZoomableImages(prBody) {
		return [...prBody.querySelectorAll('img')]
			.filter(img => !img.closest('.emoji, g-emoji') && isZoomableImage(img));
	}

	function openLightbox(images, startIndex) {
		if (lightbox) {
			lightbox.destroy();
		}

		lightbox = GLightbox({
			// 已載入的 currentSrc 會命中快取，避免 private-user-images 簽章網址過期
			elements: images.map(img => ({
				href: img.currentSrc || img.src,
				type: 'image',
				description: img.alt && !GENERIC_ALT.test(img.alt.trim()) ? img.alt : '',
			})),
			loop: true,
			zoomable: true,
			draggable: true,
		});
		lightbox.openAt(startIndex);
	}

	function handleImageClick(event, prBody, img) {
		const images = getZoomableImages(prBody);
		const index = images.indexOf(img);

		if (index === -1) {
			return false;
		}

		event.preventDefault();
		event.stopPropagation();
		openLightbox(images, index);

		return true;
	}

	function handleLinkClick(event, anchor) {
		const url = new URL(anchor.href, location.href);
		const isSamePageAnchor = url.origin === location.origin
			&& url.pathname === location.pathname
			&& url.search === location.search
			&& url.hash !== '';

		if (!/^https?:$/.test(url.protocol) || isSamePageAnchor) {
			return;
		}

		event.preventDefault();
		event.stopPropagation();

		if (SIDE_PANEL_HOSTS.has(url.hostname)) {
			chrome.runtime.sendMessage({ type: 'open-side-panel', url: url.href, title: anchor.textContent.trim() });
		} else {
			window.open(url.href, '_blank', 'noopener,noreferrer');
		}
	}

	// 插件在 chrome://extensions 重新載入或移除後，已開啟分頁裡的舊 content script 仍在執行，
	// 但 chrome.runtime 已失效，呼叫任何 chrome.* API 都會丟出 Extension context invalidated
	function isExtensionContextValid() {
		try {
			return Boolean(chrome.runtime?.id);
		} catch {
			return false;
		}
	}

	// 掛在 window 的 capture 階段，比 GitHub 自己在 document 上的導覽處理更早執行
	window.addEventListener('click', function onClick(event) {
		if (!isExtensionContextValid()) {
			// 不再攔截點擊，交回 GitHub 原本行為；重新整理頁面後會載入新版
			window.removeEventListener('click', onClick, true);
			document.documentElement.classList.add('solo-image-lightbox-off');

			return;
		}

		if (event.defaultPrevented || isModifiedClick(event) || !(event.target instanceof Element)) {
			return;
		}

		const prBody = getPrBody();

		if (!prBody || !prBody.contains(event.target)) {
			return;
		}

		const img = event.target.closest('img');

		if (settings.imageLightbox && img && handleImageClick(event, prBody, img)) {
			return;
		}

		const anchor = event.target.closest('a[href]');

		if (settings.linkHandling && anchor && prBody.contains(anchor)) {
			handleLinkClick(event, anchor);
		}
	}, true);

	// 圖片放大關閉時，content.css 的放大鏡游標也跟著拿掉
	function applySettings(next) {
		settings = next;
		document.documentElement.classList.toggle('solo-image-lightbox-off', !settings.imageLightbox);
	}

	globalThis.SoloSettings.load().then(applySettings);
	globalThis.SoloSettings.onChange(applySettings);
})();
