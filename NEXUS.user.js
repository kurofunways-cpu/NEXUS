// ==UserScript==
// @name         Sploop.io All-in-One
// @namespace    sploop.local.aio
// @version      3.0.2
// @description  Menu in-game, collapsible settings, saved keybinds and Auto PowerMill
// @match        *://sploop.io/*
// @match        *://*.sploop.io/*
// @grant        none
// @updateURL    https://raw.githubusercontent.com/kurofunways-cpu/NEXUS/main/NEXUS.user.js
// @downloadURL  https://raw.githubusercontent.com/kurofunways-cpu/NEXUS/main/NEXUS.user.js
// @run-at       document-start
// ==/UserScript==
(() => {
    'use strict';
    const KEY = 'SploopAIO.v3';
    const POWERMILL = 19, MILL_SLOT = 5, SPREAD = 80 * Math.PI / 180;
    const get = id => document.getElementById(id);
    function read(key) { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; } }
    const stored = read(KEY);
    const cfg = {
        autoPowerMill: false, menuKey: 'KeyP', millKey: 'KeyM', settingsKey: 'Escape',
        ...stored, collapsed: stored.collapsed || {},
        native: stored.native || read('SploopSavedSettings')
    };
    function save() { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch {} }
    const visible = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
    const editing = () => document.activeElement?.matches('input:not([type=checkbox]):not([type=radio]),textarea,select,[contenteditable=true]');
    const keys = new Set();
    let ws = null, alive = false, power = false, movement = 0;
    let weapon = 0, aim = null, wood = null, stone = null, attacking = false;
    let opened = false, gearStyle = null, capture = null;
    const moveKeys = new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);
    const stop = () => { keys.clear(); movement = 0; };
    const originalSend = WebSocket.prototype.send;
    const bound = new WeakSet();
    const bytes = data => data instanceof ArrayBuffer ? new Uint8Array(data) : ArrayBuffer.isView(data) ? new Uint8Array(data.buffer,data.byteOffset,data.byteLength) : null;
    function send(...data) { if (ws?.readyState === 1) originalSend.call(ws, new Uint8Array(data)); }
    function resetLife() { alive = false; power = false; wood = stone = null; weapon = 0; aim = null; attacking = false; stop(); }
    function bind(socket) {
        if (bound.has(socket)) return;
        bound.add(socket);
        socket.addEventListener('message', e => {
            if (typeof e.data === 'string') {
                let m; try { m = JSON.parse(e.data); } catch { return; }
                if (!Array.isArray(m)) return;
                if (m[0] === 35 && Array.isArray(m[4])) {
                    ws = socket; resetLife(); alive = true;
                    power = m[4].includes(POWERMILL); opened = false; syncUI();
                } else if (socket === ws && m[0] === 14) {
                    // Available upgrades are not a modal: do not pause movement or placement.
                } else if (socket === ws && m[0] === 19) {
                    resetLife(); opened = false; syncUI();
                }
                return;
            }
            if (socket !== ws) return;
            if (e.data instanceof Blob) {
                e.data.arrayBuffer().then(b => { if (socket === ws) handleBinary(new Uint8Array(b)); }).catch(() => {});
            } else {
                const p = bytes(e.data); if (p) handleBinary(p);
            }
        });
        socket.addEventListener('close', () => { if (socket === ws) { resetLife(); ws = null; opened = false; syncUI(); } });
    }
    function handleBinary(p) {
        if (p[0] === 8 && p.length >= 17) {
            const v = new DataView(p.buffer,p.byteOffset,p.byteLength);
            wood = v.getUint32(9,true); stone = v.getUint32(13,true);
        } else if (p[0] === 20) autoMill();
    }
    window.WebSocket = new Proxy(window.WebSocket, {
        construct(target,args,newTarget) {
            const socket = Reflect.construct(target,args,newTarget);
            bind(socket); return socket;
        }
    });
    WebSocket.prototype.send = function(data) {
        bind(this);
        const p = bytes(data);
        const result = originalSend.call(this,data);
        if (p && this === ws) {
            if (p[0] === 14 && p.length === 2) {
                if (p[1] === POWERMILL) power = true;
                if (p[1] === 14) power = false;
                syncUI(); if (power) queueMicrotask(autoMill);
            }
            if (p[0] === 0 && p[1] <= 1) weapon = p[1];
            if (p[0] === 13 && p.length === 3) aim = [p[1],p[2]];
            if (p[0] === 19) attacking = true;
            if (p[0] === 18) attacking = false;
            if (p[0] === 6 && p.length === 2) { movement = p[1] & 15; if (movement) queueMicrotask(autoMill); }
            if (p[0] === 15) stop();
        }
        return result;
    };
    function blocked() {
        return document.hidden || editing() || opened ||
            ['homepage','pop-ui','hat-menu','clan-menu','chat-wrapper'].some(id => visible(get(id)));
    }
    function autoMill() {
        if (!cfg.autoPowerMill || !alive || !power || blocked() || attacking || ws?.readyState !== 1) return;
        const x = Number(!!(movement & 8)) - Number(!!(movement & 4));
        const y = Number(!!(movement & 2)) - Number(!!(movement & 1));
        if (!x && !y) return;
        const available = wood === null || stone === null ? 3 : Math.min(3,Math.floor(wood/100),Math.floor(stone/50));
        if (available < 1) return;
        const back = Math.atan2(-y,-x);
        // Slot 5 is only selected after the PowerMill upgrade has been observed.
        for (const offset of [0,-SPREAD,SPREAD].slice(0,available)) {
            const angle = Math.atan2(Math.sin(back+offset),Math.cos(back+offset));
            const a = Math.round(65535*(angle+Math.PI)/(2*Math.PI));
            send(0,MILL_SLOT); send(19,a&255,(a>>8)&255); send(18); send(0,weapon);
        }
        if (aim) send(13,...aim);
    }
    function pause() { stop(); window.dispatchEvent(new Event('blur')); }
    function toggleSettings() {
        const popup = get('pop-ui'), panel = get('pop-settings');
        if (!popup || !panel || visible(get('pop-progress-loss'))) return;
        if (visible(popup) && visible(panel)) {
            panel.style.display = 'none'; popup.style.display = 'none';
            popup.classList.remove('fade-in'); panel.classList.remove('fade-in'); capture = null; syncUI();
        } else {
            if (visible(popup)) return;
            pause(); setup(); popup.style.display = 'flex'; panel.style.display = 'flex';
            popup.classList.add('fade-in'); panel.classList.add('fade-in');
            popup.style.pointerEvents = panel.style.pointerEvents = 'auto';
        }
    }
    function toggleMenu() {
        const home = get('homepage'), gear = get('top-wrap-left');
        if (!home || visible(get('pop-progress-loss'))) return;
        if (visible(get('pop-ui'))) { if (visible(get('pop-settings'))) toggleSettings(); return; }
        if (!visible(home)) {
            pause(); opened = true; home.style.display = 'flex'; home.style.pointerEvents = 'auto';
            if (gear) { gearStyle = [gear.style.display,gear.style.pointerEvents]; gear.style.display = 'flex'; gear.style.pointerEvents = 'auto'; }
        } else if (opened) {
            opened = false; home.style.display = 'none';
            if (gear && gearStyle) [gear.style.display,gear.style.pointerEvents] = gearStyle;
        }
    }
    function toggleMill() { cfg.autoPowerMill = !cfg.autoPowerMill; save(); syncUI(); if (cfg.autoPowerMill) autoMill(); }
    const bindings = { menuKey:'Menu principal', settingsKey:'Configurações', millKey:'Auto PowerMill' };
    const actions = { menuKey:toggleMenu, settingsKey:toggleSettings, millKey:toggleMill };
    function keyLabel(code) { return code.replace(/^Key/,'').replace(/^Digit/,''); }
    function consume(e) { e.preventDefault(); e.stopImmediatePropagation(); }
    window.addEventListener('keydown', e => {
        if (capture) {
            consume(e); if (e.repeat) return;
            const field = capture; capture = null;
            if (!moveKeys.has(e.code) && !['ShiftLeft','ShiftRight','ControlLeft','ControlRight','AltLeft','AltRight','Tab'].includes(e.code) && !Object.keys(bindings).some(k => k !== field && cfg[k] === e.code)) {
                cfg[field] = e.code; save();
            }
            syncUI(); return;
        }
        if (editing()) return;
        if (!e.repeat) {
            for (const k of Object.keys(actions)) {
                if (e.code !== cfg[k]) continue;
                if (k === 'settingsKey' && ['hat-menu','clan-menu','pop-progress-loss'].some(id=>visible(get(id)))) return;
                consume(e); actions[k](); return;
            }
        }
        if (moveKeys.has(e.code) && !blocked()) {
            const first = !keys.has(e.code); keys.add(e.code);
            if (first) queueMicrotask(autoMill);
        }
    },true);
    window.addEventListener('keyup', e => keys.delete(e.code),true);
    window.addEventListener('blur',stop);
    document.addEventListener('visibilitychange',stop);
    document.addEventListener('focusin',()=>{ if (editing()) stop(); });
    document.addEventListener('click', e => {
        if (!(e.target instanceof Element)) return;
        if (e.target.closest('#change-server')) stop();
        if (opened && e.target.closest('#top-wrap-left')) { consume(e); toggleSettings(); }
    },true);

    // Settings persistence: existing native inputs, plus all AIO preferences.
    let restoring = false;
    const restored = new WeakSet();
    function nativeInput(el) { return el?.id && el.matches('input:not([type=password]),select') && el.closest('#pop-settings') && !el.closest('#aio-options'); }
    function storeNative(e) {
        if (restoring || !nativeInput(e.target)) return;
        const el = e.target;
        if (el.type === 'radio') {
            get('pop-settings').querySelectorAll('input[type=radio]').forEach(r=>{ if (r.id && r.name===el.name) cfg.native[r.id]=r.checked; });
        } else cfg.native[el.id] = el.type==='checkbox' ? el.checked : el.value;
        save();
    }
    document.addEventListener('input',storeNative);
    document.addEventListener('change',storeNative);
    function restoreNative() {
        restoring = true;
        try {
            for (const [id,val] of Object.entries(cfg.native)) {
                const el = get(id); if (!nativeInput(el) || restored.has(el)) continue;
                restored.add(el);
                if (el.type==='checkbox') { if (el.checked!==val) el.click(); }
                else if (el.type==='radio') { if (val && !el.checked) el.click(); }
                else if (el.value!==String(val)) { el.value=val; el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); }
            }
        } finally { restoring=false; }
    }
    // Collapsible categories: retain original nodes and event listeners.
    function collapseGroup(group,title,header) {
        if (group.dataset.aioGroup) return;
        group.dataset.aioGroup=title;
        const button=document.createElement('button'); button.type='button'; button.className='aio-heading';
        if (header) { header.before(button); header.classList.add('aio-original-heading'); }
        else group.prepend(button);
        function paint() {
            const collapsed=!!cfg.collapsed[title];
            group.classList.toggle('aio-collapsed',collapsed);
            button.textContent=(collapsed?'▸ ':'▾ ')+title;
            button.setAttribute('aria-expanded',String(!collapsed));
        }
        button.addEventListener('click',()=>{cfg.collapsed[title]=!cfg.collapsed[title];save();paint();}); paint();
    }
    function setupCategories(content) {
        for (const group of [...content.children]) {
            if (group.id==='aio-options' || group.dataset.aioGroup) continue;
            const header=[...group.children].find(el=>/^(Graphics|Texture Packs|Keybinds|Audio|Sound|Controls|General|Gameplay|Interface|Language)$/i.test(el.textContent.trim()));
            if (header) collapseGroup(group,header.textContent.trim(),header);
        }
    }
    function syncUI() {
        const root=get('aio-options'); if (!root) return;
        const check=root.querySelector('#aio-power'); if (check) check.checked=cfg.autoPowerMill;
        const status=root.querySelector('#aio-status'); if (status) status.textContent=!cfg.autoPowerMill?'Desativado':!alive?'Aguardando partida':!power?'Aguardando upgrade PowerMill':'Ativado';
        root.querySelectorAll('[data-aio-bind]').forEach(b=>{b.textContent=capture===b.dataset.aioBind?'Pressione uma tecla':keyLabel(cfg[b.dataset.aioBind]);});
    }
    function setup() {
        const panel=get('pop-settings'); if (!panel) return;
        const content=panel.querySelector('.pop-settings-content') || panel;
        if (!get('aio-style')) {
            const style=document.createElement('style'); style.id='aio-style'; style.textContent=`
            .aio-heading{display:block;width:100%;text-align:left;background:#363d32;color:white;border:2px solid #222;border-radius:6px;padding:8px 10px;font:inherit;font-weight:bold;cursor:pointer;margin:4px 0}
            [data-aio-group].aio-collapsed > :not(.aio-heading),.aio-original-heading{display:none!important}
            #aio-options{color:inherit;margin-top:8px;display:block;width:100%}
            .aio-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:7px 10px}
            .aio-bind{font:inherit;background:#4b5543;color:white;border:1px solid #20251d;border-radius:5px;padding:5px 12px;cursor:pointer}
            #aio-status{font-size:.85em;opacity:.8;padding:0 10px 8px}
            `; (document.head||document.documentElement).append(style);
        }
        setupCategories(content);
        if (!get('aio-options')) {
            const root=document.createElement('div'); root.id='aio-options';
            const automation=document.createElement('section');
            automation.innerHTML='<label class="aio-row">Auto PowerMill <input id="aio-power" type="checkbox"></label><div id="aio-status"></div>';
            root.append(automation); collapseGroup(automation,'Automação');
            automation.querySelector('input').addEventListener('change',e=>{cfg.autoPowerMill=e.target.checked;save();syncUI();});
            const binds=document.createElement('section'); root.append(binds);
            for (const [field,label] of Object.entries(bindings)) {
                const row=document.createElement('div'); row.className='aio-row'; row.append(document.createTextNode(label));
                const btn=document.createElement('button');btn.type='button';btn.className='aio-bind';btn.dataset.aioBind=field;
                btn.addEventListener('click',()=>{capture=field;stop();syncUI();});row.append(btn);binds.append(row);
            }
            collapseGroup(binds,'Atalhos personalizados'); content.append(root); syncUI();
        }
        restoreNative();
    }
    function initialize() {
        setup();
        const panel=get('pop-settings');
        if (panel) new MutationObserver(setup).observe(panel,{childList:true,subtree:true});
        else {
            const observer=new MutationObserver(()=>{if(get('pop-settings')){observer.disconnect();initialize();}});
            observer.observe(document.documentElement,{childList:true,subtree:true});
        }
    }
    if(document.readyState==='complete') initialize(); else window.addEventListener('load',initialize,{once:true});
})();