// On Google Meet's page: says how the buttons stand, and presses one when the bar asks. Reads nothing else.
(() => {
    const icon = (b, names) => [...b.querySelectorAll('i')].some(i => names.includes(i.textContent.trim()));
    // Meet's own names for its buttons first. If those change: the icon, which is the same in every language.
    const KINDS = {mic: ['hw0c9', ['mic', 'mic_off', 'mic_none']], cam: ['psRWwc', ['videocam', 'videocam_off']], hand: ['FpSaz', ['back_hand', 'front_hand']], leave: ['CQylAd', ['call_end']]};
    const find = kind => { const [name, icons] = KINDS[kind], all = [...document.querySelectorAll(`button[jsname="${name}"]`)]; return all.find(b => kind !== 'mic' && kind !== 'cam' || b.dataset.isMuted !== undefined) ?? [...document.querySelectorAll('button')].find(b => icon(b, icons) && (kind === 'hand' ? b.ariaPressed !== null : kind === 'leave' || b.dataset.isMuted !== undefined)) ?? null; };
    const on = {mic: b => b.dataset.isMuted === 'false', cam: b => b.dataset.isMuted === 'false', hand: b => b.ariaPressed === 'true'};
    let port = null, since = 0, last = '', timer = 0, over = false;
    const name = () => (document.querySelector('[data-meeting-title]')?.dataset.meetingTitle || document.title.replace(/^Meet\s*[-–—:]\s*/, '')).trim().slice(0, 120);
    function state() {
        if (!find('leave')) { since = 0; return {joined: false}; } since ||= Date.now(); const s = {joined: true, since, title: name(), page: document.title.slice(0, 200)};
        for (const k of ['mic', 'cam', 'hand']) { const b = find(k); s[k] = b ? on[k](b) : null; } return s;
    }
    function tell(always) { clearTimeout(timer); timer = 0; always = always === true; const s = JSON.stringify(state()); if ((always || s !== last) && port) { last = s; try { port.postMessage(JSON.parse(s)); } catch { /* reconnects */ } } }
    /** Timers are slow in a tab that isn't on screen, so what a press or Meet itself changes is told at once. */
    const soon = l => { if (l?.some(r => r.type === 'attributes')) tell(); else timer ||= setTimeout(tell, 150); };
    /** `to` is what it should become, so pressing twice by accident can't turn the microphone back on. */
    function press({press: kind, to}) {
        const b = KINDS[kind] ? find(kind) : null; if (b && (kind === 'leave' || on[kind](b) !== to)) b.click();
        setTimeout(() => { const n = KINDS[kind] ? find(kind) : null, done = kind === 'leave' ? !n : !!n && on[kind](n) === to; tell(true); if (!done) port?.postMessage({stuck: true}); }, 1500);
    }
    function connect() {
        if (over) return; try { port = chrome.runtime.connect({name: 'meet'}); } catch { over = true; watch.disconnect(); clearInterval(beat); return; } // the add-on was removed or updated
        port.onMessage.addListener(press); port.onDisconnect.addListener(() => { port = null; setTimeout(connect, 1000); }); tell(true);
    }
    const watch = new MutationObserver(soon), beat = setInterval(() => tell(true), 20000);
    watch.observe(document, {subtree: true, childList: true, attributes: true, attributeFilter: ['data-is-muted', 'aria-pressed', 'jsname']}); addEventListener('pagehide', () => { try { port?.postMessage({joined: false}); } catch { /* gone */ } }); addEventListener('pageshow', e => { if (e.persisted) tell(true); }); connect();
})();
