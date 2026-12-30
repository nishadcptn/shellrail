// Between Meet's pages and Shellrail on this computer. The connection is only open during a call.
const HOST = 'space.shellrail.meet', tabs = new Map(); let host = null, tried = 0;
const send = m => { try { host?.postMessage(m); } catch { host = null; } };
function open() {
    if (host || Date.now() - tried < 5000) return; tried = Date.now(); host = chrome.runtime.connectNative(HOST);
    host.onDisconnect.addListener(() => { void chrome.runtime.lastError; host = null; }); // Shellrail is off or gone
    host.onMessage.addListener(m => { const t = tabs.get(m?.id); if (!t) return; if (m.press === 'show') show(m.id); else t.port.postMessage({press: m.press, to: m.to}); });
}
function sync() { const list = [...tabs].filter(([, t]) => t.state.joined).map(([id, t]) => ({id, ...t.state})); if (list.length) { open(); send({meetings: list}); } else if (host) { send({meetings: []}); host.disconnect(); host = null; tried = 0; } }
async function show(id) { try { await chrome.tabs.update(id, {active: true}); send({show: tabs.get(id)?.state.page ?? ''}); } catch { /* closed */ } }
chrome.runtime.onConnect.addListener(port => {
    const id = port.sender?.tab?.id; if (id === undefined || port.sender.frameId !== 0) return; const mine = {port, state: {joined: false}}; tabs.set(id, mine);
    port.onMessage.addListener(m => { if (m.stuck) { show(id); return; } mine.state = m; sync(); }); port.onDisconnect.addListener(() => { if (tabs.get(id) === mine) { tabs.delete(id); sync(); } });
});
chrome.runtime.onInstalled.addListener(({reason}) => { if (reason === 'install') chrome.runtime.sendNativeMessage(HOST, {hello: true}, () => void chrome.runtime.lastError); });
