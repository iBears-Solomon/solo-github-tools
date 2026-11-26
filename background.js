// ClickUp 回應帶 CSP frame-ancestors，禁止被其他網站嵌入。
// 只有由本插件頁面（側邊欄）發起的 ClickUp 子框架，以及它在框架內自行換頁時，才移除 CSP 與 X-Frame-Options。
const RULE_ID = 1;
const SELF_NAVIGATION_RULE_ID = 2;

async function setup() {
	await chrome.declarativeNetRequest.updateDynamicRules({
		removeRuleIds: [RULE_ID, SELF_NAVIGATION_RULE_ID],
		addRules: [
			{
				id: RULE_ID,
				priority: 1,
				action: {
					type: 'modifyHeaders',
					responseHeaders: [
						{ header: 'content-security-policy', operation: 'remove' },
						{ header: 'x-frame-options', operation: 'remove' },
					],
				},
				condition: {
					requestDomains: ['app.clickup.com'],
					initiatorDomains: [chrome.runtime.id],
					resourceTypes: ['sub_frame'],
				},
			},
			// 已嵌入的 ClickUp 在框架內自行換頁（例如轉到 /login），發起者變成 app.clickup.com。
			// 其他網站第一次嵌入 ClickUp 仍會被 frame-ancestors 擋下，不會走到這一步。
			{
				id: SELF_NAVIGATION_RULE_ID,
				priority: 1,
				action: {
					type: 'modifyHeaders',
					responseHeaders: [
						{ header: 'content-security-policy', operation: 'remove' },
						{ header: 'x-frame-options', operation: 'remove' },
					],
				},
				condition: {
					requestDomains: ['app.clickup.com'],
					initiatorDomains: ['app.clickup.com'],
					resourceTypes: ['sub_frame'],
				},
			},
		],
	});
	// 側邊欄只在點過 ClickUp 連結的分頁啟用，其他分頁不顯示
	await chrome.sidePanel.setOptions({ enabled: false });
}

chrome.runtime.onInstalled.addListener(setup);
chrome.runtime.onStartup.addListener(setup);

// content.js 點 ClickUp 連結時送來；sidePanel.open 必須在使用者操作的同一輪呼叫，前面不能 await
chrome.runtime.onMessage.addListener((message, sender) => {
	if (message?.type !== 'open-side-panel' || !sender.tab) {
		return;
	}

	const query = new URLSearchParams({ url: message.url, title: message.title || '' });

	chrome.sidePanel.setOptions({ tabId: sender.tab.id, path: `sidepanel.html?${query}`, enabled: true });
	chrome.sidePanel.open({ tabId: sender.tab.id });
});
