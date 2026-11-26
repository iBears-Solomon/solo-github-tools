// 側邊欄頁：上方工具列＋嵌入目標網址，只允許白名單網域
const ALLOWED_HOSTS = new Set(['app.clickup.com']);

const target = new URLSearchParams(location.search).get('url');
const title = new URLSearchParams(location.search).get('title');
let url = null;

try {
	url = new URL(target);
} catch {}

if (url && url.protocol === 'https:' && ALLOWED_HOSTS.has(url.hostname)) {
	const toolbar = document.createElement('div');
	const titleElement = document.createElement('div');
	const openButton = document.createElement('button');
	const frame = document.createElement('iframe');

	toolbar.className = 'toolbar';
	titleElement.className = 'title';
	titleElement.textContent = title || url.href;
	titleElement.title = url.href;
	openButton.type = 'button';
	openButton.textContent = '在新分頁開啟';
	openButton.addEventListener('click', () => chrome.tabs.create({ url: url.href }));
	toolbar.append(titleElement, openButton);

	frame.src = url.href;
	frame.allow = 'clipboard-read; clipboard-write; fullscreen';
	document.body.append(toolbar, frame);
} else {
	const message = document.createElement('p');

	message.textContent = '不支援在側邊欄開啟這個網址。';
	document.body.append(message);
}
