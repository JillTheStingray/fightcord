/**
 * Fightcord matchup trials (3.16 prototype)
 *
 * Practice a matchup offline: Fightcade's own training mode with a dummy that plays the opponent's
 * character and does one thing on repeat, and a count of whether you dealt with it. First trial: parry
 * Chun-Li's cr.MK.
 *
 * How: Fightcade's training mode (fcade://training/<emu>/<rom>) runs the FBNeo training script, which runs
 * any game addon listed in games/<game>/addon/addons.lua. Fightcord puts its trial there
 * (fightcord-trial.lua, below) and a request file next to it; the trial reads the request once and
 * deletes it, so opening training mode normally afterwards is untouched. It writes its progress to
 * fightcord-trial.out, which Fightcord reads while the emulator is open. The game itself is never
 * changed: the trial only presses the dummy's buttons and reads the game's memory, like the training
 * script does.
 */
'use strict';

const fs = require('fs');
const path = require('path');

let fc = null;
let store = null, cfg = null;
const T = (s, v) => fc.t(s, v);

// rom: the games it runs in; char: the dummy's character id in the game (3rd Strike: 16 = Chun-Li)
const TRIALS = [
    { id: '3s-chun-crmk', game: 'sfiii3', rom: /^sfiii3/i, opp: 'Chun-Li', char: 16, goal: 5,
        title: 'Parry Chun-Li’s cr.MK', hint: 'She pokes with cr.MK at random moments: tap down to parry it',
        luaTitle: "Parry Chun-Li's cr.MK", luaHint: 'She pokes with cr.MK: tap down to parry it' }
];

const LUA = String.raw`-- Fightcord matchup trial (3rd Strike). Written here by Fightcord, run by Fightcade's training mode as a
-- game addon. It does nothing unless Fightcord asked for a trial: Fightcord writes fightcord-trial.req
-- next to this file, the trial reads it once and deletes it, so the next normal training is untouched.
-- Fightcord reads progress back from fightcord-trial.out. Nothing here is from another script: the
-- memory addresses are the game's own (the same ones Fightcord's goals read).

local DIR = "games/sfiii3/addon/"
local REQ, OUT, LOG = DIR .. "fightcord-trial.req", DIR .. "fightcord-trial.out", DIR .. "fightcord-trial.log"

local function readfile(p) local f = io.open(p, "r") if not f then return nil end local s = f:read("*a") f:close() return s end
local req = readfile(REQ)
if not req then return end
if os and os.remove then os.remove(REQ) end

local cfg = {}
for k, v in string.gmatch(req, "([%w_]+)=([^\r\n]*)") do cfg[k] = v end
local GOAL = tonumber(cfg.goal) or 5
local OPP = tonumber(cfg.char) or 16                 -- the dummy's character (16 = Chun-Li)
local TITLE = cfg.title or "Parry Chun-Li's cr.MK"
local HINT = cfg.hint or "She pokes with cr.MK: tap down to parry it"
local AUTO = cfg.auto or ""                          -- tests only: "hit" / "block" / "parry" plays P1 too ("combo" / "drop" in combo trials)
local MODE = cfg.mode or "parry"                     -- parry (the matchup trial), combo or record (4.1)

local logf = io.open(LOG, "w")
local function log(s) if logf then logf:write(s, "\n") logf:flush() end end
log("trial " .. (cfg.trial or "?") .. " goal " .. GOAL .. " opp " .. OPP .. (AUTO ~= "" and (" auto " .. AUTO) or ""))

-- the game's memory
local BASE = { 0x02068C6C, 0x02069104 }
local SEL_STATE = { 0x0201553D, 0x02015545 }
local SEL_ID = { 0x02011387, 0x02011388 }
local SA_SEL = 0x0201138B                            -- P1's Super Art (0-2)
local rb, rw = memory.readbyte, memory.readword
local function inMatch() return (rb(0x020154C6) == 0xFF or rb(0x020154C8) == 0xFF) and rb(0x020154A7) == 0x02 end
local function posx(i) return memory.readwordsigned(BASE[i] + 0x64) end
local function charOf(i) return rw(BASE[i] + 0x3C0) end
local function marker(i) return rw(BASE[i] + 0x32E) end
local function hits(i) return rw(BASE[i] + 0x33E) end

-- results
local st = { streak = 0, best = 0, parried = 0, blocked = 0, hit = 0, tries = 0, passed = false }
local function save(status)
    local f = io.open(OUT, "w")
    if not f then return end
    f:write("trial=", cfg.trial or "", "\nstatus=", status, "\ngoal=", GOAL, "\nstreak=", st.streak, "\nbest=", st.best,
        "\nparried=", st.parried, "\nblocked=", st.blocked, "\nhit=", st.hit, "\ntries=", st.tries, "\npassed=", st.passed and 1 or 0,
        "\nframe=", emu.framecount(), "\n")
    f:close()
end
save("started")

-- this frame's inputs for the dummy (and, in tests, for P1)
local pad = {}
local function press(k) pad[k] = true end

-- character select: P1 picks as usual; the dummy joins, picks anyone, and becomes the trial's character
local sel = { last1 = -1, last2 = -1, chosenAt = nil, wrote = false }
local function selectStep(f)
    local s1, s2 = rb(SEL_STATE[1]), rb(SEL_STATE[2])
    if s1 ~= sel.last1 or s2 ~= sel.last2 then log("f" .. f .. " select p1=" .. s1 .. " p2=" .. s2) sel.last1, sel.last2 = s1, s2 end
    local pulse = (f % 20) < 2
    local want1 = tonumber(cfg.p1) or 0
    -- a combo trial names your character: the emulator joins and picks for you (tests do the same)
    if (AUTO ~= "" or want1 > 0) and s1 <= 4 then
        if s1 == 0 then if (f % 60) < 2 then press("P1 Coin") elseif (f % 60) >= 30 and (f % 60) < 32 then press("P1 Start") end
        elseif pulse then press("P1 Weak Punch") end
    end
    -- whoever the cursor picks becomes the trial's character, the same way the dummy is set
    if want1 > 0 and s1 >= 1 and s1 <= 4 then
        if s1 > 2 and not sel.chosen1 then sel.chosen1 = f end
        if sel.chosen1 and not sel.wrote1 and f >= sel.chosen1 + 20 then
            memory.writebyte(SEL_ID[1], want1)
            sel.wrote1 = true
            log("f" .. f .. " you set to " .. want1)
        end
    end
    -- the trial's Super Art, once P1's pick is locked in (the Super Art screen sets it on confirm)
    local sa = tonumber(cfg.sa) or 0
    if want1 > 0 and sa >= 1 and sa <= 3 and sel.wrote1 and s1 >= 5 and not sel.wroteSa then
        memory.writebyte(SA_SEL, sa - 1)
        sel.wroteSa = true
        log("f" .. f .. " super art set to " .. sa)
    end
    if s2 == 0 and s1 > 0 then
        if (f % 60) < 2 then press("P2 Coin") elseif (f % 60) >= 30 and (f % 60) < 32 then press("P2 Start") end
    elseif s2 >= 1 and s2 <= 4 then
        if s2 > 2 and not sel.chosenAt then sel.chosenAt = f end
        if sel.chosenAt and not sel.wrote and f >= sel.chosenAt + 20 then
            memory.writebyte(SEL_ID[2], OPP)
            sel.wrote = true
            log("f" .. f .. " dummy set to " .. OPP)
        end
        if pulse and (s2 <= 2 or sel.wrote) then press("P2 Weak Punch") end
    end
end

-- the dummy: walk to poke range, wait a random moment, cr.MK, then see what happened
math.randomseed(os and os.time and os.time() or 1)
local d = { phase = "approach", t = 0, wait = 0, range = 0, attackAt = 0, m0 = 0, h0 = 0, outcome = nil }
local function newRange() d.range = math.random(78, 100) end
newRange()
local function forward(dir) return dir and "P2 Left" or "P2 Right" end

local function dummyStep(f)
    local x1, x2 = posx(1), posx(2)
    local p1Left = x1 < x2
    local dist = math.abs(x2 - x1)
    d.t = d.t + 1
    if d.phase == "approach" then
        if dist > d.range then press(forward(p1Left))
        elseif dist < d.range - 30 then press(p1Left and "P2 Right" or "P2 Left")
        else d.phase, d.t, d.wait = "wait", 0, math.random(6, 45) end
        if d.t > 240 then d.phase, d.t, d.wait = "wait", 0, 4 end   -- can't reach: poke anyway
    elseif d.phase == "wait" then
        if d.t >= d.wait then
            d.phase, d.t, d.attackAt = "attack", 0, f
            d.m0, d.h0, d.outcome = marker(1), hits(1), nil
        end
    elseif d.phase == "attack" then
        press("P2 Down")
        if d.t <= 3 then press("P2 Medium Kick") end
        if d.t >= 6 then d.phase, d.t = "watch", 0 end
    elseif d.phase == "watch" then
        if d.t >= 34 then
            local o = d.outcome
            if o then
                st.tries = st.tries + 1
                if o == "parry" then
                    st.parried, st.streak = st.parried + 1, st.streak + 1
                    if st.streak > st.best then st.best = st.streak end
                    if st.streak >= GOAL and not st.passed then st.passed = true log("f" .. f .. " passed") end
                elseif o == "block" then st.blocked, st.streak = st.blocked + 1, 0
                else st.hit, st.streak = st.hit + 1, 0 end
                log("f" .. f .. " " .. o .. " dist " .. dist .. " streak " .. st.streak)
                save(st.passed and "passed" or "running")
            else
                d.range = math.max(60, d.range - 8)              -- whiffed: step in a little next time
                log("f" .. f .. " whiff dist " .. dist)
            end
            newRange()
            if not o then d.range = math.max(60, d.range - 10) end
            d.phase, d.t = "approach", 0
        end
    end
    -- what P1's side shows after the poke: a parry (0xFFF1), a block (any other mark), or a hit taken
    if (d.phase == "attack" or d.phase == "watch") and not d.outcome then
        local m, h = marker(1), hits(1)
        if h ~= d.h0 then d.outcome = "hit"
        elseif d.m0 == 0 and m ~= 0 then d.outcome = (m == 0xFFF1) and "parry" or "block" end
    end
end

-- tests: P1 does the same thing every time
local function autoStep()
    if AUTO == "" then return end
    if d.phase == "attack" or (d.phase == "watch" and d.t < 10) then
        local since = (d.phase == "attack") and d.t or (d.t + 7)
        if AUTO == "block" then press("P1 Down") press(posx(1) < posx(2) and "P1 Left" or "P1 Right")
        elseif AUTO == "parry" and since == 1 then press("P1 Down") end
    end
end

local function parryFrame()
    pad = {}
    local f = emu.framecount()
    if inMatch() then
        if charOf(2) == OPP then dummyStep(f) autoStep() end
    else
        selectStep(f)
        if d.phase ~= "approach" then d.phase, d.t = "approach", 0 end
    end
    if next(pad) then joypad.set(pad) end
end

local shotDone = false
-- a dark panel under the timer, each line centred (the game's picture is 384 wide; gui.text is 4 px a letter)
local GOLD, WHITE, GREEN, RED = 0xFFD24AFF, 0xFFFFFFFF, 0x5BE37DFF, 0xFF6A6AFF
local function panel(lines)
    local w = 0
    for _, l in ipairs(lines) do if #l[1] > w then w = #l[1] end end
    local half = w * 2 + 8
    gui.box(192 - half, 40, 192 + half, 44 + #lines * 10, 0x000000B0, 0x00000000)
    for i, l in ipairs(lines) do gui.text(192 - #l[1] * 2, 34 + i * 10, l[1], l[2], 0x000000FF) end
end
local function parryDraw()
    local head = { "FIGHTCORD TRIAL: " .. TITLE, GOLD }
    if not inMatch() then
        panel({ head, { "Pick your character. The dummy picks itself.", WHITE } })
    elseif charOf(2) ~= OPP then
        panel({ head, { "P2 isn't the trial's character: go back to character select", RED } })
    else
        local lines = { head, { HINT, WHITE },
            { "In a row " .. st.streak .. "/" .. GOAL .. "    best " .. st.best .. "    parried " .. st.parried .. "  blocked " .. st.blocked .. "  hit " .. st.hit, st.passed and GREEN or WHITE } }
        if st.passed then lines[#lines + 1] = { "Trial cleared! Keep going, or close the emulator.", GREEN } end
        panel(lines)
    end
    -- tests only: a picture of the screen once a few pokes have gone by
    if cfg.shot and st.tries == 6 and not shotDone and gd and gui.gdscreenshot then
        shotDone = true
        local ok, err = pcall(function() gd.createFromGdStr(gui.gdscreenshot()):png(cfg.shot) end)
        log("shot " .. tostring(ok) .. " " .. tostring(err))
    end
end

-- ================================================================ combo trials (Fightcord 4.1)
-- mode=combo: Fightcord sends the steps ("motion:buttons:air", e.g. 236:HP:), and each is checked here
-- against what P1 presses, the move that comes out and the combo counter. mode=record: P1 does a combo
-- and its steps are written down for Fightcord's editor. Nothing jumps back after an attempt (no save
-- states): you walk back, the dummy walks back to its spot, the meter comes from the training script's
-- own refill. The only memory writes pick the characters on the select screen.
local function split(s, sep)
    local t = {}
    for part in string.gmatch((s or "") .. sep, "(.-)" .. sep) do t[#t + 1] = part end
    if #t == 1 and t[1] == "" then return {} end
    return t
end
local STEPS, NAMES, ANIMS, JOINS = {}, split(cfg.names, ";"), split(cfg.anims, ";"), split(cfg.joins, ";")
for i, s in ipairs(split(cfg.steps, ";")) do
    local p = split(s, ":")
    STEPS[i] = { motion = p[1] or "", btn = p[2] or "", air = (p[3] == "j"), close = (p[3] == "c") }
end
-- how close the built-in player walks before it starts: close-range steps, light attacks and links
-- need it near, or a later step whiffs after the pushback of the earlier hits
local NEAR = 70
for i, s in ipairs(STEPS) do
    if s.close or s.btn == "LP" or s.btn == "LK" or (i > 1 and split(cfg.joins or "", ";")[i] == "link") then NEAR = 48 end
end
local P1 = tonumber(cfg.p1) or 0
local P1NAME = cfg.p1name or "your character"
local STANCE, POS, METER = cfg.stance or "stand", cfg.pos or "mid", cfg.meter or "none"
local P1COMBO = 0x020696C5
local function posy(i) return memory.readwordsigned(BASE[i] + 0x68) end
local function animOf(i) return string.format("%04x", rw(BASE[i] + 0x202)) end
local function attacking(i) return rb(BASE[i] + 0x428) > 0 end
-- free to act again: not attacking, the busy flag clear and inputs accepted (as Grouflon's training script reads it)
local function canAct(i) return not attacking(i) and (rw(BASE[i] + 0x3D1) % 256) == 0 and rw(BASE[i] + 0x46C) > 0 end

-- inputs -> notation: the same rules as Fightcord's trial-moves.js detect()
local BTN = { LP = "Weak Punch", MP = "Medium Punch", HP = "Strong Punch", LK = "Weak Kick", MK = "Medium Kick", HK = "Strong Kick" }
local ORDER = { "LP", "MP", "HP", "LK", "MK", "HK" }
local CHARGE, WINDOW = 40, 18
local function isDown(d) return d == 1 or d == 2 or d == 3 end
local function isUp(d) return d == 7 or d == 8 or d == 9 end
local function isBack(d) return d == 1 or d == 4 or d == 7 end
local function isFwd(d) return d == 3 or d == 6 or d == 9 end

local clock = 0                                       -- our own frame count: a loaded save state turns the emulator's back
local once = {}
local function logOnce(k, msg) if not once[k] then once[k] = true log("c" .. clock .. " " .. (msg or k)) end end
local inp = { hist = {}, was = {}, at = {}, events = {} }
local cs = { phase = "ready", idx = 1, at = 0, last = 0, h0 = 0, peak = 0, endAt = 0, pend = nil, anim = nil, mark = 0, msg = "", col = 0xFFFFFFFF,
    wrong = nil, early = nil, freeAt = nil, busy = false, dropAt = 0, lateIdx = nil, hitsAtDrop = 0 }
local SHOW = tonumber(cfg.show) or 0                  -- "Show me": play the combo this many times before your turn
local dmo = { left = SHOW, phase = "wait", frames = {}, i = 1, t = 0, dist = tonumber(cfg.ddist) or 0, auto = false, peak = 0 }
for d, bs, n in string.gmatch(cfg.demo or "", "(%d)([a-f]*)%*(%d+)") do
    for _ = 1, math.min(tonumber(n) or 0, 600) do dmo.frames[#dmo.frames + 1] = { d = tonumber(d), b = bs } end
end
dmo.auto = SHOW > 0 and #dmo.frames == 0            -- no recording: the built-in player shows it (timing approximate)
local st2 = { streak = 0, best = 0, runs = 0, clears = 0, passed = false, why = "" }
local rec = { on = false, steps = {}, h0 = 0, last = 0, pend = nil, anim = nil, count = 0, saved = nil, raw = {}, ring = {}, dist = 0 }
local dm = { lastx = nil, still = 0, ready = false }
local au = { i = 0, q = {}, doneAt = 0, h = 0, restAt = 0 }
local need = 0                                        -- hits the combo has to land: one for each attacking step
for _, s in ipairs(STEPS) do if s.btn ~= "" then need = need + 1 end end

local function since(now, w)
    local h, i = inp.hist, #inp.hist + 1
    while i > 1 and now - h[i - 1].f <= w do i = i - 1 end
    local t = {}
    for k = math.max(1, i - 1), #h do t[#t + 1] = h[k].d end
    return t
end
local function seq(dirs, digits)
    local i = 1
    for _, d in ipairs(dirs) do
        if d == digits[i] then i = i + 1 end
        if i > #digits then return true end
    end
    return false
end
local function turns(dirs)
    local n, seen, c = 0, {}, 0
    for _, d in ipairs(dirs) do
        if isDown(d) and not seen.d then seen.d = true c = c + 1 end
        if isUp(d) and not seen.u then seen.u = true c = c + 1 end
        if isBack(d) and not seen.b then seen.b = true c = c + 1 end
        if isFwd(d) and not seen.f then seen.f = true c = c + 1 end
        if c == 4 then n, seen, c = n + 1, {}, 0 end
    end
    return n
end
local function heldBefore(i, test)
    local h, j = inp.hist, i
    while j > 1 and test(h[j - 1].d) do j = j - 1 end
    if j < i then return h[i].f - h[j].f end
    return 0
end
local function detect(now, btn)
    local h = inp.hist
    local recent, long = since(now, WINDOW), since(now, WINDOW * 2)
    local cur = (#h > 0) and h[#h].d or 5
    if turns(long) >= 2 then return "720" .. btn end
    if seq(long, { 2, 3, 6, 2, 3, 6 }) then return "236236" .. btn end
    if seq(long, { 2, 1, 4, 2, 1, 4 }) then return "214214" .. btn end
    if turns(recent) >= 1 then return "360" .. btn end
    for i = #h, 2, -1 do
        if now - h[i].f > 10 then break end
        if isFwd(h[i].d) and heldBefore(i, isBack) >= CHARGE then return "[4]6" .. btn end
        if isUp(h[i].d) and heldBefore(i, isDown) >= CHARGE then return "[2]8" .. btn end
    end
    if seq(recent, { 4, 1, 2, 3, 6 }) then return "41236" .. btn end
    if seq(recent, { 6, 3, 2, 1, 4 }) then return "63214" .. btn end
    if seq(recent, { 6, 2, 3 }) then return "623" .. btn end
    if seq(recent, { 2, 3, 6 }) then return "236" .. btn end
    if seq(recent, { 2, 1, 4 }) then return "214" .. btn end
    if seq(recent, { 4, 2, 1 }) then return "421" .. btn end
    if cur == 5 then return btn end
    return cur .. btn
end

-- does a press count for a step (trial-moves.js matches())
local function btnOk(s, g)
    if s == g then return true end
    if s == "P" and (g == "LP" or g == "MP" or g == "HP") then return true end
    if s == "K" and (g == "LK" or g == "MK" or g == "HK") then return true end
    if s == "PP" and g == "PPP" then return true end
    if s == "KK" and g == "KKK" then return true end
    return false
end
local function stepMatch(s, g)
    if s.motion == "parry" or s.motion == "lparry" then return g.m == s.motion end
    if not btnOk(s.btn, g.b) then return false end
    if s.motion == g.m and (s.air or not g.air) then return true end
    if s.air and s.motion == "" then return g.m == "" or #g.m == 1 end
    if s.motion == "2" then return g.m == "1" or g.m == "3" end
    if s.motion == "" then return false end
    if s.motion == "236" or s.motion == "214" or s.motion == "623" then
        return g.m == s.motion .. s.motion or (s.motion == "236" and g.m == "41236")
    end
    return false
end

-- a press in words, no numbers: qcf+HP, dp+P, [b]f+K, cr.MK, j.HK
local MWORDS = { ["236"] = "qcf", ["214"] = "qcb", ["623"] = "dp", ["421"] = "rdp", ["41236"] = "hcf", ["63214"] = "hcb",
    ["236236"] = "2x qcf", ["214214"] = "2x qcb", ["360"] = "360", ["720"] = "720", ["[4]6"] = "[b]f", ["[2]8"] = "[d]u",
    ["22"] = "d,d", ["222"] = "d,d,d", ["66"] = "dash", ["44"] = "back dash", ["28"] = "super jump", ["parry"] = "parry", ["lparry"] = "low parry",
    ["6"] = "f", ["3"] = "df", ["2"] = "d", ["1"] = "db", ["4"] = "b", ["7"] = "ub", ["8"] = "u", ["9"] = "uf",
    ["2363214"] = "qcf,hcb", ["632"] = "dp", ["412"] = "rdp" }
local function words(m, b, air)
    m, b = m or "", b or ""
    if m == "" then return (air and "j." or "") .. b end
    if m == "2" and b ~= "" and not air then return "cr." .. b end
    local w = MWORDS[m] or m
    return (air and "j." or "") .. w .. (b ~= "" and ("+" .. b) or "")
end
local function stepName(i)
    local n = NAMES[i]
    if n and n ~= "" then return n end
    local s = STEPS[i]
    return s and words(s.motion, s.btn, s.air) or "?"
end

local function saveCombo(status)
    local f = io.open(OUT, "w")
    if not f then return end
    f:write("trial=", cfg.trial or "", "\nmode=", MODE, "\nstatus=", status, "\ngoal=", GOAL, "\nstreak=", st2.streak, "\nbest=", st2.best,
        "\ntries=", st2.runs, "\nclears=", st2.clears, "\npassed=", st2.passed and 1 or 0, "\nwhy=", st2.why, "\np1=", charOf(1), "\n")
    if rec.saved then
        local ns, as = {}, {}
        for i, s in ipairs(rec.saved.steps) do ns[i], as[i] = s.n, s.a end
        f:write("recorded=", rec.count, "\nrsteps=", table.concat(ns, ";"), "\nranims=", table.concat(as, ";"), "\nrhits=", rec.saved.hits,
            "\nrsa=", rb(SA_SEL) + 1, "\nrdemo=", rec.saved.demo or "", "\nrdist=", rec.saved.dist or 0, "\n")
    end
    f:close()
end

local function endAttempt(ok, why)
    st2.runs = st2.runs + 1
    if ok then
        st2.streak, st2.clears = st2.streak + 1, st2.clears + 1
        if st2.streak > st2.best then st2.best = st2.streak end
        if st2.streak >= GOAL and not st2.passed then st2.passed = true end
        cs.msg, cs.col = "Clean! " .. st2.streak .. " in a row", GREEN
    else
        st2.streak, st2.why = 0, why
        cs.msg, cs.col = why, RED
    end
    cs.phase, cs.endAt, cs.pend = "result", clock, nil
    cs.early, cs.wrong, cs.lateIdx, cs.lateAt, cs.zeroAt = nil, nil, nil, nil, nil
    log("c" .. clock .. " " .. (ok and "clean" or why))
    saveCombo(st2.passed and "passed" or "running")
end

local function advance()
    if cs.idx == 1 then
        cs.phase, cs.at, cs.h0, cs.peak, cs.msg = "going", clock, hits(2), 0, ""
        cs.early, cs.wrong, cs.zeroAt = nil, nil, nil
    end
    cs.idx, cs.last = cs.idx + 1, clock
end
local function plural(n) return n == 1 and "1 frame" or (n .. " frames") end
-- why an attempt that dropped failed, said as plainly as we can tell
local function dropWhy()
    local k = cs.idx - 1
    if cs.early and cs.freeAt and (cs.early.i == cs.idx or cs.early.i == k) then
        k = cs.early.i
        return "Step " .. k .. " (" .. stepName(k) .. ") was " .. plural(math.max(1, cs.freeAt - cs.early.f)) .. " early: you were still recovering"
    end
    if cs.wrong and cs.wrong.i == cs.idx and cs.idx <= #STEPS then
        return "Step " .. cs.idx .. ": you did " .. cs.wrong.w .. ", the trial wants " .. stepName(cs.idx)
    end
    if cs.lateIdx then return "Step " .. cs.lateIdx .. " (" .. stepName(cs.lateIdx) .. ") came after the dummy had recovered, and missed" end
    if cs.idx > #STEPS then return "The last hit didn't connect" end
    return "Dropped after step " .. k .. ": " .. stepName(k)
end

local function onEvent(e)
    if AUTO ~= "" then log("c" .. clock .. " press " .. e.n .. " anim " .. animOf(1) .. " combo " .. rb(P1COMBO)) end
    if MODE == "record" then
        rec.pend = e
        if e.b == "" and rec.on and (e.m == "66" or e.m == "44" or e.m == "28") then rec.steps[#rec.steps + 1] = { n = e.n, a = "" } end
        return
    end
    if cs.phase ~= "ready" and cs.phase ~= "going" and cs.phase ~= "judge" then return end
    local s = STEPS[cs.idx]
    if not s then return end
    if not stepMatch(s, e) then
        -- the right kind of press with the wrong input: said in the fail message ("you did qcb+HP")
        if cs.phase ~= "ready" and e.b ~= "" and s.btn ~= "" then cs.wrong = { i = cs.idx, w = words(e.m, e.b, e.air) } end
        return
    end
    if cs.phase == "judge" then cs.lateIdx, cs.lateAt = cs.idx, clock cs.idx = cs.idx + 1 return end   -- pressed after the dummy recovered
    -- a link pressed while still recovering from the last move gets eaten by the game: remember when, to say how early
    if cs.idx > 1 and JOINS[cs.idx] == "link" then
        if not canAct(1) then cs.early, cs.freeAt, cs.busy = { i = cs.idx, f = clock }, nil, true
        elseif cs.early and cs.early.i == cs.idx then cs.early = nil end
    end
    if s.btn ~= "" and ANIMS[cs.idx] and ANIMS[cs.idx] ~= "" then cs.pend = { idx = cs.idx, f = clock } return end   -- checked against the move that comes out
    advance()
end

local function addEvent(m, b, air)
    local e = { f = clock, m = m, b = b, air = air and true or false }
    e.n = ((e.air and b ~= "") and "j." or "") .. m .. b
    inp.events[#inp.events + 1] = e
    if #inp.events > 12 then table.remove(inp.events, 1) end
    onEvent(e)
end

local function readInputs()
    local j = joypad.get() or {}
    for k, v in pairs(pad) do if string.sub(k, 1, 2) == "P1" then j[k] = v end end      -- tests: what this script pressed for P1
    local fwd, back = j["P1 Right"], j["P1 Left"]
    if posx(1) > posx(2) then fwd, back = back, fwd end
    local d = j["P1 Up"] and 8 or (j["P1 Down"] and 2 or 5)
    if fwd then d = d + 1 elseif back then d = d - 1 end
    local h = inp.hist
    if #h == 0 or h[#h].d ~= d then
        h[#h + 1] = { d = d, f = clock }
        if #h > 40 then table.remove(h, 1) end
        local n = #h
        -- dashes and super jumps are steps with no button
        if n >= 3 and h[n - 1].d == 5 and clock - h[n - 2].f <= 12 and ((d == 6 and h[n - 2].d == 6) or (d == 4 and h[n - 2].d == 4)) then addEvent(d == 6 and "66" or "44", "", false)
        elseif n >= 2 and isUp(d) and isDown(h[n - 1].d) and clock - h[n - 1].f <= 10 then addEvent("28", "", false) end
    end
    local new, any, held = {}, false, ""
    for i, b in ipairs(ORDER) do
        local down = j["P1 " .. BTN[b]] and true or false
        if down and not inp.was[b] then new[b], any, inp.at[b] = true, true, clock end
        if down then held = held .. string.sub("abcdef", i, i) end
        inp.was[b] = down
    end
    -- record mode keeps every frame's input (facing right), so "Show me" can replay the combo exactly
    if MODE == "record" then
        local f = { k = d .. held, x = math.abs(posx(2) - posx(1)) }
        rec.ring[#rec.ring + 1] = f
        if #rec.ring > 24 then table.remove(rec.ring, 1) end
        if rec.on and #rec.raw < 900 then rec.raw[#rec.raw + 1] = f end
    end
    if not any then return end
    local p, k, last = 0, 0, nil
    for _, b in ipairs(ORDER) do
        if inp.at[b] and clock - inp.at[b] <= 2 then if string.sub(b, 2) == "P" then p = p + 1 else k = k + 1 end end
        if new[b] then last = b end
    end
    local btn = last
    if p >= 3 then btn = "PPP" elseif k >= 3 then btn = "KKK" elseif p == 2 and k == 0 then btn = "PP" elseif k == 2 and p == 0 then btn = "KK"
    elseif p == 1 and k == 1 then
        for _, s in ipairs({ "L", "M", "H" }) do
            if inp.at[s .. "P"] and inp.at[s .. "K"] and clock - inp.at[s .. "P"] <= 2 and clock - inp.at[s .. "K"] <= 2 then btn = s .. "P+" .. s .. "K" end
        end
    end
    local n = detect(clock, btn)
    addEvent(string.sub(n, 1, #n - #btn), btn, posy(1) > 0)
end

-- a parry is a step too (P1's side shows 0xFFF1, as in the parry trial); holding down makes it a low parry
local function parryWatch()
    local m = marker(1)
    if m == 0xFFF1 and cs.mark ~= 0xFFF1 then
        local h = inp.hist
        addEvent(isDown((#h > 0) and h[#h].d or 5) and "lparry" or "parry", "", false)
    end
    cs.mark = m
end

-- a full-meter trial keeps your Super Art stocks full between attempts. 3rd Strike keeps the meter as a gauge
-- plus a stock count (stored twice) and only redraws it when its update flag is set; the training script's
-- own one-byte helper used a maximum read before character select, which glitched the bar
local M_GAUGE, M_STOCK, M_STOCK2, M_MAXGAUGE, M_MAXSTOCK, M_UPDATE, M_FREEZE = 0x020695B5, 0x020695BF, 0x020286AB, 0x020695B3, 0x020695BD, 0x020157C8, 0x02069520
-- Super Arts that run on a timer drain the gauge instead of a stock: Oro I and III, Yun, Yang, Makoto, Q, Twelve III
local TIMED = { [9] = { [1] = true, [3] = true }, [3] = { [3] = true }, [10] = { [3] = true }, [17] = { [3] = true }, [18] = { [3] = true }, [19] = { [3] = true } }
local timedOn, filledAt = false, -99
local function timedSa() local t = TIMED[charOf(1)] return t and t[rb(SA_SEL) + 1] or false end
local function watchTimed()                            -- a timed Super Art is running from its freeze until the gauge is empty
    if not timedSa() then timedOn = false return end
    if rb(M_FREEZE) > 0 then timedOn = true elseif timedOn and rb(M_GAUGE) == 0 then timedOn = false end
end
local function refill()
    if METER ~= "full" or timedOn or attacking(1) or clock - filledAt < 10 then return end   -- the game copies the stocks a frame later
    local maxs = rb(M_MAXSTOCK)
    if maxs == 0 or (rb(M_STOCK) == maxs and rb(M_STOCK2) == maxs) then return end
    memory.writebyte(M_GAUGE, timedSa() and rb(M_MAXGAUGE) or 0)
    memory.writebyte(M_STOCK, maxs)
    memory.writebyte(M_UPDATE, 1)
    filledAt = clock
    if AUTO ~= "" then log("c" .. clock .. " meter filled: " .. maxs .. " stock(s)") end
end

-- the dummy: walks back to the wall for a corner trial, crouches if asked, and after each attempt walks
-- back to its spot by itself (nothing is reset: you walk back too)
local function dummyCombo()
    local x1, x2 = posx(1), posx(2)
    local away = x1 < x2 and "P2 Right" or "P2 Left"
    if not dm.ready then
        if POS ~= "corner" then dm.ready, dm.home = true, x2 refill() return end
        press(away)
        if dm.lastx == x2 then dm.still = dm.still + 1 else dm.still = 0 end
        dm.lastx = x2
        if dm.still >= 15 then dm.ready, dm.home = true, x2 refill() end
        return
    end
    local showing = dmo.left > 0 and (dmo.phase == "play" or dmo.phase == "after" or (dmo.auto and au.i > 0))
    local busy = cs.phase ~= "ready" or rec.on or rb(P1COMBO) > 0 or attacking(1) or showing
    if not canAct(2) then dm.still, dm.free = 0, 0 return end      -- knocked down or in hitstun: nothing to do yet
    dm.free = (dm.free or 0) + 1
    if not busy and dm.home and math.abs(x2 - dm.home) > 6 then
        if AUTO ~= "" then logOnce("home", "dummy walks back to its spot") end
        press(POS == "corner" and away or (x2 < dm.home and "P2 Right" or "P2 Left"))
        -- stuck (a wall, or you're in the way) for a quarter second: wherever it stands is its spot now
        if dm.lastx == x2 then dm.still = dm.still + 1 else dm.still = 0 end
        dm.lastx = x2
        if dm.still >= 15 then dm.home, dm.still = x2, 0 end
        return
    end
    dm.still = 0
    if STANCE == "crouch" then press("P2 Down") end
end

-- tests only (auto=combo / auto=drop): P1 plays the steps by itself
local function dirKeys(d, right)
    if isDown(d) then press("P1 Down") end
    if isUp(d) then press("P1 Up") end
    if isFwd(d) then press(right and "P1 Right" or "P1 Left") end
    if isBack(d) then press(right and "P1 Left" or "P1 Right") end
end
local function autoQueue(s)
    local q, digits = {}, {}
    if string.sub(s.motion, 1, 1) ~= "[" then for c in string.gmatch(s.motion, "%d") do digits[#digits + 1] = tonumber(c) end end
    local hold = digits[#digits] or 5
    for _, d in ipairs(digits) do q[#q + 1] = { d = d } q[#q + 1] = { d = d } end
    local bs = {}
    if BTN[s.btn] then bs = { s.btn } elseif s.btn == "P" then bs = { "LP" } elseif s.btn == "K" then bs = { "LK" }
    elseif s.btn == "PP" then bs = { "LP", "MP" } elseif s.btn == "KK" then bs = { "LK", "MK" } end
    for _ = 1, 3 do q[#q + 1] = { d = hold, b = bs } end
    q[#q + 1] = { d = 5 }
    return q
end
local function autoCombo(right)
    if ((AUTO ~= "combo" and AUTO ~= "drop" and AUTO ~= "early" and AUTO ~= "late") and not (dmo.auto and dmo.left > 0)) or #STEPS == 0 then return end
    if dmo.auto and dmo.left > 0 then dmo.peak = math.max(dmo.peak, rb(P1COMBO)) end
    if #au.q > 0 then
        -- like a player: a cancel's motion goes in during the last move and its button waits for the hit;
        -- a link waits until the last move is over
        if au.q[1].b and au.gate and hits(2) <= au.gate and clock - au.doneAt < 40 then dirKeys(au.q[1].d, right) return end
        if au.q[1].b and au.link and AUTO ~= "early" then
            if not canAct(1) and clock - au.doneAt < 60 then au.free = nil dirKeys(au.q[1].d, right) return end
            au.free = au.free or clock
            if AUTO == "late" and clock - au.free < 25 then dirKeys(au.q[1].d, right) return end
        end
        if au.q[1].b then au.gate, au.link, au.free = nil, false, nil end
        local it = table.remove(au.q, 1)
        dirKeys(it.d, right)
        for _, b in ipairs(it.b or {}) do press("P1 " .. BTN[b]) end
        if #au.q == 0 then au.doneAt, au.h = clock, hits(2) end
        return
    end
    local canStart = dm.ready and cs.phase == "ready" and not rec.on and not attacking(1) and rb(P1COMBO) == 0
    if au.i == 0 then
        local d = math.abs(posx(2) - posx(1))
        if canStart and d > NEAR and (au.stuck or 0) < 8 then   -- walk in first (until the bodies touch)
            press(right and "P1 Right" or "P1 Left") au.restAt = clock
            -- the bodies touch: we push forward, the dummy stands still, and the gap stays the same
            if au.lastd and d >= au.lastd and posx(2) == au.lastx2 then au.stuck = (au.stuck or 0) + 1 else au.stuck = 0 end
            au.lastd, au.lastx2 = d, posx(2)
        elseif canStart and clock - au.restAt > 40 then
            au.i, au.q, au.stuck, au.lastd = 1, autoQueue(STEPS[1]), 0, nil
            if dmo.auto and dmo.left > 0 then cs.msg, cs.col = "Watch: " .. P1NAME .. " shows the combo (timing roughly)", GOLD end
        end
    elseif au.i < #STEPS then
        local delay = (AUTO == "drop" and au.i == 1) and 45 or 0
        if clock - au.doneAt >= delay then
            au.i, au.gate = au.i + 1, (delay == 0) and au.h or nil
            au.link = JOINS[au.i] == "link"
            if au.link then au.gate = nil end
            au.q = autoQueue(STEPS[au.i])
        end
    elseif clock - au.doneAt > 120 and (cs.phase == "ready" or MODE == "record") then
        au.i, au.restAt = 0, clock
        if dmo.auto and dmo.left > 0 then
            log("c" .. clock .. " shown: a " .. dmo.peak .. "-hit combo (built-in player)")
            dmo.peak, dmo.left = 0, dmo.left - 1
            if dmo.left == 0 then cs.msg, cs.col = "Your turn! Do the combo.", GOLD end end
    end
end

-- "Show me" with a recording: stand where it was recorded, then replay its inputs frame by frame
local function demoStep(right)
    dmo.t = dmo.t + 1
    if dmo.phase == "wait" then
        if dm.ready and canAct(1) and (dm.free or 0) > 20 and rb(P1COMBO) == 0 and dmo.t > 30 and (not dm.home or math.abs(posx(2) - dm.home) <= 6) then dmo.phase, dmo.t = "place", 0 end
    elseif dmo.phase == "place" then
        -- walk to where it was recorded, then stand still long enough that the game forgets the walk
        -- (a walk forward right before 2,3 + punch reads as a Shoryuken)
        local dist = math.abs(posx(2) - posx(1))
        if dmo.dist > 0 and dmo.t < 150 and dist > dmo.dist + 3 then press(right and "P1 Right" or "P1 Left") dmo.walked = dmo.t
        elseif dmo.dist > 0 and dmo.t < 150 and dist < dmo.dist - 3 then press(right and "P1 Left" or "P1 Right") dmo.walked = dmo.t
        elseif dmo.t - (dmo.walked or 0) > 25 and canAct(1) then
            dmo.walked = nil dmo.phase, dmo.i, dmo.t = "play", 1, 0
            cs.msg, cs.col = "Watch: " .. P1NAME .. " shows the combo" .. (SHOW > 1 and (" (" .. (SHOW - dmo.left + 1) .. " of " .. SHOW .. ")") or ""), GOLD
            log("c" .. clock .. " showing the combo from " .. math.abs(posx(2) - posx(1))) end
    elseif dmo.phase == "play" then
        dmo.peak = math.max(dmo.peak, rb(P1COMBO))
        local f = dmo.frames[dmo.i]
        if not f then dmo.phase, dmo.t = "after", 0 return end
        dirKeys(f.d, right)
        for k = 1, #f.b do press("P1 " .. BTN[ORDER[string.byte(f.b, k) - 96]]) end
        dmo.i = dmo.i + 1
    elseif dmo.phase == "after" then
        dmo.peak = math.max(dmo.peak, rb(P1COMBO))
        if dmo.t > 40 and rb(P1COMBO) == 0 and not attacking(1) then
            dmo.left, dmo.phase, dmo.t = dmo.left - 1, "wait", 0
            log("c" .. clock .. " shown: a " .. dmo.peak .. "-hit combo")
            dmo.peak = 0
            if dmo.left == 0 then cs.msg, cs.col = "Your turn! Do the combo.", GOLD end
        end
    end
end

local function comboStep()
    local combo, h = rb(P1COMBO), hits(2)
    local a = animOf(1)
    local changed = a ~= cs.anim
    cs.anim = a
    if cs.pend then
        if changed and attacking(1) then
            local want = ANIMS[cs.pend.idx]
            cs.pend = nil
            if a == want then advance() else endAttempt(false, "Step " .. cs.idx .. ": a different move came out, the trial wants " .. stepName(cs.idx)) return end
        elseif clock - cs.pend.f > 15 then cs.pend = nil end
    end
    if cs.phase == "going" or cs.phase == "judge" then
        -- when P1 is free again after the last pressed move (to measure an early link)
        if not canAct(1) then cs.busy = true elseif cs.busy then cs.busy, cs.freeAt = false, cs.freeAt or clock end
    end
    if cs.phase == "judge" then
        -- the combo dropped: watch a little longer to tell early from late before saying why
        if h > cs.hitsAtDrop then
            local k = cs.lateIdx or (cs.idx - 1)
            endAttempt(false, "Step " .. k .. " (" .. stepName(k) .. ") was " .. plural(math.max(1, clock - cs.dropAt + 1)) .. " late: the dummy had recovered")
        elseif (cs.early and cs.freeAt and not cs.lateIdx) or (clock - cs.dropAt > 40 and not (cs.lateAt and clock - cs.lateAt <= 25)) then
            endAttempt(false, dropWhy())
        end
        return
    end
    if cs.phase == "going" then
        if combo > cs.peak then cs.peak = combo end
        if combo > 0 then cs.zeroAt = nil elseif cs.peak > 0 and not cs.zeroAt then cs.zeroAt = clock end   -- the frame the dummy got out
        local landed = h - cs.h0
        if cs.idx > #STEPS then
            -- every step done: passed once all of it has hit while the combo still runs (a slow last move
            -- can take 20+ frames to reach), failed when the combo ends first or nothing more happens
            local why = landed == 0 and "Step 1 didn't hit" or "The last hit didn't connect"
            if landed >= need and combo > 0 then endAttempt(true, "")
            elseif cs.peak > 0 and combo == 0 and clock - cs.last > 6 then cs.phase, cs.dropAt, cs.hitsAtDrop = "judge", cs.zeroAt or clock, h
            elseif clock - cs.last > 90 then endAttempt(false, why) end
        elseif cs.peak > 0 and combo == 0 and landed > 0 then
            cs.phase, cs.dropAt, cs.hitsAtDrop = "judge", cs.zeroAt or clock, h
        elseif landed == 0 and clock - cs.at > 60 then
            endAttempt(false, "Step 1 didn't hit")
        elseif clock - cs.last > 120 then
            endAttempt(false, (cs.wrong and cs.wrong.i == cs.idx) and dropWhy() or ("Too slow after step " .. (cs.idx - 1)))
        end
    elseif cs.phase == "result" then
        -- nothing jumps back: the result stays up and the next attempt starts once this combo is over
        if clock - cs.endAt > 30 and combo == 0 and not attacking(1) then
            cs.phase, cs.idx, cs.pend = "ready", 1, nil
            refill()
        end
    end
end

local function recordStep()
    local combo, h = rb(P1COMBO), hits(2)
    local a = animOf(1)
    local changed = a ~= rec.anim
    rec.anim = a
    if changed and attacking(1) and rec.pend and clock - rec.pend.f <= 15 then
        if not rec.on then
            rec.on, rec.steps, rec.h0 = true, {}, h
            rec.raw = {}
            for _, f in ipairs(rec.ring) do rec.raw[#rec.raw + 1] = f end
        end
        rec.steps[#rec.steps + 1] = { n = rec.pend.n, a = a }
        rec.pend, rec.last = nil, clock
    end
    if rec.on and ((combo == 0 and clock - rec.last > 20) or clock - rec.last > 180) then
        rec.on = false
        local landed = h - rec.h0
        local names = {}
        for i, s in ipairs(rec.steps) do names[i] = s.n .. "/" .. s.a end
        log("c" .. clock .. " recorded " .. table.concat(names, " ") .. " hits " .. landed)
        if #rec.steps >= 2 and landed >= 2 then
            rec.count = rec.count + 1
            -- the inputs, run-length coded ("5*12,2*3,3*2,6c*3"); leading idle trimmed to 4 frames, none at the end
            local raw = rec.raw
            local first = 1
            while first < #raw and raw[first].k == "5" and raw[first + 1].k == "5" do first = first + 1 end
            first = math.max(1, first - 3)
            local last = #raw
            while last > first and raw[last].k == "5" do last = last - 1 end
            local out, cur, n = {}, nil, 0
            for k = first, last do
                if raw[k].k == cur then n = n + 1 else if cur then out[#out + 1] = cur .. "*" .. n end cur, n = raw[k].k, 1 end
            end
            rec.dist = raw[first] and raw[first].x or 0          -- where the replay has to start from
            if cur then out[#out + 1] = cur .. "*" .. n end
            rec.saved = { steps = rec.steps, hits = landed, demo = (#raw < 900) and table.concat(out, ",") or "", dist = rec.dist }
            saveCombo("recorded")
            cs.msg, cs.col = "Got it: " .. #rec.steps .. " steps, " .. landed .. " hits. Do another to replace it.", GREEN
        end
    end
end

local comboBody
local function comboFrame()
    local ok, err = pcall(comboBody)
    if not ok then logOnce("err:" .. tostring(err), "error: " .. tostring(err)) end
end
comboBody = function()
    pad = {}
    clock = clock + 1
    if inMatch() then
        logOnce("match", "in match p1=" .. charOf(1) .. " p2=" .. charOf(2) .. " sa=" .. (rb(SA_SEL) + 1))
        watchTimed()
        if cs.phase == "ready" and not rec.on and rb(P1COMBO) == 0 then refill() end
        local right = posx(1) < posx(2)
        if charOf(2) == OPP then dummyCombo() end
        if (P1 == 0 or charOf(1) == P1) and charOf(2) == OPP and dmo.left > 0 and MODE == "combo" then
            if dmo.auto then autoCombo(right) else demoStep(right) end
        elseif (P1 == 0 or charOf(1) == P1) and charOf(2) == OPP then
            autoCombo(right)
            readInputs()
            parryWatch()
            if MODE == "record" then recordStep() else comboStep() end
        end
    else
        selectStep(emu.framecount())
        dm.ready, dm.still, dm.lastx, dm.home = false, 0, nil, nil
        cs.phase, cs.idx, cs.pend = "ready", 1, nil
    end
    if next(pad) then joypad.set(pad) end
end

-- the steps in a row: done ones green, the next one gold
local function stepsRows(cur)
    local rows, row, w = {}, {}, 0
    for i = 1, #STEPS do
        local t = stepName(i) .. (i < #STEPS and "  >" or "")
        if w + #t + 2 > 88 and #row > 0 then rows[#rows + 1] = { segs = row, w = w } row, w = {}, 0 end
        row[#row + 1] = { t = t, c = (i < cur) and GREEN or ((i == cur) and GOLD or WHITE) }
        w = w + #t + 2
    end
    if #row > 0 then rows[#rows + 1] = { segs = row, w = w } end
    return rows
end
local function comboDraw()
    local head = (MODE == "record") and "FIGHTCORD: RECORDING A COMBO" or ("FIGHTCORD TRIAL: " .. TITLE)
    if not inMatch() then panel({ { head, GOLD }, { "Picking " .. P1NAME .. " for you and the dummy's character...", WHITE } }) return end
    if charOf(2) ~= OPP then panel({ { head, GOLD }, { "P2 isn't the trial's character: go back to character select", RED } }) return end
    if P1 ~= 0 and charOf(1) ~= P1 then panel({ { head, GOLD }, { "This trial is for " .. P1NAME .. ": go back to character select", RED } }) return end
    if MODE == "record" then
        local lines = { { head, GOLD }, { "Do the combo. It's kept when the combo ends; do another to replace it.", WHITE } }
        if cs.msg ~= "" then lines[#lines + 1] = { cs.msg, cs.col } end
        panel(lines)
        return
    end
    local rows = stepsRows(cs.phase == "ready" and 1 or cs.idx)
    local status = "Clean in a row " .. st2.streak .. "/" .. GOAL .. "    best " .. st2.best .. "    tries " .. st2.runs
    local extra = {}
    if cs.msg ~= "" then extra[#extra + 1] = { cs.msg, cs.col } end
    if st2.passed then extra[#extra + 1] = { "Trial cleared! Keep going, or close the emulator.", GREEN } end
    local w = math.max(#head, #status)
    for _, r in ipairs(rows) do if r.w > w then w = r.w end end
    for _, l in ipairs(extra) do if #l[1] > w then w = #l[1] end end
    local n = 2 + #rows + #extra
    local half = w * 2 + 8
    gui.box(192 - half, 40, 192 + half, 44 + n * 10, 0x000000B0, 0x00000000)
    local y = 44
    gui.text(192 - #head * 2, y, head, GOLD, 0x000000FF)
    for _, r in ipairs(rows) do
        y = y + 10
        local x = 192 - r.w * 2
        for _, s in ipairs(r.segs) do gui.text(x, y, s.t, s.c, 0x000000FF) x = x + (#s.t + 2) * 4 end
    end
    y = y + 10
    gui.text(192 - #status * 2, y, status, st2.passed and GREEN or WHITE, 0x000000FF)
    for _, l in ipairs(extra) do y = y + 10 gui.text(192 - #l[1] * 2, y, l[1], l[2], 0x000000FF) end
end

local frame, draw = parryFrame, parryDraw
if MODE == "combo" or MODE == "record" then frame, draw = comboFrame, comboDraw end

-- the training script runs these each frame: it owns the emulator's frame and exit hooks (registering our
-- own would replace its, and it saves its settings on exit), so progress is saved as it changes instead
table.insert(registers.registerbefore, frame)
table.insert(registers.guiregister, draw)
log("ready")
`;

const ADDONS = '-- Fightcord: game addons for the training script (Fightcord\'s matchup trials)\r\naddons_run = {\r\n\t"fightcord-trial.lua",\r\n}\r\n';

/* --------------------------------------------------------------- pure parts */

const forMatchup = (rom, oppChar) => TRIALS.filter(t => t.rom.test(String(rom || '')) && String(oppChar || '').toLowerCase() === t.opp.toLowerCase());
const byId = (id) => TRIALS.find(t => t.id === id) || null;

// "key=value" lines -> object (whole numbers as numbers)
function parseOut(text) {
    const o = {};
    String(text || '').split(/\r?\n/).forEach(l => {
        const i = l.indexOf('=');
        if (i <= 0) return;
        const k = l.slice(0, i).trim(), v = l.slice(i + 1).trim();
        o[k] = /^-?\d+$/.test(v) ? Number(v) : v;
    });
    return o;
}

// the request file: key=value lines the Lua side reads (no newlines or '=' inside values)
function requestText(t, extra) {
    const clean = (s) => String(s).replace(/[\r\n=]/g, ' ');
    const lines = Object.assign({ trial: t.id, char: t.char, goal: t.goal, title: t.luaTitle, hint: t.luaHint, at: Date.now() }, extra || {});
    return Object.keys(lines).map(k => k + '=' + clean(lines[k])).join('\n') + '\n';
}

// a combo trial (4.1, trial-community.js's JSON) or a recording -> the request's fields
let MV = null;
const moves = () => MV || (MV = (fc && fc.modules && fc.modules.get('trial-moves')) || require(path.join(__dirname, 'trial-moves.js')));
function comboFields(tr, mode) {
    const M = moves();
    const steps = (tr.steps || []).filter(s => s && M.parse(s.n));
    const p1 = M.charId(tr.p1 && tr.p1.char) || 0;
    return {
        trial: tr.id || 'draft', mode: mode === 'record' ? 'record' : 'combo',
        char: M.charId(tr.dummy && tr.dummy.char) || 16, p1, p1name: (p1 && M.charName(p1)) || 'your character',
        stance: tr.dummy && tr.dummy.stance === 'crouch' ? 'crouch' : 'stand', pos: tr.dummy && tr.dummy.pos === 'corner' ? 'corner' : 'mid',
        sa: [1, 2, 3].indexOf(Number(tr.p1 && tr.p1.sa)) >= 0 ? Number(tr.p1.sa) : 0,
        meter: tr.meter === 'full' ? 'full' : 'none', goal: Math.max(1, Math.min(10, Number(tr.goal) || 3)),
        steps: steps.map(s => M.compile(s.n)).join(';'),
        anims: steps.map(s => (/^[0-9a-f]{4}$/.test(s.anim || '') ? s.anim : '')).join(';'),
        names: steps.map(s => String(s.name || M.label(s.n)).replace(/[;:]/g, ' ').slice(0, 32)).join(';'),
        joins: steps.map((s, i) => (i && M.JOINS.indexOf(s.join) >= 0 ? s.join : '')).join(';'),
        demo: validDemo(tr.demo) ? tr.demo.d : '', ddist: validDemo(tr.demo) ? Math.round(Number(tr.demo.dist) || 0) : 0,
        title: String(tr.title || 'Combo trial').slice(0, 60), hint: ''
    };
}

// a recorded combo's inputs, run-length coded: "5*4,2*3,2e*2,3*2,6*1,6c*3" (direction 1-9, buttons a-f = LP..HK, frames)
const DEMO = /^[1-9][a-f]{0,6}\*\d{1,3}(,[1-9][a-f]{0,6}\*\d{1,3})*$/;
function validDemo(d) {
    if (!d || typeof d !== 'object' || typeof d.d !== 'string' || d.d.length > 3000 || !DEMO.test(d.d)) return false;
    const frames = d.d.split(',').reduce((n, x) => n + Number(x.split('*')[1]), 0);
    return frames > 0 && frames <= 900;
}

// what a recording wrote back -> steps for the editor
function recordedSteps(r) {
    const M = moves();
    const ns = String(r.rsteps || '').split(';'), as = String(r.ranims || '').split(';');
    const p1 = M.charName(r.p1);
    return ns.map((n, i) => ({ n: M.canon(n), anim: /^[0-9a-f]{4}$/.test(as[i] || '') ? as[i] : '', name: M.nameFor(p1, n, r.rsa) }))
        .filter(s => s.n);
}
// ... and its inputs, for "Show me"
function recordedDemo(r) {
    const d = { d: String(r.rdemo || ''), dist: Math.round(Number(r.rdist) || 0) };
    return validDemo(d) ? d : null;
}

// keep any other game addons someone listed: add ours to their list instead of replacing it
function addonsText(existing) {
    if (existing == null || !String(existing).trim()) return ADDONS;
    if (/fightcord-trial\.lua/.test(existing)) return existing;
    return String(existing).replace(/\s*$/, '') + '\r\n-- Fightcord\'s matchup trials\r\ntable.insert(addons_run, "fightcord-trial.lua")\r\n';
}

/* ------------------------------------------------------------------ running */

const gameDir = (game) => path.join(fc.emu.dir(), '..', 'fbneo-training-mode', 'games', game);
let live = null;                 // { t, dir, since, seen, last, done }

function openUri(u) { try { (window.__fcdOpenUri || ((x) => window.location.assign(x)))(u); } catch (e) { fc.log('open failed', e.message); } }

// put the addon and a request next to the training script (false if it can't)
async function install(game, req) {
    if (!fs.existsSync(gameDir(game))) { fc.ui.toast(T('Fightcade’s training mode for this game isn’t installed'), { icon: 'warn' }); return null; }
    if (await fc.emu.running()) { fc.ui.toast(T('Close the emulator first, then start the trial'), { icon: 'info' }); return null; }
    const dir = path.join(gameDir(game), 'addon');
    try {
        fs.mkdirSync(dir, { recursive: true });
        const listFile = path.join(dir, 'addons.lua');
        let cur = null;
        try { cur = fs.readFileSync(listFile, 'utf8'); } catch (e) { /* none yet */ }
        const next = addonsText(cur);
        if (next !== cur) fs.writeFileSync(listFile, next);
        fs.writeFileSync(path.join(dir, 'fightcord-trial.lua'), LUA.replace(/\r?\n/g, '\r\n'));
        for (const x of ['fightcord-trial.out', 'fightcord-trial.fs']) { try { fs.unlinkSync(path.join(dir, x)); } catch (e) { /* none */ } }
        fs.writeFileSync(path.join(dir, 'fightcord-trial.req'), req);
    } catch (e) {
        fc.log.error('trial setup', e);
        fc.ui.toast(T('Couldn’t set up the trial'), { icon: 'warn', sub: e.message });
        return null;
    }
    return dir;
}

async function start(id, rom, opts) {
    const t = byId(id);
    if (!t) return false;
    const o = opts || {};
    const dir = await install(t.game, requestText(t, o.auto ? { auto: o.auto } : null));
    if (!dir) return false;
    live = { t, dir, since: Date.now(), seen: false, last: null, done: false };
    openUri('fcade://training/fbneo/' + (rom || 'sfiii3nr1'));
    fc.ui.toast(T('Starting the trial: {title}', { title: T(t.title) }), { icon: 'target', ms: 9000,
        sub: T('Pick your character. The dummy picks {char} by itself', { char: t.opp }) });
    return true;
}

// a combo trial (4.1): mode 'combo' to practise it, 'record' to do a combo once and get its steps back
async function startCombo(tr, opts) {
    const o = opts || {};
    const mode = o.mode === 'record' ? 'record' : 'combo';
    const f = comboFields(tr || {}, mode);
    if (mode === 'combo' && !f.steps) { fc.ui.toast(T('Add a step first'), { icon: 'info' }); return false; }
    const t = { id: f.trial, game: 'sfiii3', title: f.title, goal: f.goal, opp: moves().charName(f.char), kind: mode, char: f.char, luaTitle: f.title, luaHint: '' };
    if (mode === 'combo' && o.show) f.show = Math.max(1, Math.min(3, Number(o.show) || 1));
    const dir = await install('sfiii3', requestText(t, Object.assign({}, f, o.auto ? { auto: o.auto } : {})));
    if (!dir) return false;
    live = { t, dir, since: Date.now(), seen: false, last: null, done: false, recorded: 0 };
    openUri('fcade://training/fbneo/' + (o.rom || 'sfiii3nr1'));
    fc.ui.toast(mode === 'record' ? T('Recording a combo') : T('Starting the trial: {title}', { title: f.title }), { icon: 'target', ms: 9000,
        sub: mode === 'record' ? T('Do the combo in training mode. Fightcord fills in the steps when it ends')
            : f.show ? (f.demo ? T('{p1} does the combo once, then it’s your turn', { p1: f.p1name })
                : T('{p1} does the combo once (timing roughly: record it for the exact timing), then it’s your turn', { p1: f.p1name }))
            : T('The emulator picks {p1} for you and {char} for the dummy', { p1: f.p1name, char: t.opp }) });
    return true;
}

function record(t) { return cfg.results[t.id] || (cfg.results[t.id] = { best: 0, passed: 0, sessions: 0 }); }

function keep(r) {
    const rec = record(live.t);
    rec.best = Math.max(rec.best || 0, r.best || 0);
    rec.last = live.t.kind === 'combo' ? { at: Date.now(), best: r.best || 0, tries: r.tries || 0, clears: r.clears || 0 }
        : { at: Date.now(), best: r.best || 0, parried: r.parried || 0, blocked: r.blocked || 0, hit: r.hit || 0 };
    store.save();
}

// while the emulator is open: read the trial's progress; when it closes, the summary
async function poll() {
    if (!live || live.done) return;
    let r = null;
    try { r = parseOut(fs.readFileSync(path.join(live.dir, 'fightcord-trial.out'), 'utf8')); } catch (e) { /* not yet */ }
    if (r && r.trial === live.t.id && live.t.kind === 'record') {
        live.last = r;
        if ((r.recorded || 0) > live.recorded) {
            live.recorded = r.recorded;
            const steps = recordedSteps(r);
            fc.ui.toast(T('Combo recorded: {n} steps', { n: steps.length }), { icon: 'check', sub: T('{h} hits. Do another to replace it, or close the emulator', { h: r.rhits || 0 }) });
            fc.emit('trial:recorded', { steps, p1: moves().charName(r.p1), sa: r.rsa || 0, hits: r.rhits || 0, demo: recordedDemo(r) });
        }
        r = null;
    }
    if (r && r.trial === live.t.id) {
        const was = live.last;
        live.last = r;
        if (r.passed && !(was && was.passed)) {
            record(live.t).passed = (record(live.t).passed || 0) + 1;
            keep(r);
            fc.ui.toast(T('Trial cleared: {title}', { title: T(live.t.title) }), { icon: 'trophy', sub: T('{n} in a row', { n: r.streak }), ms: 9000 });
            fc.emit('trial:passed', { id: live.t.id });
        }
    }
    if (await fc.emu.running()) { live.seen = true; return; }
    if (!live.seen && Date.now() - live.since < 120000) return;      // still opening
    live.done = true;
    if (live.t.kind === 'record') { fc.emit('trial:done', { id: live.t.id, kind: 'record' }); return; }
    if (live.last) {
        keep(live.last);
        record(live.t).sessions = (record(live.t).sessions || 0) + 1;
        store.save();
        if (!live.last.passed && (live.last.tries || 0) > 0 && live.t.kind === 'combo')
            fc.ui.toast(T('Trial: {title}', { title: live.t.title }), { icon: 'target', ms: 9000,
                sub: T('Best {best} in a row of {goal}. {c} clean of {n} tries', { best: live.last.best || 0, goal: live.t.goal, c: live.last.clears || 0, n: live.last.tries || 0 }) });
        else if (!live.last.passed && (live.last.tries || 0) > 0)
            fc.ui.toast(T('Trial: {title}', { title: T(live.t.title) }), { icon: 'target', ms: 9000,
                sub: T('Best {best} in a row of {goal}. Parried {p}, blocked {b}, hit {h}', { best: live.last.best || 0, goal: live.last.goal || live.t.goal, p: live.last.parried || 0, b: live.last.blocked || 0, h: live.last.hit || 0 }) });
    }
    fc.emit('trial:done', { id: live.t.id });
}

/* ------------------------------------------------------------------- module */

function startModule(f) {
    fc = f;
    store = fc.config('trials', { results: {} });
    cfg = store.data;
    if (!cfg.results || typeof cfg.results !== 'object') cfg.results = {};
    fc.tick(poll, 2000, { whileHidden: true });
    return api;
}

const api = {
    forMatchup, byId, start, startCombo, list: () => TRIALS.slice(),
    result: (id) => (cfg && cfg.results[id]) || null,
    active: () => (live && !live.done ? live.t.id : null),
    diag: () => ['Trials: ' + (live ? live.t.id + (live.done ? ' (done)' : live.seen ? ' (emulator open)' : ' (starting)') + (live.last ? ', ' + JSON.stringify(live.last) : '') : 'none run this session')]
};

module.exports = { id: 'trials', name: 'Matchup trials', start: startModule, TRIALS, LUA, ADDONS, parseOut, requestText, addonsText, forMatchup, comboFields, recordedSteps, recordedDemo, validDemo };
Object.keys(api).forEach(k => { if (!(k in module.exports)) Object.defineProperty(module.exports, k, Object.getOwnPropertyDescriptor(api, k)); });
