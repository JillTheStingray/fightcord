'use strict';
/* Did anything readable reach the relay? Searching the base64 text itself for a short word gives false alarms
 * ("Bob" turns up in random base64 about once in 116 runs), so: every content must be nothing but base64
 * (plain text or JSON isn't), and the words must not be in the bytes it decodes to, nor in the tags.
 * Only a delete request (kind 5) may be empty: it just names the event to drop, in its tags. */
const B64 = /^(?:[A-Za-z0-9+/]{4})+(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
function leak(events, words) {
    for (const ev of events) {
        if (!B64.test(ev.content) && !(ev.kind === 5 && ev.content === '')) return 'not sealed: ' + String(ev.content).slice(0, 80);
        const raw = Buffer.from(ev.content, 'base64').toString('latin1').toLowerCase(), tags = JSON.stringify(ev.tags).toLowerCase();
        for (const w of words) if (raw.includes(w.toLowerCase()) || tags.includes(w.toLowerCase())) return w + ' in kind ' + ev.kind;
    }
    return '';
}
module.exports = { leak };
