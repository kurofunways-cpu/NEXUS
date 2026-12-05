// ==UserScript==
// @name         Sploop Logger | GitHub Upload
// @namespace    kuro.original.sessionlogger.upload
// @version      1.1.0
// @description  Upload voluntario de estatisticas agregadas do Data Logger ao NEXUS.
// @match        *://sploop.io/*
// @match        *://*.sploop.io/*
// @run-at       document-idle
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @connect      api.github.com
// @updateURL    https://raw.githubusercontent.com/kurofunways-cpu/NEXUS/main/LoggerUpload.meta.js
// @downloadURL  https://raw.githubusercontent.com/kurofunways-cpu/NEXUS/main/LoggerUpload.user.js
// ==/UserScript==

(() => {
    'use strict';
    const endpoint = 'https://api.github.com/repos/kurofunways-cpu/NEXUS/contents/logger-results/';
    const actionNames = ['Dano','Cura','Comprar chapeu','Equipar chapeu','Trocar servidor','Movimento','Ataque','Outro'];
    let enabled = false, busy = false, lastAttempt = 0, lastSignature = '', lastUpload = '';
    let status = 'OFF - configure pelo menu Tampermonkey';
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;top:15px;right:15px;z-index:2147483647';
    const root = host.attachShadow({mode:'closed'});
    root.innerHTML = '<style>div{background:#141821;color:#eee;border:1px solid #536174;border-radius:8px;padding:10px;font:12px system-ui;width:210px}button{margin:5px 3px 0 0;padding:5px;background:#293344;color:white;border:1px solid #536174;border-radius:4px}small{display:block;color:#bbc6d5}</style><div><b>GITHUB UPLOAD</b><p id="state"></p><small id="last"></small><small>PUBLICO: marcadores manuais e contagens. Sem pacotes brutos.</small><button id="toggle">ON/OFF</button><button id="send">UPLOAD NOW</button></div>';
    document.body.appendChild(host);
    const $ = id => root.getElementById(id);
    function render() {
        $('state').textContent = (enabled ? 'ON | ' : 'OFF | ') + status;
        $('last').textContent = lastUpload ? 'Ultimo envio: ' + lastUpload : 'Nenhum envio nesta pagina';
        $('send').disabled = busy || !enabled;
    }
    function disable() { enabled = false; status = 'Pausado'; render(); }
    function configure() {
        disable();
        const value = window.prompt('Token fine-grained GitHub: somente NEXUS, Contents read/write. Nao compartilhe o token.');
        if (value === null) return;
        const token = value.trim();
        if (!/^github_pat_[A-Za-z0-9_]+$/.test(token)) { status = 'Token fine-grained invalido'; render(); return; }
        GM_setValue('token', token);
        status = 'Token salvo localmente. Ative ON/OFF.';
        render();
    }
    GM_registerMenuCommand('Logger: configurar token GitHub', configure);
    GM_registerMenuCommand('Logger: apagar token e desativar', () => { disable(); GM_deleteValue('token'); status = 'Token removido'; render(); });
    function toggle() {
        if (enabled) return disable();
        if (!GM_getValue('token','')) { status = 'Configure o token pelo menu Tampermonkey'; render(); return; }
        if (!window.confirm('Enviar ao repositorio PUBLICO NEXUS os contadores e a linha do tempo de marcadores manuais? Nenhum pacote bruto sera enviado.')) return;
        enabled = true; status = 'Aguardando estatisticas'; render();
    }
    function number(x) { return Number.isSafeInteger(x) && x >= 0 && x <= 30000 ? x : 0; }
    function readSummary() {
        const node = document.querySelector('[data-kuro-logger-summary]');
        if (!node) return null;
        let x;
        try { x = JSON.parse(node.getAttribute('data-kuro-logger-summary')); } catch { return null; }
        if (!x || !['logger-summary/1','logger-summary/2'].includes(x.format)) return null;
        const actions = {};
        for (const name of actionNames) actions[name] = number(x.actions?.[name]);
        const seconds = n => Number.isSafeInteger(n) && n >= 0 && n <= 604800 ? n : null;
        const timeline = (Array.isArray(x.timeline) ? x.timeline.slice(-200) : [])
            .filter(r => r && actionNames.includes(r.label) && seconds(r.sec) !== null)
            .map(r => ({sec:seconds(r.sec),label:r.label,inbound:number(r.inbound),outbound:number(r.outbound)}));
        const buckets = (Array.isArray(x.buckets) ? x.buckets.slice(-120) : [])
            .filter(r => r && seconds(r.sec) !== null && r.sec % 5 === 0)
            .map(r => ({sec:seconds(r.sec),inbound:number(r.inbound),outbound:number(r.outbound)}));
        // Only fixed labels and bounded integer counters. No payloads, URLs, identifiers or headers.
        return { records:number(x.records), inbound:number(x.inbound), outbound:number(x.outbound),
            socketsOpened:number(x.socketsOpened), socketsClosed:number(x.socketsClosed), actions,
            timeline,buckets,omittedMarkers:number(x.omittedMarkers) };
    }
    function request(token, path, body) {
        return new Promise((resolve,reject) => GM_xmlhttpRequest({
            method:'PUT', url:endpoint + path, anonymous:true, timeout:20000,
            headers:{Authorization:'Bearer '+token, Accept:'application/vnd.github+json','Content-Type':'application/json','X-GitHub-Api-Version':'2022-11-28'},
            data:JSON.stringify(body),
            onload:r => r.status === 201 ? resolve() : reject(new Error('HTTP '+r.status)),
            onerror:() => reject(new Error('Erro de rede')), ontimeout:() => reject(new Error('Timeout'))
        }));
    }
    async function upload() {
        if (!enabled || busy) return;
        if (Date.now()-lastAttempt < 60000) { status = 'Aguarde intervalo de 60 s'; render(); return; }
        const summary = readSummary();
        if (!summary || !summary.records) { status = 'Sem registros: inicie o Data Logger'; render(); return; }
        const signature = JSON.stringify(summary);
        if (signature === lastSignature) return;
        const token = GM_getValue('token','');
        if (!token) { disable(); return; }
        busy = true; lastAttempt = Date.now(); status = 'Enviando'; render();
        const timestamp = new Date().toISOString();
        const id = timestamp.replace(/[:.]/g,'-')+'-'+Array.from(crypto.getRandomValues(new Uint32Array(2)),n=>n.toString(16)).join('');
        const payload = JSON.stringify({format:'logger-public-summary/2',exported:timestamp,...summary},null,2);
        try {
            await request(token,timestamp.slice(0,10)+'/'+id+'.json',{message:'Add aggregate logger statistics',branch:'main',content:btoa(payload)});
            lastSignature = signature; lastUpload = new Date().toLocaleTimeString(); status = 'Enviado';
        } catch(e) { status = e.message; if (/HTTP (401|403|404)/.test(status)) enabled = false; }
        finally { busy = false; render(); }
    }
    $('toggle').onclick = toggle;
    $('send').onclick = upload;
    setInterval(upload,60000);
    render();
})();
