// 右上角設定彈窗：每個開關對應 SoloSettings.DEFAULTS 的一個鍵
(async () => {
	const settings = await globalThis.SoloSettings.load();

	for (const key of Object.keys(globalThis.SoloSettings.DEFAULTS)) {
		const input = document.getElementById(key);

		input.checked = settings[key];
		input.addEventListener('change', () => globalThis.SoloSettings.save({ [key]: input.checked }));
	}
})();
