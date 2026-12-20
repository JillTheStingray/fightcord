/**
 * Fightcord combo trials: 3rd Strike moves and the input notation (4.1)
 *
 * Pure data and helpers, no Fightcade needed. Used by trials.js (the trial script in training mode)
 * and trial-community.js (the editor's move picker).
 *
 * Notation is numpad, seen from a player facing right: 2 = down, 6 = forward, 236 = quarter circle
 * forward, [4]6 = charge back then forward. Buttons LP MP HP LK MK HK, P / K = any punch / kick,
 * PP / KK = two at once. Prefixes: cl. / far. (close / far standing), j. (in the air).
 *
 * The move lists are Fightcord's own, written by hand: names and inputs only. Recording a combo in
 * training mode fills in what was really pressed, so a wrong input here is fixed by recording.
 */
'use strict';

// the game's character ids (player base + 0x3C0), as the training mode lists them; 0 and 15 are Gill
const CHARS = { 1: 'Alex', 2: 'Ryu', 3: 'Yun', 4: 'Dudley', 5: 'Necro', 6: 'Hugo', 7: 'Ibuki', 8: 'Elena', 9: 'Oro',
    10: 'Yang', 11: 'Ken', 12: 'Sean', 13: 'Urien', 14: 'Akuma', 16: 'Chun-Li', 17: 'Makoto', 18: 'Q', 19: 'Twelve', 20: 'Remy' };
const ALIASES = { gouki: 'Akuma', chunli: 'Chun-Li', 'chun li': 'Chun-Li', remya: 'Remy', '12': 'Twelve' };

const charName = (x) => {
    if (x == null || x === '') return null;
    if (typeof x === 'number' || /^\d+$/.test(String(x))) return CHARS[Number(x)] || null;
    const s = String(x).trim().toLowerCase();
    if (ALIASES[s]) return ALIASES[s];
    const hit = Object.values(CHARS).find(n => n.toLowerCase() === s || n.toLowerCase().replace(/[^a-z]/g, '') === s.replace(/[^a-z0-9]/g, ''));
    return hit || null;
};
const charId = (x) => { const n = charName(x); if (!n) return null; const k = Object.keys(CHARS).find(i => CHARS[i] === n); return Number(k); };
const chars = () => Object.keys(CHARS).map(Number).sort((a, b) => CHARS[a].localeCompare(CHARS[b])).map(id => ({ id, name: CHARS[id] }));

// every character: [name, notation] (specials: [name, notation, has EX])
const MOVES = {
    Alex: {
        special: [['Flash Chop', '236P', 1], ['Power Bomb', '63214P', 0], ['Spiral DDT', '63214K', 0], ['Air Knee Smash', '623K', 1], ['Air Stampede', '[2]8K', 1], ['Slash Elbow', '[4]6K', 1]],
        super: [['Hyper Bomb', '360P'], ['Boomerang Raid', '236236P'], ['Stun Gun Headbutt', '236236P']]
    },
    Ryu: {
        command: [['Collarbone Breaker', '6MP'], ['Solar Plexus Strike', '6HP']],
        special: [['Hadoken', '236P', 1], ['Shoryuken', '623P', 1], ['Tatsumaki Senpukyaku', '214K', 1], ['Joudan Sokutou Geri', '41236K', 1]],
        super: [['Shinku Hadoken', '236236P'], ['Shin Shoryuken', '236236P'], ['Denjin Hadoken', '236236P']]
    },
    Ken: {
        command: [['Inazuma Kick', '6MK']],
        special: [['Hadoken', '236P', 1], ['Shoryuken', '623P', 1], ['Tatsumaki Senpukyaku', '214K', 1]],
        super: [['Shoryureppa', '236236P'], ['Shinryuken', '236236K'], ['Shippu Jinraikyaku', '236236K']]
    },
    Akuma: {
        command: [['Zugai Hasatsu', '6MP']],
        special: [['Gou Hadoken', '236P', 0], ['Zanku Hadoken', 'j.236P', 0], ['Shakunetsu Hadoken', '63214P', 0], ['Gou Shoryuken', '623P', 0],
            ['Tatsumaki Zankukyaku', '214K', 0], ['Hyakki Shu', '623K', 0], ['Ashura Senku', '623PPP', 0]],
        super: [['Messatsu Gou Shoryu', '236236P'], ['Messatsu Gou Hado', '236236P'], ['Messatsu Gou Rasen', '236236K']],
        other: [['Kongou Kokuretsuzan', '222PPP']]
    },
    'Chun-Li': {
        command: [['Hakkei', '4HP'], ['Tenkukyaku', '6MK']],
        special: [['Kikoken', '41236P', 1], ['Spinning Bird Kick', '[2]8K', 1], ['Hyakuretsukyaku', 'KKK', 1], ['Hazanshu', '236K', 1]],
        super: [['Kikosho', '236236P'], ['Houyoku Sen', '236236K'], ['Tensei Ranka', '236236K']]
    },
    Dudley: {
        special: [['Jet Upper', '623P', 1], ['Machinegun Blow', '236P', 1], ['Cross Counter', '214P', 1], ['Ducking', '236K', 1], ['Short Swing Blow', '214K', 1]],
        super: [['Rocket Upper', '236236P'], ['Rolling Thunder', '236236P'], ['Corkscrew Blow', '236236P']]
    },
    Elena: {
        special: [['Scratch Wheel', '623K', 1], ['Rhino Horn', '236K', 1], ['Mallet Smash', '41236P', 1], ['Spin Scythe', '214K', 1], ['Lynx Tail', '63214K', 1]],
        super: [['Spinning Beat', '236236K'], ['Brave Dance', '236236K'], ['Healing', '236236P']]
    },
    Hugo: {
        special: [['Giant Palm Bomber', '236P', 1], ['Moonsault Press', '360P', 0], ['Meat Squasher', '360K', 0], ['Shootdown Backbreaker', '623K', 1], ['Monster Lariat', '214K', 1]],
        super: [['Gigas Breaker', '720P'], ['Megaton Press', '720K'], ['Hammer Mountain', '236236P']]
    },
    Ibuki: {
        special: [['Kunai', 'j.236P', 1], ['Kubiori', '236P', 1], ['Kazekiri', '623K', 1], ['Tsumuji', '236K', 1], ['Raida', '63214P', 1], ['Hien', '41236K', 1]],
        super: [['Kasumi Suzaku', 'j.236236P'], ['Yoroi Doshi', '236236P'], ['Yami Shigure', '236236P']]
    },
    Makoto: {
        special: [['Hayate', '236P', 1], ['Fukiage', '623P', 1], ['Oroshi', '214P', 1], ['Karakusa', '63214K', 0], ['Tsurugi', 'j.214K', 1]],
        super: [['Seichusen Godanzuki', '236236P'], ['Abare Tosanami', '236236P'], ['Tanden Renki', '236236P']]
    },
    Necro: {
        special: [['Denji Blast', '623P', 1], ['Tornado Hook', '214P', 1], ['Flying Viper', '236P', 1], ['Rising Cobra', '236K', 1], ['Snake Fang', '63214K', 1]],
        super: [['Magnetic Storm', '236236P'], ['Slam Dance', '236236P'], ['Electric Snake', '236236P']]
    },
    Oro: {
        special: [['Nichirin Shou', '[4]6P', 1], ['Oni Yanma', '[2]8P', 1], ['Jinchuu Watari', '41236K', 1], ['Hitobashira Nobori', '[2]8K', 1]],
        super: [['Kishinriki', '360P'], ['Yagyoudama', '236236P'], ['Tengu Stone', '236236P']]
    },
    Q: {
        special: [['Dashing Head Attack', '[4]6P', 1], ['Dashing Leg Attack', '[4]6K', 1], ['High Speed Barrage', '236P', 1], ['Capture and Deadly Blow', '63214P', 1]],
        super: [['Critical Combo Attack', '236236P'], ['Deadly Double Combination', '236236P'], ['Total Destruction', '236236P']]
    },
    Remy: {
        special: [['Light of Virtue (high)', '[4]6P', 1], ['Light of Virtue (low)', '[4]6K', 1], ['Rising Rage Flash', '[2]8K', 1], ['Cold Blue Kick', '214K', 1]],
        super: [['Light of Justice', '236236P'], ['Supreme Rising Rage Flash', '236236K'], ['Blue Nocturne', '236236P']]
    },
    Sean: {
        special: [['Sean Tackle', '63214P', 1], ['Dragon Smash', '623P', 1], ['Tornado', '214K', 1], ['Ryuubi Kyaku', '236K', 1], ['Zenten', '214P', 0]],
        super: [['Hadou Burst', '236236P'], ['Shoryu Cannon', '236236P'], ['Hyper Tornado', '236236P']]
    },
    Twelve: {
        special: [['N.D.L.', '236P', 1], ['A.X.E.', '214P', 1], ['D.R.A.', 'j.236K', 1]],
        super: [['X.N.D.L.', '236236P'], ['X.F.L.A.T.', 'j.236236K'], ['X.C.O.P.Y.', '236236P']]
    },
    Urien: {
        special: [['Chariot Tackle', '[4]6K', 1], ['Violence Knee Drop', '[2]8K', 1], ['Dangerous Headbutt', '[2]8P', 1], ['Metallic Sphere', '236P', 1]],
        super: [['Tyrant Slaughter', '236236P'], ['Temporal Thunder', '236236P'], ['Aegis Reflector', '236236P']]
    },
    Yang: {
        special: [['Tourouzan', '236P', 1], ['Senkyuutai', '214K', 1], ['Byakko Soushouda', '41236P', 1], ['Zenpou Tenshin', '63214K', 0]],
        super: [['Raishin Mahhaken', '236236P'], ['Tenshin Senkyuutai', '236236K'], ['Sei-ei Enbu', '236236P']]
    },
    Yun: {
        special: [['Zesshou Hohou', '236P', 1], ['Tetsuzanko', '214P', 1], ['Nishoukyaku', '623K', 1], ['Kobokushi', '41236P', 1], ['Zenpou Tenshin', '63214K', 0]],
        super: [['You Hou', '236236P'], ['Sourai Rengeki', '236236P'], ['Genei Jin', '236236P']]
    }
};

// what everyone has
const N_ = (s) => s;            // shown through Fightcord's translations (the i18n check finds these)
const SYSTEM = [[N_('Parry'), 'parry'], [N_('Low parry'), 'lparry'], [N_('Dash'), '66'], [N_('Back dash'), '44'], [N_('Super jump'), '28'],
    [N_('Throw'), 'LP+LK'], [N_('Universal overhead'), 'MP+MK'], [N_('Taunt'), 'HP+HK']];
const BUTTONS = ['LP', 'MP', 'HP', 'LK', 'MK', 'HK'];
const STANCES = [['', 'st.'], ['cl.', 'cl.'], ['far.', 'far.'], ['2', 'cr.'], ['j.', 'j.']];
const JOINS = ['link', 'cancel', 'chain', 'super', 'target'];

/* ------------------------------------------------------------------ notation */

const MOTION = /^(\[[1-9]\][1-9]|720|360|236236|214214|41236|63214|623|421|236|214|222|22|66|44|28|[1-9])/;
const BTN = /^(LP\+LK|MP\+MK|HP\+HK|PPP|KKK|PP|KK|LP|MP|HP|LK|MK|HK|P|K)$/;
const WORDS = { parry: 'parry', lparry: 'lparry', lowparry: 'lparry', dash: '66', backdash: '44', superjump: '28' };   // spaces are gone by now

// "cr.MK" / "2MK" / "236HP" / "j.HK" / "[4]6K" / "LP+LK" / "parry" -> { pre, motion, btn } (null if it isn't one)
function parse(n) {
    let s = String(n == null ? '' : n).trim().replace(/\s+/g, '');
    if (!s) return null;
    const w = WORDS[s.toLowerCase()];
    if (w === 'parry' || w === 'lparry') return { pre: '', motion: w, btn: '' };
    if (w) s = w;
    let pre = '';
    const m0 = /^(cl\.|far\.|st\.|cr\.|j\.)/i.exec(s);
    if (m0) { pre = m0[1].toLowerCase(); s = s.slice(m0[0].length); }
    let motion = '';
    if (pre === 'cr.') { motion = '2'; pre = ''; }
    else if (pre === 'st.') pre = '';
    const m = motion ? null : MOTION.exec(s);
    if (m) { motion = m[1]; s = s.slice(m[0].length); }
    if (motion === '5') motion = '';
    if (!s) return (motion === '66' || motion === '44' || motion === '28') && !pre ? { pre: '', motion, btn: '' } : null;
    if (!BTN.test(s.toUpperCase())) return null;
    return { pre, motion, btn: s.toUpperCase() };
}

// back to one spelling: "2MK", "236HP", "j.HK", "cl.HP", "[4]6K", "parry"
function format(p) {
    if (!p) return '';
    if (!p.btn) return p.motion;
    return (p.pre || '') + (p.motion || '') + p.btn;
}
const canon = (n) => format(parse(n));

// for people: "cr.MK", "st.HP", "236 HP", "j.HK"
function label(n) {
    const p = parse(n);
    if (!p) return String(n || '');
    if (p.motion === 'parry') return 'Parry';
    if (p.motion === 'lparry') return 'Low parry';
    if (!p.btn) { const s = SYSTEM.find(x => x[1] === p.motion); return s ? s[0] : p.motion; }
    if (p.btn.includes('+')) { const s = SYSTEM.find(x => x[1] === p.btn); return s ? s[0] : p.btn; }
    if (!p.motion) return /^(PPP|KKK|PP|KK)$/.test(p.btn) ? p.btn : (p.pre || 'st.') + p.btn;
    if (p.motion === '2' && !p.pre) return 'cr.' + p.btn;
    return (p.pre || '') + p.motion + ' ' + p.btn;
}

// what the trial script checks: "motion:buttons:air", e.g. "236:HP:", "2:MK:", ":HK:j", "[4]6:K:", "parry::"
function compile(n) {
    const p = parse(n);
    if (!p) return null;
    return (p.motion || '') + ':' + (p.btn || '') + ':' + (p.pre === 'j.' ? 'j' : p.pre === 'cl.' ? 'c' : '');   // c: close range (the built-in player walks in)
}

/* --------------------------------------------- inputs -> notation (same as the trial script) */

// directions while facing right; the trial script mirrors left/right before it gets here
const isDown = (d) => d === 1 || d === 2 || d === 3;
const isUp = (d) => d === 7 || d === 8 || d === 9;
const isBack = (d) => d === 1 || d === 4 || d === 7;
const isFwd = (d) => d === 3 || d === 6 || d === 9;

// do the digits appear in order among the recent distinct directions?
function seq(dirs, digits) {
    let i = 0;
    for (const d of dirs) { if (d === digits[i]) i++; if (i === digits.length) return true; }
    return false;
}
// a full turn: down, back, up and forward all touched (the start counts once more for the second turn)
function turns(dirs) {
    let n = 0, seen = new Set();
    for (const d of dirs) {
        if (isDown(d)) seen.add('d'); if (isUp(d)) seen.add('u'); if (isBack(d)) seen.add('b'); if (isFwd(d)) seen.add('f');
        if (seen.size === 4) { n++; seen = new Set(); }
    }
    return n;
}

const CHARGE = 40;              // frames a charge must be held
const WINDOW = 18;              // frames a motion stays good

/**
 * hist: the direction changes so far, oldest first: [{ d, f }] (d = numpad facing right, f = frame)
 * now: this frame; btn: what was pressed ("HP", "PP"...)
 * -> the notation the press makes, strongest first: a super motion beats a special beats a normal
 */
// the directions from the window's start on, counting the one already held when it began
function since(hist, now, w) {
    let i = hist.length;
    while (i > 0 && now - hist[i - 1].f <= w) i--;
    return hist.slice(Math.max(0, i - 1)).map(h => h.d);
}

function detect(hist, now, btn) {
    const recent = since(hist, now, WINDOW);
    const long = since(hist, now, WINDOW * 2);
    const cur = hist.length ? hist[hist.length - 1].d : 5;
    const out = (m) => m + btn;
    if (turns(long) >= 2) return out('720');
    if (seq(long, [2, 3, 6, 2, 3, 6])) return out('236236');
    if (seq(long, [2, 1, 4, 2, 1, 4])) return out('214214');
    if (turns(recent) >= 1) return out('360');
    // charge: back (or down) held long enough, then forward (or up) just now
    for (let i = hist.length - 1; i > 0; i--) {
        const h = hist[i];
        if (now - h.f > 10) break;
        // how long back (or down) was held right before, across 1 -> 4 and the like
        const held = (test) => { let j = i; while (j > 0 && test(hist[j - 1].d)) j--; return j < i ? h.f - hist[j].f : 0; };
        if (isFwd(h.d) && held(isBack) >= CHARGE) return out('[4]6');
        if (isUp(h.d) && held(isDown) >= CHARGE) return out('[2]8');
    }
    if (seq(recent, [4, 1, 2, 3, 6])) return out('41236');
    if (seq(recent, [6, 3, 2, 1, 4])) return out('63214');
    if (seq(recent, [6, 2, 3])) return out('623');
    if (seq(recent, [2, 3, 6])) return out('236');
    if (seq(recent, [2, 1, 4])) return out('214');
    if (seq(recent, [4, 2, 1])) return out('421');
    if (cur === 5) return btn;
    return out(String(cur));
}

// does a press (its notation) count for a step? P / K match any punch / kick; "2" takes 1 and 3 too
function matches(step, got) {
    const s = parse(step), g = parse(got);
    if (!s || !g) return false;
    if (s.motion === 'parry' || s.motion === 'lparry') return g.motion === s.motion;
    const btnOk = s.btn === g.btn || (s.btn === 'P' && /^(LP|MP|HP)$/.test(g.btn)) || (s.btn === 'K' && /^(LK|MK|HK)$/.test(g.btn))
        || (s.btn === 'PP' && g.btn === 'PPP') || (s.btn === 'KK' && g.btn === 'KKK');
    if (!btnOk) return false;
    if (s.motion === g.motion && (s.pre === 'j.') === (g.pre === 'j.' || s.pre === 'j.')) return true;
    // in the air any direction goes with a normal; close / far is the game's choice, not an input
    if (s.pre === 'j.' && !s.motion) return !g.motion || g.motion.length === 1;
    if (s.motion === '2') return g.motion === '1' || g.motion === '3';
    if (!s.motion) return false;
    // a bigger motion includes a smaller one: 236236 also did a 236, 41236 a 236
    if (/^(236|214|623)$/.test(s.motion)) return g.motion === s.motion + s.motion || (s.motion === '236' && g.motion === '41236');
    return false;
}

/* ------------------------------------------------------------- names */

function movesOf(ch) {
    const n = charName(ch);
    const m = (n && MOVES[n]) || {};
    return { name: n, command: m.command || [], special: m.special || [], super: m.super || [], other: m.other || [] };
}

// a recorded press -> its move's name ("236HP" for Ryu -> "Hadoken (HP)"); a normal -> "cr.MK".
// sa (1-3): the Super Art picked, which wins when two share an input (Ken's II and III are both 236236K)
function nameFor(ch, n, sa) {
    const p = parse(n);
    if (!p) return String(n || '');
    const m = movesOf(ch);
    const picked = sa >= 1 && sa <= 3 && m.super[sa - 1] ? [m.super[sa - 1]] : [];
    const lists = [picked, m.super, m.special, m.command, m.other];
    for (const list of lists) {
        for (const mv of list) {
            const ex = /^(PP|PPP|KK|KKK)$/.test(p.btn) && /[^PK+][PK]$/.test(mv[1]) && mv[2]
                ? format(Object.assign({}, p, { btn: p.btn[0] })) : n;
            if (!matches(mv[1], ex)) continue;
            const strength = /^(LP|MP|HP|LK|MK|HK)$/.test(p.btn) && /[PK]$/.test(mv[1]) && !/[LMH][PK]$/.test(mv[1]) ? ' (' + p.btn + ')'
                : /^(PP|KK|PPP|KKK)$/.test(p.btn) && /[^PK][PK]$/.test(mv[1]) ? ' (EX)' : '';
            return mv[0] + strength;
        }
    }
    return label(n);
}

/* ------------------------------------------------------------------ input icons */
// Fightcord's own drawn inputs for the editor: arrows and motion arcs (facing right) and button badges, built
// from compass angles here (no picture files). Plain strings: the editor and the tests both use them.
const ANG = { 6: 0, 9: 45, 8: 90, 7: 135, 4: 180, 1: 225, 2: 270, 3: 315 };
const r1 = (x) => Math.round(x * 10) / 10;
const at = (deg, r) => [12 + r * Math.cos(deg * Math.PI / 180), 12 - r * Math.sin(deg * Math.PI / 180)];
const ico = (inner) => `<svg class="tcIco" viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
function arrowHead(tip, dx, dy) {
    const l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, back = 4.6, w = 3.6;
    const bx = tip[0] - ux * back, by = tip[1] - uy * back;
    return `<path class="hd" d="M${r1(tip[0] + ux)} ${r1(tip[1] + uy)}L${r1(bx - uy * w)} ${r1(by + ux * w)}L${r1(bx + uy * w)} ${r1(by - ux * w)}Z"/>`;
}
function arrowIcon(d, hold) {
    const ring = hold ? '<circle class="hold" cx="12" cy="12" r="10.6"/>' : '';
    if (!(d in ANG)) return ico(ring + '<circle class="hd" cx="12" cy="12" r="3"/>');
    const a = ANG[d], from = at(a + 180, 7), to = at(a, 6.4);
    return ico(ring + `<path d="M${r1(from[0])} ${r1(from[1])}L${r1(to[0])} ${r1(to[1])}"/>` + arrowHead(to, to[0] - from[0], to[1] - from[1]));
}
// a stroke through points, scaled to fill the icon box, with an arrowhead on its end
function strokeIcon(pts) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    pts.forEach(q => { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); });
    const k = 15 / Math.max(x1 - x0, y1 - y0, 1), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const fit = pts.map(q => [12 + (q[0] - cx) * k, 12 + (q[1] - cy) * k]), n = fit.length;
    return ico(`<path d="M${fit.map(q => r1(q[0]) + ' ' + r1(q[1])).join('L')}"/>` +
        arrowHead(fit[n - 1], fit[n - 1][0] - fit[n - 2][0], fit[n - 1][1] - fit[n - 2][1]));
}
// an arc when the motion rolls round the stick (236, 41236, 360), else a zig-zag through its directions (623)
function rollIcon(a0, a1) {
    const pts = [], step = a1 > a0 ? 6 : -6;
    for (let a = a0; step > 0 ? a < a1 : a > a1; a += step) pts.push(at(a, 10));
    pts.push(at(a1, 10));
    return strokeIcon(pts);
}
function pathIcon(ds) {
    const angs = [ANG[ds[0]]];
    let rolls = true, sign = 0;
    for (let i = 1; i < ds.length; i++) {
        let dl = ANG[ds[i]] - ANG[ds[i - 1]];
        while (dl > 180) dl -= 360;
        while (dl < -180) dl += 360;
        if (Math.abs(dl) !== 45 || (sign && Math.sign(dl) !== sign)) rolls = false;
        sign = sign || Math.sign(dl);
        angs.push(angs[i - 1] + dl);
    }
    if (rolls) return rollIcon(angs[0], angs[angs.length - 1]);
    // anything else (623 = the "Z"): from neutral through where the stick sits on its 3x3 grid
    const grid = (d) => [((d - 1) % 3) - 1, 1 - Math.floor((d - 1) / 3)];
    return strokeIcon([[0, 0]].concat(ds.map(d => grid(Number(d)))));
}
// a motion ("236", "[4]6", "360", "28") -> its icons
function motionHtml(m) {
    m = String(m || '');
    const ch = /^\[([1-9])\]([1-9])$/.exec(m);
    if (ch) return `<span class="tcMo">${arrowIcon(ch[1], true)}${arrowIcon(ch[2])}</span>`;
    if (m === '360') return `<span class="tcMo">${rollIcon(-60, 270)}</span>`;
    if (m === '720') return `<span class="tcMo">${rollIcon(-60, 270)}${rollIcon(-60, 270)}</span>`;
    const ds = m.split('').filter(d => /[1-9]/.test(d));
    if (!ds.length) return '';
    let parts;
    if (ds.length <= 2 || ds.every(d => d === ds[0])) parts = ds.map(d => arrowIcon(d));
    else if (ds.length % 2 === 0 && ds.length >= 6 && m.slice(0, ds.length / 2) === m.slice(ds.length / 2)) parts = [pathIcon(ds.slice(0, ds.length / 2)), pathIcon(ds.slice(ds.length / 2))];
    else parts = [pathIcon(ds)];
    return `<span class="tcMo">${parts.join('')}</span>`;
}
// buttons -> coloured badges (light / medium / heavy; P, K = any punch / kick)
function buttonsHtml(b) {
    if (!b) return '';
    return String(b).split('+').map(x => {
        const k = /^[LMH][PK]$/.test(x) ? x[0].toLowerCase() : (/^(PPP|KKK|PP|KK)$/.test(x) ? 'ex' : 'any');
        return `<b class="tcBt ${k}">${x.replace(/[^A-Z]/g, '')}</b>`;
    }).join('<i class="tcPl">+</i>');
}
// a whole press ("2MK", "236HP", "[4]6P", "j.HK", "parry") -> icons; a stance word stays as text
function inputHtml(n) {
    const p = parse(n);
    if (!p) return `<span class="tcIn">${String(n || '').replace(/[^\w.+\[\] ]/g, '')}</span>`;
    if (p.motion === 'parry') return `<span class="tcIn">${motionHtml('6')}</span>`;
    if (p.motion === 'lparry') return `<span class="tcIn">${motionHtml('2')}</span>`;
    const crouch = p.motion === '2' && !p.pre && p.btn && !p.btn.includes('+');
    const pre = crouch ? 'cr.' : (p.pre || '');
    return `<span class="tcIn">${pre ? `<span class="tcPre">${pre}</span>` : ''}${crouch ? '' : motionHtml(p.motion)}${buttonsHtml(p.btn)}</span>`;
}

module.exports = { id: 'trial-moves', name: 'Combo trial moves', start() {}, since, CHARS, MOVES, SYSTEM, BUTTONS, STANCES, JOINS, CHARGE, WINDOW, charName, charId, chars, parse, format, canon, label, compile,
    detect, matches, seq, turns, movesOf, nameFor, inputHtml, motionHtml, buttonsHtml };
