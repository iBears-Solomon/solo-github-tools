// 功能開關：content script 與右上角設定彈窗共用，存在 chrome.storage.sync
globalThis.SoloSettings = {
	DEFAULTS: {
		// PR 說明圖片以 GLightbox 在頁內放大
		imageLightbox: true,
		// PR 說明連結：ClickUp 開在側邊欄、其他連結另開分頁
		linkHandling: true,
	},

	async load() {
		return chrome.storage.sync.get(this.DEFAULTS);
	},

	save(changes) {
		return chrome.storage.sync.set(changes);
	},

	// 設定變更時呼叫 callback(最新的完整設定)
	onChange(callback) {
		chrome.storage.onChanged.addListener(async (_changes, area) => {
			if (area === 'sync') {
				callback(await this.load());
			}
		});
	},
};
