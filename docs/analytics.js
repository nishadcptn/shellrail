// Counts visits and a few clicks, and records how the page is used, with PostHog: no cookies, and off when the browser asks not to be tracked.
// It runs only on the real website. Add ?analytics=test elsewhere to try it; those events are marked "test".
const KEY = 'phc_AowJoM5EgioT7iw9oCc67eqvtepz2ppcyeHkQQB8FyQ4', HOST = 'https://us.i.posthog.com', ASSETS = 'https://us-assets.i.posthog.com';
const test = new URLSearchParams(location.search).get('analytics') === 'test', on = location.hostname === 'nishadcptn.github.io' || test;

if (on) {
    // Calls wait in this list until PostHog has loaded, which then takes it over.
    const queue = window.posthog = []; queue._i = [[KEY, {
        api_host: HOST, ui_host: 'https://us.posthog.com', persistence: 'memory', person_profiles: 'identified_only', respect_dnt: true,
        autocapture: false, capture_pageview: true, capture_pageleave: true, capture_performance: false, capture_heatmaps: false, capture_dead_clicks: false,
        disable_session_recording: false, session_recording: {maskAllInputs: true}, disable_surveys: true, advanced_disable_feature_flags: true,
    }]]; queue.people = []; queue.__SV = 1; if (test) queue.push(['register', {test: true}]);
    const s = document.createElement('script'); s.async = true; s.crossOrigin = 'anonymous'; s.src = `${ASSETS}/static/array.js`; document.head.append(s);
}
/** Blocked or failed analytics must never break the page. */
export function track(event, properties = {}) { if (!on) return; try { if (Array.isArray(window.posthog)) window.posthog.push(['capture', event, properties]); else window.posthog?.capture(event, properties); } catch { /* not important */ } }

document.addEventListener('click', e => { const a = e.target.closest('a[href^="https://github.com/nishadcptn"]'); if (a) track('github_opened', {link: a.textContent.trim()}); });
