// ==UserScript==
// @name         Original Visual HP Lab
// @namespace    kuro.original.visualhp
// @version      0.1.0
// @description  Detector visual local de vida para testes autorizados, sem automacao de cura.
// @match        https://sploop.io/*
// @match        https://*.sploop.io/*
// @run-at       document-idle
// @noframes
// @grant        none
// @updateURL    https://raw.githubusercontent.com/kurofunways-cpu/NEXUS/main/VisualHP.meta.js
// @downloadURL  https://raw.githubusercontent.com/kurofunways-cpu/NEXUS/main/VisualHP.user.js
// ==/UserScript==

(() => {
    'use strict';
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;top:15px;left:15px;z-index:2147483647';
    const root = host.attachShadow({mode:'closed'});
    root.innerHTML = '<style>.box{background:#151b23f5;color:#eef3f8;border:1px solid #536174;border-radius:9px;padding:12px;width:255px;font:13px/1.45 system-ui}.row{display:flex;gap:5px;flex-wrap:wrap;margin-top:8px}button{background:#293344;color:white;border:1px solid #657387;border-radius:5px;padding:6px;cursor:pointer}button:disabled{opacity:.4;cursor:default}#hp{font-size:26px;font-weight:700;color:#9cda72}small{display:block;color:#bbc6d5}progress{width:100%;accent-color:#9cda72} [hidden]{display:none!important}.modal{position:fixed;inset:0;background:#10151bf5;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;color:white;font:14px system-ui}.modal canvas{max-width:96vw;max-height:78vh;object-fit:contain;cursor:crosshair;touch-action:none;outline:1px solid #8494a2}</style><div class="box"><b>VISUAL HP LAB 0.1</b><div id="state" role="status">OFF</div><div id="hp">--%</div><progress id="bar" max="100" value="0"></progress><small id="detail">Somente leitura local. Sem AutoHeal ativo.</small><div class="row"><button id="start">CAPTURAR ABA</button><button id="calibrate" disabled>CALIBRAR 100%</button><button id="stop" disabled>STOP</button></div><small>Selecione apenas a aba do jogo, com vida cheia para calibrar.</small></div><div id="modal" class="modal" hidden><span>Arraste sobre a parte interna verde da sua barra de HP cheia, sem as bordas escuras.</span><canvas id="preview"></canvas><button id="cancel">CANCELAR</button></div>';
    document.body.appendChild(host);
    const $ = id => root.getElementById(id);
    const video = document.createElement('video');
    video.muted = true; video.playsInline = true;
    const frame = document.createElement('canvas');
    const ctx = frame.getContext('2d',{willReadFrequently:true});
    const preview = $('preview');
    const pctx = preview.getContext('2d');
    let stream = null, track = null, calibration = null, timer = null, requesting = false;
    let last = null, samples = [], changes = 0, drag = null, frozen = null;
    let epoch = 0;
    function ui(state, hp = null, detail = '') {
        $('state').textContent = state;
        $('hp').textContent = hp === null ? '--%' : '~' + hp + '%';
        $('bar').value = hp ?? 0;
        $('detail').textContent = detail;
        $('start').disabled = !!stream || requesting;
        $('calibrate').disabled = !stream || video.readyState < 2;
        $('stop').disabled = !stream && !requesting;
    }
    function stop(message='OFF') {
        epoch++;
        clearInterval(timer); timer = null;
        const old = stream; stream = null; track = null;
        if (old) for (const t of old.getTracks()) t.stop();
        video.srcObject = null; calibration = null; samples = []; last = null;
        drag = frozen = null; $('modal').hidden = true; requesting = false;
        ui(message,null,'Nenhuma captura ativa. Nenhum dado enviado.');
    }
    async function start() {
        if (requesting || stream) return;
        if (!navigator.mediaDevices?.getDisplayMedia) {
            ui('INDISPONIVEL',null,'O navegador nao oferece captura de aba nesta pagina.');
            return;
        }
        requesting = true; const current = ++epoch;
        ui('PERMISSAO',null,'Escolha somente a aba Sploop.io.');
        let selected = null;
        try {
            selected = await navigator.mediaDevices.getDisplayMedia({video:{displaySurface:'browser',frameRate:{ideal:15,max:30}},audio:false,preferCurrentTab:true,selfBrowserSurface:'include',monitorTypeSurfaces:'exclude',surfaceSwitching:'exclude'});
            if (current !== epoch) { selected.getTracks().forEach(t => t.stop()); return; }
            const t = selected.getVideoTracks()[0];
            if (!t || t.getSettings().displaySurface !== 'browser') {
                selected.getTracks().forEach(t => t.stop());
                throw Error('Selecione uma aba, nao uma janela ou monitor.');
            }
            stream = selected; track = t; video.srcObject = stream;
            track.addEventListener('ended',() => { if (track === t) stop('CAPTURA ENCERRADA'); },{once:true});
            await video.play();
            if (current !== epoch) return;
            requesting = false; changes = 0;
            ui('CALIBRAR',null,'Com HP cheio, clique CALIBRAR 100%.');
            timer = setInterval(tick,200);
        } catch(e) {
            if (selected) selected.getTracks().forEach(t => t.stop());
            if (current !== epoch) return;
            stop('OFF');
            ui('CAPTURA NAO INICIADA',null,e?.message || 'Permissao negada.');
        }
    }
    function snapshot() {
        const w = video.videoWidth, h = video.videoHeight;
        if (!stream || video.readyState < 2 || !w || !h) return false;
        if (frame.width !== w || frame.height !== h) { frame.width = w; frame.height = h; }
        ctx.drawImage(video,0,0,w,h);
        return true;
    }
    function median(values) {
        const sorted = values.slice().sort((a,b)=>a-b);
        return sorted[Math.floor(sorted.length/2)];
    }
    function colorDistance(r,g,b,c) { return Math.hypot(r-c[0],g-c[1],b-c[2]); }
    function green(r,g,b) { return g >= 95 && g-r >= 8 && g-b >= 30; }
    function dark(r,g,b) { return Math.max(r,g,b) <= 105 && Math.max(r,g,b)-Math.min(r,g,b) <= 42; }
    function choose(rect) {
        const data = frozen.data, rgb = [[],[],[]];
        for (let y=rect.y; y<rect.y+rect.h; y++) for(let x=rect.x;x<rect.x+rect.w;x++) {
            const i=(y*frozen.width+x)*4;
            if(green(data[i],data[i+1],data[i+2])) {
                rgb[0].push(data[i]); rgb[1].push(data[i+1]); rgb[2].push(data[i+2]);
            }
        }
        if (rgb[0].length < rect.w*rect.h*.8) {
            ui('CALIBRACAO INVALIDA',null,'Selecione somente o interior verde com HP cheio.'); return false;
        }
        const color = rgb.map(median);
        calibration = {...rect,color,frameW:frozen.width,frameH:frozen.height,viewportW:innerWidth,viewportH:innerHeight};
        samples=[]; last=null; changes=0;
        return true;
    }
    function openCalibration() {
        if (!snapshot()) return;
        calibration=null; samples=[]; last=null;
        preview.width=frame.width; preview.height=frame.height;
        pctx.drawImage(frame,0,0);
        frozen=pctx.getImageData(0,0,preview.width,preview.height);
        drag=null; $('modal').hidden=false;
        ui('CALIBRANDO',null,'Arraste um retangulo dentro da barra verde cheia.');
    }
    function point(e) {
        const r=preview.getBoundingClientRect();
        return {x:Math.max(0,Math.min(preview.width,Math.round((e.clientX-r.left)*preview.width/r.width))),y:Math.max(0,Math.min(preview.height,Math.round((e.clientY-r.top)*preview.height/r.height)))};
    }
    function rectangle(a,b) { return {x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(a.x-b.x),h:Math.abs(a.y-b.y)}; }
    preview.addEventListener('pointerdown',e=>{ if (!frozen) return; drag=point(e); preview.setPointerCapture(e.pointerId); });
    preview.addEventListener('pointermove',e=>{
        if(!drag||!frozen)return;
        const r=rectangle(drag,point(e));
        pctx.putImageData(frozen,0,0);pctx.strokeStyle='#fff';pctx.lineWidth=2;pctx.strokeRect(r.x,r.y,r.w,r.h);
    });
    preview.addEventListener('pointerup',e=>{
        if(!drag||!frozen)return;
        const r=rectangle(drag,point(e));drag=null;
        if(r.w<12||r.h<2||r.h>60||r.w>500||r.w<r.h*3){
            ui('SELECAO INVALIDA',null,'Escolha um retangulo horizontal de pelo menos 12 x 2 pixels.');
            pctx.putImageData(frozen,0,0);return;
        }
        if(choose(r)){frozen=null;$('modal').hidden=true;ui('VALIDANDO',null,'Aguardando leituras visuais consecutivas.');}
        else {pctx.putImageData(frozen,0,0);$('modal').hidden=true;frozen=null;}
    });
    preview.addEventListener('pointercancel',()=>{drag=null;if(frozen)pctx.putImageData(frozen,0,0);});
    function read() {
        const c=calibration;
        if(frame.width!==c.frameW||frame.height!==c.frameH||innerWidth!==c.viewportW||innerHeight!==c.viewportH) {
            calibration=null;return null;
        }
        const data=ctx.getImageData(c.x,c.y,c.w,c.h).data;
        const cols=[];
        for(let x=0;x<c.w;x++){
            let fill=0,empty=0;
            for(let y=0;y<c.h;y++){
                const i=(y*c.w+x)*4,r=data[i],g=data[i+1],b=data[i+2];
                if(green(r,g,b)&&colorDistance(r,g,b,c.color)<=42)fill++;
                else if(dark(r,g,b))empty++;
            }
            cols.push(fill>=c.h*.6?1:empty>=c.h*.6?0:-1);
        }
        const valid=cols.filter(v=>v!==-1).length;
        if(valid<c.w*.9)return null;
        let fill=0, darkSeen=false, mismatch=0;
        for(const v of cols){
            if(v===0)darkSeen=true;
            if(v===1){fill++;if(darkSeen)mismatch++;}
        }
        // A completely dark region cannot distinguish zero HP from a missing bar.
        if(!fill||mismatch>Math.max(1,c.w*.04))return null;
        return Math.max(1,Math.min(100,Math.round(100*fill/c.w)));
    }
    function tick(){
        if(!stream||!$('modal').hidden||requesting)return;
        if(!calibration){$('calibrate').disabled=video.readyState<2;return;}
        try{
            if(!snapshot())throw Error('Frame indisponivel');
            const value=read();
            if(value===null){samples=[];last=null;ui('SEM LEITURA',null,'Barra ausente, deslocada ou cor diferente. Recalibre com HP cheio.');return;}
            samples.push(value);if(samples.length>3)samples.shift();
            if(samples.length<3){ui('VALIDANDO',null,'Aguardando 3 amostras.');return;}
            const hp=median(samples);
            if(last!==null&&Math.abs(hp-last)>=4)changes++;
            last=hp;
            ui('LEITURA VISUAL',hp,'Estimativa por cor | variacoes: '+changes+' | sem cura automatica.');
        }catch(e){samples=[];last=null;ui('SEM LEITURA',null,'Falha ao ler o quadro. Recalibre ou reinicie.');}
    }
    $('start').onclick=start;$('stop').onclick=()=>stop();$('calibrate').onclick=openCalibration;
    $('cancel').onclick=()=>{drag=frozen=null;$('modal').hidden=true;ui('CALIBRAR',null,'Calibracao cancelada.');};
    ui('OFF',null,'Somente leitura local. Sem AutoHeal ativo.');
})();
