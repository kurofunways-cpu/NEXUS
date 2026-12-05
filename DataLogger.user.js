// ==UserScript==
// @name         Sploop Data Logger V2.0
// @namespace    kuro.original.sessionlogger
// @version      2.2.0
// @updateURL    https://raw.githubusercontent.com/kurofunways-cpu/NEXUS/main/DataLogger.meta.js
// @downloadURL  https://raw.githubusercontent.com/kurofunways-cpu/NEXUS/main/DataLogger.user.js
// @description  Registro local de sessoes WebSocket e marcadores manuais para testes autorizados.
// @match        *://sploop.io/*
// @match        *://*.sploop.io/*
// @run-at       document-start
// @grant        none
// @noframes
// ==/UserScript==

(() => {
    'use strict';
    const Native = window.WebSocket;
    if (!Native) return;
    const nativeSend = Native.prototype.send;
    const nativeListen = EventTarget.prototype.addEventListener;
    const sockets = new WeakMap();
    const LIMIT = 30000;
    const BYTE_LIMIT = 16 * 1024 * 1024;
    let nextSocket = 0, events = [], active = false, capture = false;
    let started = null, reason = 'Pronto', bytes = 0, pending = 0;
    let inbound = 0, outbound = 0, generation = 0;
    let refresh = () => {};

    function stop(why = 'Pausado') {
        active = false;
        reason = why;
        refresh();
    }

    function add(kind, fields = {}) {
        if (!active) return null;
        if (events.length >= LIMIT) {
            stop('Limite de registros atingido');
            return null;
        }
        const row = { seq: events.length + 1, ms: Math.round(performance.now()), kind, ...fields };
        events.push(row);
        if (events.length === LIMIT) stop('Limite de registros atingido');
        return row;
    }

    function attach(socket) {
        if (sockets.has(socket)) return sockets.get(socket);
        const id = ++nextSocket;
        sockets.set(socket, id);
        // Nao guarda URL: ela pode conter credenciais ou identificadores.
        add('socket-created', { socket: id, state: socket.readyState });
        nativeListen.call(socket, 'open', () => add('socket-open', { socket: id }));
        nativeListen.call(socket, 'close', e => add('socket-close', { socket: id, code: e.code }));
        nativeListen.call(socket, 'error', () => add('socket-error', { socket: id }));
        nativeListen.call(socket, 'message', e => {
            try { packet('in', id, e.data); } catch { /* nunca interrompe o jogo */ }
        });
        return id;
    }

    function packet(direction, id, data) {
        if (!active) return;
        let type = 'other', size = null, view = null;
        if (typeof data === 'string') {
            type = 'text'; size = new TextEncoder().encode(data).length;
        } else if (data instanceof ArrayBuffer) {
            type = 'binary'; size = data.byteLength; view = new Uint8Array(data);
        } else if (ArrayBuffer.isView(data)) {
            type = 'binary'; size = data.byteLength;
            view = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
        } else if (data instanceof Blob) {
            type = 'blob'; size = data.size;
        }
        const row = add('packet', { direction, socket: id, type, size });
        if (!row) return;
        if (direction === 'in') inbound++; else outbound++;
        // Texto nunca e gravado. Binarios podem conter dados privados: opcional.
        if (!capture || (type !== 'binary' && type !== 'blob')) return;
        if (bytes + size > BYTE_LIMIT) {
            row.payload = 'omitted: byte limit';
            stop('Limite de dados binarios atingido');
            return;
        }
        bytes += size;
        if (view) {
            row.hex = toHex(view);
        } else {
            const current = generation;
            pending++;
            row.payload = 'pending';
            data.arrayBuffer().then(buffer => {
                if (current !== generation) return;
                row.hex = toHex(new Uint8Array(buffer));
                delete row.payload;
            }).catch(() => {
                if (current === generation) row.payload = 'read error';
            }).finally(() => {
                if (current === generation) { pending--; refresh(); }
            });
        }
    }

    function toHex(view) {
        let result = '';
        for (let i = 0; i < view.length; i++) result += view[i].toString(16).padStart(2, '0');
        return result;
    }

    window.WebSocket = new Proxy(Native, {
        construct(target, args, newTarget) {
            const socket = Reflect.construct(target, args, newTarget);
            try { attach(socket); } catch { /* observacao passiva */ }
            return socket;
        }
    });
    Native.prototype.send = function (...args) {
        const result = Reflect.apply(nativeSend, this, args);
        try {
            if (active) packet('out', attach(this), args[0]);
        } catch { /* preserva o comportamento original */ }
        return result;
    };

    function hud() {
        const host = document.createElement('div');
        host.style.cssText = 'position:fixed;top:15px;left:15px;z-index:2147483647;';
        const root = host.attachShadow({ mode: 'open' });
        root.innerHTML = `
        <style>
        *{box-sizing:border-box} .panel{width:274px;background:#141821f2;border:2px solid #536174;border-radius:10px;padding:12px;color:#eef3f8;font:12px/1.5 system-ui,sans-serif;box-shadow:0 6px 24px #0006} .title{font-weight:800;font-size:15px;display:flex;justify-content:space-between;align-items:center} .row{display:flex;gap:5px;margin:6px 0;flex-wrap:wrap} button{cursor:pointer;background:#293344;color:white;border:1px solid #536174;border-radius:5px;padding:5px 8px;font:inherit} button:hover{background:#3a4b64} button:disabled{opacity:.45;cursor:default} label{display:block;color:#cad2dc;margin:7px 0} select{max-width:100%;background:#293344;color:white;border:1px solid #536174;padding:5px;border-radius:5px} #info{white-space:pre-line;color:#b9c9d9} #status{font-weight:bold} small{display:block;color:#b9c9d9;line-height:1.35} [hidden]{display:none!important}
        </style>
        <div class="panel"><div class="title">DATA LOGGER V2.2 <button id="min" title="Minimizar">−</button></div>
        <div id="status"></div><div id="body">
        <div id="info"></div>
        <label><input id="raw" type="checkbox"> Capturar binarios (opcional)</label>
        <small>Binarios podem conter dados privados. Ative apenas em testes autorizados, apos login.</small>
        <div class="row"><button id="start">START</button><button id="stop">STOP</button><button id="export">EXPORT</button><button id="clear">CLEAR</button></div>
        <div class="row"><select id="action"><option>Dano</option><option>Cura</option><option>Comprar chapeu</option><option>Equipar chapeu</option><option>Trocar servidor</option><option>Movimento</option><option>Ataque</option><option>Outro</option></select><button id="mark">MARK</button></div>
        <small>Marque cada acao manualmente. Upload opcional: marcadores e contagens de 5 s; sem dados brutos. Recarregar apaga a memoria.</small>
        </div></div>`;
        document.body.appendChild(host);
        const $ = id => root.getElementById(id);
        const actionNames = ['Dano','Cura','Comprar chapeu','Equipar chapeu','Trocar servidor','Movimento','Ataque','Outro'];
        let scannedEvents = null, cursor = 0, opened = 0, closed = 0, actions = {}, previousSummary = '';
        let timeline = [], buckets = [], totalIn = 0, totalOut = 0, baseMs = 0, omittedMarkers = 0;
        function publishSummary() {
            if (scannedEvents !== events) {
                scannedEvents = events; cursor = opened = closed = 0;
                actions = Object.fromEntries(actionNames.map(name => [name, 0]));
                timeline = []; buckets = []; totalIn = totalOut = omittedMarkers = 0; baseMs = events[0]?.ms ?? 0;
            }
            while (cursor < events.length) {
                const row = events[cursor++];
                if (row.kind === 'socket-open') opened++;
                if (row.kind === 'socket-close') closed++;
                if (cursor === 1) baseMs = row.ms;
                const sec = Math.max(0, Math.floor((row.ms - baseMs) / 1000));
                if (row.kind === 'packet') {
                    if (row.direction === 'in') totalIn++; else if (row.direction === 'out') totalOut++;
                    const start = Math.floor(sec / 5) * 5;
                    let bin = buckets[buckets.length - 1];
                    if (!bin || bin.sec !== start) {
                        bin = {sec:start,inbound:0,outbound:0};
                        buckets.push(bin);
                        if (buckets.length > 120) buckets.shift();
                    }
                    if (row.direction === 'in') bin.inbound++; else if (row.direction === 'out') bin.outbound++;
                }
                if (row.kind === 'mark' && actionNames.includes(row.label)) {
                    actions[row.label]++;
                    timeline.push({sec,label:row.label,inbound:totalIn,outbound:totalOut});
                    if (timeline.length > 200) { timeline.shift(); omittedMarkers++; }
                }
            }
            const value = JSON.stringify({format:'logger-summary/2',records:events.length,inbound,outbound,socketsOpened:opened,socketsClosed:closed,actions,timeline,buckets,omittedMarkers});
            if (value !== previousSummary) {
                host.setAttribute('data-kuro-logger-summary',value);
                previousSummary = value;
            }
        }
        refresh = () => {
            publishSummary();
            $('status').textContent = active ? '● GRAVANDO' : '● ' + reason;
            $('status').style.color = active ? '#51e6a3' : '#f7b76b';
            root.querySelector('.panel').style.borderColor = active ? '#51e6a3' : '#536174';
            $('info').textContent = `Sockets vistos: ${nextSocket}\nRecebidos: ${inbound} | Enviados: ${outbound}\nRegistros: ${events.length}/${LIMIT}\nBinarios: ${(bytes / 1048576).toFixed(2)} MiB | Pendentes: ${pending}`;
            $('start').disabled = active || events.length >= LIMIT || bytes >= BYTE_LIMIT;
            $('stop').disabled = !active;
            $('mark').disabled = !active;
            $('export').disabled = !events.length || pending > 0;
            $('raw').disabled = active;
        };
        $('start').onclick = () => {
            capture = $('raw').checked;
            if (capture && !window.confirm('Binarios podem incluir tokens ou dados privados. Grave apenas em ambiente autorizado e revise antes de compartilhar. Continuar?')) return;
            if (!started) started = new Date().toISOString();
            active = true;
            add('recording-start', { binaryCapture: capture, socketsSeen: nextSocket });
            refresh();
        };
        $('stop').onclick = () => { add('recording-stop'); stop(); };
        $('mark').onclick = () => { add('mark', { label: $('action').value }); refresh(); };
        $('clear').onclick = () => {
            stop('Pronto'); generation++; events = []; bytes = pending = inbound = outbound = 0; started = null; refresh();
        };
        $('export').onclick = () => {
            if (pending) return;
            const data = { format: 'original-session-logger/2', started, exported: new Date().toISOString(), clock: 'milliseconds since page navigation', limits: { records: LIMIT, binaryBytes: BYTE_LIMIT }, inbound, outbound, events };
            const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
            const a = document.createElement('a');
            a.href = url; a.download = 'sploop-session-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
            a.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
        };
        $('min').onclick = () => { $('body').hidden = !$('body').hidden; $('min').textContent = $('body').hidden ? '+' : '−'; };
        setInterval(refresh, 300);
        refresh();
    }
    if (document.body) hud();
    else document.addEventListener('DOMContentLoaded', hud, { once: true });
})();
